import {
    consumeStream,
    convertToModelMessages,
    createIdGenerator,
    createUIMessageStreamResponse,
    isStepCount,
    streamText,
    toUIMessageStream,
    validateUIMessages,
    type UIMessage,
} from "ai"
import { z } from "zod"
import { getAuthenticatedActiveDbUser } from "@/lib/auth"
import { ASSISTANT_MODEL_IDS } from "@/lib/ai/models"
import { getChatModel, isAiConfigured, isAssistantEnabled } from "@/lib/ai/model"
import { buildAdminAssistantSystemPrompt } from "./prompt"
import { hojeEmSaoPaulo } from "./today"
import { loadPromptMemories } from "./memory"
import { buildMemoryTools } from "./memory-tools"
import { checkAssistantRateLimit } from "./rate-limit"
import { summarizeThreadIfDue } from "./summarize"
import { THREAD_ID_RE, finalizeAssistantReply, prepareThread, saveAssistantMessage, textOfMessage } from "./threads"
import { buildAdminAssistantTools } from "./tools"
import { buildTrafficTools } from "./traffic-tools"
import { buildAdminReadTools } from "./admin-read-tools"
import { buildActionTools } from "./action-tools"
import { buildOrbitTools } from "./orbit-tools"
import { getOrbitEnv } from "@/lib/server-env"

export { hojeEmSaoPaulo }

export const MAX_HISTORY = 20
export const MAX_STEPS = 6
// 1.000 cortava rascunho de post e e-mail no meio da entrada da ferramenta
// (finishReason "length"): o cartão nunca chegava a existir.
export const MAX_OUTPUT_TOKENS = 4000
/** Tamanho máximo do corpo (caracteres): limita o custo por requisição. */
export const MAX_BODY_CHARS = 100_000
const ASSISTANT_ERROR = "Não foi possível gerar a resposta agora."

/**
 * Com a conversa salva no banco, o navegador manda só o id da conversa e a
 * mensagem nova; o histórico vem do banco.
 */
const bodySchema = z.object({
    id: z.string().regex(THREAD_ID_RE),
    message: z
        .object({
            id: z.string().min(1).max(100),
            role: z.literal("user"),
            parts: z.array(z.unknown()).min(1),
        })
        .passthrough(),
    model: z.enum(ASSISTANT_MODEL_IDS).optional(),
})

const generateMessageId = createIdGenerator({ prefix: "msg", size: 16 })

/** Texto puro: o `useChat` mostra o corpo da resposta como mensagem de erro. */
function fail(status: number, message: string) {
    return new Response(message, {
        status,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
    })
}


/**
 * Fluxo da rota do assistente, igual ao do Orbit (`handleAssistantRequest`)
 * com a autenticação do agencycrm: só admin ativo, chave liga/desliga, tamanho
 * e formato do corpo, chave de IA, rate limit e streaming.
 */
export async function handleAdminAssistantRequest(request: Request): Promise<Response> {
    if (!isAssistantEnabled()) return fail(404, "Assistente indisponível.")

    const user = await getAuthenticatedActiveDbUser()
    if (!user) return fail(401, "Não autenticado.")
    if (user.role !== "ADMIN") return fail(403, "Acesso negado.")

    const raw = await request.text().catch(() => "")
    if (raw.length > MAX_BODY_CHARS) return fail(413, "Mensagem muito longa.")

    let body: unknown = null
    try {
        body = JSON.parse(raw)
    } catch {
        body = null
    }
    const parsed = bodySchema.safeParse(body)
    if (!parsed.success) return fail(400, "Requisição inválida.")

    if (!isAiConfigured()) return fail(503, "Assistente indisponível.")

    const rateLimit = await checkAssistantRateLimit(user.id)
    if (rateLimit === "unavailable") return fail(503, "Assistente temporariamente indisponível.")
    if (rateLimit === "limited") return fail(429, "Muitas mensagens. Tente novamente em alguns minutos.")

    const orbit = getOrbitEnv().apiEnabled
    const tools = {
        ...buildAdminAssistantTools(),
        ...buildTrafficTools(),
        ...buildAdminReadTools(),
        ...buildActionTools(),
        ...buildMemoryTools({ userId: user.id }),
        ...(orbit ? buildOrbitTools() : {}),
    }
    const threadId = parsed.data.id

    let message: UIMessage
    try {
        ;[message] = await validateUIMessages({ messages: [parsed.data.message as unknown as UIMessage], tools })
    } catch (error) {
        console.warn("[assistente] mensagem inválida:", error instanceof Error ? error.message : error)
        return fail(400, "Requisição inválida.")
    }

    const prepared = await prepareThread({ threadId, userId: user.id, message })
    if (!prepared) return fail(404, "Conversa não encontrada.")

    // O histórico salvo passa pela mesma validação; se uma mensagem antiga não
    // bater mais com as ferramentas, a conversa segue só com a pergunta nova.
    let uiMessages: UIMessage[]
    try {
        uiMessages = await validateUIMessages({ messages: [...prepared.history, message], tools })
    } catch (error) {
        console.warn("[assistente] histórico inválido:", error instanceof Error ? error.message : error)
        uiMessages = [message]
    }

    let modelMessages
    try {
        modelMessages = await convertToModelMessages(uiMessages.slice(-MAX_HISTORY), {
            tools,
            ignoreIncompleteToolCalls: true,
        })
    } catch (error) {
        console.warn("[assistente] mensagens inválidas:", error instanceof Error ? error.message : error)
        return fail(400, "Requisição inválida.")
    }

    const today = hojeEmSaoPaulo()
    const memory = await loadPromptMemories({ userId: user.id, text: textOfMessage(message), today }).catch(
        (error) => {
            console.error("[assistente] falha ao ler a memória:", error instanceof Error ? error.message : error)
            return undefined
        }
    )

    const result = streamText({
        model: getChatModel(parsed.data.model),
        system: buildAdminAssistantSystemPrompt({
            userName: user.name ?? null,
            locale: user.language,
            today,
            memory,
            orbit,
        }),
        messages: modelMessages,
        tools,
        stopWhen: isStepCount(MAX_STEPS),
        maxRetries: 1,
        maxOutputTokens: MAX_OUTPUT_TOKENS,
    })

    // Consome a resposta até o fim mesmo se o navegador fechar.
    void result.consumeStream()

    const uiStream = toUIMessageStream({
            stream: result.stream,
            tools,
            originalMessages: uiMessages,
            generateMessageId,
            onEnd: async ({ messages, finishReason, outcome }) => {
                const last = messages.at(-1)
                if (last?.role !== "assistant" || last.parts.length === 0) return
                const reply = finalizeAssistantReply(last, { finishReason, outcome })
                if (finishReason === "length" || outcome.status !== "completed") {
                    console.warn("[assistente] resposta incompleta:", { finishReason, outcome: outcome.status })
                }
                try {
                    await saveAssistantMessage(threadId, reply)
                } catch (error) {
                    console.error("[assistente] falha ao salvar a resposta:", error instanceof Error ? error.message : error)
                    return
                }
                void summarizeThreadIfDue(threadId, user.id)
            },
            onError: (error) => {
                console.error("[assistente] falha na resposta:", error instanceof Error ? error.message : error)
                return ASSISTANT_ERROR
            },
    })

    // O salvamento não pode depender da conexão do navegador. Sem isto, quando
    // o navegador cortava (remontagem da tela, aba fechada), o onEnd gravava a
    // resposta pela metade — "interrupted before it finished" — e o resto, que
    // o modelo terminava sozinho, se perdia. Com o tee, um ramo vai ao
    // navegador e o outro é lido aqui até o fim; cancelar o primeiro não para
    // o segundo, e o onEnd vê a resposta inteira.
    const [paraONavegador, paraSalvar] = uiStream.tee()
    void consumeStream({
        stream: paraSalvar,
        onError: (error) =>
            console.error("[assistente] falha ao consumir a resposta:", error instanceof Error ? error.message : error),
    })

    return createUIMessageStreamResponse({ stream: paraONavegador })
}
