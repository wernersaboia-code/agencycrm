import { timingSafeEqual } from "node:crypto"
import { NextResponse } from "next/server"
import { avisarComprasNaoConcluidas } from "@/lib/checkout/checkout-abandonado"
import { reenviarEventosOrbit } from "@/lib/orbit/events"
import { getOrbitEnv } from "@/lib/server-env"

export const dynamic = "force-dynamic"

/**
 * Reenvio dos eventos para o Orbit que ficaram pendentes (Orbit fora do ar,
 * timeout), e aviso das compras começadas e não concluídas
 * (lib/checkout/checkout-abandonado.ts). Chamada pelo cron da VPS a cada 5 minutos:
 *   curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://www.easyprospect.com.br/api/orbit/reenviar
 */

function autorizado(header: string | null, segredo: string): boolean {
    const recebido = Buffer.from(header ?? "")
    const esperado = Buffer.from(`Bearer ${segredo}`)
    return recebido.length === esperado.length && timingSafeEqual(recebido, esperado)
}

async function handle(request: Request) {
    const segredo = process.env.CRON_SECRET
    if (!segredo) return NextResponse.json({ error: "server_misconfigured" }, { status: 503 })
    if (!autorizado(request.headers.get("authorization"), segredo)) {
        return NextResponse.json({ error: "unauthorized" }, { status: 401 })
    }
    if (!getOrbitEnv().eventsEnabled) return NextResponse.json({ ok: true, desligado: true })

    try {
        // Antes do reenvio, para os avisos novos já saírem nesta mesma rodada.
        // Falha aqui não pode travar o reenvio dos demais eventos.
        const avisos = await avisarComprasNaoConcluidas().catch((error) => {
            console.error("[orbit] aviso de compra não concluída falhou:", error instanceof Error ? error.message : error)
            return 0
        })
        const contagem = await reenviarEventosOrbit()
        return NextResponse.json({ ok: true, avisos, ...contagem })
    } catch (error) {
        console.error("[orbit] reenvio falhou:", error instanceof Error ? error.message : error)
        return NextResponse.json({ error: "internal" }, { status: 500 })
    }
}

export const GET = handle
export const POST = handle
