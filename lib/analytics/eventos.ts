/**
 * Eventos de funil no Umami (04.12.2026).
 *
 * Até aqui o Umami só contava visitas, então não dava para saber onde o
 * comprador desiste: entre ver a ficha e pôr no carrinho, ou entre o
 * checkout e o pagamento. Com estes dois eventos o funil fica:
 *   ficha (visita) → "add-to-cart" → /checkout (visita) → "start-payment" → compra paga
 *
 * Os eventos passam pelo mesmo filtro das visitas (`epUmamiBeforeSend` em
 * components/analytics/umami-analytics.tsx): navegador da equipe e domínio que
 * não é o de produção não contam. Sem Umami carregado (bloqueador, localhost),
 * nada acontece.
 *
 * Só identificadores do estudo e do provedor: nada que identifique o
 * comprador vai para o Umami.
 */

export type EventoDeFunil =
    | { nome: "add-to-cart"; dados: { estudo: string; moeda: string } }
    | { nome: "start-payment"; dados: { provedor: "stripe" | "mercadopago"; moeda: string; itens: number } }

type JanelaComUmami = Window & {
    umami?: { track: (nome: string, dados?: Record<string, string | number>) => unknown }
}

export function registrarEvento(evento: EventoDeFunil): void {
    if (typeof window === "undefined") return
    try {
        ;(window as JanelaComUmami).umami?.track(evento.nome, evento.dados)
    } catch {
        // Analytics nunca pode atrapalhar a compra.
    }
}
