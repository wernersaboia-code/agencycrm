import { convertToModelMessages, isStepCount, streamText, type UIMessage } from "ai"
import { z } from "zod"
import { getAuthenticatedActiveDbUser } from "@/lib/auth"
import { ASSISTANT_MODEL_IDS } from "@/lib/ai/models"
import { getChatModel, isAiConfigured, isAssistantEnabled } from "@/lib/ai/model"
import { buildAdminAssistantSystemPrompt } from "./prompt"
import { checkAssistantRateLimit } from "./rate-limit"
import { buildAdminAssistantTools } from "./tools"

export const MAX_HISTORY = 20
export const MAX_STEPS = 6
export const MAX_OUTPUT_TOKENS = 1000
/** Tamanho máximo do corpo (caracteres): limita o custo por requisição. */
export const MAX_BODY_CHARS = 100_000
const ASSISTANT_ERROR = "Não foi possível gerar a resposta agora."

const bodySchema = z.object({
    messages: z
        .array(
            z
                .object({
                    id: z.string(),
                    role: z.enum(["user", "assistant"]),
                    parts: z.array(z.unknown()),
                })
                .passthrough()
        )
        .min(1),
    model: z.enum(ASSISTANT_MODEL_IDS).optional(),
})

/** Texto puro: o `useChat` mostra o corpo da resposta como mensagem de erro. */
function fail(status: number, message: string) {
    return new Response(message, {
        status,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
    })
}

/** Data de hoje no fuso da empresa, AAAA-MM-DD. */
export function hojeEmSaoPaulo(agora: Date = new Date()): string {
    return new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Sao_Paulo",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(agora)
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

    const tools = buildAdminAssistantTools()
    const messages = parsed.data.messages as unknown as UIMessage[]

    let modelMessages
    try {
        modelMessages = await convertToModelMessages(messages.slice(-MAX_HISTORY), {
            tools,
            ignoreIncompleteToolCalls: true,
        })
    } catch (error) {
        console.warn("[assistente] mensagens inválidas:", error instanceof Error ? error.message : error)
        return fail(400, "Requisição inválida.")
    }

    const result = streamText({
        model: getChatModel(parsed.data.model),
        system: buildAdminAssistantSystemPrompt({
            userName: user.name ?? null,
            locale: user.language,
            today: hojeEmSaoPaulo(),
        }),
        messages: modelMessages,
        tools,
        stopWhen: isStepCount(MAX_STEPS),
        maxRetries: 1,
        maxOutputTokens: MAX_OUTPUT_TOKENS,
    })

    return result.toUIMessageStreamResponse({
        onError: (error) => {
            console.error("[assistente] falha na resposta:", error instanceof Error ? error.message : error)
            return ASSISTANT_ERROR
        },
    })
}
