import { tool } from "ai"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import {
    MAX_MEMORY_CHARS,
    MemoryError,
    archiveMemory,
    completeReminder,
    createMemory,
    dueToReminderDate,
    searchTerms,
    visibleTo,
} from "./memory"

const MEMORY_ERROR = { erro: "Não foi possível acessar a memória agora." }

function failure(error: unknown) {
    if (error instanceof MemoryError) return { erro: error.message }
    console.error("[assistente] falha na memória:", error instanceof Error ? error.message : error)
    return MEMORY_ERROR
}

/**
 * Ferramentas de memória do chat. Gravar e esquecer só quando o admin pede:
 * o prompt diz isso, e a aba de revisão mostra tudo o que entrou. O que o
 * admin pede para guardar não fica preso à conversa: apagar a conversa só
 * leva o resumo e as propostas dela.
 */
export function buildMemoryTools(context: { userId: string }) {
    return {
        remember: tool({
            description:
                "Guarda uma memória quando o admin pede explicitamente (\"lembre que…\", \"me lembre de… em tal dia\"). " +
                "fact e preference ficam na memória da empresa, compartilhada entre os admins; reminder é pessoal e precisa de data.",
            inputSchema: z.object({
                kind: z.enum(["fact", "preference", "reminder"]),
                content: z.string().min(1).max(MAX_MEMORY_CHARS).describe("Texto curto, sem e-mails nem telefones."),
                dueDate: z
                    .string()
                    .regex(/^\d{4}-\d{2}-\d{2}$/)
                    .optional()
                    .describe("Data do lembrete, AAAA-MM-DD. Obrigatória para reminder."),
            }),
            execute: async ({ kind, content, dueDate }) => {
                try {
                    const memory = await createMemory({
                        kind,
                        content,
                        dueDate: dueDate ?? null,
                        userId: context.userId,
                        source: "user",
                    })
                    return { guardada: true, id: memory.id }
                } catch (error) {
                    return failure(error)
                }
            },
        }),
        searchMemories: tool({
            description:
                "Busca na memória: fatos e preferências da empresa, o registro do que foi feito e os lembretes do próprio admin.",
            inputSchema: z.object({
                query: z.string().max(200).optional(),
                kind: z.enum(["fact", "preference", "done", "reminder"]).optional(),
                includeDone: z.boolean().default(false).describe("Inclui lembretes concluídos e memórias arquivadas."),
                limit: z.number().int().min(1).max(20).default(10),
            }),
            execute: async ({ query, kind, includeDone, limit }) => {
                try {
                    const terms = query ? searchTerms(query) : []
                    const rows = await prisma.assistantMemory.findMany({
                        where: {
                            AND: [
                                visibleTo(context.userId),
                                { status: includeDone ? { not: "proposed" } : "active" },
                                ...(kind ? [{ kind }] : []),
                                ...(terms.length
                                    ? [{ OR: terms.map((term) => ({ content: { contains: term, mode: "insensitive" as const } })) }]
                                    : []),
                            ],
                        },
                        orderBy: { updatedAt: "desc" },
                        take: limit,
                    })
                    return {
                        memorias: rows.map((row) => ({
                            id: row.id,
                            tipo: row.kind,
                            conteudo: row.content,
                            status: row.status,
                            data: dueToReminderDate(row.dueAt),
                            atualizadaEm: row.updatedAt.toISOString().slice(0, 10),
                        })),
                    }
                } catch (error) {
                    return failure(error)
                }
            },
        }),
        completeReminder: tool({
            description: "Marca um lembrete do admin como concluído, quando ele diz que já fez.",
            inputSchema: z.object({ id: z.string().min(1).max(64) }),
            execute: async ({ id }) => {
                try {
                    await completeReminder(context.userId, id)
                    return { concluido: true }
                } catch (error) {
                    return failure(error)
                }
            },
        }),
        forget: tool({
            description:
                "Tira uma memória do uso quando o admin pede para esquecer. Ela fica arquivada na aba de revisão, onde pode ser apagada de vez.",
            inputSchema: z.object({ id: z.string().min(1).max(64) }),
            execute: async ({ id }) => {
                try {
                    await archiveMemory(context.userId, id)
                    return { esquecida: true }
                } catch (error) {
                    return failure(error)
                }
            },
        }),
    }
}
