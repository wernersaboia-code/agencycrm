import { getPublicPaypalClientId } from "@/lib/env"

function getRequiredServerEnv(name: string): string {
    const value = process.env[name]

    if (!value) {
        throw new Error(`${name} nao configurada`)
    }

    return value
}

export function getPaypalServerConfig() {
    return {
        clientId: getPublicPaypalClientId(),
        clientSecret: getRequiredServerEnv("PAYPAL_CLIENT_SECRET"),
        mode: process.env.PAYPAL_MODE === "live" ? "live" : "sandbox",
    }
}

export function getStripeServerConfig() {
    return {
        secretKey: getRequiredServerEnv("STRIPE_SECRET_KEY"),
    }
}

/**
 * O secret do webhook fica em getter próprio: a rota de criação de sessão não
 * pode falhar por causa de uma variável que só o webhook usa.
 */
export function getStripeWebhookSecret(): string {
    return getRequiredServerEnv("STRIPE_WEBHOOK_SECRET")
}

export function getMercadoPagoServerConfig() {
    return {
        accessToken: getRequiredServerEnv("MERCADOPAGO_ACCESS_TOKEN"),
    }
}

/**
 * Getter próprio, mesmo motivo do Stripe: a rota de criação de preferência não
 * pode falhar por causa de uma variável que só o webhook usa.
 */
export function getMercadoPagoWebhookSecret(): string {
    return getRequiredServerEnv("MERCADOPAGO_WEBHOOK_SECRET")
}

/**
 * IA do assistente do admin (OpenRouter). Mesmos nomes de variável do Orbit,
 * lidos a cada chamada. Todas são opcionais: sem a chave, ou sem
 * `ASSISTANT_ENABLED=true`, o assistente fica indisponível e nada mais quebra.
 *
 * - `OPENROUTER_API_KEY`: chave do agencycrm, separada da do Orbit.
 * - `OPENROUTER_ASSISTANT_MODEL`: modelo padrão do chat (validado em `lib/ai/model.ts`).
 * - `OPENROUTER_BRIEFING_MODEL`: modelo do cartão "Hoje" (passo 5 do plano).
 * - `OPENROUTER_MODEL`: modelo para usos gerais de IA fora do chat.
 */
export function getOpenRouterEnv() {
    return {
        apiKey: process.env.OPENROUTER_API_KEY || null,
        assistantModel: process.env.OPENROUTER_ASSISTANT_MODEL || null,
        briefingModel: process.env.OPENROUTER_BRIEFING_MODEL || null,
        model: process.env.OPENROUTER_MODEL || null,
        assistantEnabled: process.env.ASSISTANT_ENABLED === "true",
    }
}

/**
 * Ligação com o Orbit (passo 7). Tudo opcional e atrás de `ASSISTANT_ENABLED`:
 * sem a chave ligada, nenhum evento é gravado nem enviado e as ferramentas do
 * assistente no Orbit não aparecem.
 *
 * - `ORBIT_URL`: base do Orbit, sem barra final (ex.: https://orbit.exemplo.com).
 * - `ORBIT_EVENTS_SECRET`: segredo HMAC compartilhado com o Orbit
 *   (`EASYPROSPECT_WEBHOOK_SECRET` lá).
 * - `ORBIT_API_TOKEN`: token `orb_...` do tenant da Easy Prospect, criado no
 *   Orbit com `scripts/create-integration-token.mjs` (escopos read,write).
 */
export function getOrbitEnv() {
    const url = (process.env.ORBIT_URL || "").replace(/\/+$/, "") || null
    const eventsSecret = process.env.ORBIT_EVENTS_SECRET || null
    const apiToken = process.env.ORBIT_API_TOKEN || null
    const assistantEnabled = process.env.ASSISTANT_ENABLED === "true"
    return {
        url,
        eventsSecret,
        apiToken,
        eventsEnabled: assistantEnabled && Boolean(url && eventsSecret),
        apiEnabled: assistantEnabled && Boolean(url && apiToken),
    }
}
