// components/admin/admin-sidebar.tsx
"use client"

import Link from "next/link"
import Image from "next/image"
import { usePathname, useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import {
    LayoutDashboard,
    Package,
    Users,
    Building2,
    ShoppingCart,
    Settings,
    LogOut,
    LifeBuoy,
    BarChart3,
    ChartNoAxesCombined,
    Search,
    FileText,
    FileDown,
    PencilLine,
    ScrollText,
    MonitorCog,
    Tags,
    Sparkles,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import { createClient } from "@/lib/supabase/client"
import { toast } from "sonner"

// ==================== CONFIGURAÇÃO DO MENU ====================

interface MenuItem {
    titleKey: string
    href: string
    icon: React.ComponentType<{ className?: string }>
    exact?: boolean
}

interface MenuSection {
    labelKey: string
    items: MenuItem[]
}

// ==================== COMPONENTE ====================

export function AdminSidebar() {
    const t = useTranslations("admin.sidebar")
    const tc = useTranslations("admin.common")
    const pathname = usePathname()
    const router = useRouter()

    const menuSections: MenuSection[] = [
        {
            labelKey: "sectionHome",
            items: [
                { titleKey: "dashboard", href: "/super-admin", icon: LayoutDashboard, exact: true },
                { titleKey: "assistant", href: "/super-admin/assistente", icon: Sparkles },
                { titleKey: "crm", href: "/dashboard", icon: MonitorCog },
            ],
        },
        {
            labelKey: "sectionAdmin",
            items: [
                { titleKey: "users", href: "/super-admin/users", icon: Users },
                { titleKey: "workspaces", href: "/super-admin/workspaces", icon: Building2 },
                { titleKey: "audit", href: "/super-admin/audit", icon: ScrollText },
            ],
        },
        {
            labelKey: "sectionLeadsSales",
            items: [
                { titleKey: "leadLists", href: "/super-admin/marketplace/lists", icon: Package },
                { titleKey: "industries", href: "/super-admin/marketplace/industries", icon: Tags },
                { titleKey: "sales", href: "/super-admin/marketplace/purchases", icon: ShoppingCart },
                { titleKey: "blog", href: "/super-admin/blog", icon: FileText },
                { titleKey: "content", href: "/super-admin/content", icon: PencilLine },
            ],
        },
    ]

    const secondaryItems: MenuItem[] = [
        { titleKey: "support", href: "/super-admin/support", icon: LifeBuoy },
        { titleKey: "analytics", href: "/super-admin/analytics", icon: BarChart3 },
        { titleKey: "webAnalytics", href: "/super-admin/web-analytics", icon: ChartNoAxesCombined },
        { titleKey: "searchConsole", href: "/super-admin/search-console", icon: Search },
        { titleKey: "freeSample", href: "/super-admin/marketplace/free-sample", icon: FileDown },
        { titleKey: "settings", href: "/super-admin/settings", icon: Settings },
    ]

    const handleLogout = async (): Promise<void> => {
        const supabase = createClient()
        await supabase.auth.signOut()
        toast.success(t("logoutSuccess"))
        router.push("/sign-in")
        router.refresh()
    }

    const isItemActive = (href: string, exact?: boolean): boolean => {
        if (exact) return pathname === href
        return pathname === href || pathname.startsWith(href + "/")
    }

    return (
        <div className="flex h-full w-64 flex-col border-r border-[#5559a0] bg-[#25285f]">
            {/* Logo */}
            <div className="flex h-16 items-center border-b border-[#5559a0] px-5">
                <Link href="/super-admin" className="flex items-center gap-2">
                    <Image src="/logo-icon.png" alt="" width={32} height={32} className="h-8 w-8 rounded-md" />
                    <div>
                        <span className="text-lg font-bold text-white">Easy Prospect</span>
                        <span className="block text-xs text-[#dfe2ff]">{tc("area")}</span>
                    </div>
                </Link>
            </div>

            {/* Menu */}
            <ScrollArea type="always" className="flex-1 min-h-0 px-3 py-4">
                <nav className="flex flex-col gap-1">
                    {menuSections.map((section, sectionIndex) => (
                        <div key={section.labelKey} className="mb-2">
                            <p className="mb-2 px-3 text-xs font-bold uppercase text-[#e8eafe]">
                                {t(section.labelKey)}
                            </p>

                            {section.items.map((item) => {
                                const isActive = isItemActive(item.href, item.exact)
                                return (
                                    <Link
                                        key={item.href}
                                        href={item.href}
                                        className={cn(
                                            "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                                            isActive
                                                ? "bg-[#e8eafe] text-[#25285f]"
                                                : "text-[#f1f2ff] hover:bg-[#3b3f82] hover:text-white"
                                        )}
                                    >
                                        <item.icon className="h-4 w-4" />
                                        {item.titleKey === "content"
                                            ? "Conteúdo do site"
                                            : item.titleKey === "crm"
                                                ? "Abrir CRM"
                                                : t(item.titleKey)}
                                    </Link>
                                )
                            })}

                            {sectionIndex < menuSections.length - 1 && (
                                <Separator className="my-3 bg-[#5559a0]" />
                            )}
                        </div>
                    ))}

                    <Separator className="my-3 bg-[#5559a0]" />

                    <div className="grid gap-1">
                        {secondaryItems.map((item) => {
                            const isActive = isItemActive(item.href, item.exact)

                            return (
                                <Link
                                    key={item.href}
                                    href={item.href}
                                    className={cn(
                                        "flex min-h-10 items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                                        isActive
                                            ? "bg-[#e8eafe] text-[#25285f]"
                                            : "text-[#f1f2ff] hover:bg-[#3b3f82] hover:text-white"
                                    )}
                                >
                                    <item.icon className="h-4 w-4" />
                                    {t(item.titleKey)}
                                </Link>
                            )
                        })}
                    </div>
                </nav>
            </ScrollArea>

            <div className="border-t border-[#5559a0] p-3">
                <Button
                    variant="ghost"
                    className="w-full justify-start gap-3 text-[#f1f2ff] hover:bg-[#3b3f82] hover:text-white"
                    onClick={handleLogout}
                >
                    <LogOut className="h-4 w-4" />
                    {t("logout")}
                </Button>
            </div>
        </div>
    )
}
