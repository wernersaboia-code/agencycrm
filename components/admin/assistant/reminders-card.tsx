import Link from "next/link"
import { BellRing } from "lucide-react"
import { getAdminTranslations } from "@/lib/i18n/admin-locale"
import { getDueReminders } from "@/lib/ai/assistant/memory"
import { hojeEmSaoPaulo } from "@/lib/ai/assistant/today"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

/**
 * Lembretes pessoais vencidos ou para hoje, no painel do super-admin. Só no
 * painel e no chat: não há e-mail. Some quando não há nada para lembrar ou
 * quando a leitura falha (o painel não depende da memória).
 */
export async function AssistantRemindersCard({ userId }: { userId: string }) {
    const today = hojeEmSaoPaulo()
    const reminders = await getDueReminders(userId, today).catch((error) => {
        console.error("[assistente] falha ao ler lembretes:", error instanceof Error ? error.message : error)
        return []
    })
    if (reminders.length === 0) return null

    const t = await getAdminTranslations("admin.assistantMemory")

    return (
        <Card className="border-admin-soft">
            <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                    <BellRing className="size-4" />
                    {t("dashboardTitle", { count: reminders.length })}
                </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
                <ul className="space-y-1 text-sm">
                    {reminders.map((reminder) => (
                        <li key={reminder.id} className="flex gap-2">
                            <span
                                className={
                                    reminder.dueDate && reminder.dueDate < today
                                        ? "shrink-0 font-medium text-destructive"
                                        : "shrink-0 text-muted-foreground"
                                }
                            >
                                {reminder.dueDate}
                            </span>
                            <span>{reminder.content}</span>
                        </li>
                    ))}
                </ul>
                <Link href="/super-admin/assistente/memoria" className="text-sm underline underline-offset-2">
                    {t("dashboardLink")}
                </Link>
            </CardContent>
        </Card>
    )
}
