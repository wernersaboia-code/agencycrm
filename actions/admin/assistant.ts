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
import { THREAD_ID_RE, deleteThread, listThreadSummaries, type ThreadSummary } from "@/lib/ai/assistant/threads"
import { EMAIL_SUBJECT_MAX } from "@/lib/ai/assistant/action-tools"
import { decidePendingAction, type ConfirmResult } from "@/lib/ai/assistant/confirm"
import { loadTodayBriefing, type TodayBriefingResponse } from "@/lib/ai/assistant/today-briefing"
import { getTranslations } from "next-intl/server"
import { getAdminLocale } from "@/lib/i18n/admin-locale"
import { htmlLangFor } from "@/lib/i18n/locales"
import { isAssistantEnabled } from "@/lib/ai/model"

export type AssistantActionResult = { ok: true } | { ok: false; error: string }

const idSchema = z.string().min(1).max(64)
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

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

/**
 * Apaga a conversa do próprio admin, com as mensagens, o resumo e as propostas
 * dela. Não revalida nada: numa server action, revalidatePath faz o Next
 * renderizar de novo a página aberta, e no chat isso desmontava a conversa.
 * A lista se atualiza no cliente.
 */
export async function deleteAssistantThread(threadId: string): Promise<AssistantActionResult> {
    return run(async (userId) => {
        if (!(await deleteThread(userId, idSchema.parse(threadId)))) throw new MemoryError("Conversa não encontrada.")
    }, [])
}

/** Lista de conversas do admin, só como dado (sem renderizar a página de novo). */
export async function listMyAssistantThreads(): Promise<{ ok: true; threads: ThreadSummary[] } | { ok: false }> {
    const user = await requireAdmin()
    try {
        return { ok: true, threads: await listThreadSummaries(user.id) }
    } catch (error) {
        console.error("[assistente] falha ao listar conversas:", error instanceof Error ? error.message : error)
        return { ok: false }
    }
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

const decideSchema = z.object({
    threadId: z.string().regex(THREAD_ID_RE),
    messageId: z.string().min(1).max(100),
    toolCallId: z.string().min(1).max(200),
    decision: z.enum(["confirm", "discard"]),
    edits: z
        .object({
            subject: z.string().max(EMAIL_SUBJECT_MAX).optional(),
            body: z.string().max(12_000).optional(),
        })
        .optional(),
})

/**
 * Confirma ou descarta um cartão do assistente (e-mail, comprovante, rascunho
 * de texto ou de post). Só aqui algo é enviado ou gravado; ver confirm.ts.
 */
export async function decideAssistantAction(input: z.infer<typeof decideSchema>): Promise<ConfirmResult> {
    const admin = await requireAdmin()
    const parsed = decideSchema.safeParse(input)
    if (!parsed.success) return { ok: false, error: "Dados inválidos." }
    try {
        const resultado = await decidePendingAction({ admin: { id: admin.id, email: admin.email }, ...parsed.data })
        // Sem revalidatePath: numa server action ele faz o Next renderizar de
        // novo a página aberta (o chat), e isso desmontava a conversa.
        return resultado
    } catch (error) {
        console.error("[assistente] falha ao decidir cartão:", error instanceof Error ? error.message : error)
        return { ok: false, error: "Não foi possível concluir agora." }
    }
}

/**
 * Cartão "Hoje" do painel: devolve o resumo do dia (do cache, da IA ou a
 * versão sem IA). Só dado: nada de revalidatePath, que renderizaria o painel
 * de novo.
 */
export async function loadAssistantToday(input: { regenerate?: boolean } = {}): Promise<
    { ok: true; briefing: TodayBriefingResponse } | { ok: false }
> {
    const user = await requireAdmin()
    if (!isAssistantEnabled()) return { ok: false }
    try {
        const locale = await getAdminLocale()
        const t = await getTranslations({ locale, namespace: "admin.assistantToday" })
        const briefing = await loadTodayBriefing({
            userId: user.id,
            userName: user.name ?? null,
            locale,
            bcp47: htmlLangFor(locale),
            t: (key, values) => t(key as never, values as never),
            regenerate: input.regenerate === true,
        })
        return { ok: true, briefing }
    } catch (error) {
        console.error("[assistente] falha ao carregar o Hoje:", error instanceof Error ? error.message : error)
        return { ok: false }
    }
}
