import { readFileSync } from "node:fs"
import { join } from "node:path"
import { beforeEach, describe, expect, it, vi } from "vitest"

// O bug que estes testes evitam: a primeira resposta de uma conversa nova era
// cortada no meio. Qualquer coisa que faça o Next renderizar de novo a página
// do chat durante o stream (router.refresh, router.push, revalidatePath numa
// server action chamada da tela) gerava outro id de conversa, trocava a `key`
// do chat e o desmontava, abortando a resposta.

const revalidatePathMock = vi.hoisted(() => vi.fn())
const threadsMock = vi.hoisted(() => ({
    deleteThread: vi.fn(),
    listThreadSummaries: vi.fn(),
}))
const decideMock = vi.hoisted(() => vi.fn())

vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }))
vi.mock("@/lib/auth", () => ({
    requireAdmin: vi.fn().mockResolvedValue({ id: "admin-1", email: "admin@example.com" }),
}))
vi.mock("@/lib/ai/assistant/memory", () => ({
    MAX_MEMORY_CHARS: 500,
    MemoryError: class MemoryError extends Error {},
    approveMemory: vi.fn(),
    archiveMemory: vi.fn(),
    completeReminder: vi.fn(),
    createMemory: vi.fn(),
    deleteMemory: vi.fn(),
    restoreMemory: vi.fn(),
    updateMemory: vi.fn(),
}))
vi.mock("@/lib/ai/assistant/threads", () => ({ THREAD_ID_RE: /^[A-Za-z0-9_-]{8,64}$/, ...threadsMock }))
vi.mock("@/lib/ai/assistant/action-tools", () => ({ EMAIL_SUBJECT_MAX: 200 }))
vi.mock("@/lib/ai/assistant/confirm", () => ({ decidePendingAction: decideMock }))
const todayMock = vi.hoisted(() => vi.fn())
vi.mock("@/lib/ai/assistant/today-briefing", () => ({ loadTodayBriefing: todayMock }))
vi.mock("@/lib/ai/model", () => ({ isAssistantEnabled: () => true }))
vi.mock("@/lib/i18n/admin-locale", () => ({ getAdminLocale: async () => "pt" }))
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }))

import { decideAssistantAction, deleteAssistantThread, listMyAssistantThreads, loadAssistantToday } from "./assistant"

beforeEach(() => {
    vi.clearAllMocks()
})

describe("ações chamadas pela tela do chat não renderizam a página de novo", () => {
    it("apagar conversa não revalida nada", async () => {
        threadsMock.deleteThread.mockResolvedValue(true)
        expect(await deleteAssistantThread("thread-123")).toEqual({ ok: true })
        expect(revalidatePathMock).not.toHaveBeenCalled()
    })

    it("confirmar cartão não revalida nada", async () => {
        decideMock.mockResolvedValue({ ok: true, output: { status: "done" } })
        const result = await decideAssistantAction({
            threadId: "thread-123",
            messageId: "msg-1",
            toolCallId: "call-1",
            decision: "confirm",
        })
        expect(result.ok).toBe(true)
        expect(revalidatePathMock).not.toHaveBeenCalled()
    })

    it("a lista de conversas vem como dado, sem revalidar", async () => {
        threadsMock.listThreadSummaries.mockResolvedValue([{ id: "thread-123", title: "Oi", updatedAt: "2026-12-03" }])
        expect(await listMyAssistantThreads()).toEqual({
            ok: true,
            threads: [{ id: "thread-123", title: "Oi", updatedAt: "2026-12-03" }],
        })
        expect(revalidatePathMock).not.toHaveBeenCalled()
    })
})

describe("cartão Hoje do painel", () => {
    it("carregar ou atualizar o Hoje só devolve dados", async () => {
        todayMock.mockResolvedValue({ summary: null, items: [], source: "fallback", generatedAt: "2026-12-03T12:00:00Z" })
        const result = await loadAssistantToday({ regenerate: true })
        expect(result.ok).toBe(true)
        expect(todayMock.mock.calls[0][0]).toMatchObject({ userId: "admin-1", locale: "pt", regenerate: true })
        expect(revalidatePathMock).not.toHaveBeenCalled()
    })
})

describe("componentes do chat não pedem refresh nem navegação", () => {
    const pasta = join(process.cwd(), "components/admin/assistant")
    const arquivos = [
        "admin-assistant.tsx",
        "assistant-workspace.tsx",
        "delete-thread-button.tsx",
        "action-card.tsx",
        "today-card-client.tsx",
    ]

    it.each(arquivos)("%s", (arquivo) => {
        const codigo = readFileSync(join(pasta, arquivo), "utf8")
            // comentários podem citar router.refresh para explicar por que não usar
            .replace(/\/\*[\s\S]*?\*\//g, "")
            .replace(/\/\/.*$/gm, "")
        expect(codigo).not.toMatch(/useRouter|router\.(refresh|push|replace)|revalidatePath|redirect\(/)
    })

    it("a key do chat é o id da conversa guardado no cliente, não uma prop do servidor", () => {
        const codigo = readFileSync(join(pasta, "assistant-workspace.tsx"), "utf8")
        expect(codigo).toMatch(/useState\(initialThreadId\)/)
        expect(codigo).toMatch(/key=\{threadId\}/)
        expect(codigo).toMatch(/fromUrl && initialThreadId !== threadId/)
    })
})
