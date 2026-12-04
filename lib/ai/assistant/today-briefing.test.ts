import { beforeEach, describe, expect, it, vi } from "vitest"

const prismaMock = vi.hoisted(() => ({
    purchase: { count: vi.fn(), findMany: vi.fn() },
    faqSubmission: { findMany: vi.fn() },
    auditLog: { findMany: vi.fn() },
    assistantBriefing: { findUnique: vi.fn(), upsert: vi.fn() },
}))
const gscMock = vi.hoisted(() => vi.fn())
const generateTextMock = vi.hoisted(() => vi.fn())
const rateLimitMock = vi.hoisted(() => vi.fn())
const aiConfiguredMock = vi.hoisted(() => vi.fn())
const comprasMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }))
vi.mock("@/lib/analytics/google-search-console", () => ({ getGoogleSearchConsoleAnalytics: gscMock }))
vi.mock("@/lib/ai/model", () => ({ getUtilityModel: () => "modelo", isAiConfigured: aiConfiguredMock }))
vi.mock("./rate-limit", () => ({ checkAssistantRateLimit: rateLimitMock }))
vi.mock("@/lib/checkout/checkout-abandonado", () => ({
    ABANDONO_APOS_MS: 30 * 60 * 1000,
    comprasNaoConcluidas: comprasMock,
}))
vi.mock("ai", async (original) => ({
    ...(await original<typeof import("ai")>()),
    generateText: generateTextMock,
}))

import {
    buildFallbackBriefing,
    citesNewNumber,
    collectTodaySignals,
    loadTodayBriefing,
    sanitizeModelBriefing,
    type TodaySignal,
} from "./today-briefing"

const t = (key: string, values?: Record<string, string | number>) =>
    values ? `${key} ${JSON.stringify(values)}` : key
const NOW = new Date("2026-12-03T15:00:00.000Z")

const pagamento: TodaySignal = {
    id: "failed_payment",
    kind: "failed_payment",
    title: "2 pagamentos falharam",
    facts: ["HoReCa Alemanha — 49,00 € (stripe, 2026-12-02)"],
    severity: 4,
    url: "/super-admin/marketplace/purchases",
}
const vendas: TodaySignal = {
    id: "sales",
    kind: "sales",
    title: "1 compra paga desde ontem",
    facts: ["Baby Áustria — 39,00 €"],
    severity: 2,
    url: "/super-admin/marketplace/purchases",
}

function semSinais() {
    prismaMock.purchase.count.mockResolvedValue(0)
    prismaMock.purchase.findMany.mockResolvedValue([])
    prismaMock.faqSubmission.findMany.mockResolvedValue([])
    prismaMock.auditLog.findMany.mockResolvedValue([])
    gscMock.mockResolvedValue({ status: "not_configured" })
    comprasMock.mockResolvedValue([])
}

beforeEach(() => {
    vi.clearAllMocks()
    semSinais()
    aiConfiguredMock.mockReturnValue(true)
    rateLimitMock.mockResolvedValue("allowed")
    prismaMock.assistantBriefing.findUnique.mockResolvedValue(null)
    prismaMock.assistantBriefing.upsert.mockResolvedValue({})
})

describe("citesNewNumber", () => {
    it("aceita números que estão nos fatos, em qualquer formato", () => {
        expect(citesNewNumber("Foram 2 falhas de 49,00 €", ["2 pagamentos", "49,00 €"])).toBe(false)
        expect(citesNewNumber("Two failures of €49.00", ["2 payments", "€49.00"])).toBe(false)
        expect(citesNewNumber("Sem números aqui", ["2 pagamentos"])).toBe(false)
    })

    it("acusa número inventado", () => {
        expect(citesNewNumber("Perda de 300 €", ["49,00 €"])).toBe(true)
        expect(citesNewNumber("cresceu 15%", ["caiu 30%"])).toBe(true)
    })
})

describe("sanitizeModelBriefing", () => {
    it("título, fatos e link vêm do sinal; número inventado vira genérico", () => {
        const briefing = sanitizeModelBriefing(
            {
                summary: "Dia com 2 falhas de pagamento.",
                items: [
                    { signalId: "failed_payment", why: "Clientes perdendo 500 €.", nextStep: "Veja o provedor." },
                    { signalId: "failed_payment", why: "repetido", nextStep: "repetido" },
                    { signalId: "inventado", why: "x", nextStep: "y" },
                ],
            },
            [pagamento, vendas]
        )
        expect(briefing.summary).toBe("Dia com 2 falhas de pagamento.")
        expect(briefing.items).toEqual([
            {
                signalId: "failed_payment",
                kind: "failed_payment",
                title: pagamento.title,
                facts: pagamento.facts,
                why: null,
                nextStep: "Veja o provedor.",
                url: pagamento.url,
            },
        ])
    })

    it("resumo com número fora dos fatos vira genérico", () => {
        const briefing = sanitizeModelBriefing(
            { summary: "Faturou 9.999 € hoje.", items: [{ signalId: "sales", why: "Venda nova.", nextStep: "Confira." }] },
            [vendas]
        )
        expect(briefing.summary).toBeNull()
    })

    it("IA sem nenhum sinal válido: versão sem IA", () => {
        const briefing = sanitizeModelBriefing({ summary: "Oi", items: [] }, [pagamento])
        expect(briefing).toEqual(buildFallbackBriefing([pagamento]))
    })
})

describe("collectTodaySignals", () => {
    it("sem nada acontecendo, nenhum sinal", async () => {
        expect(await collectTodaySignals({ now: NOW, t, bcp47: "pt-BR" })).toEqual([])
    })

    it("ordena por gravidade, ignora teste e não manda nome nem e-mail de comprador", async () => {
        prismaMock.purchase.count.mockImplementation(async ({ where }) => (where.status === "failed" ? 1 : 1))
        prismaMock.purchase.findMany.mockImplementation(async ({ where }) => [
            {
                total: where.status === "failed" ? 49 : 39,
                currency: "EUR",
                provider: "stripe",
                createdAt: new Date("2026-12-02T12:00:00Z"),
                items: [{ list: { name: where.status === "failed" ? "HoReCa Alemanha" : "Baby Áustria" } }],
            },
        ])
        const sinais = await collectTodaySignals({ now: NOW, t, bcp47: "pt-BR" })
        expect(sinais.map((s) => s.kind)).toEqual(["failed_payment", "sales"])
        for (const call of prismaMock.purchase.findMany.mock.calls) {
            expect(call[0].where.isTest).toBe(false)
            expect(call[0].select.buyerEmail).toBeUndefined()
            expect(call[0].select.buyerName).toBeUndefined()
        }
        // vendas desde a meia-noite de ontem em São Paulo
        const vendasCall = prismaMock.purchase.findMany.mock.calls.find((c) => c[0].where.status === "paid")
        expect(vendasCall?.[0].where.paidAt.gte.toISOString()).toBe("2026-12-02T03:00:00.000Z")
        expect(sinais[0].facts[0]).toContain("HoReCa Alemanha")
    })

    it("compra não concluída: pendentes de meia hora a 3 dias atrás, sem nome nem e-mail nos fatos", async () => {
        comprasMock.mockResolvedValue([
            {
                id: "p1",
                total: 49,
                currency: "EUR",
                provider: "stripe",
                createdAt: new Date("2026-12-03T12:00:00Z"),
                buyerEmail: "kai@beispiel.de",
                buyerName: "Kai Beispiel",
                user: { email: "kai@beispiel.de", name: "Kai Beispiel" },
                items: [{ list: { name: "HoReCa Alemanha" } }],
            },
        ])
        const [sinal] = await collectTodaySignals({ now: NOW, t, bcp47: "pt-BR" })
        expect(sinal.kind).toBe("abandoned_checkout")
        expect(sinal.severity).toBe(4)
        expect(sinal.facts[0]).toContain("HoReCa Alemanha")
        expect(sinal.facts.join(" ")).not.toContain("Kai")
        expect(sinal.facts.join(" ")).not.toContain("beispiel")
        expect(comprasMock).toHaveBeenCalledWith({
            desde: new Date("2026-11-30T15:00:00.000Z"),
            ate: new Date("2026-12-03T14:30:00.000Z"),
            status: ["pending"],
        })
    })

    it("suporte: só mensagens sem resposta registrada", async () => {
        prismaMock.faqSubmission.findMany.mockResolvedValue([
            { id: "m1", subject: "Preço do estudo", createdAt: new Date("2026-12-02T12:00:00Z") },
            { id: "m2", subject: "Já respondida", createdAt: new Date("2026-12-02T12:00:00Z") },
        ])
        prismaMock.auditLog.findMany.mockResolvedValue([{ targetId: "m2" }])
        const [sinal] = await collectTodaySignals({ now: NOW, t, bcp47: "pt-BR" })
        expect(sinal.kind).toBe("support")
        expect(sinal.title).toContain('"count":1')
        expect(sinal.facts[0]).toBe('"Preço do estudo" (2026-12-02)')
    })

    it("Search Console: queda de impressões vira sinal; os 2 últimos dias ficam de fora", async () => {
        const daily = Array.from({ length: 16 }, (_, i) => ({
            date: `2026-11-${String(17 + i).padStart(2, "0")}`,
            // 7 dias de 100, 7 de 40, e 2 dias incompletos com 0
            impressions: i < 7 ? 100 : i < 14 ? 40 : 0,
            clicks: 1,
        }))
        gscMock.mockResolvedValue({ status: "ready", daily })
        const [sinal] = await collectTodaySignals({ now: NOW, t, bcp47: "pt-BR" })
        expect(sinal.kind).toBe("search_drop")
        expect(sinal.title).toContain('"percent":60')
    })

    it("uma fonte que falha não esconde as outras", async () => {
        gscMock.mockRejectedValue(new Error("Google fora"))
        prismaMock.faqSubmission.findMany.mockResolvedValue([
            { id: "m1", subject: "Ajuda", createdAt: new Date("2026-12-02T12:00:00Z") },
        ])
        const sinais = await collectTodaySignals({ now: NOW, t, bcp47: "pt-BR" })
        expect(sinais.map((s) => s.kind)).toEqual(["support"])
    })
})

describe("loadTodayBriefing", () => {
    const base = { userId: "admin-1", userName: "Werner", locale: "pt", bcp47: "pt-BR", t, now: NOW }

    function comFalha() {
        prismaMock.faqSubmission.findMany.mockResolvedValue([
            { id: "m1", subject: "Ajuda", createdAt: new Date("2026-12-02T12:00:00Z") },
        ])
    }

    it("cache do dia, mesmo idioma: devolve sem IA nem consulta", async () => {
        prismaMock.assistantBriefing.findUnique.mockResolvedValue({
            locale: "pt",
            source: "ai",
            payload: { summary: "Tudo calmo.", items: [] },
            generatedAt: new Date("2026-12-03T11:00:00Z"),
        })
        const briefing = await loadTodayBriefing(base)
        expect(briefing).toEqual({ summary: "Tudo calmo.", items: [], source: "ai", generatedAt: "2026-12-03T11:00:00.000Z" })
        expect(generateTextMock).not.toHaveBeenCalled()
        expect(prismaMock.faqSubmission.findMany).not.toHaveBeenCalled()
        expect(prismaMock.assistantBriefing.findUnique.mock.calls[0][0].where.userId_date.date).toBe("2026-12-03")
    })

    it("com sinais e IA: grava a versão da IA no cache do dia", async () => {
        comFalha()
        generateTextMock.mockResolvedValue({
            output: { summary: "Uma mensagem esperando.", items: [{ signalId: "support", why: "Cliente aguardando.", nextStep: "Responda." }] },
            usage: { inputTokens: 10, outputTokens: 5 },
        })
        const briefing = await loadTodayBriefing(base)
        expect(briefing.source).toBe("ai")
        expect(briefing.items[0].why).toBe("Cliente aguardando.")
        const upsert = prismaMock.assistantBriefing.upsert.mock.calls[0][0]
        expect(upsert.create).toMatchObject({ userId: "admin-1", date: "2026-12-03", locale: "pt", source: "ai" })
    })

    it("IA falha: sai a versão sem IA com os mesmos sinais", async () => {
        comFalha()
        generateTextMock.mockRejectedValue(new Error("OpenRouter fora"))
        const briefing = await loadTodayBriefing(base)
        expect(briefing.source).toBe("fallback")
        expect(briefing.summary).toBeNull()
        expect(briefing.items.map((i) => i.kind)).toEqual(["support"])
    })

    it("limite de uso estourado: não chama a IA", async () => {
        comFalha()
        rateLimitMock.mockResolvedValue("limited")
        const briefing = await loadTodayBriefing(base)
        expect(generateTextMock).not.toHaveBeenCalled()
        expect(briefing.source).toBe("fallback")
    })

    it("Atualizar que falha mantém o resumo da IA que já estava", async () => {
        comFalha()
        prismaMock.assistantBriefing.findUnique.mockResolvedValue({
            locale: "pt",
            source: "ai",
            payload: { summary: "Resumo de antes.", items: [] },
            generatedAt: new Date("2026-12-03T11:00:00Z"),
        })
        generateTextMock.mockRejectedValue(new Error("OpenRouter fora"))
        const briefing = await loadTodayBriefing({ ...base, regenerate: true })
        expect(briefing.summary).toBe("Resumo de antes.")
        expect(prismaMock.assistantBriefing.upsert).not.toHaveBeenCalled()
    })

    it("cache em outro idioma é refeito", async () => {
        prismaMock.assistantBriefing.findUnique.mockResolvedValue({
            locale: "de",
            source: "fallback",
            payload: { summary: null, items: [] },
            generatedAt: new Date("2026-12-03T14:59:00Z"),
        })
        await loadTodayBriefing(base)
        expect(prismaMock.assistantBriefing.upsert).toHaveBeenCalled()
    })
})
