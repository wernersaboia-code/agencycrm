// actions/admin/global-stats.ts

"use server"

import { prisma } from "@/lib/prisma"
import { requireAdmin } from "@/lib/auth"
import { receitaPorMoeda, VENDA_REAL, type ReceitaNaMoeda } from "@/lib/admin/receita"
import { startOfMonth } from "date-fns"

export interface GlobalStats {
    // Usuários
    totalUsers: number
    activeUsers: number
    usersThisMonth: number

    // Leads Marketplace
    totalLeadsMarketplace: number
    totalLists: number

    // Vendas
    totalPurchases: number
    purchasesThisMonth: number
    // Uma entrada por moeda: real e euro não se somam (ver lib/admin/receita.ts).
    totalRevenue: ReceitaNaMoeda[]
    revenueThisMonth: ReceitaNaMoeda[]
}

export async function getGlobalStats(): Promise<GlobalStats> {
    await requireAdmin()

    const startOfCurrentMonth = startOfMonth(new Date())

    const [
        totalUsers,
        activeUsers,
        usersThisMonth,
        totalLeadsMarketplace,
        totalLists,
        totalPurchases,
        purchasesThisMonth,
        totalRevenue,
        revenueThisMonth,
    ] = await Promise.all([
        prisma.user.count(),
        prisma.user.count({ where: { status: "ACTIVE" } }),
        prisma.user.count({ where: { createdAt: { gte: startOfCurrentMonth } } }),

        prisma.marketplaceLead.count(),
        prisma.leadList.count({ where: { isActive: true } }),

        prisma.purchase.count({ where: { status: "paid", ...VENDA_REAL } }),
        prisma.purchase.count({
            where: {
                status: "paid",
                paidAt: { gte: startOfCurrentMonth },
                ...VENDA_REAL,
            }
        }),
        receitaPorMoeda({ status: "paid" }),
        receitaPorMoeda({ status: "paid", paidAt: { gte: startOfCurrentMonth } }),
    ])

    return {
        totalUsers,
        activeUsers,
        usersThisMonth,
        totalLeadsMarketplace,
        totalLists,
        totalPurchases,
        purchasesThisMonth,
        totalRevenue,
        revenueThisMonth,
    }
}
