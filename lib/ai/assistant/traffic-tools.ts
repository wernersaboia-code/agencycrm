import { tool } from "ai"
import { z } from "zod"
import { getUmamiWebAnalytics, type UmamiWindow } from "@/lib/analytics/umami-web-analytics"
import { getGoogleSearchConsoleAnalytics, type SearchConsoleRow } from "@/lib/analytics/google-search-console"
import type { VercelAnalyticsFilters, VercelAnalyticsRow } from "@/lib/analytics/vercel-web-analytics"
import { hojeEmSaoPaulo } from "./today"

/**
 * Ferramentas de leitura de audiência do assistente: Umami (visitas) e Google
 * Search Console (busca orgânica). Usam as mesmas funções das telas
 * /super-admin/web-analytics e /super-admin/search-console, então os números
 * batem com o que o admin vê lá — inclusive sem as visitas da equipe, que o
 * script do site já deixa de enviar (lib/analytics/trafego-interno.ts).
 *
 * Devolvem um resumo enxuto: o modelo não precisa das listas de 100 linhas.
 */

export const TRAFFIC_PERIODS = ["today", "yesterday", "last_7_days", "last_30_days", "last_90_days"] as const
export type TrafficPeriod = (typeof TRAFFIC_PERIODS)[number]

const FUSO = "America/Sao_Paulo"
const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Meia-noite de um dia (AAAA-MM-DD) em São Paulo, em UTC. O Brasil não tem
 * horário de verão desde 2019: o fuso é sempre UTC-3.
 */
export function meiaNoiteEmSaoPaulo(dia: string): Date {
    return new Date(`${dia}T03:00:00.000Z`)
}

/** Janela e granularidade de cada período, com "hoje" no fuso de São Paulo. */
export function trafficWindow(
    periodo: TrafficPeriod,
    agora: Date
): { days: VercelAnalyticsFilters["days"]; janela?: UmamiWindow } {
    if (periodo === "today" || periodo === "yesterday") {
        const hoje = meiaNoiteEmSaoPaulo(hojeEmSaoPaulo(agora))
        // Arredonda para o minuto: a chave do cache não muda a cada milissegundo.
        const agoraNoMinuto = new Date(Math.floor(agora.getTime() / 60_000) * 60_000)
        const janela =
            periodo === "today"
                ? { since: hoje.toISOString(), until: agoraNoMinuto.toISOString() }
                : { since: new Date(hoje.getTime() - DAY_MS).toISOString(), until: hoje.toISOString() }
        return { days: 1, janela }
    }
    return { days: periodo === "last_7_days" ? 7 : periodo === "last_30_days" ? 30 : 90 }
}

function linhas(rows: VercelAnalyticsRow[], limite: number) {
    return rows.slice(0, limite).map((row) => ({ item: row.label, visualizacoes: row.pageviews, visitantes: row.visitors }))
}

function linhasDeBusca(rows: SearchConsoleRow[], limite: number) {
    return rows.slice(0, limite).map((row) => ({
        item: row.label,
        cliques: row.clicks,
        impressoes: row.impressions,
        ctrPercentual: Math.round(row.ctr * 10_000) / 100,
        posicao: Math.round(row.position * 10) / 10,
    }))
}

/** Converte o horário de São Paulo para exibir: AAAA-MM-DD HH:mm. */
function horarioSP(iso: string): string {
    const partes = new Intl.DateTimeFormat("en-CA", {
        timeZone: FUSO,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
    }).formatToParts(new Date(iso))
    const p = Object.fromEntries(partes.map((parte) => [parte.type, parte.value]))
    return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`
}

export function buildTrafficTools(agora: () => Date = () => new Date()) {
    return {
        getSiteTraffic: tool({
            description:
                "Audiência do site (Umami): visualizações de página, visitantes, série por hora ou por dia, páginas mais vistas, origens do tráfego, países, dispositivos e estudos mais visitados. As visitas da equipe já ficam fora. 'today' vai da meia-noite de São Paulo até agora; 'yesterday' é o dia anterior inteiro; os demais são os últimos N dias até agora, como na tela de Web Analytics.",
            inputSchema: z.object({
                period: z.enum(TRAFFIC_PERIODS).default("today"),
                study: z.string().trim().max(200).optional().describe("Slug de um estudo: soma as páginas dele em todos os idiomas."),
                path: z.string().trim().max(200).optional().describe("Caminho exato de uma página, ex.: /de/catalog."),
                country: z.string().trim().length(2).optional().describe("Código ISO de 2 letras do país do visitante, ex.: BR, DE."),
            }),
            execute: async ({ period, study, path, country }) => {
                try {
                    const { days, janela } = trafficWindow(period, agora())
                    const filtros: VercelAnalyticsFilters = { days, study, path, country: country?.toUpperCase() }
                    const dados = await getUmamiWebAnalytics(filtros, janela)

                    if (dados.status === "not_configured") {
                        return { erro: "O Umami não está configurado neste servidor (falta UMAMI_DATABASE_URL)." }
                    }
                    if (dados.status === "error") {
                        return { erro: "Não foi possível consultar o Umami agora." }
                    }

                    const porHora = days === 1
                    return {
                        fonte: "Umami (sem as visitas da equipe)",
                        periodo: janela
                            ? { nome: period, de: horarioSP(janela.since), ate: horarioSP(janela.until), fuso: FUSO }
                            : { nome: period, dias: days, ate: "agora" },
                        filtros: { estudo: study ?? null, pagina: path ?? null, pais: filtros.country ?? null },
                        visualizacoes: dados.pageviews,
                        visitantes: dados.visitors,
                        observacao:
                            "Visitante é a sessão do Umami: a mesma pessoa conta uma vez no período, salvo se trocar de navegador.",
                        // 90 dias de série é ruído para o modelo; os totais bastam.
                        serie:
                            days === 90
                                ? undefined
                                : dados.daily.map((ponto) => ({
                                      [porHora ? "hora" : "dia"]: ponto.label,
                                      visualizacoes: ponto.pageviews,
                                      visitantes: ponto.visitors,
                                  })),
                        topPaginas: linhas(dados.allPages, 10),
                        origens: linhas(dados.allReferrers, 8),
                        paises: linhas(dados.allCountries, 8),
                        dispositivos: linhas(dados.allDevices, 4),
                        estudosMaisVistos: dados.studies.slice(0, 8).map((estudo) => ({
                            estudo: estudo.slug,
                            visualizacoes: estudo.pageviews,
                            visitantes: estudo.visitors,
                        })),
                    }
                } catch (error) {
                    console.error("[assistente] ferramenta getSiteTraffic falhou:", error instanceof Error ? error.message : error)
                    return { erro: "Não foi possível consultar o Umami agora." }
                }
            },
        }),

        getSearchPerformance: tool({
            description:
                "Desempenho na busca orgânica do Google (Search Console): cliques, impressões, CTR, posição média, principais consultas, páginas, países e dispositivos. O Google consolida com atraso: o período termina ontem e os últimos 2 a 3 dias podem estar incompletos. Não existe dado de hoje.",
            inputSchema: z.object({
                days: z.number().int().min(1).max(90).default(28).describe("Tamanho do período em dias, terminando ontem."),
            }),
            execute: async ({ days }) => {
                try {
                    const dados = await getGoogleSearchConsoleAnalytics(days)
                    if (dados.status === "not_configured") {
                        return {
                            erro: "O Search Console não está configurado neste servidor (faltam GOOGLE_SEARCH_CONSOLE_CLIENT_ID e GOOGLE_SEARCH_CONSOLE_CLIENT_SECRET).",
                        }
                    }
                    if (dados.status === "not_connected") {
                        return {
                            erro: "Nenhuma conta Google está conectada ao Search Console. Conecte em /super-admin/search-console.",
                        }
                    }
                    if (dados.status === "error") {
                        return { erro: "Não foi possível consultar o Search Console agora (a conexão com o Google pode ter expirado)." }
                    }

                    const dias = dados.daily.map((ponto) => ponto.date).filter(Boolean).sort()
                    return {
                        fonte: "Google Search Console",
                        site: dados.siteUrl ?? null,
                        periodo: { dias: days, de: dias[0] ?? null, ate: dias.at(-1) ?? null },
                        cliques: dados.clicks,
                        impressoes: dados.impressions,
                        ctrPercentual: Math.round(dados.ctr * 10_000) / 100,
                        posicaoMedia: Math.round(dados.position * 10) / 10,
                        principaisConsultas: linhasDeBusca(dados.queries, 15),
                        principaisPaginas: linhasDeBusca(dados.pages, 10),
                        paises: linhasDeBusca(dados.countries, 6),
                        dispositivos: linhasDeBusca(dados.devices, 3),
                    }
                } catch (error) {
                    console.error(
                        "[assistente] ferramenta getSearchPerformance falhou:",
                        error instanceof Error ? error.message : error
                    )
                    return { erro: "Não foi possível consultar o Search Console agora." }
                }
            },
        }),
    }
}
