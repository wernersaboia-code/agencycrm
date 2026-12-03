import { generateId, type UIMessage } from "ai"
import { requireAdmin } from "@/lib/auth"
import { getAdminTranslations } from "@/lib/i18n/admin-locale"
import { getAssistantModelId, isAiConfigured, isAssistantEnabled } from "@/lib/ai/model"
import { THREAD_ID_RE, listThreadSummaries, loadThreadMessages } from "@/lib/ai/assistant/threads"
import { AdminAssistant } from "@/components/admin/assistant/admin-assistant"
import { AssistantTabs } from "@/components/admin/assistant/assistant-tabs"
import { AssistantWorkspace } from "@/components/admin/assistant/assistant-workspace"

export async function generateMetadata() {
    const t = await getAdminTranslations("admin.assistant")
    return { title: t("metaTitle") }
}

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
    // linha no banco com a primeira mensagem. Daqui em diante quem manda é o
    // AssistantWorkspace, no cliente: ele põe o id na URL sem navegar e ignora
    // qualquer nova renderização desta página que não traga ?c= — antes, uma
    // renderização sem ?c= gerava outro id e desmontava o chat no meio da
    // primeira resposta.
    const fromUrl = Boolean(c && THREAD_ID_RE.test(c))
    const threadId = fromUrl && c ? c : generateId()

    const [threads, stored] = enabled
        ? await Promise.all([listThreadSummaries(user.id), loadThreadMessages(user.id, threadId)])
        : [[], null]
    const initialMessages: UIMessage[] = stored ?? []

    return (
        <div className="mx-auto max-w-6xl space-y-6">
            <div>
                <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
                <p className="text-muted-foreground">{t("subtitle")}</p>
            </div>
            <AssistantTabs active="chat" />
            {enabled ? (
                <AssistantWorkspace
                    fromUrl={fromUrl}
                    initialThreadId={threadId}
                    initialMessages={initialMessages}
                    initialThreads={threads}
                    defaultModel={getAssistantModelId()}
                />
            ) : (
                <AdminAssistant enabled={false} threadId="" initialMessages={[]} defaultModel={getAssistantModelId()} />
            )}
        </div>
    )
}
