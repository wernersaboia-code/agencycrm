import { beforeEach, describe, expect, it, vi } from "vitest"

const prismaMock = vi.hoisted(() => ({ assistantMemory: { findMany: vi.fn() } }))
const memoryMock = vi.hoisted(() => ({
    createMemory: vi.fn(),
    completeReminder: vi.fn(),
    archiveMemory: vi.fn(),
}))

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }))
vi.mock("./memory", async (original) => ({ ...(await original<typeof import("./memory")>()), ...memoryMock }))

import { MemoryError } from "./memory"
import { buildMemoryTools } from "./memory-tools"

const tools = buildMemoryTools({ userId: "u1" })
const opcoes = { toolCallId: "t1", messages: [] } as never

beforeEach(() => {
    vi.clearAllMocks()
    for (const fn of Object.values(memoryMock)) fn.mockReset()
    vi.spyOn(console, "error").mockImplementation(() => {})
})

describe("ferramentas de memória", () => {
    it("remember grava como pedido do admin, sem prender à conversa", async () => {
        memoryMock.createMemory.mockResolvedValue({ id: "m1" })
        const resultado = await tools.remember.execute!(
            { kind: "reminder", content: "Ligar para o contador", dueDate: "2026-12-05" },
            opcoes
        )
        expect(resultado).toEqual({ guardada: true, id: "m1" })
        expect(memoryMock.createMemory).toHaveBeenCalledWith({
            kind: "reminder",
            content: "Ligar para o contador",
            dueDate: "2026-12-05",
            userId: "u1",
            source: "user",
        })
    })

    it("devolve a mensagem do erro de regra e um erro genérico para o resto", async () => {
        memoryMock.createMemory.mockRejectedValue(new MemoryError("Lembrete precisa de uma data válida (AAAA-MM-DD)."))
        expect(await tools.remember.execute!({ kind: "reminder", content: "x" }, opcoes)).toEqual({
            erro: "Lembrete precisa de uma data válida (AAAA-MM-DD).",
        })
        memoryMock.archiveMemory.mockRejectedValue(new Error("banco fora"))
        expect(await tools.forget.execute!({ id: "m1" }, opcoes)).toEqual({ erro: "Não foi possível acessar a memória agora." })
    })

    it("searchMemories busca só no que o admin enxerga e esconde propostas", async () => {
        prismaMock.assistantMemory.findMany.mockResolvedValue([
            {
                id: "m1",
                kind: "fact",
                content: "Preço padrão é 290 EUR",
                status: "active",
                dueAt: null,
                updatedAt: new Date("2026-12-01T10:00:00Z"),
            },
        ])

        const resultado = await tools.searchMemories.execute!(
            { query: "preço Áustria", includeDone: false, limit: 10 },
            opcoes
        )

        const { where } = prismaMock.assistantMemory.findMany.mock.calls[0][0]
        expect(where.AND).toEqual([
            { OR: [{ ownerId: null }, { ownerId: "u1" }] },
            { status: "active" },
            {
                OR: [
                    { content: { contains: "preço", mode: "insensitive" } },
                    { content: { contains: "áustria", mode: "insensitive" } },
                ],
            },
        ])
        expect(resultado).toEqual({
            memorias: [
                {
                    id: "m1",
                    tipo: "fact",
                    conteudo: "Preço padrão é 290 EUR",
                    status: "active",
                    data: null,
                    atualizadaEm: "2026-12-01",
                },
            ],
        })
    })

    it("completeReminder e forget agem em nome do admin", async () => {
        expect(await tools.completeReminder.execute!({ id: "r1" }, opcoes)).toEqual({ concluido: true })
        expect(memoryMock.completeReminder).toHaveBeenCalledWith("u1", "r1")
        expect(await tools.forget.execute!({ id: "f1" }, opcoes)).toEqual({ esquecida: true })
        expect(memoryMock.archiveMemory).toHaveBeenCalledWith("u1", "f1")
    })
})
