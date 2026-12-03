import type { Prisma } from "@prisma/client"
import type { UIMessage } from "ai"
import { prisma } from "@/lib/prisma"

/** Id gerado pelo `useChat` no navegador: só letras, números, `_` e `-`. */
export const THREAD_ID_RE = /^[A-Za-z0-9_-]{8,64}$/
const TITLE_CHARS = 80
export const THREAD_LIST_LIMIT = 50

export function textOfMessage(message: Pick<UIMessage, "parts">): string {
    return message.parts
        .map((part) => (part.type === "text" ? part.text : ""))
        .join(" ")
        .replace(/\s+/g, " ")
        .trim()
}

export function threadTitle(message: Pick<UIMessage, "parts">): string {
    const text = textOfMessage(message)
    if (!text) return "Conversa"
    return text.length > TITLE_CHARS ? `${text.slice(0, TITLE_CHARS - 1)}…` : text
}

/** Parte de dado que marca resposta cortada; a tela mostra o aviso traduzido. */
export const INTERRUPTED_PART = "data-interrupted"
export type InterruptedReason = "length" | "aborted" | "failed"

/**
 * Limpa a resposta antes de gravar. Uma ferramenta que ficou em
 * "input-streaming" ou "input-available" nunca vai terminar (a resposta
 * acabou), e gravada assim ela some da tela e confunde o histórico. Sai, e
 * entra um marcador de interrupção quando a resposta não terminou bem.
 */
export function finalizeAssistantReply(
    message: UIMessage,
    end: { finishReason?: string; outcome?: { status: string } }
): UIMessage {
    const parts = message.parts.filter((part) => {
        if (!part.type.startsWith("tool-") && part.type !== "dynamic-tool") return true
        const state = (part as { state?: string }).state
        return state !== "input-streaming" && state !== "input-available"
    })
    const cortouFerramenta = parts.length !== message.parts.length
    const motivo: InterruptedReason | null =
        end.finishReason === "length"
            ? "length"
            : end.outcome?.status === "failed"
              ? "failed"
              : end.outcome && end.outcome.status !== "completed"
                ? "aborted"
                : cortouFerramenta
                  ? "aborted"
                  : null
    if (!motivo) return { ...message, parts }
    return {
        ...message,
        parts: [...parts, { type: INTERRUPTED_PART, data: { reason: motivo } } as unknown as UIMessage["parts"][number]],
    }
}

function toUIMessage(row: { uiId: string; role: string; parts: Prisma.JsonValue }): UIMessage {
    return { id: row.uiId, role: row.role as UIMessage["role"], parts: row.parts as UIMessage["parts"] }
}

/**
 * Grava a mensagem nova do admin e devolve o histórico anterior a ela.
 * Se a mensagem já existe (o `useChat` pediu para gerar a resposta de novo),
 * apaga ela e o que veio depois, e grava de novo: o histórico fica igual ao
 * que o navegador mostra. Devolve null se a conversa for de outro admin.
 */
export async function prepareThread(input: {
    threadId: string
    userId: string
    message: UIMessage
}): Promise<{ history: UIMessage[] } | null> {
    const thread = await prisma.assistantThread.findUnique({ where: { id: input.threadId } })
    if (thread && thread.userId !== input.userId) return null

    const stored = thread
        ? await prisma.assistantMessage.findMany({ where: { threadId: thread.id }, orderBy: { createdAt: "asc" } })
        : []
    const existing = stored.findIndex((row) => row.uiId === input.message.id)
    const history = (existing >= 0 ? stored.slice(0, existing) : stored).map(toUIMessage)

    await prisma.$transaction([
        thread
            ? prisma.assistantThread.update({ where: { id: thread.id }, data: { updatedAt: new Date() } })
            : prisma.assistantThread.create({
                  data: { id: input.threadId, userId: input.userId, title: threadTitle(input.message) },
              }),
        ...(existing >= 0
            ? [
                  prisma.assistantMessage.deleteMany({
                      where: { threadId: input.threadId, createdAt: { gte: stored[existing].createdAt } },
                  }),
              ]
            : []),
        prisma.assistantMessage.create({
            data: {
                threadId: input.threadId,
                uiId: input.message.id,
                role: input.message.role,
                parts: input.message.parts as Prisma.InputJsonValue,
            },
        }),
    ])

    return { history }
}

export async function saveAssistantMessage(threadId: string, message: UIMessage) {
    const parts = message.parts as Prisma.InputJsonValue
    await prisma.$transaction([
        prisma.assistantMessage.upsert({
            where: { threadId_uiId: { threadId, uiId: message.id } },
            create: { threadId, uiId: message.id, role: message.role, parts },
            update: { parts },
        }),
        prisma.assistantThread.update({ where: { id: threadId }, data: { updatedAt: new Date() } }),
    ])
}

export async function listThreads(userId: string) {
    return prisma.assistantThread.findMany({
        where: { userId },
        orderBy: { updatedAt: "desc" },
        take: THREAD_LIST_LIMIT,
        select: { id: true, title: true, updatedAt: true },
    })
}

export type ThreadSummary = { id: string; title: string; updatedAt: string }

/** Lista no formato que o cliente recebe (datas em ISO). */
export async function listThreadSummaries(userId: string): Promise<ThreadSummary[]> {
    const threads = await listThreads(userId)
    return threads.map((thread) => ({ id: thread.id, title: thread.title, updatedAt: thread.updatedAt.toISOString() }))
}

/** Mensagens de uma conversa do próprio admin; null se não for dele. */
export async function loadThreadMessages(userId: string, threadId: string): Promise<UIMessage[] | null> {
    if (!THREAD_ID_RE.test(threadId)) return null
    const thread = await prisma.assistantThread.findFirst({
        where: { id: threadId, userId },
        select: { messages: { orderBy: { createdAt: "asc" } } },
    })
    return thread ? thread.messages.map(toUIMessage) : null
}

/** Apaga a conversa; as mensagens e as memórias derivadas dela vão junto (cascade). */
export async function deleteThread(userId: string, threadId: string): Promise<boolean> {
    const { count } = await prisma.assistantThread.deleteMany({ where: { id: threadId, userId } })
    return count > 0
}
