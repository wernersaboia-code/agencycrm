import { createOpenRouter } from "@openrouter/ai-sdk-provider"
import type { LanguageModel } from "ai"
import { DEFAULT_ASSISTANT_MODEL, isAssistantModelId, type AssistantModelId } from "@/lib/ai/models"
import { getOpenRouterEnv } from "@/lib/server-env"

export class AiError extends Error {}

/**
 * Roteamento obrigatório no OpenRouter: só provedores que não retêm nem
 * treinam com os dados enviados. Igual ao do Orbit. Toda chamada de IA do
 * app passa por `getChatModel()` para herdar esta configuração.
 */
export const PRIVACY_ROUTING = {
    data_collection: "deny",
    zdr: true,
} as const

/**
 * A chave é a do agencycrm, separada da do Orbit, para o custo de cada
 * projeto aparecer à parte no OpenRouter.
 */
export function isAiConfigured(): boolean {
    return Boolean(getOpenRouterEnv().apiKey)
}

/** Chave liga/desliga do assistente. Desligado por padrão. */
export function isAssistantEnabled(): boolean {
    return getOpenRouterEnv().assistantEnabled
}

/** Modelo padrão do chat, validado contra a lista fechada. */
export function getAssistantModelId(): AssistantModelId {
    const configured = getOpenRouterEnv().assistantModel
    return isAssistantModelId(configured) ? configured : DEFAULT_ASSISTANT_MODEL
}

/** Modelo barato das tarefas de fundo (resumo das conversas), como no Orbit. */
export const DEFAULT_UTILITY_MODEL = "deepseek/deepseek-v4.1-flash-1017"

export function getUtilityModel(): LanguageModel {
    const { apiKey, briefingModel, model } = getOpenRouterEnv()
    if (!apiKey) {
        throw new AiError("OPENROUTER_API_KEY não configurada.")
    }

    return createOpenRouter({ apiKey }).chat(briefingModel ?? model ?? DEFAULT_UTILITY_MODEL, {
        provider: PRIVACY_ROUTING,
    })
}

export function getChatModel(model?: AssistantModelId): LanguageModel {
    const { apiKey } = getOpenRouterEnv()
    if (!apiKey) {
        throw new AiError("OPENROUTER_API_KEY não configurada.")
    }

    return createOpenRouter({ apiKey }).chat(model ?? getAssistantModelId(), {
        provider: PRIVACY_ROUTING,
    })
}
