import { prisma } from "@/lib/prisma"

export const ASSISTANT_MESSAGE_LIMIT = 30
export const ASSISTANT_WINDOW_MS = 10 * 60 * 1000

export type AssistantRateLimitStatus = "allowed" | "limited" | "unavailable"

/**
 * Limite de mensagens do assistente por admin, na mesma tabela `RateLimit` de
 * `checkPersistentRateLimit`. Diferente dela, falha FECHADO: o limite é a
 * proteção de custo da IA, então erro no banco recusa a mensagem.
 */
export async function checkAssistantRateLimit(
    userId: string,
    now: number = Date.now()
): Promise<AssistantRateLimitStatus> {
    const windowIndex = Math.floor(now / ASSISTANT_WINDOW_MS)
    const key = `ai-assistant:${userId}:${windowIndex}`

    try {
        const row = await prisma.rateLimit.upsert({
            where: { key },
            create: { key, windowStart: new Date(windowIndex * ASSISTANT_WINDOW_MS), count: 1 },
            update: { count: { increment: 1 } },
            select: { count: true },
        })
        return row.count <= ASSISTANT_MESSAGE_LIMIT ? "allowed" : "limited"
    } catch (error) {
        console.error("[assistente] falha no rate limit:", error instanceof Error ? error.message : error)
        return "unavailable"
    }
}
