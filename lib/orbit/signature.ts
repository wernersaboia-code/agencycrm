import { createHmac } from "node:crypto"

/**
 * Assinatura dos eventos enviados ao Orbit. Tem de bater com
 * `src/lib/integrations/signature.ts` do orbit-crm:
 * `X-Orbit-Signature: t=<unix>,v1=HMAC-SHA256(segredo, "<t>.<corpo>")`.
 * Assina de novo a cada tentativa, então o reenvio de um evento antigo cai
 * dentro da janela de 5 minutos do Orbit.
 */
export const ORBIT_SIGNATURE_HEADER = "X-Orbit-Signature"

export function orbitSignatureHeader(secret: string, timestamp: number, body: string): string {
    const v1 = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex")
    return `t=${timestamp},v1=${v1}`
}
