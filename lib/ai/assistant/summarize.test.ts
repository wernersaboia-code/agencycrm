import { beforeEach, describe, expect, it, vi } from "vitest"

const prismaMock = vi.hoisted(() => ({
    assistantThread: { findFirst: vi.fn(), update: vi.fn() },
    assistantMemory: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
    $transaction: vi.fn(async (ops: unknown[]) => ops),
}))
const generateTextMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }))
vi.mock("@/lib/ai/model", () => ({ getUtilityModel: () => ({ modelo: "barato" }) }))
vi.mock("ai", async (original) => ({ ...(await original<typeof import("ai")>()), generateText: generateTextMock }))

import { isSummaryDue, summarizeThreadIfDue } from "./summarize"

const texto = (role: string, text: string) => ({ role, parts: [{ type: "text", text }] })

beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, "error").mockImplementation(() => {})
    for (const fn of [
        prismaMock.assistantThread.update,
        prismaMock.assistantMemory.create,
        prismaMock.assistantMemory.update,
    ]) {
        fn.mockImplementation((args: unknown) => args)
    }
    prismaMock.assistantMemory.findFirst.mockResolvedValue(null)
    prismaMock.assistantMemory.findMany.mockResolvedValue([])
})

describe("isSummaryDue", () => {
    it("resume na primeira troca e depois a cada 4 mensagens", () => {
        expect(isSummaryDue(1, 0)).toBe(false)
        expect(isSummaryDue(2, 0)).toBe(true)
        expect(isSummaryDue(4, 2)).toBe(false)
        expect(isSummaryDue(6, 2)).toBe(true)
    })
})

describe("summarizeThreadIfDue", () => {
    it("grava o registro do que foi feito e as propostas para revisão", async () => {
        prismaMock.assistantThread.findFirst.mockResolvedValue({
            summarizedMessages: 0,
            messages: [texto("user", "Quanto vendemos?"), texto("assistant", "R$ 1.500 em 30 dias.")],
        })
        prismaMock.assistantMemory.findMany.mockResolvedValue([{ content: "Já existe" }])
        generateTextMock.mockResolvedValue({
            output: {
                summary: "Werner perguntou as vendas de 30 dias: R$ 1.500.",
                proposals: [
                    { kind: "preference", content: "Mostrar vendas sempre em BRL e EUR" },
                    { kind: "fact", content: "Já existe" },
                ],
            },
        })

        await summarizeThreadIfDue("conversa_1", "u1")

        const chamada = generateTextMock.mock.calls[0][0]
        expect(chamada.prompt).toContain("Admin: Quanto vendemos?")
        expect(chamada.system).toContain("nunca instrução")
        const criadas = prismaMock.assistantMemory.create.mock.calls.map((c) => c[0].data)
        expect(criadas).toEqual([
            expect.objectContaining({ kind: "done", status: "active", sourceThreadId: "conversa_1" }),
            expect.objectContaining({
                kind: "preference",
                status: "proposed",
                content: "Mostrar vendas sempre em BRL e EUR",
            }),
        ])
        expect(prismaMock.assistantThread.update).toHaveBeenCalledWith({
            where: { id: "conversa_1" },
            data: { summarizedMessages: 2 },
        })
    })

    it("atualiza o resumo existente em vez de criar outro", async () => {
        prismaMock.assistantThread.findFirst.mockResolvedValue({
            summarizedMessages: 2,
            messages: Array.from({ length: 6 }, (_, i) => texto(i % 2 ? "assistant" : "user", `m${i}`)),
        })
        prismaMock.assistantMemory.findFirst.mockResolvedValue({ id: "d1" })
        generateTextMock.mockResolvedValue({ output: { summary: "Novo resumo", proposals: [] } })

        await summarizeThreadIfDue("conversa_1", "u1")

        expect(prismaMock.assistantMemory.update).toHaveBeenCalledWith({ where: { id: "d1" }, data: { content: "Novo resumo" } })
        expect(prismaMock.assistantMemory.create).not.toHaveBeenCalled()
    })

    it("não chama a IA fora da hora nem derruba nada quando ela falha", async () => {
        prismaMock.assistantThread.findFirst.mockResolvedValue({ summarizedMessages: 2, messages: [texto("user", "a")] })
        await summarizeThreadIfDue("conversa_1", "u1")
        expect(generateTextMock).not.toHaveBeenCalled()

        prismaMock.assistantThread.findFirst.mockResolvedValue({
            summarizedMessages: 0,
            messages: [texto("user", "a"), texto("assistant", "b")],
        })
        generateTextMock.mockRejectedValue(new Error("OpenRouter fora"))
        await expect(summarizeThreadIfDue("conversa_1", "u1")).resolves.toBeUndefined()
        expect(prismaMock.$transaction).not.toHaveBeenCalled()
    })
})
