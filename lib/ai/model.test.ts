import { afterEach, describe, expect, it, vi } from "vitest"

const chatMock = vi.hoisted(() => vi.fn(() => ({ modelo: "fake" })))
const createOpenRouterMock = vi.hoisted(() => vi.fn(() => ({ chat: chatMock })))

vi.mock("@openrouter/ai-sdk-provider", () => ({ createOpenRouter: createOpenRouterMock }))

import { AiError, PRIVACY_ROUTING, getAssistantModelId, getChatModel, isAiConfigured, isAssistantEnabled } from "./model"
import { ASSISTANT_MODEL_IDS, DEFAULT_ASSISTANT_MODEL, isAssistantModelId } from "./models"

afterEach(() => {
    vi.unstubAllEnvs()
    vi.clearAllMocks()
})

describe("lista de modelos", () => {
    it("é a mesma do Orbit, com Opus 5.5 como padrão", () => {
        expect(ASSISTANT_MODEL_IDS).toEqual([
            "deepseek/deepseek-v4.1-flash-1017",
            "anthropic/claude-sonnet-5.5",
            "anthropic/claude-opus-5.5",
        ])
        expect(DEFAULT_ASSISTANT_MODEL).toBe("anthropic/claude-opus-5.5")
    })

    it("recusa modelo fora da lista", () => {
        expect(isAssistantModelId("openai/gpt-qualquer")).toBe(false)
        expect(isAssistantModelId(undefined)).toBe(false)
        expect(isAssistantModelId("anthropic/claude-sonnet-5.5")).toBe(true)
    })
})

describe("getAssistantModelId", () => {
    it("usa o modelo configurado quando ele está na lista", () => {
        vi.stubEnv("OPENROUTER_ASSISTANT_MODEL", "anthropic/claude-sonnet-5.5")
        expect(getAssistantModelId()).toBe("anthropic/claude-sonnet-5.5")
    })

    it("cai no padrão quando o configurado não está na lista", () => {
        vi.stubEnv("OPENROUTER_ASSISTANT_MODEL", "modelo/inventado")
        expect(getAssistantModelId()).toBe(DEFAULT_ASSISTANT_MODEL)
    })
})

describe("getChatModel", () => {
    it("lança sem a chave do OpenRouter", () => {
        vi.stubEnv("OPENROUTER_API_KEY", "")
        expect(isAiConfigured()).toBe(false)
        expect(() => getChatModel()).toThrow(AiError)
    })

    it("sempre pede o roteamento sem retenção de dados", () => {
        vi.stubEnv("OPENROUTER_API_KEY", "chave-de-teste")
        getChatModel("anthropic/claude-sonnet-5.5")

        expect(createOpenRouterMock).toHaveBeenCalledWith({ apiKey: "chave-de-teste" })
        expect(chatMock).toHaveBeenCalledWith("anthropic/claude-sonnet-5.5", { provider: PRIVACY_ROUTING })
        expect(PRIVACY_ROUTING).toEqual({ data_collection: "deny", zdr: true })
    })
})

describe("isAssistantEnabled", () => {
    it("só liga com ASSISTANT_ENABLED=true", () => {
        vi.stubEnv("ASSISTANT_ENABLED", "")
        expect(isAssistantEnabled()).toBe(false)
        vi.stubEnv("ASSISTANT_ENABLED", "1")
        expect(isAssistantEnabled()).toBe(false)
        vi.stubEnv("ASSISTANT_ENABLED", "true")
        expect(isAssistantEnabled()).toBe(true)
    })
})

describe("getOpenRouterEnv", () => {
    it("lê as variáveis com os nomes do Orbit", async () => {
        const { getOpenRouterEnv } = await import("@/lib/server-env")
        vi.stubEnv("OPENROUTER_API_KEY", "chave-de-teste")
        vi.stubEnv("OPENROUTER_MODEL", "anthropic/claude-haiku-5.5")
        vi.stubEnv("OPENROUTER_BRIEFING_MODEL", "deepseek/deepseek-v4.1-flash-1017")
        vi.stubEnv("OPENROUTER_ASSISTANT_MODEL", "anthropic/claude-opus-5.5")
        vi.stubEnv("ASSISTANT_ENABLED", "true")

        expect(getOpenRouterEnv()).toEqual({
            apiKey: "chave-de-teste",
            model: "anthropic/claude-haiku-5.5",
            briefingModel: "deepseek/deepseek-v4.1-flash-1017",
            assistantModel: "anthropic/claude-opus-5.5",
            assistantEnabled: true,
        })
        expect(getAssistantModelId()).toBe("anthropic/claude-opus-5.5")
    })
})
