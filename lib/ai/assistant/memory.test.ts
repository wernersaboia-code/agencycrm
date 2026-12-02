import { beforeEach, describe, expect, it, vi } from "vitest"

const prismaMock = vi.hoisted(() => ({
    assistantMemory: {
        count: vi.fn(),
        create: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
    },
    $queryRaw: vi.fn(),
}))

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }))

import {
    MAX_ACTIVE_COMPANY_MEMORIES,
    MAX_OPEN_REMINDERS,
    MemoryError,
    PROMPT_MEMORY_LIMIT,
    approveMemory,
    archiveMemory,
    completeReminder,
    createMemory,
    loadPromptMemories,
    reminderDateToDue,
    searchTerms,
    updateMemory,
    visibleTo,
} from "./memory"

beforeEach(() => {
    vi.clearAllMocks()
    prismaMock.assistantMemory.count.mockResolvedValue(0)
    prismaMock.assistantMemory.create.mockImplementation(async ({ data }) => ({ id: "m1", ...data }))
    prismaMock.assistantMemory.update.mockImplementation(async ({ data }) => ({ id: "m1", ...data }))
})

describe("datas de lembrete", () => {
    it("grava ao meio-dia de São Paulo e recusa data inexistente", () => {
        expect(reminderDateToDue("2026-12-05")?.toISOString()).toBe("2026-12-05T15:00:00.000Z")
        expect(reminderDateToDue("2026-02-30")).toBeNull()
        expect(reminderDateToDue("amanhã")).toBeNull()
    })
})

describe("createMemory", () => {
    it("lembrete é pessoal, com data", async () => {
        await createMemory({ kind: "reminder", content: "  Ligar   para o contador ", userId: "u1", source: "user", dueDate: "2026-12-05" })
        const { data } = prismaMock.assistantMemory.create.mock.calls[0][0]
        expect(data).toMatchObject({
            kind: "reminder",
            content: "Ligar para o contador",
            ownerId: "u1",
            status: "active",
            approvedById: "u1",
            dueAt: new Date("2026-12-05T15:00:00.000Z"),
        })
    })

    it("fato é da empresa (sem dono)", async () => {
        await createMemory({ kind: "fact", content: "Preço padrão é 290 EUR", userId: "u1", source: "user" })
        expect(prismaMock.assistantMemory.create.mock.calls[0][0].data.ownerId).toBeNull()
    })

    it("recusa lembrete sem data, texto longo demais e limites cheios", async () => {
        await expect(createMemory({ kind: "reminder", content: "x", userId: "u1", source: "user" })).rejects.toThrow(MemoryError)
        await expect(createMemory({ kind: "fact", content: "x".repeat(501), userId: "u1", source: "user" })).rejects.toThrow(
            MemoryError
        )

        prismaMock.assistantMemory.count.mockResolvedValue(MAX_OPEN_REMINDERS)
        await expect(
            createMemory({ kind: "reminder", content: "x", userId: "u1", source: "user", dueDate: "2026-12-05" })
        ).rejects.toThrow("Limite de lembretes")

        prismaMock.assistantMemory.count.mockResolvedValue(MAX_ACTIVE_COMPANY_MEMORIES)
        await expect(createMemory({ kind: "fact", content: "x", userId: "u1", source: "user" })).rejects.toThrow(
            "Limite de memórias"
        )
        expect(prismaMock.assistantMemory.create).not.toHaveBeenCalled()
    })

    it("proposta do assistente não conta como aprovada", async () => {
        await createMemory({ kind: "fact", content: "x", userId: "u1", source: "assistant", status: "proposed" })
        expect(prismaMock.assistantMemory.create.mock.calls[0][0].data.approvedById).toBeNull()
    })
})

describe("mudanças de estado", () => {
    it("só mexe no que o admin enxerga: a empresa e os próprios lembretes", async () => {
        prismaMock.assistantMemory.findFirst.mockResolvedValue(null)
        await expect(archiveMemory("u1", "m9")).rejects.toThrow("não encontrada")
        expect(prismaMock.assistantMemory.findFirst).toHaveBeenCalledWith({ where: { id: "m9", ...visibleTo("u1") } })
        expect(visibleTo("u1")).toEqual({ OR: [{ ownerId: null }, { ownerId: "u1" }] })
    })

    it("concluir vale só para lembrete", async () => {
        prismaMock.assistantMemory.findFirst.mockResolvedValue({ id: "m1", kind: "fact" })
        await expect(completeReminder("u1", "m1")).rejects.toThrow(MemoryError)

        prismaMock.assistantMemory.findFirst.mockResolvedValue({ id: "m1", kind: "reminder" })
        const agora = new Date("2026-12-02T12:00:00Z")
        await completeReminder("u1", "m1", agora)
        expect(prismaMock.assistantMemory.update).toHaveBeenCalledWith({
            where: { id: "m1" },
            data: { status: "done", completedAt: agora },
        })
    })

    it("aprovar solta a proposta da conversa, para não sumir se ela for apagada", async () => {
        prismaMock.assistantMemory.findFirst.mockResolvedValue({ id: "m1", status: "proposed" })
        await approveMemory("u2", "m1")
        expect(prismaMock.assistantMemory.update).toHaveBeenCalledWith({
            where: { id: "m1" },
            data: { status: "active", approvedById: "u2", sourceThreadId: null },
        })
    })

    it("editar lembrete troca a data e valida", async () => {
        prismaMock.assistantMemory.findFirst.mockResolvedValue({ id: "m1", kind: "reminder", dueAt: null })
        await updateMemory("u1", "m1", { content: "Novo texto", dueDate: "2026-12-10" })
        expect(prismaMock.assistantMemory.update.mock.calls[0][0].data).toEqual({
            content: "Novo texto",
            dueAt: new Date("2026-12-10T15:00:00.000Z"),
        })
        await expect(updateMemory("u1", "m1", { content: "x", dueDate: null })).rejects.toThrow(MemoryError)
    })
})

describe("searchTerms", () => {
    it("tira operadores e palavras curtas, sem repetir", () => {
        expect(searchTerms("Preço da Áustria & (Áustria) | !de")).toEqual(["preço", "áustria"])
    })
})

describe("loadPromptMemories", () => {
    it("junta lembretes vencidos do admin, memórias que casam com o texto e as mais recentes", async () => {
        prismaMock.$queryRaw.mockResolvedValue([{ id: "f2" }, { id: "f1" }])
        prismaMock.assistantMemory.findMany
            .mockResolvedValueOnce([{ id: "r1", kind: "reminder", content: "Ligar", dueAt: new Date("2026-12-01T15:00:00Z") }])
            .mockResolvedValueOnce([
                { id: "f1", kind: "fact", content: "Um", dueAt: null },
                { id: "f2", kind: "fact", content: "Dois", dueAt: null },
            ])
            .mockResolvedValueOnce([{ id: "d1", kind: "done", content: "Três", dueAt: null }])

        const resultado = await loadPromptMemories({ userId: "u1", text: "preço da Áustria", today: "2026-12-02" })

        const lembretes = prismaMock.assistantMemory.findMany.mock.calls[0][0]
        expect(lembretes.where).toEqual({
            ownerId: "u1",
            kind: "reminder",
            status: "active",
            dueAt: { lte: new Date("2026-12-02T15:00:00.000Z") },
        })
        const recentes = prismaMock.assistantMemory.findMany.mock.calls[2][0]
        expect(recentes.where).toMatchObject({ ownerId: null, status: "active", id: { notIn: ["f2", "f1"] } })
        expect(recentes.take).toBe(PROMPT_MEMORY_LIMIT - 2)
        expect(resultado).toEqual({
            dueReminders: [{ id: "r1", kind: "reminder", content: "Ligar", dueDate: "2026-12-01" }],
            memories: [
                { id: "f2", kind: "fact", content: "Dois", dueDate: null },
                { id: "f1", kind: "fact", content: "Um", dueDate: null },
                { id: "d1", kind: "done", content: "Três", dueDate: null },
            ],
        })
    })

    it("sem termos de busca, não consulta o texto e usa só a recência", async () => {
        prismaMock.assistantMemory.findMany.mockResolvedValue([])
        await loadPromptMemories({ userId: "u1", text: "oi", today: "2026-12-02" })
        expect(prismaMock.$queryRaw).not.toHaveBeenCalled()
    })
})
