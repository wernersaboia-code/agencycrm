import Link from "next/link"
import { generateId, type UIMessage } from "ai"
import { Plus } from "lucide-react"
import { requireAdmin } from "@/lib/auth"
import { getAdminLocale, getAdminTranslations } from "@/lib/i18n/admin-locale"
import { htmlLangFor } from "@/lib/i18n/locales"
import { getAssistantModelId, isAiConfigured, isAssistantEnabled } from "@/lib/ai/model"
import { THREAD_ID_RE, listThreads, loadThreadMessages } from "@/lib/ai/assistant/threads"
import { AdminAssistant } from "@/components/admin/assistant/admin-assistant"
import { AssistantTabs } from "@/components/admin/assistant/assistant-tabs"
import { DeleteThreadButton } from "@/components/admin/assistant/delete-thread-button"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export async function generateMetadata() {
    const t = await getAdminTranslations("admin.assistant")
    return { title: t("metaTitle") }
}

const PAGE = "/super-admin/assistente"

export default async function SuperAdminAssistantPage({
    searchParams,
}: {
    searchParams: Promise<{ c?: string }>
}) {
    const user = await requireAdmin()
    const t = await getAdminTranslations("admin.assistant")
    const enabled = isAssistantEnabled() && isAiConfigured()
    const { c } = await searchParams

    // Toda conversa tem id desde o começo: a nova ganha um aqui e só vira
    // linha no banco com a primeira mensagem. Sem redirect: o chat põe o id na
    // URL com history.replaceState, sem remontar. O redirect antigo gerava um id
    // novo a cada visita a /super-admin/assistente — inclusive no prefetch dos
    // links "Nova conversa" e da aba Chat — e a primeira resposta de uma
    // conversa nova era cortada no meio quando a tela trocava de conversa.
    const threadId = c && THREAD_ID_RE.test(c) ? c : generateId()

    const [threads, stored] = enabled
        ? await Promise.all([listThreads(user.id), loadThreadMessages(user.id, threadId)])
        : [[], null]
    const initialMessages: UIMessage[] = stored ?? []
    const bcp47 = htmlLangFor(await getAdminLocale())

    return (
        <div className="mx-auto max-w-6xl space-y-6">
            <div>
                <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
                <p className="text-muted-foreground">{t("subtitle")}</p>
            </div>
            <AssistantTabs active="chat" />
            {enabled ? (
                <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
                    <nav aria-label={t("threads")} className="space-y-2">
                        <Button asChild variant="outline" size="sm" className="w-full justify-start">
                            <Link href={PAGE}>
                                <Plus />
                                {t("newThread")}
                            </Link>
                        </Button>
                        {threads.length === 0 ? (
                            <p className="px-1 text-sm text-muted-foreground">{t("noThreads")}</p>
                        ) : (
                            <ul className="space-y-1">
                                {threads.map((thread) => (
                                    <li
                                        key={thread.id}
                                        className={cn(
                                            "group flex items-center gap-1 rounded-md pr-1 text-sm hover:bg-muted",
                                            thread.id === threadId && "bg-muted"
                                        )}
                                    >
                                        <Link
                                            href={`${PAGE}?c=${thread.id}`}
                                            className="min-w-0 flex-1 px-2 py-1.5"
                                            aria-current={thread.id === threadId ? "page" : undefined}
                                        >
                                            <span className="block truncate">{thread.title}</span>
                                            <span className="block text-xs text-muted-foreground">
                                                {thread.updatedAt.toLocaleDateString(bcp47)}
                                            </span>
                                        </Link>
                                        <DeleteThreadButton threadId={thread.id} title={thread.title} current={thread.id === threadId} />
                                    </li>
                                ))}
                            </ul>
                        )}
                    </nav>
                    <AdminAssistant
                        key={threadId}
                        enabled
                        threadId={threadId}
                        initialMessages={initialMessages}
                        defaultModel={getAssistantModelId()}
                    />
                </div>
            ) : (
                <AdminAssistant enabled={false} threadId="" initialMessages={[]} defaultModel={getAssistantModelId()} />
            )}
        </div>
    )
}
