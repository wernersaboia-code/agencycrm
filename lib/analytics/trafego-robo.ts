/**
 * Separação entre pessoas e prováveis robôs no Umami.
 *
 * Medido em 12.12.2026: das 103 visitas "diretas" desde 30.11, 97 abriram uma
 * única página sem origem e sem nenhum clique, quase sempre direto numa ficha
 * (endereço que ninguém digita), e várias chegaram em rajadas de 3 a 5 sessões
 * no mesmo segundo. São rastreadores que leem o sitemap e rodam JavaScript, por
 * isso o Umami os conta. As views do Umami não trazem user agent, IP nem tela,
 * então a regra é por comportamento:
 *
 * 1. Sessão com um único evento (uma página, nenhum clique nem evento do site)
 *    que chegou sem origem externa; ou
 * 2. Sessão que começou numa rajada: 3 ou mais sessões novas em até 2 segundos
 *    umas das outras.
 *
 * É "provável": quem abre um link pelo WhatsApp, lê uma ficha e sai sem clicar
 * em nada cai na regra 1. Com o volume atual isso é raro; a regra 2 pode pegar
 * gente de verdade se o tráfego crescer muito.
 */

export type TipoDeTrafego = "people" | "bots"

export const TIPOS_DE_TRAFEGO: readonly TipoDeTrafego[] = ["people", "bots"]

/** Domínios do próprio site: navegação interna não é origem de tráfego. */
export const DOMINIOS_PROPRIOS = ["www.easyprospect.com.br", "easyprospect.com.br"]

const DOMINIOS_SQL = ["", ...DOMINIOS_PROPRIOS].map((dominio) => `'${dominio}'`).join(", ")

/**
 * SELECT com os session_id de prováveis robôs. `desde` é o placeholder do
 * início do período ($n): a sessão do Umami dura no máximo um mês (o sal muda
 * todo mês), então olhar 31 dias antes basta para contar todos os eventos dela.
 */
export function sqlSessoesDeRobo(desde: string): string {
    return `SELECT session_id FROM (
        SELECT session_id, eventos, origem,
               count(*) OVER (ORDER BY inicio RANGE BETWEEN INTERVAL '2 seconds' PRECEDING AND INTERVAL '2 seconds' FOLLOWING) AS vizinhas
        FROM (
            SELECT session_id, count(*) AS eventos, min(created_at) AS inicio,
                   (array_agg(referrer_domain ORDER BY created_at))[1] AS origem
            FROM ep_website_event
            WHERE created_at >= ${desde}::timestamptz - INTERVAL '31 days'
            GROUP BY session_id
        ) sessoes
    ) classificadas
    WHERE vizinhas >= 3 OR (eventos = 1 AND coalesce(origem, '') IN (${DOMINIOS_SQL}))`
}

/** Condição sobre `coluna` (session_id) para o tipo pedido; vazio = todo o tráfego. */
export function condicaoDeTrafego(coluna: string, tipo: TipoDeTrafego | undefined, desde: string): string | null {
    if (!tipo) return null
    return `${coluna} ${tipo === "bots" ? "IN" : "NOT IN"} (${sqlSessoesDeRobo(desde)})`
}

/** Lê o parâmetro da tela: ausente = pessoas; "all" = tudo. */
export function tipoDeTrafegoDaTela(valor: string | undefined): TipoDeTrafego | undefined {
    if (valor === "all") return undefined
    return valor === "bots" ? "bots" : "people"
}
