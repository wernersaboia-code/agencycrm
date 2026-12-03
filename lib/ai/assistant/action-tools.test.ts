import { beforeEach, describe, expect, it, vi } from "vitest"

const prismaMock = vi.hoisted(() => ({
    user: { findFirst: vi.fn() },
    purchase: { findFirst: vi.fn(), findUnique: vi.fn() },
    faqSubmission: { findFirst: vi.fn(), findUnique: vi.fn() },
    freeSampleDownload: { findFirst: vi.fn() },
    siteText: { findUnique: vi.fn() },
    blogPostTranslation: { findFirst: vi.fn() },
    leadList: { findUnique: vi.fn() },
}))

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }))

import { buildActionTools, knownRecipient } from "./action-tools"

const tools = buildActionTools()
const opcoes = { toolCallId: "t1", messages: [] } as never
const decimal = (valor: number) => ({ toString: () => String(valor), valueOf: () => valor })

beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, "error").mockImplementation(() => {})
    for (const fn of [
        prismaMock.user.findFirst,
        prismaMock.purchase.findFirst,
        prismaMock.faqSubmission.findFirst,
        prismaMock.freeSampleDownload.findFirst,
    ]) {
        fn.mockResolvedValue(null)
    }
})

describe("knownRecipient", () => {
    it("aceita só quem já está no sistema", async () => {
        expect(await knownRecipient("estranho@x.com")).toBeNull()
        prismaMock.faqSubmission.findFirst.mockResolvedValue({ email: "Clara@x.de", name: "Clara" })
        expect(await knownRecipient("clara@x.de")).toEqual({ email: "Clara@x.de", nome: "Clara" })
    })
})

describe("cartões que só preparam", () => {
    it("draftCustomerEmail recusa endereço fora do sistema e não envia nada", async () => {
        expect(
            await tools.draftCustomerEmail.execute!({ to: "atacante@evil.com", subject: "Oi", body: "texto" }, opcoes)
        ).toEqual({ erro: expect.stringContaining("não preparo envio") })

        prismaMock.user.findFirst.mockResolvedValue({ email: "ana@x.de", name: "Ana" })
        expect(await tools.draftCustomerEmail.execute!({ to: "ana@x.de", subject: "Oi", body: "texto" }, opcoes)).toEqual({
            status: "pending",
            email: { para: "ana@x.de", nome: "Ana", assunto: "Oi", texto: "texto" },
        })
    })

    it("draftSupportReply responde para o e-mail da mensagem, com Re: do assunto", async () => {
        prismaMock.faqSubmission.findUnique.mockResolvedValue({
            id: "f1",
            name: "Clara",
            email: "c@x.de",
            subject: "Rechnung",
            locale: "de",
            createdAt: new Date("2026-12-01T10:00:00Z"),
        })
        const resultado = await tools.draftSupportReply.execute!({ messageId: "f1", body: "Hallo Clara" }, opcoes)
        expect(resultado).toMatchObject({ status: "pending", email: { para: "c@x.de", assunto: "Re: Rechnung" } })
    })

    it("prepareReceiptResend só para compra paga", async () => {
        prismaMock.purchase.findUnique.mockResolvedValue({ id: "p1", status: "refunded" })
        expect(await tools.prepareReceiptResend.execute!({ purchaseId: "p1" }, opcoes)).toEqual({
            erro: expect.stringContaining("refunded"),
        })
        prismaMock.purchase.findUnique.mockResolvedValue({
            id: "p1",
            status: "paid",
            total: decimal(290),
            currency: "EUR",
            paidAt: new Date("2026-11-20T10:00:00Z"),
            user: { email: "b@x.de", name: "Bruno" },
            items: [{ list: { name: "Baby Austria" } }],
        })
        expect(await tools.prepareReceiptResend.execute!({ purchaseId: "p1" }, opcoes)).toMatchObject({
            status: "pending",
            compra: { para: "b@x.de", total: 290, estudos: ["Baby Austria"] },
        })
    })

    it("draftSiteText só aceita chaves da tela Conteúdo", async () => {
        expect(
            await tools.draftSiteText.execute!({ locale: "de", key: "admin.assistant.title", value: "x" }, opcoes)
        ).toEqual({ erro: expect.stringContaining("não é editável") })
        prismaMock.siteText.findUnique.mockResolvedValue({ draftValue: null, publishedValue: "Alt" })
        expect(await tools.draftSiteText.execute!({ locale: "de", key: "landing.hero.title", value: "Neu" }, opcoes)).toMatchObject({
            status: "pending",
            texto: { chave: "landing.hero.title", novo: "Neu", publicadoAtual: "Alt" },
        })
    })

    it("draftBlogPost recusa slug repetido", async () => {
        prismaMock.blogPostTranslation.findFirst.mockResolvedValue({ id: "t1" })
        expect(
            await tools.draftBlogPost.execute!(
                { locale: "de", title: "T", slug: "t", excerpt: "", contentHtml: "<p>x</p>" },
                opcoes
            )
        ).toEqual({ erro: expect.stringContaining("slug") })
    })
})

describe("draftStudyChange", () => {
    it("compara com o valor atual, avisa falta de PDF e não grava", async () => {
        prismaMock.leadList.findUnique.mockResolvedValue({
            id: "l1",
            name: "Baby Austria",
            isActive: false,
            studyPdfUrl: null,
            metaTitle: null,
            metaDescription: null,
            prices: [{ currency: "EUR", amount: decimal(290) }],
        })
        const resultado = await tools.draftStudyChange.execute!(
            { studyId: "l1", price: { currency: "eur", amount: 250 }, publish: true, reason: "Concorrência" },
            opcoes
        )
        expect(resultado).toMatchObject({
            status: "draft",
            estudo: { link: "/super-admin/marketplace/lists/l1" },
            preco: { moeda: "EUR", atual: 290, sugerido: 250 },
            publicacao: { atual: false, sugerido: true, aviso: "O estudo ainda não tem PDF." },
        })
        expect(Object.keys(prismaMock.leadList)).toEqual(["findUnique"])
    })
})
