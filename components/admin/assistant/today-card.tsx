import Link from "next/link"
import { BellRing } from "lucide-react"
import { getAdminLocale, getAdminTranslations } from "@/lib/i18n/admin-locale"
import { getDueReminders } from "@/lib/ai/assistant/memory"
import { hojeEmSaoPaulo } from "@/lib/ai/assistant/today"
import { getCachedBriefing, type TodayBriefingResponse } from "@/lib/ai/assistant/today-briefing"
import { isAssistantEnabled } from "@/lib/ai/model"
import { TodayCardClient } from "./today-card-client"

/**
 * Cartão "Hoje" do painel do super-admin: o resumo do dia (sinais calculados
 * em código, texto da IA) e, no mesmo cartão, os lembretes pessoais vencidos
 * ou para hoje — antes eles tinham um cartão próprio, agora não se repetem.
 *
 * O servidor só lê o que é rápido: lembretes e o cache do dia. Sem cache, o
 * cliente pede o resumo por server action (o Search Console pode demorar e
 * não deve segurar o painel). Lembretes não têm e-mail e não passam pela IA.
 */
export async function AssistantTodayCard({ userId }: { userId: string }) {
    const today = hojeEmSaoPaulo()
    const enabled = isAssistantEnabled()
    const [reminders, cached, locale] = await Promise.all([
        getDueReminders(userId, today).catch((error) => {
            console.error("[assistente] falha ao ler lembretes:", error instanceof Error ? error.message : error)
            return []
        }),
        enabled ? getCachedBriefing(userId, today).catch(() => null) : Promise.resolve(null),
        getAdminLocale(),
    ])
    // Sem assistente ligado, sobram só os lembretes (como antes).
    if (!enabled && reminders.length === 0) return null

    let initial: TodayBriefingResponse | null = null
    if (cached && cached.locale === locale) {
        const { locale: _locale, ...resto } = cached
        void _locale
        initial = resto
    }

    const t = await getAdminTranslations("admin.assistantMemory")
    const remindersSection =
        reminders.length > 0 ? (
            <section className="space-y-2 border-t pt-3">
                <h3 className="flex items-center gap-2 text-sm font-medium">
                    <BellRing className="size-4" />
                    {t("dashboardTitle", { count: reminders.length })}
                </h3>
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
            </section>
        ) : null

    return (
        <TodayCardClient enabled={enabled} initial={initial} hasReminders={reminders.length > 0}>
            {remindersSection}
        </TodayCardClient>
    )
}
