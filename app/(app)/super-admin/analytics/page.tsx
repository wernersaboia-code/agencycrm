import Link from "next/link"
import { subDays } from "date-fns"
import {
    ArrowRight,
    MousePointerClick,
    Package,
    ShoppingCart,
    TrendingUp,
    Users,
} from "lucide-react"
import { getAdminTranslations } from "@/lib/i18n/admin-locale"
import { prisma } from "@/lib/prisma"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { formatCurrency } from "@/lib/utils"
import { formatarReceita, receitaPorMoeda, VENDA_REAL, type ReceitaNaMoeda } from "@/lib/admin/receita"

export async function generateMetadata() {
    const t = await getAdminTranslations("admin.analytics")
    return {
        title: t("metaTitle"),
        description: t("metaDesc"),
    }
}

type AnalyticsData = Awaited<ReturnType<typeof getAnalyticsData>>

async function getAnalyticsData() {
    const now = new Date()
    const last30Days = subDays(now, 30)
    const previous30Days = subDays(now, 60)

    const [
        usersTotal,
        activeUsers,
        usersLast30,
        usersPrevious30,
        purchaseStatsLast30,
        purchaseStatsPrevious30,
        marketplaceLists,
        marketplaceLeadsTotal,
        topLists,
    ] = await Promise.all([
        prisma.user.count(),
        prisma.user.count({ where: { status: "ACTIVE" } }),
        prisma.user.count({ where: { createdAt: { gte: last30Days } } }),
        prisma.user.count({ where: { createdAt: { gte: previous30Days, lt: last30Days } } }),
        receitaPorMoeda({ status: "paid", paidAt: { gte: last30Days } }),
        receitaPorMoeda({ status: "paid", paidAt: { gte: previous30Days, lt: last30Days } }),
        prisma.leadList.count({ where: { isActive: true } }),
        prisma.marketplaceLead.count(),
        prisma.leadList.findMany({
            where: { isActive: true },
            orderBy: { purchaseItems: { _count: "desc" } },
            take: 5,
            select: {
                id: true,
                name: true,
                totalLeads: true,
                price: true,
                currency: true,
                _count: {
                    select: {
                        purchaseItems: { where: { purchase: VENDA_REAL } },
                    },
                },
            },
        }),
    ])

    const somaVendas = (receitas: ReceitaNaMoeda[]) => receitas.reduce((acc, receita) => acc + receita.vendas, 0)
    return {
        usersTotal,
        activeUsers,
        usersLast30,
        usersPrevious30,
        marketplaceLists,
        marketplaceLeadsTotal,
        purchasesLast30: somaVendas(purchaseStatsLast30),
        purchasesPrevious30: somaVendas(purchaseStatsPrevious30),
        revenueLast30: purchaseStatsLast30,
        topLists: topLists.map((list) => ({
            ...list,
            price: Number(list.price),
        })),
    }
}

export default async function SuperAdminAnalyticsPage() {
    const t = await getAdminTranslations("admin.analytics")
    const data = await getAnalyticsData()
    const activationRate = percentage(data.activeUsers, data.usersTotal)

    return (
        <div className="space-y-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
                    <p className="text-muted-foreground">
                        {t("subtitle")}
                    </p>
                </div>
                <div className="flex gap-2">
                    <Button variant="outline" asChild>
                        <Link href="/super-admin/users">
                            {t("usersLink")}
                        </Link>
                    </Button>
                    <Button asChild>
                        <Link href="/super-admin/marketplace/purchases">
                            {t("salesLink")}
                            <ArrowRight className="h-4 w-4" />
                        </Link>
                    </Button>
                </div>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
                <MetricCard
                    title={t("activeUsers")}
                    value={`${data.activeUsers}/${data.usersTotal}`}
                    description={t("activeUsersDesc", {rate: activationRate})}
                    icon={Users}
                    tone="blue"
                    trend={compare(data.usersLast30, data.usersPrevious30)}
                />
                <MetricCard
                    title={t("revenue30d")}
                    value={formatarReceita(data.revenueLast30)}
                    description={t("revenue30dDesc", {count: data.purchasesLast30})}
                    icon={ShoppingCart}
                    tone="indigo"
                    // Receita em moedas diferentes não tem variação única; a
                    // tendência acompanha o número de vendas.
                    trend={compare(data.purchasesLast30, data.purchasesPrevious30)}
                />
                <MetricCard
                    title={t("leadsInSystem")}
                    value={data.marketplaceLeadsTotal.toLocaleString()}
                    description={t("catalogLeadsDesc", {lists: data.marketplaceLists})}
                    icon={Package}
                    tone="amber"
                />
            </div>

            <TopLists data={data} t={t} />
        </div>
    )
}

function percentage(value: number, total: number) {
    return total > 0 ? Math.round((value / total) * 100) : 0
}

function compare(current: number, previous: number) {
    if (previous === 0) {
        return current > 0 ? "+100%" : "0%"
    }

    const delta = Math.round(((current - previous) / previous) * 100)
    return `${delta > 0 ? "+" : ""}${delta}%`
}

function MetricCard({
    title,
    value,
    description,
    icon: Icon,
    tone,
    trend,
}: {
    title: string
    value: string
    description: string
    icon: React.ComponentType<{ className?: string }>
    tone: "blue" | "indigo" | "amber"
    trend?: string
}) {
    const tones = {
        blue: "bg-blue-50 text-blue-600",
        indigo: "bg-admin-soft text-admin",
        amber: "bg-amber-50 text-amber-600",
    }

    return (
        <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-3 pb-2">
                <div className="space-y-1">
                    <CardTitle className="text-sm font-medium text-muted-foreground">
                        {title}
                    </CardTitle>
                    {trend && (
                        <Badge variant="outline" className="gap-1">
                            <TrendingUp className="h-3 w-3" />
                            {trend}
                        </Badge>
                    )}
                </div>
                <div className={`flex h-10 w-10 items-center justify-center rounded-md ${tones[tone]}`}>
                    <Icon className="h-5 w-5" />
                </div>
            </CardHeader>
            <CardContent>
                <div className="text-2xl font-bold">{value}</div>
                <p className="mt-1 text-sm text-muted-foreground">{description}</p>
            </CardContent>
        </Card>
    )
}

function TopLists({ data, t }: { data: AnalyticsData; t: Awaited<ReturnType<typeof getAdminTranslations>> }) {
    return (
        <Card>
            <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle className="flex items-center gap-2">
                    <MousePointerClick className="h-5 w-5" />
                    {t("topLists")}
                </CardTitle>
                <Button variant="ghost" size="sm" asChild>
                    <Link href="/super-admin/marketplace/lists">
                        {t("viewLists")}
                    </Link>
                </Button>
            </CardHeader>
            <CardContent className="space-y-3">
                {data.topLists.length === 0 ? (
                    <EmptyText text={t("noLists")} />
                ) : (
                    data.topLists.map((list) => (
                        <Link
                            key={list.id}
                            href={`/super-admin/marketplace/lists/${list.id}`}
                            className="flex items-center justify-between gap-4 rounded-lg border p-3 transition-colors hover:bg-muted/50"
                        >
                            <div className="min-w-0">
                                <p className="truncate font-medium">{list.name}</p>
                                <p className="text-sm text-muted-foreground">
                                    {list.totalLeads.toLocaleString()} leads - {formatCurrency(list.price, list.currency)}
                                </p>
                            </div>
                            <div className="text-right">
                                <p className="text-lg font-semibold">{list._count.purchaseItems}</p>
                                <p className="text-xs text-muted-foreground">{t("purchases")}</p>
                            </div>
                        </Link>
                    ))
                )}
            </CardContent>
        </Card>
    )
}

function EmptyText({ text }: { text: string }) {
    return (
        <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            {text}
        </div>
    )
}
