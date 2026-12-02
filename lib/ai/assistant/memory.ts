import { prisma } from "@/lib/prisma"

/**
 * Memória do assistente do admin, no desenho da fase 2 do Orbit adaptado ao
 * Prisma. Só Werner e Heinz usam o assistente:
 * - memória da empresa (`ownerId` nulo): fatos, preferências e o registro do
 *   que foi feito, compartilhados entre os admins;
 * - lembretes: sempre com dono, pessoais, mostrados só a ele no painel e no chat.
 */

export const MEMORY_KINDS = ["fact", "preference", "done", "reminder"] as const
export type MemoryKind = (typeof MEMORY_KINDS)[number]

export const MEMORY_STATUSES = ["proposed", "active", "done", "archived"] as const
export type MemoryStatus = (typeof MEMORY_STATUSES)[number]

export type MemorySource = "user" | "assistant" | "system"

export const MAX_MEMORY_CHARS = 500
/** Teto de memórias ativas da empresa (fatos e preferências). */
export const MAX_ACTIVE_COMPANY_MEMORIES = 100
/** Teto de lembretes abertos por admin. */
export const MAX_OPEN_REMINDERS = 30
/** Quantas memórias entram no system prompt (~1.500 tokens). */
export const PROMPT_MEMORY_LIMIT = 20
const PROMPT_REMINDER_LIMIT = 10

export class MemoryError extends Error {}

/** O que um admin enxerga: a memória da empresa e os próprios lembretes. */
export function visibleTo(userId: string) {
    return { OR: [{ ownerId: null }, { ownerId: userId }] }
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/**
 * Data do lembrete (AAAA-MM-DD) gravada ao meio-dia de São Paulo, para não
 * mudar de dia com o fuso. Devolve null se a data não existir.
 */
export function reminderDateToDue(date: string): Date | null {
    if (!DATE_RE.test(date)) return null
    const due = new Date(`${date}T15:00:00.000Z`)
    if (Number.isNaN(due.getTime()) || due.toISOString().slice(0, 10) !== date) return null
    return due
}

export function dueToReminderDate(due: Date | null): string | null {
    return due ? due.toISOString().slice(0, 10) : null
}

function cleanContent(content: string): string {
    const text = content.replace(/\s+/g, " ").trim()
    if (!text) throw new MemoryError("Memória vazia.")
    if (text.length > MAX_MEMORY_CHARS) throw new MemoryError(`Memória com mais de ${MAX_MEMORY_CHARS} caracteres.`)
    return text
}

export async function createMemory(input: {
    kind: MemoryKind
    content: string
    userId: string
    source: MemorySource
    status?: MemoryStatus
    dueDate?: string | null
    threadId?: string | null
}) {
    const content = cleanContent(input.content)
    const status = input.status ?? "active"
    const isReminder = input.kind === "reminder"

    let dueAt: Date | null = null
    if (isReminder) {
        dueAt = input.dueDate ? reminderDateToDue(input.dueDate) : null
        if (!dueAt) throw new MemoryError("Lembrete precisa de uma data válida (AAAA-MM-DD).")
        const open = await prisma.assistantMemory.count({
            where: { ownerId: input.userId, kind: "reminder", status: "active" },
        })
        if (open >= MAX_OPEN_REMINDERS) throw new MemoryError("Limite de lembretes abertos atingido.")
    } else if (status === "active" && input.kind !== "done") {
        const active = await prisma.assistantMemory.count({
            where: { ownerId: null, kind: { in: ["fact", "preference"] }, status: "active" },
        })
        if (active >= MAX_ACTIVE_COMPANY_MEMORIES) throw new MemoryError("Limite de memórias da empresa atingido.")
    }

    return prisma.assistantMemory.create({
        data: {
            kind: input.kind,
            content,
            status,
            source: input.source,
            dueAt,
            ownerId: isReminder ? input.userId : null,
            createdById: input.userId,
            approvedById: status === "active" && input.source === "user" ? input.userId : null,
            sourceThreadId: input.threadId ?? null,
        },
    })
}

/** Busca uma memória que o admin pode mexer; lança se não for dele nem da empresa. */
async function findVisible(userId: string, id: string) {
    const memory = await prisma.assistantMemory.findFirst({ where: { id, ...visibleTo(userId) } })
    if (!memory) throw new MemoryError("Memória não encontrada.")
    return memory
}

export async function completeReminder(userId: string, id: string, now: Date = new Date()) {
    const memory = await findVisible(userId, id)
    if (memory.kind !== "reminder") throw new MemoryError("Só lembretes podem ser concluídos.")
    return prisma.assistantMemory.update({ where: { id }, data: { status: "done", completedAt: now } })
}

/** "Esquecer" arquiva: a memória sai do prompt mas fica na aba de revisão. */
export async function archiveMemory(userId: string, id: string) {
    await findVisible(userId, id)
    return prisma.assistantMemory.update({ where: { id }, data: { status: "archived" } })
}

export async function approveMemory(userId: string, id: string) {
    const memory = await findVisible(userId, id)
    if (memory.status !== "proposed") throw new MemoryError("Só propostas podem ser aprovadas.")
    // Aprovada, deixa de depender da conversa de origem.
    return prisma.assistantMemory.update({
        where: { id },
        data: { status: "active", approvedById: userId, sourceThreadId: null },
    })
}

export async function restoreMemory(userId: string, id: string) {
    const memory = await findVisible(userId, id)
    return prisma.assistantMemory.update({
        where: { id },
        data: { status: "active", completedAt: null, approvedById: memory.approvedById ?? userId },
    })
}

export async function updateMemory(userId: string, id: string, input: { content: string; dueDate?: string | null }) {
    const memory = await findVisible(userId, id)
    const content = cleanContent(input.content)
    let dueAt = memory.dueAt
    if (memory.kind === "reminder" && input.dueDate !== undefined) {
        dueAt = input.dueDate ? reminderDateToDue(input.dueDate) : null
        if (!dueAt) throw new MemoryError("Lembrete precisa de uma data válida (AAAA-MM-DD).")
    }
    return prisma.assistantMemory.update({ where: { id }, data: { content, dueAt } })
}

export async function deleteMemory(userId: string, id: string) {
    await findVisible(userId, id)
    await prisma.assistantMemory.delete({ where: { id } })
}

/** Termos da busca de texto: palavras de 3+ letras, sem operadores do tsquery. */
export function searchTerms(text: string, max = 8): string[] {
    const words = text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []
    return [...new Set(words)].slice(0, max)
}

/** Ids das memórias da empresa que casam com o texto, das mais relevantes. */
async function rankCompanyMemories(text: string, limit: number): Promise<string[]> {
    const terms = searchTerms(text)
    if (terms.length === 0) return []
    const query = terms.map((term) => `${term}:*`).join(" | ")
    const rows = await prisma.$queryRaw<{ id: string }[]>`
        SELECT id FROM assistant_memories
        WHERE "ownerId" IS NULL
          AND status = 'active'
          AND kind IN ('fact', 'preference', 'done')
          AND to_tsvector('simple', content) @@ to_tsquery('simple', ${query})
        ORDER BY ts_rank(to_tsvector('simple', content), to_tsquery('simple', ${query})) DESC, "updatedAt" DESC
        LIMIT ${limit}`
    return rows.map((row) => row.id)
}

export interface PromptMemory {
    id: string
    kind: MemoryKind
    content: string
    dueDate: string | null
}

function toPromptMemory(memory: { id: string; kind: string; content: string; dueAt: Date | null }): PromptMemory {
    return {
        id: memory.id,
        kind: memory.kind as MemoryKind,
        content: memory.content,
        dueDate: dueToReminderDate(memory.dueAt),
    }
}

/**
 * Contexto de memória de cada pedido: os lembretes vencidos do admin e até
 * 20 memórias da empresa, primeiro as que casam com a mensagem (busca de texto
 * do Postgres), depois as mais recentes. Sem embeddings nesta versão.
 */
export async function loadPromptMemories(input: {
    userId: string
    text: string
    today: string
}): Promise<{ dueReminders: PromptMemory[]; memories: PromptMemory[] }> {
    const endOfToday = reminderDateToDue(input.today) ?? new Date()

    const [dueReminders, rankedIds] = await Promise.all([
        prisma.assistantMemory.findMany({
            where: { ownerId: input.userId, kind: "reminder", status: "active", dueAt: { lte: endOfToday } },
            orderBy: { dueAt: "asc" },
            take: PROMPT_REMINDER_LIMIT,
        }),
        rankCompanyMemories(input.text, PROMPT_MEMORY_LIMIT),
    ])

    const ranked = rankedIds.length
        ? await prisma.assistantMemory.findMany({ where: { id: { in: rankedIds } } })
        : []
    const byRank = new Map(rankedIds.map((id, index) => [id, index]))
    ranked.sort((a, b) => (byRank.get(a.id) ?? 0) - (byRank.get(b.id) ?? 0))

    const recent =
        ranked.length < PROMPT_MEMORY_LIMIT
            ? await prisma.assistantMemory.findMany({
                  where: {
                      ownerId: null,
                      status: "active",
                      kind: { in: ["fact", "preference", "done"] },
                      id: { notIn: rankedIds },
                  },
                  orderBy: { updatedAt: "desc" },
                  take: PROMPT_MEMORY_LIMIT - ranked.length,
              })
            : []

    return {
        dueReminders: dueReminders.map(toPromptMemory),
        memories: [...ranked, ...recent].map(toPromptMemory),
    }
}

/** Lembretes do admin vencidos ou para hoje: o cartão do painel. */
export async function getDueReminders(userId: string, today: string) {
    const endOfToday = reminderDateToDue(today) ?? new Date()
    const rows = await prisma.assistantMemory.findMany({
        where: { ownerId: userId, kind: "reminder", status: "active", dueAt: { lte: endOfToday } },
        orderBy: { dueAt: "asc" },
        take: PROMPT_REMINDER_LIMIT,
    })
    return rows.map(toPromptMemory)
}

/**
 * Registro automático do que foi feito. As ações confirmadas do passo 3
 * chamam esta função depois de gravar o AuditLog.
 */
export async function recordDone(input: { userId: string; content: string; threadId?: string | null }) {
    return createMemory({
        kind: "done",
        content: input.content.slice(0, MAX_MEMORY_CHARS),
        userId: input.userId,
        source: "system",
        threadId: input.threadId ?? null,
    })
}
