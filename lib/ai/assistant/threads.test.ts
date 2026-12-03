import { beforeEach, describe, expect, it, vi } from "vitest"

const prismaMock = vi.hoisted(() => ({
    assistantThread: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), deleteMany: vi.fn() },
    assistantMessage: { findMany: vi.fn(), deleteMany: vi.fn(), create: vi.fn(), upsert: vi.fn() },
    $transaction: vi.fn(async (ops: unknown[]) => ops),
}))

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }))

import { INTERRUPTED_PART, THREAD_ID_RE, deleteThread, finalizeAssistantReply, prepareThread, threadTitle } from "./threads"

const mensagem = (id: string, texto: string, role: "user" | "assistant" = "user") => ({
    id,
    role,
    parts: [{ type: "text" as const, text: texto }],
})

beforeEach(() => {
    vi.clearAllMocks()
    for (const fn of [
        prismaMock.assistantThread.create,
        prismaMock.assistantThread.update,
        prismaMock.assistantMessage.deleteMany,
        prismaMock.assistantMessage.create,
    ]) {
        fn.mockImplementation((args: unknown) => args)
    }
})

describe("threadTitle", () => {
    it("usa o começo da primeira pergunta", () => {
        expect(threadTitle(mensagem("m1", "  Quanto   vendemos? "))).toBe("Quanto vendemos?")
        expect(threadTitle(mensagem("m1", "x".repeat(200)))).toHaveLength(80)
        expect(threadTitle({ parts: [] })).toBe("Conversa")
    })

    it("aceita só ids opacos", () => {
        expect(THREAD_ID_RE.test("aB3_x-9kLmNoPq12")).toBe(true)
        expect(THREAD_ID_RE.test("../etc/passwd")).toBe(false)
        expect(THREAD_ID_RE.test("curto")).toBe(false)
    })
})

describe("prepareThread", () => {
    it("cria a conversa na primeira mensagem", async () => {
        prismaMock.assistantThread.findUnique.mockResolvedValue(null)

        const resultado = await prepareThread({ threadId: "conversa_1", userId: "u1", message: mensagem("m1", "Oi") })

        expect(resultado).toEqual({ history: [] })
        expect(prismaMock.assistantThread.create).toHaveBeenCalledWith({
            data: { id: "conversa_1", userId: "u1", title: "Oi" },
        })
        expect(prismaMock.assistantMessage.create).toHaveBeenCalledWith({
            data: { threadId: "conversa_1", uiId: "m1", role: "user", parts: [{ type: "text", text: "Oi" }] },
        })
    })

    it("recusa a conversa de outro admin sem gravar nada", async () => {
        prismaMock.assistantThread.findUnique.mockResolvedValue({ id: "conversa_1", userId: "u2" })
        expect(await prepareThread({ threadId: "conversa_1", userId: "u1", message: mensagem("m1", "Oi") })).toBeNull()
        expect(prismaMock.$transaction).not.toHaveBeenCalled()
    })

    it("acrescenta ao histórico salvo", async () => {
        prismaMock.assistantThread.findUnique.mockResolvedValue({ id: "conversa_1", userId: "u1" })
        prismaMock.assistantMessage.findMany.mockResolvedValue([
            { uiId: "m1", role: "user", parts: [{ type: "text", text: "Oi" }], createdAt: new Date(1) },
            { uiId: "a1", role: "assistant", parts: [{ type: "text", text: "Olá" }], createdAt: new Date(2) },
        ])

        const resultado = await prepareThread({ threadId: "conversa_1", userId: "u1", message: mensagem("m2", "E aí?") })

        expect(resultado?.history.map((m) => m.id)).toEqual(["m1", "a1"])
        expect(prismaMock.assistantMessage.deleteMany).not.toHaveBeenCalled()
    })

    it("ao gerar de novo, troca a mensagem repetida e apaga o que veio depois", async () => {
        prismaMock.assistantThread.findUnique.mockResolvedValue({ id: "conversa_1", userId: "u1" })
        prismaMock.assistantMessage.findMany.mockResolvedValue([
            { uiId: "m1", role: "user", parts: [], createdAt: new Date(1) },
            { uiId: "a1", role: "assistant", parts: [], createdAt: new Date(2) },
            { uiId: "m2", role: "user", parts: [], createdAt: new Date(3) },
            { uiId: "a2", role: "assistant", parts: [], createdAt: new Date(4) },
        ])

        const resultado = await prepareThread({ threadId: "conversa_1", userId: "u1", message: mensagem("m2", "E aí?") })

        expect(resultado?.history.map((m) => m.id)).toEqual(["m1", "a1"])
        expect(prismaMock.assistantMessage.deleteMany).toHaveBeenCalledWith({
            where: { threadId: "conversa_1", createdAt: { gte: new Date(3) } },
        })
    })
})

describe("deleteThread", () => {
    it("só apaga a conversa do próprio admin", async () => {
        prismaMock.assistantThread.deleteMany.mockResolvedValue({ count: 0 })
        expect(await deleteThread("u1", "conversa_1")).toBe(false)
        expect(prismaMock.assistantThread.deleteMany).toHaveBeenCalledWith({ where: { id: "conversa_1", userId: "u1" } })
    })
})

describe("finalizeAssistantReply", () => {
    const base = (parts: unknown[]) => ({ id: "msg-1", role: "assistant" as const, parts }) as never
    const texto = { type: "text", text: "Aqui vai o rascunho" }
    const ferramentaCortada = { type: "tool-draftBlogPost", toolCallId: "c1", state: "input-streaming", input: {} }
    const ferramentaPronta = {
        type: "tool-draftBlogPost",
        toolCallId: "c2",
        state: "output-available",
        input: {},
        output: { status: "pending" },
    }

    it("resposta completa passa igual", () => {
        const reply = finalizeAssistantReply(base([texto, ferramentaPronta]), {
            finishReason: "stop",
            outcome: { status: "completed" },
        })
        expect(reply.parts).toEqual([texto, ferramentaPronta])
    })

    it("abortada: tira a ferramenta parada em input-streaming e marca como interrompida", () => {
        const reply = finalizeAssistantReply(base([texto, ferramentaCortada]), { outcome: { status: "aborted" } })
        expect(reply.parts).toEqual([texto, { type: INTERRUPTED_PART, data: { reason: "aborted" } }])
    })

    it("cortada por tamanho: motivo length", () => {
        const reply = finalizeAssistantReply(base([texto, ferramentaCortada]), {
            finishReason: "length",
            outcome: { status: "completed" },
        })
        expect(reply.parts.at(-1)).toEqual({ type: INTERRUPTED_PART, data: { reason: "length" } })
        expect(reply.parts.some((part) => (part as { state?: string }).state === "input-streaming")).toBe(false)
    })

    it("falha do modelo: motivo failed", () => {
        const reply = finalizeAssistantReply(base([texto]), { outcome: { status: "failed" } })
        expect(reply.parts.at(-1)).toEqual({ type: INTERRUPTED_PART, data: { reason: "failed" } })
    })
})
