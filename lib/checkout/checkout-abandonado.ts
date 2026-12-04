import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { getOrbitEnv } from "@/lib/server-env"
import { registrarEventoOrbit } from "@/lib/orbit/events"

/**
 * Compras começadas e não concluídas.
 *
 * O checkout grava a compra como `pending` no clique em pagar, antes de o
 * comprador chegar ao Stripe ou ao Mercado Pago (ver as rotas de
 * app/api/checkout). Quem desiste deixa a linha pendente para sempre; quem tem
 * o pagamento recusado deixa `failed`. Até 04.12.2026 ninguém ficava sabendo
 * de nenhum dos dois, com quase nenhuma venda: cada um é um lead quente.
 *
 * Daqui saem duas coisas: o evento `checkout_abandoned` para o Orbit (vira
 * lead para a equipe procurar a pessoa) e as linhas do sinal do cartão "Hoje".
 */

/** Tempo para a compra pendente contar como abandonada: dá para pagar com calma. */
export const ABANDONO_APOS_MS = 30 * 60 * 1000
/** Só avisa sobre tentativas recentes: lead de semanas atrás já esfriou. */
export const JANELA_AVISO_MS = 48 * 60 * 60 * 1000

const LIMITE = 50

/** Id do evento no Orbit: um aviso por compra, por mais que o cron rode. */
export function idDoAviso(purchaseId: string): string {
    return `checkout-abandonado-${purchaseId}`
}

const selecaoDaCompra = {
    id: true,
    userId: true,
    status: true,
    provider: true,
    total: true,
    currency: true,
    createdAt: true,
    buyerEmail: true,
    buyerName: true,
    user: { select: { email: true, name: true } },
    items: { select: { list: { select: { name: true } } } },
} satisfies Prisma.PurchaseSelect

export type CompraNaoConcluida = Prisma.PurchaseGetPayload<{ select: typeof selecaoDaCompra }>

/**
 * Compras não concluídas criadas entre `desde` e `ate`, sem as de teste e sem
 * as da equipe (admin testando o checkout). Quando a mesma pessoa tentou mais
 * de uma vez (clicou em pagar duas vezes, trocou de provedor), fica só a
 * tentativa mais nova; e se depois ela pagou, nenhuma conta.
 */
export async function comprasNaoConcluidas(input: {
    desde: Date
    ate: Date
    status: ("pending" | "failed")[]
}): Promise<CompraNaoConcluida[]> {
    const candidatas = await prisma.purchase.findMany({
        where: {
            status: { in: input.status },
            isTest: false,
            user: { role: "USER" },
            createdAt: { gte: input.desde, lte: input.ate },
        },
        orderBy: { createdAt: "desc" },
        take: LIMITE,
        select: selecaoDaCompra,
    })
    if (candidatas.length === 0) return []

    const maisAntiga = candidatas.reduce((min, c) => (c.createdAt < min ? c.createdAt : min), candidatas[0].createdAt)
    const posteriores = await prisma.purchase.findMany({
        where: {
            userId: { in: [...new Set(candidatas.map((c) => c.userId))] },
            createdAt: { gt: maisAntiga },
        },
        select: { id: true, userId: true, createdAt: true },
    })

    return candidatas.filter(
        (compra) =>
            !posteriores.some(
                (outra) => outra.userId === compra.userId && outra.id !== compra.id && outra.createdAt > compra.createdAt
            )
    )
}

/** Dados do evento `checkout_abandoned`, no contrato do orbit-crm. */
export function dadosDoAviso(compra: CompraNaoConcluida): Record<string, unknown> | null {
    const email = compra.buyerEmail || compra.user.email
    const items = compra.items.map((item) => item.list.name)
    if (!email || items.length === 0) return null
    return {
        purchaseId: compra.id,
        email,
        name: compra.buyerName || compra.user.name,
        status: compra.status,
        currency: compra.currency,
        total: Number(compra.total),
        provider: compra.provider,
        startedAt: compra.createdAt.toISOString(),
        items,
    }
}

/**
 * Grava na fila do Orbit um aviso por compra não concluída ainda não avisada.
 * Roda no cron de /api/orbit/reenviar, logo antes do reenvio, que já entrega
 * o que entrou aqui. Devolve quantos avisos novos entraram.
 */
export async function avisarComprasNaoConcluidas(agora: Date = new Date()): Promise<number> {
    if (!getOrbitEnv().eventsEnabled) return 0

    const compras = await comprasNaoConcluidas({
        desde: new Date(agora.getTime() - JANELA_AVISO_MS),
        ate: new Date(agora.getTime() - ABANDONO_APOS_MS),
        status: ["pending", "failed"],
    })
    if (compras.length === 0) return 0

    const jaAvisadas = await prisma.orbitEvent.findMany({
        where: { id: { in: compras.map((c) => idDoAviso(c.id)) } },
        select: { id: true },
    })
    const avisadas = new Set(jaAvisadas.map((e) => e.id))

    let novos = 0
    for (const compra of compras) {
        if (avisadas.has(idDoAviso(compra.id))) continue
        const dados = dadosDoAviso(compra)
        if (!dados) continue
        if (await registrarEventoOrbit("checkout_abandoned", dados, agora, idDoAviso(compra.id))) novos++
    }
    return novos
}
