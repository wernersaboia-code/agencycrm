import { beforeEach, describe, expect, it, vi } from "vitest"

const authMock = vi.hoisted(() => vi.fn())
const rateLimitMock = vi.hoisted(() => vi.fn())
const streamTextMock = vi.hoisted(() => vi.fn())
/** Stream de UI falso: três pedaços, e marca quando alguém leu até o fim. */
const uiStreamState = vi.hoisted(() => ({ lidoAteOFim: false, paraONavegador: null as ReadableStream | null }))
const toUIMessageStreamMock = vi.hoisted(() =>
    vi.fn<(options: unknown) => ReadableStream>(() => {
        uiStreamState.lidoAteOFim = false
        let enviados = 0
        return new ReadableStream({
            pull(controller) {
                if (enviados === 3) {
                    uiStreamState.lidoAteOFim = true
                    controller.close()
                    return
                }
                controller.enqueue(`pedaço ${enviados++}`)
            },
        })
    })
)
const getChatModelMock = vi.hoisted(() => vi.fn(() => ({ modelo: "fake" })))
const prepareThreadMock = vi.hoisted(() => vi.fn())
const saveAssistantMessageMock = vi.hoisted(() => vi.fn())
const loadPromptMemoriesMock = vi.hoisted(() => vi.fn())
const summarizeMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/auth", () => ({ getAuthenticatedActiveDbUser: authMock }))
vi.mock("@/lib/prisma", () => ({ prisma: {} }))
vi.mock("@/lib/ai/assistant/rate-limit", () => ({ checkAssistantRateLimit: rateLimitMock }))
vi.mock("@/lib/ai/assistant/threads", async (original) => ({
    ...(await original<typeof import("@/lib/ai/assistant/threads")>()),
    prepareThread: prepareThreadMock,
    saveAssistantMessage: saveAssistantMessageMock,
}))
vi.mock("@/lib/ai/assistant/memory", async (original) => ({
    ...(await original<typeof import("@/lib/ai/assistant/memory")>()),
    loadPromptMemories: loadPromptMemoriesMock,
}))
vi.mock("@/lib/ai/assistant/summarize", () => ({ summarizeThreadIfDue: summarizeMock }))
vi.mock("@/lib/ai/assistant/traffic-tools", () => ({ buildTrafficTools: () => ({}) }))
vi.mock("@/lib/ai/assistant/admin-read-tools", () => ({ buildAdminReadTools: () => ({}) }))
vi.mock("@/lib/ai/assistant/action-tools", () => ({ buildActionTools: () => ({}) }))
vi.mock("@/lib/ai/model", async (original) => ({
    ...(await original<typeof import("@/lib/ai/model")>()),
    getChatModel: getChatModelMock,
}))
vi.mock("ai", async (original) => ({
    ...(await original<typeof import("ai")>()),
    streamText: streamTextMock,
    toUIMessageStream: toUIMessageStreamMock,
    createUIMessageStreamResponse: ({ stream }: { stream: ReadableStream }) => {
        uiStreamState.paraONavegador = stream
        return new Response("stream", { status: 200 })
    },
}))

import { POST } from "./route"
import { MAX_BODY_CHARS, MAX_HISTORY, hojeEmSaoPaulo } from "@/lib/ai/assistant/handler"

const ADMIN = { id: "u1", email: "w@exemplo.com", name: "Werner", role: "ADMIN", status: "ACTIVE", language: "de" }

function mensagem(id: string, texto: string) {
    return { id, role: "user", parts: [{ type: "text", text: texto }] }
}

function pedido(corpo: unknown) {
    return new Request("https://easyprospect.example/api/admin/assistente", {
        method: "POST",
        body: typeof corpo === "string" ? corpo : JSON.stringify(corpo),
    })
}

const THREAD = "conversa_0001"
const CORPO_OK = { id: THREAD, message: mensagem("m1", "Quanto vendemos?") }
const consumeStream = vi.fn()

beforeEach(() => {
    vi.clearAllMocks()
    vi.unstubAllEnvs()
    vi.stubEnv("ASSISTANT_ENABLED", "true")
    vi.stubEnv("OPENROUTER_API_KEY", "chave-de-teste")
    authMock.mockResolvedValue(ADMIN)
    rateLimitMock.mockResolvedValue("allowed")
    streamTextMock.mockReturnValue({ stream: "base-stream", consumeStream })
    prepareThreadMock.mockResolvedValue({ history: [] })
    loadPromptMemoriesMock.mockResolvedValue({ dueReminders: [], memories: [] })
    saveAssistantMessageMock.mockResolvedValue(undefined)
})

describe("POST /api/admin/assistente", () => {
    it("responde 404 com o assistente desligado, antes de olhar a sessão", async () => {
        vi.stubEnv("ASSISTANT_ENABLED", "")
        const response = await POST(pedido(CORPO_OK))
        expect(response.status).toBe(404)
        expect(authMock).not.toHaveBeenCalled()
    })

    it("responde 401 sem sessão", async () => {
        authMock.mockResolvedValue(null)
        expect((await POST(pedido(CORPO_OK))).status).toBe(401)
    })

    it("responde 403 para quem não é admin", async () => {
        authMock.mockResolvedValue({ ...ADMIN, role: "USER" })
        const response = await POST(pedido(CORPO_OK))
        expect(response.status).toBe(403)
        expect(streamTextMock).not.toHaveBeenCalled()
    })

    it("responde 413 com corpo grande demais", async () => {
        expect((await POST(pedido("x".repeat(MAX_BODY_CHARS + 1)))).status).toBe(413)
    })

    it("responde 400 com corpo inválido, id de conversa estranho ou modelo fora da lista", async () => {
        expect((await POST(pedido("não é json"))).status).toBe(400)
        expect((await POST(pedido({ messages: [mensagem("m1", "oi")] }))).status).toBe(400)
        expect((await POST(pedido({ ...CORPO_OK, id: "../../etc" }))).status).toBe(400)
        expect((await POST(pedido({ ...CORPO_OK, message: { ...CORPO_OK.message, role: "assistant" } }))).status).toBe(400)
        expect((await POST(pedido({ ...CORPO_OK, model: "openai/gpt-qualquer" }))).status).toBe(400)
        expect(prepareThreadMock).not.toHaveBeenCalled()
    })

    it("responde 404 quando a conversa é de outro admin", async () => {
        prepareThreadMock.mockResolvedValue(null)
        expect((await POST(pedido(CORPO_OK))).status).toBe(404)
        expect(streamTextMock).not.toHaveBeenCalled()
    })

    it("responde 503 sem a chave do OpenRouter", async () => {
        vi.stubEnv("OPENROUTER_API_KEY", "")
        expect((await POST(pedido(CORPO_OK))).status).toBe(503)
        expect(rateLimitMock).not.toHaveBeenCalled()
    })

    it("responde 429 no limite e 503 se o limite falhar", async () => {
        rateLimitMock.mockResolvedValue("limited")
        expect((await POST(pedido(CORPO_OK))).status).toBe(429)
        rateLimitMock.mockResolvedValue("unavailable")
        expect((await POST(pedido(CORPO_OK))).status).toBe(503)
        expect(streamTextMock).not.toHaveBeenCalled()
    })

    it("monta o histórico salvo, põe a memória no prompt e transmite com as ferramentas", async () => {
        const antigas = Array.from({ length: MAX_HISTORY + 5 }, (_, i) => mensagem(`h${i}`, `pergunta ${i}`))
        prepareThreadMock.mockResolvedValue({ history: antigas })
        loadPromptMemoriesMock.mockResolvedValue({
            dueReminders: [{ id: "r1", kind: "reminder", content: "Ligar para o contador", dueDate: "2026-12-02" }],
            memories: [{ id: "f1", kind: "fact", content: "Preço padrão da Áustria é 290 EUR", dueDate: null }],
        })

        const response = await POST(pedido({ ...CORPO_OK, model: "anthropic/claude-sonnet-5.5" }))

        expect(response.status).toBe(200)
        expect(rateLimitMock).toHaveBeenCalledWith("u1")
        expect(prepareThreadMock).toHaveBeenCalledWith({
            threadId: THREAD,
            userId: "u1",
            message: expect.objectContaining({ id: "m1" }),
        })
        expect(loadPromptMemoriesMock).toHaveBeenCalledWith(
            expect.objectContaining({ userId: "u1", text: "Quanto vendemos?" })
        )
        expect(getChatModelMock).toHaveBeenCalledWith("anthropic/claude-sonnet-5.5")
        const opcoes = streamTextMock.mock.calls[0][0]
        expect(opcoes.system).toContain("Responda sempre em Deutsch")
        expect(opcoes.system).toContain("Você está ajudando Werner.")
        expect(opcoes.system).toContain("[r1] lembrete (2026-12-02): Ligar para o contador")
        expect(opcoes.system).toContain("[f1] fato: Preço padrão da Áustria é 290 EUR")
        expect(Object.keys(opcoes.tools).sort()).toEqual([
            "completeReminder",
            "forget",
            "getCatalogOverview",
            "getSalesSummary",
            "listRecentPurchases",
            "remember",
            "searchMemories",
            "searchStudies",
        ])
        expect(opcoes.messages).toHaveLength(MAX_HISTORY)
        expect(opcoes.maxOutputTokens).toBe(4000)
        expect(consumeStream).toHaveBeenCalled()
        const stream = toUIMessageStreamMock.mock.calls[0][0] as { originalMessages: unknown[] }
        expect(stream.originalMessages).toHaveLength(MAX_HISTORY + 6)
    })

    it("lê a resposta até o fim no servidor mesmo se o navegador cortar", async () => {
        await POST(pedido(CORPO_OK))
        await uiStreamState.paraONavegador!.cancel("navegador fechou")
        await vi.waitFor(() => expect(uiStreamState.lidoAteOFim).toBe(true))
    })

    it("salva a resposta no fim e pede o resumo; não salva se a resposta vier vazia", async () => {
        await POST(pedido(CORPO_OK))
        const { onEnd } = toUIMessageStreamMock.mock.calls[0][0] as {
            onEnd: (event: { messages: unknown[]; outcome: { status: string } }) => Promise<void>
        }
        const resposta = { id: "msg_1", role: "assistant", parts: [{ type: "text", text: "R$ 1.500" }] }
        const ok = { status: "completed" }

        await onEnd({ messages: [CORPO_OK.message, resposta], outcome: ok })
        expect(saveAssistantMessageMock).toHaveBeenCalledWith(THREAD, resposta)
        expect(summarizeMock).toHaveBeenCalledWith(THREAD, "u1")

        vi.clearAllMocks()
        await onEnd({ messages: [CORPO_OK.message, { id: "msg_2", role: "assistant", parts: [] }], outcome: ok })
        expect(saveAssistantMessageMock).not.toHaveBeenCalled()
        expect(summarizeMock).not.toHaveBeenCalled()
    })

    it("não grava ferramenta pela metade e marca a resposta cortada pelo limite", async () => {
        vi.spyOn(console, "warn").mockImplementation(() => {})
        await POST(pedido(CORPO_OK))
        const { onEnd } = toUIMessageStreamMock.mock.calls[0][0] as {
            onEnd: (event: { messages: unknown[]; finishReason?: string; outcome: { status: string } }) => Promise<void>
        }
        const cortada = {
            id: "msg_3",
            role: "assistant",
            parts: [
                { type: "text", text: "Preparei o rascunho." },
                { type: "tool-draftBlogPost", toolCallId: "c1", state: "input-streaming", input: { title: "Imp" } },
            ],
        }

        await onEnd({ messages: [CORPO_OK.message, cortada], finishReason: "length", outcome: { status: "completed" } })

        expect(saveAssistantMessageMock).toHaveBeenCalledWith(THREAD, {
            id: "msg_3",
            role: "assistant",
            parts: [
                { type: "text", text: "Preparei o rascunho." },
                { type: "data-interrupted", data: { reason: "length" } },
            ],
        })
    })

    it("segue sem memória quando a leitura dela falha", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {})
        loadPromptMemoriesMock.mockRejectedValue(new Error("banco fora"))
        expect((await POST(pedido(CORPO_OK))).status).toBe(200)
        expect(streamTextMock.mock.calls[0][0].system).not.toContain("<memoria>")
    })
})

describe("hojeEmSaoPaulo", () => {
    it("usa o fuso de São Paulo, não o UTC", () => {
        expect(hojeEmSaoPaulo(new Date("2026-12-03T01:30:00Z"))).toBe("2026-12-02")
    })
})
