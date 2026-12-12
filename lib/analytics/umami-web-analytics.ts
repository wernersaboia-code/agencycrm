import "server-only"

import { Pool } from "pg"
import { unstable_cache } from "next/cache"
import { agruparPorEstudo, paginasDoEstudo } from "@/lib/analytics/visitas-por-estudo"
import { REGEX_CHECKOUT, REGEX_FICHA } from "@/lib/analytics/funil"
import { DOMINIOS_DE_IA, agruparPorAssistente } from "@/lib/analytics/origens-ia"
import { DOMINIOS_PROPRIOS, condicaoDeTrafego, type TipoDeTrafego } from "@/lib/analytics/trafego-robo"
import type {
    VercelAnalyticsFilters,
    VercelAnalyticsRow,
    VercelWebAnalyticsData,
} from "@/lib/analytics/vercel-web-analytics"

/**
 * Audiência do site lida do Umami da VPS production-01.
 *
 * Desde 30.11.2026 o site roda na VPS, onde o Vercel Web Analytics não existe.
 * O Umami já rodava lá para o storyverse; a Easy Prospect ganhou um site
 * próprio nele, e o script é servido pelo próprio domínio (/u/script.js, pelo
 * Caddy), com a mesma regra de não contar a equipe (trafego-interno.ts).
 *
 * A leitura é direta no banco do Umami, com um usuário só de leitura
 * (`easyprospect_ro`) que enxerga duas views já filtradas pelo site da Easy
 * Prospect — ep_website_event e ep_session —, e nada das tabelas originais nem
 * das visitas do storyverse.
 *
 * Devolve o MESMO formato do módulo da Vercel, para a tela do admin não mudar.
 * Visitante aqui é a sessão do Umami (hash de IP + navegador, com sal que muda
 * todo mês): quem volta no mesmo mês conta uma vez no período.
 */

const FUSO = "America/Fortaleza"

let pool: Pool | null = null

function getPool(url: string) {
    pool ??= new Pool({ connectionString: url, max: 3, idleTimeoutMillis: 30_000, statement_timeout: 8_000 })
    return pool
}

type Linha = { label: string | null; pageviews: string | number; visitors: string | number }

/** Coluna de cada dimensão, sempre de `e` (evento) ou `s` (sessão). */
const COLUNAS = {
    path: "e.url_path",
    country: "s.country",
    referrer: "e.referrer_domain",
    device: "s.device",
    browser: "s.browser",
    os: "s.os",
} as const

type Dimensao = keyof typeof COLUNAS

const ROTULO_VAZIO: Record<Dimensao, string> = {
    path: "Página não identificada",
    country: "País não identificado",
    referrer: "Direto",
    device: "Dispositivo desconhecido",
    browser: "Navegador desconhecido",
    os: "Sistema operacional desconhecido",
}

/** Nomes do Umami ("edge-chromium", "crios") no formato que a tela já mostrava. */
const NAVEGADORES: Record<string, string> = {
    chrome: "Chrome",
    crios: "Chrome (iOS)",
    "edge-chromium": "Edge",
    edge: "Edge",
    "edge-ios": "Edge (iOS)",
    firefox: "Firefox",
    fxios: "Firefox (iOS)",
    safari: "Safari",
    ios: "Safari (iOS)",
    "ios-webview": "WebView (iOS)",
    opera: "Opera",
    samsung: "Samsung Internet",
    "chromium-webview": "WebView (Android)",
    facebook: "Facebook",
    instagram: "Instagram",
    yandexbrowser: "Yandex",
}

const DISPOSITIVOS: Record<string, string> = {
    desktop: "Desktop",
    laptop: "Laptop",
    mobile: "Mobile",
    tablet: "Tablet",
}

function rotular(dimensao: Dimensao, valor: string | null): string {
    const limpo = valor?.trim()
    if (!limpo) return ROTULO_VAZIO[dimensao]
    if (dimensao === "browser") return NAVEGADORES[limpo] ?? limpo
    if (dimensao === "device") return DISPOSITIVOS[limpo] ?? limpo
    if (dimensao === "country") return limpo.toUpperCase()
    return limpo
}

/** Volta do rótulo exibido para o valor gravado no Umami (filtros vêm da tela). */
function valorGravado(dimensao: Dimensao, rotulo: string): string | null {
    if (rotulo === ROTULO_VAZIO[dimensao]) return null
    const mapa = dimensao === "browser" ? NAVEGADORES : dimensao === "device" ? DISPOSITIVOS : null
    const achado = mapa && Object.entries(mapa).find(([, nome]) => nome === rotulo)?.[0]
    return achado ?? rotulo
}

class Consulta {
    readonly condicoes: string[] = []
    readonly valores: unknown[] = []
    private readonly desde: string

    constructor(desde: Date, ate: Date) {
        this.condicoes.push("e.event_type = 1")
        this.desde = this.param(desde)
        this.condicoes.push(`e.created_at >= ${this.desde}`)
        this.condicoes.push(`e.created_at < ${this.param(ate)}`)
    }

    param(valor: unknown) {
        this.valores.push(valor)
        return `$${this.valores.length}`
    }

    igual(dimensao: Dimensao, rotulo: string | undefined) {
        if (!rotulo) return this
        const coluna = dimensao === "referrer" ? this.origem() : COLUNAS[dimensao]
        const valor = valorGravado(dimensao, rotulo)
        this.condicoes.push(valor === null ? `(${coluna} IS NULL OR ${coluna} = '')` : `${coluna} = ${this.param(valor)}`)
        return this
    }

    /** Pessoas, prováveis robôs ou tudo (lib/analytics/trafego-robo.ts). */
    trafego(tipo: TipoDeTrafego | undefined) {
        const condicao = condicaoDeTrafego("e.session_id", tipo, this.desde)
        if (condicao) this.condicoes.push(condicao)
        return this
    }

    paginas(caminhos: string[]) {
        this.condicoes.push(`e.url_path = ANY(${this.param(caminhos)})`)
        return this
    }

    /** Só páginas de estudo: /list/<slug> ou /<idioma>/list/<slug>. */
    soEstudos() {
        this.condicoes.push(`e.url_path ~ '^(/[a-z]{2})?/list/[^/]+$'`)
        return this
    }

    /** Origem externa; navegação dentro do próprio site conta como direta. */
    origem() {
        return `CASE WHEN e.referrer_domain = ANY(${this.param(DOMINIOS_PROPRIOS)}) THEN NULL ELSE e.referrer_domain END`
    }

    get where() {
        return this.condicoes.join(" AND ")
    }
}

const FROM = "FROM ep_website_event e JOIN ep_session s ON s.session_id = e.session_id"

async function porDimensao(db: Pool, base: () => Consulta, dimensao: Dimensao, limite: number): Promise<VercelAnalyticsRow[]> {
    const q = base()
    const coluna = dimensao === "referrer" ? q.origem() : COLUNAS[dimensao]
    const { rows } = await db.query<Linha>(
        `SELECT ${coluna} AS label, count(*) AS pageviews, count(DISTINCT e.session_id) AS visitors
         ${FROM} WHERE ${q.where}
         GROUP BY 1 ORDER BY 2 DESC, 3 DESC LIMIT ${limite}`,
        q.valores
    )
    return rows.map((row) => ({
        label: rotular(dimensao, row.label),
        pageviews: Number(row.pageviews),
        visitors: Number(row.visitors),
    }))
}

function vazio(status: VercelWebAnalyticsData["status"], periodDays: number): VercelWebAnalyticsData {
    return {
        status,
        periodDays,
        pageviews: 0,
        visitors: 0,
        daily: [],
        topPages: [],
        countries: [],
        referrers: [],
        devices: [],
        browsers: [],
        operatingSystems: [],
        allPages: [],
        allCountries: [],
        allReferrers: [],
        allDevices: [],
        allBrowsers: [],
        allOperatingSystems: [],
        studies: [],
        filterOptions: { pages: [], countries: [], devices: [], browsers: [], referrers: [], studies: [] },
    }
}

function rotulos(linhas: VercelAnalyticsRow[]) {
    return linhas.map((linha) => linha.label)
}

/**
 * Janela exata, em ISO. Sem ela, vale "os últimos `days` dias até agora", como
 * na tela; com ela, dá para pedir "hoje desde a meia-noite" (o assistente).
 * `days` continua decidindo a granularidade da série (1 = por hora).
 */
export type UmamiWindow = { since: string; until: string }

const getCachedUmamiWebAnalytics = unstable_cache(
    async (filters: VercelAnalyticsFilters, janela?: UmamiWindow): Promise<VercelWebAnalyticsData> => {
        const url = process.env.UMAMI_DATABASE_URL
        if (!url) return vazio("not_configured", filters.days)

        const ate = janela ? new Date(janela.until) : new Date()
        const desde = janela ? new Date(janela.since) : new Date(ate.getTime() - filters.days * 24 * 60 * 60 * 1000)
        const db = getPool(url)

        const filtrada = () => {
            const q = new Consulta(desde, ate)
                .igual("path", filters.path)
                .igual("country", filters.country)
                .igual("device", filters.device)
                .igual("browser", filters.browser)
                .igual("referrer", filters.referrer)
                .trafego(filters.traffic)
            return filters.study ? q.paginas(paginasDoEstudo(filters.study)) : q
        }
        const semFiltro = () => new Consulta(desde, ate).trafego(filters.traffic)
        const temFiltro = Boolean(filters.path || filters.country || filters.device || filters.browser || filters.referrer || filters.study)

        try {
            const q = filtrada()
            const unidade = filters.days === 1 ? "hour" : "day"
            const fuso = q.param(FUSO)
            const serie = await db.query<{ bucket: Date; pageviews: string; visitors: string }>(
                `SELECT date_trunc('${unidade}', e.created_at AT TIME ZONE ${fuso}) AS bucket,
                        count(*) AS pageviews, count(DISTINCT e.session_id) AS visitors
                 ${FROM} WHERE ${q.where} GROUP BY 1 ORDER BY 1`,
                q.valores
            )
            const totais = filtrada()
            const total = await db.query<{ pageviews: string; visitors: string }>(
                `SELECT count(*) AS pageviews, count(DISTINCT e.session_id) AS visitors ${FROM} WHERE ${totais.where}`,
                totais.valores
            )

            const [paginas, paises, origens, dispositivos, navegadores, sistemas, paginasDeEstudo] = await Promise.all([
                porDimensao(db, filtrada, "path", 100),
                porDimensao(db, filtrada, "country", 100),
                porDimensao(db, filtrada, "referrer", 100),
                porDimensao(db, filtrada, "device", 50),
                porDimensao(db, filtrada, "browser", 50),
                porDimensao(db, filtrada, "os", 50),
                porDimensao(db, () => filtrada().soEstudos(), "path", 500),
            ])

            const opcoes = temFiltro
                ? await Promise.all([
                      porDimensao(db, semFiltro, "path", 100),
                      porDimensao(db, semFiltro, "country", 100),
                      porDimensao(db, semFiltro, "device", 50),
                      porDimensao(db, semFiltro, "referrer", 100),
                      porDimensao(db, semFiltro, "browser", 50),
                  ])
                : [paginas, paises, dispositivos, origens, navegadores]

            // O bucket vem como horário local "sem fuso" (AT TIME ZONE); o
            // rótulo é montado a partir dele sem nova conversão.
            const daily = serie.rows.map((row) => {
                const iso = new Date(row.bucket).toISOString()
                return {
                    label: filters.days === 1 ? iso.slice(11, 16) : iso.slice(0, 10),
                    timestamp: iso,
                    pageviews: Number(row.pageviews),
                    visitors: Number(row.visitors),
                }
            })
            const studies = agruparPorEstudo(paginasDeEstudo)

            return {
                status: "ready",
                periodDays: filters.days,
                pageviews: Number(total.rows[0]?.pageviews ?? 0),
                visitors: Number(total.rows[0]?.visitors ?? 0),
                daily,
                topPages: paginas.slice(0, 10),
                countries: paises.slice(0, 6),
                referrers: origens.slice(0, 10),
                devices: dispositivos.slice(0, 10),
                browsers: navegadores.slice(0, 10),
                operatingSystems: sistemas.slice(0, 10),
                allPages: paginas,
                allCountries: paises,
                allReferrers: origens,
                allDevices: dispositivos,
                allBrowsers: navegadores,
                allOperatingSystems: sistemas,
                studies,
                filterOptions: {
                    pages: rotulos(opcoes[0]),
                    countries: rotulos(opcoes[1]),
                    devices: rotulos(opcoes[2]),
                    referrers: rotulos(opcoes[3]),
                    browsers: rotulos(opcoes[4]),
                    studies: studies.map((study) => study.slug),
                },
            }
        } catch (error) {
            console.error("[umami-analytics] Falha ao consultar métricas:", error)
            return vazio("error", filters.days)
        }
    },
    ["umami-web-analytics-v2"],
    { revalidate: 60 }
)

export type UmamiFunil =
    | { status: "ready"; studyViews: number; addToCart: number; checkout: number; startPayment: number }
    | { status: "not_configured" | "error" }

/**
 * As quatro etapas do funil que vêm do Umami (ver lib/analytics/funil.ts), em
 * visitantes distintos nos últimos `days` dias. Só o período vale aqui: os
 * filtros de página, país etc. da tela não se aplicam ao funil.
 */
const getCachedUmamiFunil = unstable_cache(
    async (days: number, traffic?: TipoDeTrafego): Promise<UmamiFunil> => {
        const url = process.env.UMAMI_DATABASE_URL
        if (!url) return { status: "not_configured" }
        const ate = new Date()
        const desde = new Date(ate.getTime() - days * 24 * 60 * 60 * 1000)
        try {
            const { rows } = await getPool(url).query<Record<string, string>>(
                `SELECT
                    count(DISTINCT session_id) FILTER (WHERE event_type = 1 AND url_path ~ $3) AS fichas,
                    count(DISTINCT session_id) FILTER (WHERE event_type = 2 AND url_path !~ $4) AS carrinho,
                    count(DISTINCT session_id) FILTER (WHERE event_type = 1 AND url_path ~ $4) AS checkout,
                    count(DISTINCT session_id) FILTER (WHERE event_type = 2 AND url_path ~ $4) AS pagamento
                 FROM ep_website_event
                 WHERE created_at >= $1 AND created_at < $2
                 ${traffic ? `AND ${condicaoDeTrafego("session_id", traffic, "$1")}` : ""}`,
                [desde, ate, REGEX_FICHA, REGEX_CHECKOUT]
            )
            const linha = rows[0] ?? {}
            return {
                status: "ready",
                studyViews: Number(linha.fichas ?? 0),
                addToCart: Number(linha.carrinho ?? 0),
                checkout: Number(linha.checkout ?? 0),
                startPayment: Number(linha.pagamento ?? 0),
            }
        } catch (error) {
            console.error("[umami-analytics] Falha ao consultar o funil:", error)
            return { status: "error" }
        }
    },
    ["umami-funil-v2"],
    { revalidate: 60 }
)

export type UmamiOrigensDeIA =
    | {
          status: "ready"
          /** Sessões distintas que chegaram de algum assistente. */
          visitors: number
          /** Páginas abertas a partir do assistente (cada clique num link é uma entrada). */
          entries: number
          porAssistente: VercelAnalyticsRow[]
          paginas: VercelAnalyticsRow[]
      }
    | { status: "not_configured" | "error" }

/**
 * Visitas vindas de assistentes de IA nos últimos `days` dias (lista de
 * domínios em lib/analytics/origens-ia.ts). O Umami grava o referrer em cada
 * evento, e a navegação interna leva o próprio domínio como origem: filtrar
 * pelo domínio do assistente pega só a página de entrada, não o resto da
 * visita — daí "entradas" e não "visualizações". Como no funil, só o período
 * vale; os outros filtros da tela não se aplicam.
 */
const getCachedUmamiOrigensDeIA = unstable_cache(
    async (days: number): Promise<UmamiOrigensDeIA> => {
        const url = process.env.UMAMI_DATABASE_URL
        if (!url) return { status: "not_configured" }
        const ate = new Date()
        const desde = new Date(ate.getTime() - days * 24 * 60 * 60 * 1000)
        // String.raw mantém o `\.` (ponto literal) até o SQL; num template
        // comum ele viraria `.`, "qualquer caractere".
        const dominio = String.raw`regexp_replace(lower(referrer_domain), '^www\.', '')`
        const where = `event_type = 1 AND created_at >= $1 AND created_at < $2 AND ${dominio} = ANY($3)`
        const valores = [desde, ate, DOMINIOS_DE_IA]
        try {
            const db = getPool(url)
            const [total, porDominio, paginas] = await Promise.all([
                db.query<{ pageviews: string; visitors: string }>(
                    `SELECT count(*) AS pageviews, count(DISTINCT session_id) AS visitors FROM ep_website_event WHERE ${where}`,
                    valores
                ),
                db.query<Linha>(
                    `SELECT ${dominio} AS label, count(*) AS pageviews, count(DISTINCT session_id) AS visitors
                     FROM ep_website_event WHERE ${where} GROUP BY 1`,
                    valores
                ),
                db.query<Linha>(
                    `SELECT url_path AS label, count(*) AS pageviews, count(DISTINCT session_id) AS visitors
                     FROM ep_website_event WHERE ${where} GROUP BY 1 ORDER BY 3 DESC, 2 DESC LIMIT 50`,
                    valores
                ),
            ])
            const numerica = (linha: Linha): VercelAnalyticsRow => ({
                label: linha.label?.trim() || ROTULO_VAZIO.path,
                pageviews: Number(linha.pageviews),
                visitors: Number(linha.visitors),
            })
            return {
                status: "ready",
                visitors: Number(total.rows[0]?.visitors ?? 0),
                entries: Number(total.rows[0]?.pageviews ?? 0),
                porAssistente: agruparPorAssistente(porDominio.rows.map(numerica)),
                paginas: paginas.rows.map(numerica),
            }
        } catch (error) {
            console.error("[umami-analytics] Falha ao consultar origens de IA:", error)
            return { status: "error" }
        }
    },
    ["umami-origens-ia-v1"],
    { revalidate: 60 }
)

export async function getUmamiOrigensDeIA(days: number): Promise<UmamiOrigensDeIA> {
    return getCachedUmamiOrigensDeIA(days)
}

export async function getUmamiFunil(days: number, traffic?: TipoDeTrafego): Promise<UmamiFunil> {
    return traffic ? getCachedUmamiFunil(days, traffic) : getCachedUmamiFunil(days)
}

export type UmamiDivisaoDeTrafego = { status: "ready"; people: number; bots: number } | { status: "not_configured" | "error" }

/** Visitantes do período separados em pessoas e prováveis robôs (só o período vale). */
const getCachedUmamiDivisao = unstable_cache(
    async (days: number): Promise<UmamiDivisaoDeTrafego> => {
        const url = process.env.UMAMI_DATABASE_URL
        if (!url) return { status: "not_configured" }
        const ate = new Date()
        const desde = new Date(ate.getTime() - days * 24 * 60 * 60 * 1000)
        try {
            const { rows } = await getPool(url).query<{ total: string; bots: string }>(
                `SELECT count(DISTINCT session_id) AS total,
                        count(DISTINCT session_id) FILTER (WHERE ${condicaoDeTrafego("session_id", "bots", "$1")}) AS bots
                 FROM ep_website_event
                 WHERE event_type = 1 AND created_at >= $1 AND created_at < $2`,
                [desde, ate]
            )
            const total = Number(rows[0]?.total ?? 0)
            const bots = Number(rows[0]?.bots ?? 0)
            return { status: "ready", people: total - bots, bots }
        } catch (error) {
            console.error("[umami-analytics] Falha ao separar pessoas e robôs:", error)
            return { status: "error" }
        }
    },
    ["umami-divisao-trafego-v1"],
    { revalidate: 60 }
)

export async function getUmamiDivisaoDeTrafego(days: number): Promise<UmamiDivisaoDeTrafego> {
    return getCachedUmamiDivisao(days)
}

export async function getUmamiWebAnalytics(filters: VercelAnalyticsFilters = { days: 30 }, janela?: UmamiWindow) {
    return janela ? getCachedUmamiWebAnalytics(filters, janela) : getCachedUmamiWebAnalytics(filters)
}
