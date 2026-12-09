// lib/analytics/origens-ia.ts
//
// Visitas que chegam de assistentes de IA (ChatGPT, Perplexity, Gemini…),
// reconhecidas pelo domínio de origem que o Umami grava (`referrer_domain`).
// Função pura: a consulta mora em umami-web-analytics.ts.
//
// Limite conhecido: só conta quem chega com referrer. App de celular, cópia e
// cola do link e resumo de IA dentro do próprio Google (AI Overviews, que vem
// como google.com) não aparecem aqui — o número é piso, não total.

import type { VercelAnalyticsRow } from "@/lib/analytics/vercel-web-analytics"

/** Domínio (sem www.) → nome do assistente. */
export const ASSISTENTES_POR_DOMINIO: Readonly<Record<string, string>> = {
    "chatgpt.com": "ChatGPT",
    "chat.openai.com": "ChatGPT",
    "perplexity.ai": "Perplexity",
    "gemini.google.com": "Gemini",
    "bard.google.com": "Gemini",
    "copilot.microsoft.com": "Copilot",
    "copilot.cloud.microsoft": "Copilot",
    "claude.ai": "Claude",
    "chat.deepseek.com": "DeepSeek",
    "chat.mistral.ai": "Le Chat (Mistral)",
    "grok.com": "Grok",
    "meta.ai": "Meta AI",
    "you.com": "You.com",
    "phind.com": "Phind",
}

export const DOMINIOS_DE_IA: readonly string[] = Object.keys(ASSISTENTES_POR_DOMINIO)

/** Mesma normalização que a consulta aplica no SQL: minúsculas, sem "www.". */
export function normalizarDominio(dominio: string): string {
    return dominio.trim().toLowerCase().replace(/^www\./, "")
}

export function assistenteDoDominio(dominio: string | null | undefined): string | null {
    if (!dominio) return null
    return ASSISTENTES_POR_DOMINIO[normalizarDominio(dominio)] ?? null
}

/**
 * Junta as linhas por domínio em linhas por assistente (chatgpt.com e
 * chat.openai.com viram "ChatGPT"), da maior para a menor. Visitantes são
 * somados entre domínios do mesmo assistente: quem chegou pelos dois no mesmo
 * período conta duas vezes, o que é raro o bastante para não pesar.
 */
export function agruparPorAssistente(linhas: VercelAnalyticsRow[]): VercelAnalyticsRow[] {
    const porAssistente = new Map<string, VercelAnalyticsRow>()
    for (const linha of linhas) {
        const nome = assistenteDoDominio(linha.label)
        if (!nome) continue
        const atual = porAssistente.get(nome) ?? { label: nome, pageviews: 0, visitors: 0 }
        atual.pageviews += linha.pageviews
        atual.visitors += linha.visitors
        porAssistente.set(nome, atual)
    }
    return [...porAssistente.values()].sort((a, b) => b.visitors - a.visitors || b.pageviews - a.pageviews)
}
