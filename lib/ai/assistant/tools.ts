import { tool } from "ai"
import { z } from "zod"
import type { PurchaseStatus } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { receitaPorMoeda, VENDA_REAL } from "@/lib/admin/receita"
import { getCoberturaDoCatalogo } from "@/lib/admin/cobertura"

/**
 * Ferramentas de leitura do assistente do admin (passo 1: vendas e catálogo).
 *
 * O agencycrm não tem RLS: o Prisma lê tudo. Cada ferramenta é a única
 * barreira, então devolve só o que a pergunta precisa, com limite de linhas,
 * e nunca dados pessoais de compradores (e-mail, nome, CPF/CNPJ). Nome e
 * e-mail, quando a pergunta precisa, vêm das leituras do passo 3
 * (admin-read-tools.ts), que seguem regras próprias.
 */

export const ROW_LIMIT = 20
export const QUERY_ERROR = { error: "Não foi possível consultar os dados." } as const

const DAY_MS = 24 * 60 * 60 * 1000
const PURCHASE_STATUSES = ["pending", "paid", "failed", "refunded"] as const satisfies readonly PurchaseStatus[]

function falha(nome: string, error: unknown) {
    console.error(`[assistente] ferramenta ${nome} falhou:`, error instanceof Error ? error.message : error)
    return QUERY_ERROR
}

function desde(dias: number, agora: Date): Date {
    return new Date(agora.getTime() - dias * DAY_MS)
}

function contarPorValor(listas: string[][], limite: number) {
    const contagem = new Map<string, number>()
    for (const lista of listas) {
        for (const valor of new Set(lista)) contagem.set(valor, (contagem.get(valor) ?? 0) + 1)
    }
    return [...contagem.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, limite)
        .map(([valor, estudos]) => ({ valor, estudos }))
}

export function buildAdminAssistantTools(agora: () => Date = () => new Date()) {
    return {
        getSalesSummary: tool({
            description:
                "Resumo de vendas de um período: receita paga por moeda (moedas nunca se somam), número de compras por status e os estudos mais vendidos. Compras de teste ficam de fora.",
            inputSchema: z.object({
                days: z.number().int().min(1).max(365).default(30).describe("Tamanho do período em dias, até hoje."),
            }),
            execute: async ({ days }) => {
                try {
                    const inicio = desde(days, agora())
                    const [receita, porStatus, maisVendidos] = await Promise.all([
                        receitaPorMoeda({ status: "paid", paidAt: { gte: inicio } }),
                        prisma.purchase.groupBy({
                            by: ["status"],
                            where: { ...VENDA_REAL, createdAt: { gte: inicio } },
                            _count: { _all: true },
                        }),
                        prisma.purchaseItem.groupBy({
                            by: ["listId"],
                            where: { purchase: { ...VENDA_REAL, status: "paid", paidAt: { gte: inicio } } },
                            _count: { _all: true },
                            orderBy: { _count: { listId: "desc" } },
                            take: 5,
                        }),
                    ])
                    const nomes = await prisma.leadList.findMany({
                        where: { id: { in: maisVendidos.map((item) => item.listId) } },
                        select: { id: true, name: true },
                    })
                    const nomePorId = new Map(nomes.map((estudo) => [estudo.id, estudo.name]))
                    return {
                        periodo: { dias: days, desde: inicio.toISOString().slice(0, 10) },
                        receitaPaga: receita.map((r) => ({ moeda: r.currency, total: r.total, vendas: r.vendas })),
                        comprasPorStatus: Object.fromEntries(
                            PURCHASE_STATUSES.map((status) => [
                                status,
                                porStatus.find((grupo) => grupo.status === status)?._count._all ?? 0,
                            ])
                        ),
                        maisVendidos: maisVendidos.map((item) => ({
                            estudo: nomePorId.get(item.listId) ?? item.listId,
                            vendas: item._count._all,
                        })),
                    }
                } catch (error) {
                    return falha("getSalesSummary", error)
                }
            },
        }),

        listRecentPurchases: tool({
            description:
                "Compras mais recentes (sem as de teste): status, meio de pagamento, total, moeda, datas e estudos comprados. Não traz dados pessoais do comprador.",
            inputSchema: z.object({
                limit: z.number().int().min(1).max(ROW_LIMIT).default(10),
                status: z.enum(PURCHASE_STATUSES).optional().describe("Filtra por status da compra."),
            }),
            execute: async ({ limit, status }) => {
                try {
                    const compras = await prisma.purchase.findMany({
                        where: { ...VENDA_REAL, ...(status ? { status } : {}) },
                        orderBy: { createdAt: "desc" },
                        take: limit,
                        select: {
                            id: true,
                            status: true,
                            provider: true,
                            total: true,
                            currency: true,
                            createdAt: true,
                            paidAt: true,
                            items: { select: { list: { select: { name: true } } } },
                        },
                    })
                    return {
                        compras: compras.map((compra) => ({
                            id: compra.id,
                            status: compra.status,
                            meio: compra.provider,
                            total: Number(compra.total),
                            moeda: compra.currency,
                            criadaEm: compra.createdAt.toISOString(),
                            pagaEm: compra.paidAt?.toISOString() ?? null,
                            estudos: compra.items.map((item) => item.list.name),
                        })),
                    }
                } catch (error) {
                    return falha("listRecentPurchases", error)
                }
            },
        }),

        getCatalogOverview: tool({
            description:
                "Visão geral do catálogo de estudos: países, estudos ativos e revisados, estudos ativos sem PDF, inativos, em destaque, e os países e setores com mais estudos ativos.",
            inputSchema: z.object({}),
            execute: async () => {
                try {
                    const [cobertura, ativos, inativos] = await Promise.all([
                        getCoberturaDoCatalogo(),
                        prisma.leadList.findMany({
                            where: { isActive: true },
                            select: { countries: true, industries: true, isFeatured: true, studyPdfUrl: true },
                        }),
                        prisma.leadList.count({ where: { isActive: false } }),
                    ])
                    return {
                        paises: cobertura.paises,
                        estudosAtivos: cobertura.estudosAtivos,
                        estudosRevisados: cobertura.estudosRevisados,
                        estudosInativos: inativos,
                        emDestaque: ativos.filter((estudo) => estudo.isFeatured).length,
                        ativosSemPdf: ativos.filter((estudo) => !estudo.studyPdfUrl).length,
                        topPaises: contarPorValor(
                            ativos.map((estudo) => estudo.countries),
                            15
                        ).map(({ valor, estudos }) => ({ pais: valor, estudos })),
                        topSetores: contarPorValor(
                            ativos.map((estudo) => estudo.industries),
                            15
                        ).map(({ valor, estudos }) => ({ setor: valor, estudos })),
                    }
                } catch (error) {
                    return falha("getCatalogOverview", error)
                }
            },
        }),

        searchStudies: tool({
            description:
                "Busca estudos do catálogo por nome, país e setor. Devolve preço base e preços por moeda, status, destaque, data de revisão, número de empresas (referência interna) e vendas pagas.",
            inputSchema: z.object({
                query: z.string().trim().max(100).optional().describe("Parte do nome do estudo."),
                country: z
                    .string()
                    .trim()
                    .length(2)
                    .optional()
                    .describe("Código ISO de 2 letras do país, ex.: DE, AT, BR."),
                industry: z.string().trim().max(60).optional().describe("Id do setor, como aparece no catálogo."),
                activeOnly: z.boolean().default(true),
                limit: z.number().int().min(1).max(ROW_LIMIT).default(10),
            }),
            execute: async ({ query, country, industry, activeOnly, limit }) => {
                try {
                    const estudos = await prisma.leadList.findMany({
                        where: {
                            ...(activeOnly ? { isActive: true } : {}),
                            ...(query ? { name: { contains: query, mode: "insensitive" as const } } : {}),
                            ...(country ? { countries: { has: country.toUpperCase() } } : {}),
                            ...(industry ? { industries: { has: industry } } : {}),
                        },
                        orderBy: [{ isFeatured: "desc" }, { name: "asc" }],
                        take: limit,
                        select: {
                            id: true,
                            name: true,
                            slug: true,
                            countries: true,
                            industries: true,
                            price: true,
                            currency: true,
                            isActive: true,
                            isFeatured: true,
                            dataReviewedAt: true,
                            companyCount: true,
                            prices: { select: { currency: true, amount: true } },
                            _count: {
                                select: {
                                    purchaseItems: { where: { purchase: { ...VENDA_REAL, status: "paid" } } },
                                },
                            },
                        },
                    })
                    return {
                        estudos: estudos.map((estudo) => ({
                            id: estudo.id,
                            nome: estudo.name,
                            slug: estudo.slug,
                            paises: estudo.countries,
                            setores: estudo.industries,
                            preco: { valor: Number(estudo.price), moeda: estudo.currency },
                            precosPorMoeda: estudo.prices.map((p) => ({ moeda: p.currency, valor: Number(p.amount) })),
                            ativo: estudo.isActive,
                            destaque: estudo.isFeatured,
                            revisadoEm: estudo.dataReviewedAt?.toISOString().slice(0, 10) ?? null,
                            empresas: estudo.companyCount,
                            vendasPagas: estudo._count.purchaseItems,
                        })),
                    }
                } catch (error) {
                    return falha("searchStudies", error)
                }
            },
        }),
    }
}

export type AdminAssistantTools = ReturnType<typeof buildAdminAssistantTools>
