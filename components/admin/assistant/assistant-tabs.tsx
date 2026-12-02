import Link from "next/link"
import { getAdminTranslations } from "@/lib/i18n/admin-locale"
import { cn } from "@/lib/utils"

/** Abas da área do assistente: conversas e revisão da memória. */
export async function AssistantTabs({ active }: { active: "chat" | "memory" }) {
    const t = await getAdminTranslations("admin.assistant")
    const tabs = [
        { key: "chat", href: "/super-admin/assistente", label: t("tabChat") },
        { key: "memory", href: "/super-admin/assistente/memoria", label: t("tabMemory") },
    ] as const

    return (
        <nav className="flex gap-1 border-b" aria-label={t("tabsLabel")}>
            {tabs.map((tab) => (
                <Link
                    key={tab.key}
                    href={tab.href}
                    aria-current={tab.key === active ? "page" : undefined}
                    className={cn(
                        "-mb-px border-b-2 px-3 py-2 text-sm font-medium",
                        tab.key === active
                            ? "border-primary text-foreground"
                            : "border-transparent text-muted-foreground hover:text-foreground"
                    )}
                >
                    {tab.label}
                </Link>
            ))}
        </nav>
    )
}
