import { getAdminTranslations } from "@/lib/i18n/admin-locale"
import { getAssistantModelId, isAiConfigured, isAssistantEnabled } from "@/lib/ai/model"
import { AdminAssistant } from "@/components/admin/assistant/admin-assistant"

export async function generateMetadata() {
    const t = await getAdminTranslations("admin.assistant")
    return { title: t("metaTitle") }
}

export default async function SuperAdminAssistantPage() {
    const t = await getAdminTranslations("admin.assistant")
    const enabled = isAssistantEnabled() && isAiConfigured()

    return (
        <div className="mx-auto max-w-3xl space-y-6">
            <div>
                <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
                <p className="text-muted-foreground">{t("subtitle")}</p>
            </div>
            <AdminAssistant enabled={enabled} defaultModel={getAssistantModelId()} />
        </div>
    )
}
