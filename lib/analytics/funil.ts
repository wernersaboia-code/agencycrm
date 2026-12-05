/**
 * Funil de compra do admin (Web Analytics), montado a partir do Umami e do banco.
 *
 * Etapas, cada uma contada em visitantes (sessões do Umami), menos a última:
 *   1. viram a ficha de um estudo      → visita em /list/<slug>
 *   2. adicionaram ao carrinho         → evento "add-to-cart"
 *   3. abriram o checkout              → visita em /checkout
 *   4. iniciaram o pagamento           → evento "start-payment"
 *   5. compras pagas                   → banco (Purchase paga, sem teste)
 *
 * As views do Umami que o admin lê (ep_website_event) trazem o tipo do evento
 * mas não o nome. Os dois eventos se separam pela página: "start-payment" só
 * sai em /checkout, e "add-to-cart" sai de qualquer outra (ficha, catálogo,
 * home). Um terceiro evento personalizado no site exige incluir event_name na
 * view do Umami, senão ele entra contado como carrinho.
 */

export const ETAPAS_DO_FUNIL = ["studyViews", "addToCart", "checkout", "startPayment", "paid"] as const
export type EtapaDoFunil = (typeof ETAPAS_DO_FUNIL)[number]

export type EtapaMontada = {
    etapa: EtapaDoFunil
    total: number
    /** Percentual em relação à etapa anterior; null na primeira ou com a anterior zerada. */
    daAnterior: number | null
    /** Largura da barra, em relação à primeira etapa (0 a 100). */
    largura: number
}

export function montarFunil(totais: Record<EtapaDoFunil, number>): EtapaMontada[] {
    const primeira = totais[ETAPAS_DO_FUNIL[0]]
    return ETAPAS_DO_FUNIL.map((etapa, indice) => {
        const total = totais[etapa]
        const anterior = indice > 0 ? totais[ETAPAS_DO_FUNIL[indice - 1]] : 0
        return {
            etapa,
            total,
            daAnterior: indice > 0 && anterior > 0 ? Math.round((total / anterior) * 100) : null,
            largura: primeira > 0 ? Math.min(100, Math.round((total / primeira) * 100)) : 0,
        }
    })
}

/** Caminho de ficha de estudo, com ou sem prefixo de idioma. */
export const REGEX_FICHA = "^(/[a-z]{2})?/list/[^/]+$"
/** Caminho do checkout, com ou sem prefixo de idioma. */
export const REGEX_CHECKOUT = "^(/[a-z]{2})?/checkout/?$"
