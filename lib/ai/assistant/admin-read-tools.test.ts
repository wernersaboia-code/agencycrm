import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const prismaMock = vi.hoisted(() => ({
    user: { count: vi.fn(), findMany: vi.fn(), findFirst: vi.fn() },
    purchase: { count: vi.fn(), findMany: vi.fn(), findUnique: vi.fn() },
    purchaseItem: { count: vi.fn() },
    leadList: { findFirst: vi.fn() },
    marketplaceLead: { groupBy: vi.fn(), count: vi.fn(), findMany: vi.fn() },
    freeSample: { findFirst: vi.fn() },
    freeSampleDownload: { count: vi.fn(), groupBy: vi.fn(), findMany: vi.fn() },
    faqSubmission: { count: vi.fn(), findMany: vi.fn() },
    blogPost: { groupBy: vi.fn(), count: vi.fn(), findMany: vi.fn() },
    siteText: { findMany: vi.fn() },
    auditLog: { count: vi.fn(), findMany: vi.fn() },
    googleSearchConsoleConnection: { findFirst: vi.fn() },
    industry: { count: vi.fn() },
}))
const receitaMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }))
vi.mock("@/lib/admin/receita", () => ({ receitaPorMoeda: receitaMock, VENDA_REAL: { isTest: false } }))

import { CONFIG_KEYS, buildAdminReadTools, cortar } from "./admin-read-tools"

const AGORA = new Date("2026-12-02T12:00:00Z")
const tools = buildAdminReadTools(() => AGORA)
const opcoes = { toolCallId: "t1", messages: [] } as never
const decimal = (valor: number) => ({ toString: () => String(valor), valueOf: () => valor })

beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, "error").mockImplementation(() => {})
    receitaMock.mockResolvedValue([])
})

afterEach(() => vi.unstubAllEnvs())

describe("cortar", () => {
    it("achata espaços e corta com reticências", () => {
        expect(cortar("  a \n\n b  ")).toBe("a b")
        expect(cortar("x".repeat(20), 10)).toBe(`${"x".repeat(9)}…`)
        expect(cortar(null)).toBeNull()
    })
})

describe("searchCustomers", () => {
    it("filtra por nome ou e-mail e conta compras pagas reais", async () => {
        prismaMock.user.count.mockResolvedValue(1)
        prismaMock.user.findMany.mockResolvedValue([
            {
                id: "u1",
                name: "Ana",
                email: "ana@x.de",
                role: "USER",
                status: "ACTIVE",
                language: "de",
                createdAt: new Date("2026-11-01T10:00:00Z"),
                lastLoginAt: null,
                _count: { purchases: 2 },
            },
        ])

        const resultado = await tools.searchCustomers.execute!(
            { query: "ana", onlyBuyers: true, sinceDays: 30, limit: 10 },
            opcoes
        )

        const { where, take } = prismaMock.user.findMany.mock.calls[0][0]
        expect(take).toBe(10)
        expect(where.OR).toEqual([
            { email: { contains: "ana", mode: "insensitive" } },
            { name: { contains: "ana", mode: "insensitive" } },
        ])
        expect(where.purchases).toEqual({ some: { isTest: false, status: "paid" } })
        expect(where.createdAt).toEqual({ gte: new Date("2026-11-02T12:00:00Z") })
        expect(resultado).toMatchObject({
            totalNoFiltro: 1,
            usuarios: [{ id: "u1", email: "ana@x.de", comprasPagas: 2, cadastroEm: "2026-11-01" }],
        })
    })
})

describe("compras", () => {
    const compra = {
        id: "p1",
        status: "refunded",
        provider: "stripe",
        isTest: false,
        total: decimal(290),
        currency: "EUR",
        buyerEmail: "b@x.de",
        buyerName: "Bruno",
        createdAt: new Date("2026-12-01T09:00:00Z"),
        paidAt: null,
        items: [{ list: { name: "Baby Austria" } }],
    }

    it("searchPurchases tira as de teste, filtra estudo e comprador e soma receita só das pagas", async () => {
        prismaMock.purchase.count.mockResolvedValue(1)
        prismaMock.purchase.findMany.mockResolvedValue([compra])

        const resultado = await tools.searchPurchases.execute!(
            { status: "refunded", study: "austria", buyer: "bruno", includeTest: false, limit: 5 },
            opcoes
        )

        const { where } = prismaMock.purchase.findMany.mock.calls[0][0]
        expect(where).toMatchObject({ isTest: false, status: "refunded" })
        expect(where.items.some.list.OR[0]).toEqual({ name: { contains: "austria", mode: "insensitive" } })
        expect(receitaMock.mock.calls[0][0].status).toBe("paid")
        expect(resultado).toMatchObject({
            totalNoFiltro: 1,
            compras: [{ id: "p1", status: "refunded", total: 290, comprador: { nome: "Bruno", email: "b@x.de" } }],
        })
    })

    it("getPurchase nunca pede o token nem o CPF/CNPJ", async () => {
        prismaMock.purchase.findUnique.mockResolvedValue({
            ...compra,
            subtotal: decimal(290),
            discount: decimal(0),
            userId: "u1",
            paypalOrderId: null,
            stripeSessionId: "cs_1",
            stripePaymentIntentId: "pi_1",
            mercadoPagoPreferenceId: null,
            mercadoPagoPaymentId: null,
            updatedAt: compra.createdAt,
            items: [
                {
                    price: decimal(290),
                    currency: "EUR",
                    leadsCount: 0,
                    downloadCount: 3,
                    downloadedAt: compra.createdAt,
                    list: { id: "l1", name: "Baby Austria", slug: "baby-austria" },
                },
            ],
            purchaseAccessTokens: [{ expiresAt: compra.createdAt, usedAt: null }],
        })

        const resultado = await tools.getPurchase.execute!({ id: "p1" }, opcoes)

        const { select } = prismaMock.purchase.findUnique.mock.calls[0][0]
        expect(select.buyerTaxId).toBeUndefined()
        expect(select.purchaseAccessTokens.select).toEqual({ expiresAt: true, usedAt: true })
        expect(JSON.stringify(resultado)).not.toMatch(/token"|taxId/i)
        expect(resultado).toMatchObject({ itens: [{ downloads: 3 }], pagamento: { stripePaymentIntentId: "pi_1" } })
    })
})

describe("estudos e leads", () => {
    it("getStudy junta leads por origem, vendas e receita", async () => {
        prismaMock.leadList.findFirst.mockResolvedValue({
            id: "l1",
            name: "Baby Austria",
            slug: "baby-austria",
            description: null,
            introduction: null,
            language: "de",
            countries: ["AT"],
            industries: ["retail"],
            price: decimal(290),
            currency: "EUR",
            prices: [{ currency: "BRL", amount: decimal(1790) }],
            isActive: true,
            isFeatured: false,
            totalLeads: 120,
            companyCount: 140,
            companyCountManual: true,
            studyPdfName: "baby.pdf",
            studyPdfUrl: "https://bucket/baby.pdf",
            studyPdfPreviousName: null,
            studyPdfReplacedAt: null,
            coverImageUrl: null,
            metaTitle: "Babyprodukte Österreich",
            metaDescription: null,
            dataReviewedAt: null,
            createdAt: new Date("2026-08-01"),
            updatedAt: new Date("2026-11-01"),
        })
        prismaMock.marketplaceLead.groupBy
            .mockResolvedValueOnce([
                { origin: "planilha", _count: { _all: 120 } },
                { origin: "pdf", _count: { _all: 140 } },
            ])
            .mockResolvedValueOnce([{ country: "AT", _count: { _all: 260 } }])
        prismaMock.purchaseItem.count.mockResolvedValue(4)
        receitaMock.mockResolvedValue([{ currency: "EUR", total: 1160, vendas: 4 }])

        const resultado = await tools.getStudy.execute!({ slug: "baby-austria" }, opcoes)

        expect(resultado).toMatchObject({
            leadsPorOrigem: { planilha: 120, pdf: 140 },
            empresas: { total: 140, conferidoAMao: true },
            pdf: { temPdf: true, arquivo: "baby.pdf" },
            seo: { tamanhoTitulo: 23, tamanhoDescricao: 0 },
            vendasPagas: 4,
            receitaPaga: [{ moeda: "EUR", total: 1160 }],
        })
        expect(JSON.stringify(resultado)).not.toContain("https://bucket")
    })

    it("listStudyLeads não manda contatos ao modelo: só se tem e-mail e telefone", async () => {
        prismaMock.marketplaceLead.count.mockResolvedValue(1)
        prismaMock.marketplaceLead.findMany.mockResolvedValue([
            { companyName: "Kids GmbH", country: "AT", emailGeneral: "info@kids.at", phoneGeneral: "+43 1", origin: "pdf", isComplete: true },
        ])
        const resultado = await tools.listStudyLeads.execute!({ studyId: "l1", origin: "pdf", limit: 10 }, opcoes)
        expect(JSON.stringify(resultado)).not.toMatch(/info@kids|\+43/)
        expect(resultado).toMatchObject({ empresas: [{ empresa: "Kids GmbH", temEmail: true, temTelefone: true }] })
        const { select, where } = prismaMock.marketplaceLead.findMany.mock.calls[0][0]
        expect(where).toEqual({ listId: "l1", origin: "pdf" })
        expect(select.manager).toBeUndefined()
        expect(select.purchasingPerson).toBeUndefined()
    })
})

describe("contato, amostra e auditoria", () => {
    it("listContactMessages corta a mensagem e não pede IP nem navegador", async () => {
        prismaMock.auditLog.findMany.mockResolvedValue([{ targetId: "f1", createdAt: AGORA }])
        prismaMock.faqSubmission.count.mockResolvedValue(1)
        prismaMock.faqSubmission.findMany.mockResolvedValue([
            {
                id: "f1",
                name: "Clara",
                company: null,
                email: "c@x.de",
                subject: "Rechnung",
                message: "x".repeat(3000),
                locale: "de",
                createdAt: AGORA,
            },
        ])
        const resultado = (await tools.listContactMessages.execute!({ limit: 10 }, opcoes)) as {
            mensagens: Array<{ mensagem: string; respondidaEm: string | null }>
        }
        expect(resultado.mensagens[0].respondidaEm).toBe("2026-12-02 12:00 UTC")
        const { select } = prismaMock.faqSubmission.findMany.mock.calls[0][0]
        expect(select.ip).toBeUndefined()
        expect(select.userAgent).toBeUndefined()
        expect(resultado.mensagens[0].mensagem).toHaveLength(1000)
    })

    it("getFreeSampleStats não pede o token do download", async () => {
        prismaMock.freeSample.findFirst.mockResolvedValue(null)
        prismaMock.freeSampleDownload.count.mockResolvedValue(0)
        prismaMock.freeSampleDownload.groupBy.mockResolvedValue([])
        prismaMock.freeSampleDownload.findMany.mockResolvedValue([])
        expect(await tools.getFreeSampleStats.execute!({ days: 30, recent: 5 }, opcoes)).toMatchObject({
            amostraAtiva: null,
            pedidosTotal: 0,
        })
        expect(prismaMock.freeSampleDownload.findMany.mock.calls[0][0].select.token).toBeUndefined()
    })

    it("listAuditLog não pede o IP", async () => {
        prismaMock.auditLog.count.mockResolvedValue(0)
        prismaMock.auditLog.findMany.mockResolvedValue([])
        await tools.listAuditLog.execute!({ action: "price", limit: 10 }, opcoes)
        expect(prismaMock.auditLog.findMany.mock.calls[0][0].select.ip).toBeUndefined()
    })

    it("devolve erro genérico quando o banco falha", async () => {
        prismaMock.auditLog.count.mockRejectedValue(new Error("fora"))
        expect(await tools.listAuditLog.execute!({ limit: 10 }, opcoes)).toEqual({ erro: "Não foi possível consultar os dados." })
    })
})

describe("getSystemStatus", () => {
    it("diz só se cada variável está configurada, nunca o valor", async () => {
        vi.stubEnv("STRIPE_SECRET_KEY", "sk_live_SEGREDO123")
        vi.stubEnv("SMTP_PASS", "senha-super-secreta")
        vi.stubEnv("SELLER_NAME", "Easy Prospect")
        vi.stubEnv("SELLER_ADDRESS", "")
        prismaMock.googleSearchConsoleConnection.findFirst.mockResolvedValue(null)
        prismaMock.industry.count.mockResolvedValue(12)
        prismaMock.siteText.findMany.mockResolvedValue([
            { draftValue: "novo", publishedValue: "velho" },
            { draftValue: null, publishedValue: "x" },
        ])

        const resultado = await tools.getSystemStatus.execute!({}, opcoes)
        const texto = JSON.stringify(resultado)

        expect(texto).not.toContain("SEGREDO123")
        expect(texto).not.toContain("senha-super-secreta")
        expect(resultado).toMatchObject({
            variaveisConfiguradas: { pagamentos: { STRIPE_SECRET_KEY: true }, email: { SMTP_PASS: true } },
            pagamentos: { stripe: "produção" },
            comprovanteDeCompra: "faltam dados do vendedor",
            setoresCadastrados: 12,
            textosComRascunhoPendente: 1,
        })
        expect(Object.keys(CONFIG_KEYS)).toContain("analytics")
    })
})
