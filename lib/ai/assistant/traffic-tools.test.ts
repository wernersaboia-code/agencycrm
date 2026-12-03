import { beforeEach, describe, expect, it, vi } from "vitest"

const umamiMock = vi.hoisted(() => vi.fn())
const gscMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/analytics/umami-web-analytics", () => ({ getUmamiWebAnalytics: umamiMock }))
vi.mock("@/lib/analytics/google-search-console", () => ({ getGoogleSearchConsoleAnalytics: gscMock }))

import { buildTrafficTools, meiaNoiteEmSaoPaulo, trafficWindow } from "./traffic-tools"

// 02.12.2026 às 21:30:45 em São Paulo (00:30 do dia 03 em UTC): o "hoje"
// precisa ser o dia 02, não o dia do UTC.
const AGORA = new Date("2026-12-03T00:30:45.123Z")
const tools = buildTrafficTools(() => AGORA)
const opcoes = { toolCallId: "t1", messages: [] } as never

const linha = (label: string, pageviews: number, visitors: number) => ({ label, pageviews, visitors })

function umamiPronto(extra: Record<string, unknown> = {}) {
    return {
        status: "ready",
        periodDays: 1,
        pageviews: 42,
        visitors: 17,
        daily: [{ label: "09:00", timestamp: "", pageviews: 5, visitors: 3 }],
        allPages: Array.from({ length: 30 }, (_, i) => linha(`/p${i}`, 30 - i, 1)),
        allReferrers: [linha("Direto", 20, 9), linha("google.com", 15, 6)],
        allCountries: [linha("BR", 30, 12)],
        allDevices: [linha("Desktop", 30, 10)],
        studies: [{ slug: "baby-toddler-austria", pageviews: 4, visitors: 2, porIdioma: { de: 4 } }],
        ...extra,
    }
}

beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, "error").mockImplementation(() => {})
})

describe("trafficWindow", () => {
    it("hoje vai da meia-noite de São Paulo até agora, no minuto", () => {
        expect(meiaNoiteEmSaoPaulo("2026-12-02").toISOString()).toBe("2026-12-02T03:00:00.000Z")
        expect(trafficWindow("today", AGORA)).toEqual({
            days: 1,
            janela: { since: "2026-12-02T03:00:00.000Z", until: "2026-12-03T00:30:00.000Z" },
        })
    })

    it("ontem é o dia anterior inteiro; os demais seguem a tela", () => {
        expect(trafficWindow("yesterday", AGORA)).toEqual({
            days: 1,
            janela: { since: "2026-12-01T03:00:00.000Z", until: "2026-12-02T03:00:00.000Z" },
        })
        expect(trafficWindow("last_7_days", AGORA)).toEqual({ days: 7 })
        expect(trafficWindow("last_90_days", AGORA)).toEqual({ days: 90 })
    })
})

describe("getSiteTraffic", () => {
    it("responde hoje com totais, série por hora e listas curtas", async () => {
        umamiMock.mockResolvedValue(umamiPronto())

        const resultado = (await tools.getSiteTraffic.execute!({ period: "today", country: "br" }, opcoes)) as Record<string, unknown>

        expect(umamiMock).toHaveBeenCalledWith(
            { days: 1, study: undefined, path: undefined, country: "BR" },
            { since: "2026-12-02T03:00:00.000Z", until: "2026-12-03T00:30:00.000Z" }
        )
        expect(resultado).toMatchObject({
            periodo: { nome: "today", de: "2026-12-02 00:00", ate: "2026-12-02 21:30", fuso: "America/Sao_Paulo" },
            visualizacoes: 42,
            visitantes: 17,
            serie: [{ hora: "09:00", visualizacoes: 5, visitantes: 3 }],
            origens: [
                { item: "Direto", visualizacoes: 20, visitantes: 9 },
                { item: "google.com", visualizacoes: 15, visitantes: 6 },
            ],
            estudosMaisVistos: [{ estudo: "baby-toddler-austria", visualizacoes: 4, visitantes: 2 }],
        })
        expect(resultado.topPaginas).toHaveLength(10)
    })

    it("90 dias vem sem série", async () => {
        umamiMock.mockResolvedValue(umamiPronto())
        const resultado = (await tools.getSiteTraffic.execute!({ period: "last_90_days" }, opcoes)) as Record<string, unknown>
        expect(umamiMock.mock.calls[0][1]).toBeUndefined()
        expect(resultado.serie).toBeUndefined()
        expect(resultado.periodo).toEqual({ nome: "last_90_days", dias: 90, ate: "agora" })
    })

    it("explica quando o Umami não está configurado ou falha", async () => {
        umamiMock.mockResolvedValue(umamiPronto({ status: "not_configured" }))
        expect(await tools.getSiteTraffic.execute!({ period: "today" }, opcoes)).toEqual({
            erro: expect.stringContaining("UMAMI_DATABASE_URL"),
        })
        umamiMock.mockRejectedValue(new Error("banco fora"))
        expect(await tools.getSiteTraffic.execute!({ period: "today" }, opcoes)).toEqual({
            erro: "Não foi possível consultar o Umami agora.",
        })
    })
})

describe("getSearchPerformance", () => {
    const busca = (label: string, clicks: number) => ({ label, clicks, impressions: clicks * 20, ctr: 0.05, position: 12.345 })

    it("resume cliques, impressões, CTR, posição e as principais consultas", async () => {
        gscMock.mockResolvedValue({
            status: "ready",
            siteUrl: "sc-domain:easyprospect.com.br",
            clicks: 22,
            impressions: 1000,
            ctr: 0.022,
            position: 30.46,
            daily: [
                { ...busca("x", 1), date: "2026-12-01" },
                { ...busca("x", 1), date: "2026-11-04" },
            ],
            queries: Array.from({ length: 40 }, (_, i) => busca(`consulta ${i}`, 40 - i)),
            pages: [busca("https://www.easyprospect.com.br/de", 5)],
            countries: [busca("deu", 9)],
            devices: [busca("DESKTOP", 15)],
        })

        const resultado = (await tools.getSearchPerformance.execute!({ days: 28 }, opcoes)) as Record<string, unknown>

        expect(gscMock).toHaveBeenCalledWith(28)
        expect(resultado).toMatchObject({
            periodo: { dias: 28, de: "2026-11-04", ate: "2026-12-01" },
            cliques: 22,
            impressoes: 1000,
            ctrPercentual: 2.2,
            posicaoMedia: 30.5,
            principaisPaginas: [
                { item: "https://www.easyprospect.com.br/de", cliques: 5, impressoes: 100, ctrPercentual: 5, posicao: 12.3 },
            ],
        })
        expect(resultado.principaisConsultas).toHaveLength(15)
    })

    it("diferencia credencial faltando, conta não conectada e falha", async () => {
        gscMock.mockResolvedValue({ status: "not_configured" })
        expect(await tools.getSearchPerformance.execute!({ days: 28 }, opcoes)).toEqual({
            erro: expect.stringContaining("GOOGLE_SEARCH_CONSOLE_CLIENT_ID"),
        })
        gscMock.mockResolvedValue({ status: "not_connected" })
        expect(await tools.getSearchPerformance.execute!({ days: 28 }, opcoes)).toEqual({
            erro: expect.stringContaining("/super-admin/search-console"),
        })
        gscMock.mockResolvedValue({ status: "error" })
        expect(await tools.getSearchPerformance.execute!({ days: 28 }, opcoes)).toEqual({
            erro: expect.stringContaining("Não foi possível"),
        })
    })
})
