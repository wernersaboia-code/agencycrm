// lib/auth/origem-cadastro.ts
//
// De onde veio quem se cadastra, para o lead chegar ao Orbit dizendo o canal.
//
// Duas fontes, e nenhuma grava nada no navegador: a politica de privacidade
// promete so cookies essenciais, e um cookie de atribuicao exigiria banner de
// consentimento. Por isso:
//   - a pessoa responde, se quiser, "como nos conheceu?" no proprio formulario;
//   - a utm e lida da URL da pagina de cadastro no momento do envio. So existe
//     quando o link da campanha leva direto ao cadastro.
// As duas vao no user_metadata do Supabase e de la para o evento signup.

export const ORIGENS_DECLARADAS = [
    "linkedin",
    "grupo",
    "google",
    "indicacao",
    "camara",
    "outro",
] as const

export type OrigemDeclarada = (typeof ORIGENS_DECLARADAS)[number]

export type UtmDoCadastro = {
    source: string | null
    medium: string | null
    campaign: string | null
}

export type OrigemDoCadastro = {
    origem: OrigemDeclarada | null
    utm: UtmDoCadastro | null
}

const MAX_UTM = 60

export function isOrigemDeclarada(valor: unknown): valor is OrigemDeclarada {
    return typeof valor === "string" && (ORIGENS_DECLARADAS as readonly string[]).includes(valor)
}

/**
 * Valor de utm limpo: minusculas, so letras, digitos, ponto, hifen e
 * sublinhado, ate 60 caracteres. O resto vira hifen. Vazio vira null.
 * Quem chega pela URL pode mandar qualquer coisa; isto vai parar numa nota
 * do CRM e no metadata da conta.
 */
export function limparUtm(valor: unknown): string | null {
    if (typeof valor !== "string") return null
    const limpo = valor
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, MAX_UTM)
    return limpo || null
}

function utmOuNull(utm: UtmDoCadastro): UtmDoCadastro | null {
    return utm.source || utm.medium || utm.campaign ? utm : null
}

/** utm_source, utm_medium e utm_campaign de uma query string. */
export function utmDaUrl(search: string): UtmDoCadastro | null {
    const params = new URLSearchParams(search)
    return utmOuNull({
        source: limparUtm(params.get("utm_source")),
        medium: limparUtm(params.get("utm_medium")),
        campaign: limparUtm(params.get("utm_campaign")),
    })
}

/** Chaves planas para o user_metadata, que so aceitamos como texto. */
export function metadataDeOrigem(origem: OrigemDoCadastro): Record<string, string> {
    const meta: Record<string, string> = {}
    if (origem.origem) meta.origem_declarada = origem.origem
    if (origem.utm?.source) meta.utm_source = origem.utm.source
    if (origem.utm?.medium) meta.utm_medium = origem.utm.medium
    if (origem.utm?.campaign) meta.utm_campaign = origem.utm.campaign
    return meta
}

/** O caminho de volta: do user_metadata para os dados do evento signup. */
export function origemDoMetadata(meta: Record<string, unknown> | null | undefined): OrigemDoCadastro {
    const origem = isOrigemDeclarada(meta?.origem_declarada) ? meta.origem_declarada : null
    const utm = utmOuNull({
        source: limparUtm(meta?.utm_source),
        medium: limparUtm(meta?.utm_medium),
        campaign: limparUtm(meta?.utm_campaign),
    })
    return { origem, utm }
}

/**
 * O mesmo endereco com a utm da visita acrescentada. E assim que a origem
 * atravessa do funil (layout com idioma) para /sign-in e /sign-up, que tem
 * outro root layout: pela URL, nunca por cookie ou storage. Utm que o
 * endereco ja traz e respeitada.
 */
export function comUtm(href: string, utm: UtmDoCadastro | null): string {
    if (!utm) return href
    const [semHash, hash] = href.split("#", 2)
    const [caminho, query = ""] = semHash.split("?", 2)
    const params = new URLSearchParams(query)
    if (params.has("utm_source") || params.has("utm_medium") || params.has("utm_campaign")) return href
    if (utm.source) params.set("utm_source", utm.source)
    if (utm.medium) params.set("utm_medium", utm.medium)
    if (utm.campaign) params.set("utm_campaign", utm.campaign)
    return `${caminho}?${params.toString()}${hash !== undefined ? `#${hash}` : ""}`
}
