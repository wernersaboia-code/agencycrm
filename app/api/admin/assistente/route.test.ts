import { beforeEach, describe, expect, it, vi } from "vitest"

const authMock = vi.hoisted(() => vi.fn())
const rateLimitMock = vi.hoisted(() => vi.fn())
const streamTextMock = vi.hoisted(() => vi.fn())
const getChatModelMock = vi.hoisted(() => vi.fn(() => ({ modelo: "fake" })))

vi.mock("@/lib/auth", () => ({ getAuthenticatedActiveDbUser: authMock }))
vi.mock("@/lib/prisma", () => ({ prisma: {} }))
vi.mock("@/lib/ai/assistant/rate-limit", () => ({ checkAssistantRateLimit: rateLimitMock }))
vi.mock("@/lib/ai/model", async (original) => ({
    ...(await original<typeof import("@/lib/ai/model")>()),
    getChatModel: getChatModelMock,
}))
vi.mock("ai", async (original) => ({
    ...(await original<typeof import("ai")>()),
    streamText: streamTextMock,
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

const CORPO_OK = { messages: [mensagem("m1", "Quanto vendemos?")] }

beforeEach(() => {
    vi.clearAllMocks()
    vi.unstubAllEnvs()
    vi.stubEnv("ASSISTANT_ENABLED", "true")
    vi.stubEnv("OPENROUTER_API_KEY", "chave-de-teste")
    authMock.mockResolvedValue(ADMIN)
    rateLimitMock.mockResolvedValue("allowed")
    streamTextMock.mockReturnValue({
        toUIMessageStreamResponse: () => new Response("stream", { status: 200 }),
    })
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

    it("responde 400 com corpo inválido ou modelo fora da lista", async () => {
        expect((await POST(pedido("não é json"))).status).toBe(400)
        expect((await POST(pedido({ messages: [] }))).status).toBe(400)
        expect((await POST(pedido({ ...CORPO_OK, model: "openai/gpt-qualquer" }))).status).toBe(400)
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

    it("transmite a resposta com prompt no idioma da conta, ferramentas de leitura e histórico cortado", async () => {
        const muitas = Array.from({ length: MAX_HISTORY + 5 }, (_, i) => mensagem(`m${i}`, `pergunta ${i}`))

        const response = await POST(pedido({ messages: muitas, model: "anthropic/claude-sonnet-5.5" }))

        expect(response.status).toBe(200)
        expect(rateLimitMock).toHaveBeenCalledWith("u1")
        expect(getChatModelMock).toHaveBeenCalledWith("anthropic/claude-sonnet-5.5")
        const opcoes = streamTextMock.mock.calls[0][0]
        expect(opcoes.system).toContain("Responda sempre em Deutsch")
        expect(opcoes.system).toContain("Você está ajudando Werner.")
        expect(Object.keys(opcoes.tools).sort()).toEqual([
            "getCatalogOverview",
            "getSalesSummary",
            "listRecentPurchases",
            "searchStudies",
        ])
        expect(opcoes.messages).toHaveLength(MAX_HISTORY)
        expect(opcoes.maxOutputTokens).toBe(1000)
    })
})

describe("hojeEmSaoPaulo", () => {
    it("usa o fuso de São Paulo, não o UTC", () => {
        expect(hojeEmSaoPaulo(new Date("2026-12-03T01:30:00Z"))).toBe("2026-12-02")
    })
})
