import { after } from "next/server"
import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { getOrbitEnv } from "@/lib/server-env"
import { ORBIT_SIGNATURE_HEADER, orbitSignatureHeader } from "./signature"

/**
 * Eventos da Easy Prospect para o Orbit (passo 7 do plano do assistente).
 *
 * Mapeamento decidido: compra vira cliente com fatura, cadastro vira lead,
 * mensagem de contato vira ticket, amostra baixada vira lead. O Orbit faz o
 * mapeamento; daqui sai só o fato, no contrato de
 * `src/lib/integrations/easyprospect-events.ts` do orbit-crm.
 *
 * Fila de saída: o evento é gravado em `orbit_events` ANTES de qualquer envio,
 * e o envio roda depois da resposta. Se o Orbit estiver fora, a linha fica
 * pendente e `reenviarEventosOrbit` (rota /api/orbit/reenviar, chamada pelo
 * cron da VPS) tenta de novo com espera crescente. O id da linha é o id do
 * evento no Orbit, então reenviar nunca duplica nada lá.
 *
 * Nada aqui lança: falha de integração não pode derrubar cadastro, compra,
 * contato nem download.
 */

export type OrbitEventType = "signup" | "purchase" | "support_message" | "sample_download" | "checkout_abandoned"

export const MAX_TENTATIVAS = 12
const ESPERA_MAXIMA_MIN = 6 * 60
const TIMEOUT_MS = 10_000

type Resultado = "enviado" | "adiado" | "falhou" | "ignorado"

/** Espera antes da próxima tentativa: 2, 4, 8... minutos, no máximo 6 h. */
export function esperaMinutos(tentativas: number): number {
    return Math.min(2 ** Math.max(1, tentativas), ESPERA_MAXIMA_MIN)
}

/**
 * Como tratar a resposta do Orbit. 400/413/422 são erro do próprio pedido e
 * não melhoram com reenvio. 401 e 503 costumam ser configuração (segredo ou
 * variável faltando no Orbit): ficam pendentes para entrar quando consertarem.
 */
export function classificarResposta(status: number): "enviado" | "adiado" | "falhou" {
    if (status >= 200 && status < 300) return "enviado"
    if (status === 400 || status === 413 || status === 422) return "falhou"
    return "adiado"
}

/**
 * Mesmo motivo de `agendarPosResposta` em lib/checkout/fulfillment.ts: `after`
 * mantém a função viva até o envio terminar; fora de requisição (testes,
 * scripts) ele lança e o disparo simples basta.
 */
function depoisDaResposta(tarefa: () => Promise<unknown>): void {
    try {
        after(tarefa)
    } catch {
        void tarefa()
    }
}

/**
 * Grava o evento na fila. Devolve o id, ou null se a integração está desligada ou falhou.
 * `id` fixo serve a eventos que não podem sair duas vezes para o mesmo fato
 * (ver lib/checkout/checkout-abandonado.ts); sem ele, o banco gera um.
 */
export async function registrarEventoOrbit(
    type: OrbitEventType,
    data: Record<string, unknown>,
    agora: Date = new Date(),
    id?: string
): Promise<string | null> {
    if (!getOrbitEnv().eventsEnabled) return null
    try {
        const linha = await prisma.orbitEvent.create({
            data: { id, type, payload: { occurredAt: agora.toISOString(), data } as Prisma.InputJsonObject },
            select: { id: true },
        })
        return linha.id
    } catch (error) {
        console.error("[orbit] falha ao gravar evento:", type, error instanceof Error ? error.message : error)
        return null
    }
}

/** Tenta entregar um evento pendente e grava o resultado na linha. */
export async function enviarEventoOrbit(id: string, agora: () => Date = () => new Date()): Promise<Resultado> {
    const env = getOrbitEnv()
    if (!env.eventsEnabled || !env.url || !env.eventsSecret) return "ignorado"

    const evento = await prisma.orbitEvent.findUnique({ where: { id } })
    if (!evento || evento.sentAt || !evento.nextAttemptAt) return "ignorado"

    const payload = (evento.payload ?? {}) as { occurredAt?: string; data?: unknown }
    const body = JSON.stringify({ id: evento.id, type: evento.type, occurredAt: payload.occurredAt, data: payload.data })

    let resultado: "enviado" | "adiado" | "falhou"
    let erro: string | null = null
    try {
        const resposta = await fetch(`${env.url}/api/integrations/easyprospect`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                [ORBIT_SIGNATURE_HEADER]: orbitSignatureHeader(env.eventsSecret, Math.floor(agora().getTime() / 1000), body),
            },
            body,
            signal: AbortSignal.timeout(TIMEOUT_MS),
        })
        resultado = classificarResposta(resposta.status)
        if (resultado !== "enviado") {
            erro = `HTTP ${resposta.status}: ${(await resposta.text().catch(() => "")).slice(0, 300)}`
        }
    } catch (error) {
        resultado = "adiado"
        erro = error instanceof Error ? error.message : String(error)
    }

    const tentativas = evento.attempts + 1
    const desistir = resultado === "falhou" || (resultado === "adiado" && tentativas >= MAX_TENTATIVAS)
    await prisma.orbitEvent.update({
        where: { id },
        data: {
            attempts: tentativas,
            sentAt: resultado === "enviado" ? agora() : null,
            lastError: erro?.slice(0, 500) ?? null,
            // Nulo quando entregue ou desistido: nenhum dos dois volta à fila.
            nextAttemptAt:
                resultado === "enviado" || desistir
                    ? null
                    : new Date(agora().getTime() + esperaMinutos(tentativas) * 60_000),
        },
    })
    if (resultado !== "enviado") {
        console.error(`[orbit] evento ${id} (${evento.type}) ${desistir ? "desistido" : "adiado"}: ${erro}`)
    }
    return desistir ? "falhou" : resultado
}

/** Reenvia os pendentes vencidos, do mais antigo para o mais novo. */
export async function reenviarEventosOrbit(limite = 50, agora: () => Date = () => new Date()) {
    const contagem = { enviados: 0, adiados: 0, falhos: 0 }
    if (!getOrbitEnv().eventsEnabled) return contagem

    const pendentes = await prisma.orbitEvent.findMany({
        where: { sentAt: null, nextAttemptAt: { lte: agora() } },
        orderBy: { createdAt: "asc" },
        take: limite,
        select: { id: true },
    })
    for (const { id } of pendentes) {
        const resultado = await enviarEventoOrbit(id, agora)
        if (resultado === "enviado") contagem.enviados++
        else if (resultado === "adiado") contagem.adiados++
        else if (resultado === "falhou") contagem.falhos++
    }
    return contagem
}

/**
 * Ponto de entrada dos fluxos do site: grava o evento agora e envia depois da
 * resposta. `dados` pode ser uma função, para só ler o banco quando a
 * integração está ligada. Nunca lança.
 */
export async function notificarOrbit(
    type: OrbitEventType,
    dados: Record<string, unknown> | (() => Promise<Record<string, unknown> | null>)
): Promise<void> {
    try {
        if (!getOrbitEnv().eventsEnabled) return
        const data = typeof dados === "function" ? await dados() : dados
        if (!data) return
        const id = await registrarEventoOrbit(type, data)
        if (id) depoisDaResposta(() => enviarEventoOrbit(id).catch((error) => console.error("[orbit] envio falhou:", error)))
    } catch (error) {
        console.error("[orbit] notificação falhou:", type, error instanceof Error ? error.message : error)
    }
}

/** Dados do evento de compra, lidos do banco depois de a compra ficar paga. */
export async function dadosDaCompra(purchaseId: string): Promise<Record<string, unknown> | null> {
    const compra = await prisma.purchase.findUnique({
        where: { id: purchaseId },
        select: {
            id: true,
            provider: true,
            subtotal: true,
            discount: true,
            total: true,
            currency: true,
            paidAt: true,
            buyerEmail: true,
            buyerName: true,
            buyerTaxId: true,
            user: { select: { email: true, name: true } },
            items: { select: { price: true, leadsCount: true, list: { select: { name: true } } } },
        },
    })
    if (!compra?.paidAt || compra.items.length === 0) return null
    return {
        purchaseId: compra.id,
        email: compra.buyerEmail || compra.user.email,
        name: compra.buyerName || compra.user.name,
        taxId: compra.buyerTaxId,
        currency: compra.currency,
        subtotal: Number(compra.subtotal),
        discount: Number(compra.discount),
        total: Number(compra.total),
        paidAt: compra.paidAt.toISOString(),
        provider: compra.provider,
        items: compra.items.map((item) => ({
            title: item.list.name,
            price: Number(item.price),
            leadsCount: item.leadsCount,
        })),
    }
}
