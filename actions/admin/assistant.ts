"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { requireAdmin } from "@/lib/auth"
import {
    MAX_MEMORY_CHARS,
    MemoryError,
    approveMemory,
    archiveMemory,
    completeReminder,
    createMemory,
    deleteMemory,
    restoreMemory,
    updateMemory,
} from "@/lib/ai/assistant/memory"
import { deleteThread } from "@/lib/ai/assistant/threads"

export type AssistantActionResult = { ok: true } | { ok: false; error: string }

const idSchema = z.string().min(1).max(64)
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

const ASSISTANT_PATH = "/super-admin/assistente"
const MEMORY_PATH = "/super-admin/assistente/memoria"

async function run(work: (userId: string) => Promise<unknown>, paths: string[]): Promise<AssistantActionResult> {
    const user = await requireAdmin()
    try {
        await work(user.id)
    } catch (error) {
        if (error instanceof MemoryError || error instanceof z.ZodError) {
            return { ok: false, error: error instanceof MemoryError ? error.message : "Dados inválidos." }
        }
        console.error("[assistente] falha na ação:", error instanceof Error ? error.message : error)
        return { ok: false, error: "Não foi possível salvar agora." }
    }
    for (const path of paths) revalidatePath(path)
    return { ok: true }
}

/** Apaga a conversa do próprio admin, com as mensagens, o resumo e as propostas dela. */
export async function deleteAssistantThread(threadId: string): Promise<AssistantActionResult> {
    return run(async (userId) => {
        if (!(await deleteThread(userId, idSchema.parse(threadId)))) throw new MemoryError("Conversa não encontrada.")
    }, [ASSISTANT_PATH, MEMORY_PATH])
}

const createSchema = z.object({
    kind: z.enum(["fact", "preference", "reminder"]),
    content: z.string().min(1).max(MAX_MEMORY_CHARS),
    dueDate: dateSchema.nullable().optional(),
})

export async function createAssistantMemory(input: z.infer<typeof createSchema>): Promise<AssistantActionResult> {
    return run(async (userId) => {
        const data = createSchema.parse(input)
        await createMemory({ ...data, dueDate: data.dueDate ?? null, userId, source: "user" })
    }, [MEMORY_PATH, "/super-admin"])
}

const updateSchema = z.object({
    content: z.string().min(1).max(MAX_MEMORY_CHARS),
    dueDate: dateSchema.nullable().optional(),
})

export async function updateAssistantMemory(
    id: string,
    input: z.infer<typeof updateSchema>
): Promise<AssistantActionResult> {
    return run(async (userId) => {
        await updateMemory(userId, idSchema.parse(id), updateSchema.parse(input))
    }, [MEMORY_PATH, "/super-admin"])
}

const STATUS_ACTIONS = {
    approve: approveMemory,
    archive: archiveMemory,
    restore: restoreMemory,
    complete: (userId: string, id: string) => completeReminder(userId, id),
    delete: deleteMemory,
} as const

export async function changeAssistantMemory(
    id: string,
    action: keyof typeof STATUS_ACTIONS
): Promise<AssistantActionResult> {
    return run(async (userId) => {
        const handler = STATUS_ACTIONS[z.enum(["approve", "archive", "restore", "complete", "delete"]).parse(action)]
        await handler(userId, idSchema.parse(id))
    }, [MEMORY_PATH, "/super-admin"])
}
