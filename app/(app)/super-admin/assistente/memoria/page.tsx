import { requireAdmin } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { getAdminTranslations } from "@/lib/i18n/admin-locale"
import { dueToReminderDate, visibleTo } from "@/lib/ai/assistant/memory"
import { hojeEmSaoPaulo } from "@/lib/ai/assistant/today"
import { AssistantTabs } from "@/components/admin/assistant/assistant-tabs"
import { MemoryReview, type MemoryRow } from "@/components/admin/assistant/memory-review"

export async function generateMetadata() {
    const t = await getAdminTranslations("admin.assistantMemory")
    return { title: t("metaTitle") }
}

const LIMIT = 300

export default async function AssistantMemoryPage() {
    const user = await requireAdmin()
    const t = await getAdminTranslations("admin.assistant")

    const rows = await prisma.assistantMemory.findMany({
        where: visibleTo(user.id),
        orderBy: { updatedAt: "desc" },
        take: LIMIT,
        include: { sourceThread: { select: { id: true, title: true, userId: true } } },
    })

    const memories: MemoryRow[] = rows.map((row) => ({
        id: row.id,
        kind: row.kind as MemoryRow["kind"],
        status: row.status as MemoryRow["status"],
        source: row.source as MemoryRow["source"],
        content: row.content,
        dueDate: dueToReminderDate(row.dueAt),
        updatedAt: row.updatedAt.toISOString(),
        // Conversas são pessoais: o link só aparece para quem conversou.
        thread:
            row.sourceThread && row.sourceThread.userId === user.id
                ? { id: row.sourceThread.id, title: row.sourceThread.title }
                : null,
    }))

    return (
        <div className="mx-auto max-w-6xl space-y-6">
            <div>
                <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
                <p className="text-muted-foreground">{t("subtitle")}</p>
            </div>
            <AssistantTabs active="memory" />
            <MemoryReview memories={memories} today={hojeEmSaoPaulo()} />
        </div>
    )
}
