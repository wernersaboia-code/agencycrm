import { beforeEach, describe, expect, it, vi } from "vitest"

const prismaMock = vi.hoisted(() => ({
    purchase: { groupBy: vi.fn(), findMany: vi.fn() },
    purchaseItem: { groupBy: vi.fn() },
    leadList: { findMany: vi.fn(), count: vi.fn() },
}))
const receitaMock = vi.hoisted(() => vi.fn())
const coberturaMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }))
vi.mock("@/lib/admin/receita", () => ({ receitaPorMoeda: receitaMock, VENDA_REAL: { isTest: false } }))
vi.mock("@/lib/admin/cobertura", () => ({ getCoberturaDoCatalogo: coberturaMock }))

import { QUERY_ERROR, buildAdminAssistantTools } from "./tools"

const AGORA = new Date("2026-12-02T12:00:00Z")
const tools = buildAdminAssistantTools(() => AGORA)
const opcoes = { toolCallId: "t1", messages: [] } as never

/** Decimal do Prisma: o código só usa `Number(...)`. */
const decimal = (valor: number) => ({ toString: () => String(valor), valueOf: () => valor })

beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, "error").mockImplementation(() => {})
})

describe("getSalesSummary", () => {
    it("soma receita paga por moeda, conta status e nomeia os mais vendidos, sem compras de teste", async () => {
        receitaMock.mockResolvedValue([
            { currency: "EUR", total: 580, vendas: 2 },
            { currency: "BRL", total: 1500, vendas: 1 },
        ])
        prismaMock.purchase.groupBy.mockResolvedValue([
            { status: "paid", _count: { _all: 3 } },
            { status: "failed", _count: { _all: 1 } },
        ])
        prismaMock.purchaseItem.groupBy.mockResolvedValue([{ listId: "l1", _count: { _all: 2 } }])
        prismaMock.leadList.findMany.mockResolvedValue([{ id: "l1", name: "Baby Products Austria" }])

        const resultado = await tools.getSalesSummary.execute!({ days: 30 }, opcoes)

        expect(receitaMock).toHaveBeenCalledWith({ status: "paid", paidAt: { gte: new Date("2026-11-02T12:00:00Z") } })
        expect(prismaMock.purchase.groupBy).toHaveBeenCalledWith(
            expect.objectContaining({ where: expect.objectContaining({ isTest: false }) })
        )
        expect(resultado).toEqual({
            periodo: { dias: 30, desde: "2026-11-02" },
            receitaPaga: [
                { moeda: "EUR", total: 580, vendas: 2 },
                { moeda: "BRL", total: 1500, vendas: 1 },
            ],
            comprasPorStatus: { pending: 0, paid: 3, failed: 1, refunded: 0 },
            maisVendidos: [{ estudo: "Baby Products Austria", vendas: 2 }],
        })
    })

    it("devolve erro genérico quando o banco falha", async () => {
        receitaMock.mockRejectedValue(new Error("banco fora"))
        expect(await tools.getSalesSummary.execute!({ days: 7 }, opcoes)).toEqual(QUERY_ERROR)
    })
})

describe("listRecentPurchases", () => {
    it("não pede dados pessoais do comprador e tira compras de teste", async () => {
        prismaMock.purchase.findMany.mockResolvedValue([
            {
                id: "p1",
                status: "paid",
                provider: "stripe",
                total: decimal(290),
                currency: "EUR",
                createdAt: new Date("2026-12-01T10:00:00Z"),
                paidAt: new Date("2026-12-01T10:01:00Z"),
                items: [{ list: { name: "Baby Products Austria" } }],
            },
        ])

        const resultado = await tools.listRecentPurchases.execute!({ limit: 5, status: "paid" }, opcoes)

        const chamada = prismaMock.purchase.findMany.mock.calls[0][0]
        expect(chamada.where).toEqual({ isTest: false, status: "paid" })
        expect(chamada.take).toBe(5)
        for (const campo of ["buyerEmail", "buyerName", "buyerTaxId", "user", "userId"]) {
            expect(chamada.select).not.toHaveProperty(campo)
        }
        expect(resultado).toEqual({
            compras: [
                {
                    id: "p1",
                    status: "paid",
                    meio: "stripe",
                    total: 290,
                    moeda: "EUR",
                    criadaEm: "2026-12-01T10:00:00.000Z",
                    pagaEm: "2026-12-01T10:01:00.000Z",
                    estudos: ["Baby Products Austria"],
                },
            ],
        })
    })
})

describe("getCatalogOverview", () => {
    it("combina a cobertura com contagens por país e setor", async () => {
        coberturaMock.mockResolvedValue({ paises: 2, estudosAtivos: 3, estudosRevisados: 1 })
        prismaMock.leadList.findMany.mockResolvedValue([
            { countries: ["AT", "DE"], industries: ["retail"], isFeatured: true, studyPdfUrl: "a.pdf" },
            { countries: ["AT"], industries: ["retail", "food"], isFeatured: false, studyPdfUrl: null },
            { countries: ["DE"], industries: ["food"], isFeatured: false, studyPdfUrl: "c.pdf" },
        ])
        prismaMock.leadList.count.mockResolvedValue(4)

        const resultado = await tools.getCatalogOverview.execute!({}, opcoes)

        expect(resultado).toEqual({
            paises: 2,
            estudosAtivos: 3,
            estudosRevisados: 1,
            estudosInativos: 4,
            emDestaque: 1,
            ativosSemPdf: 1,
            topPaises: [
                { pais: "AT", estudos: 2 },
                { pais: "DE", estudos: 2 },
            ],
            topSetores: [
                { setor: "food", estudos: 2 },
                { setor: "retail", estudos: 2 },
            ],
        })
    })
})

describe("searchStudies", () => {
    it("filtra por nome, país em maiúsculas e setor, e conta só vendas pagas reais", async () => {
        prismaMock.leadList.findMany.mockResolvedValue([
            {
                id: "l1",
                name: "Baby Products Austria",
                slug: "baby-products-austria",
                countries: ["AT"],
                industries: ["retail"],
                price: decimal(290),
                currency: "EUR",
                isActive: true,
                isFeatured: false,
                dataReviewedAt: new Date("2026-11-20T00:00:00Z"),
                companyCount: 412,
                prices: [{ currency: "BRL", amount: decimal(1590) }],
                _count: { purchaseItems: 3 },
            },
        ])

        const resultado = await tools.searchStudies.execute!(
            { query: "baby", country: "at", industry: "retail", activeOnly: true, limit: 10 },
            opcoes
        )

        const chamada = prismaMock.leadList.findMany.mock.calls[0][0]
        expect(chamada.where).toEqual({
            isActive: true,
            name: { contains: "baby", mode: "insensitive" },
            countries: { has: "AT" },
            industries: { has: "retail" },
        })
        expect(chamada.select._count.select.purchaseItems).toEqual({
            where: { purchase: { isTest: false, status: "paid" } },
        })
        expect(resultado).toEqual({
            estudos: [
                {
                    id: "l1",
                    nome: "Baby Products Austria",
                    slug: "baby-products-austria",
                    paises: ["AT"],
                    setores: ["retail"],
                    preco: { valor: 290, moeda: "EUR" },
                    precosPorMoeda: [{ moeda: "BRL", valor: 1590 }],
                    ativo: true,
                    destaque: false,
                    revisadoEm: "2026-11-20",
                    empresas: 412,
                    vendasPagas: 3,
                },
            ],
        })
    })

    it("sem filtros e com inativos, não restringe a busca", async () => {
        prismaMock.leadList.findMany.mockResolvedValue([])
        await tools.searchStudies.execute!({ activeOnly: false, limit: 5 }, opcoes)
        expect(prismaMock.leadList.findMany.mock.calls[0][0].where).toEqual({})
    })
})
