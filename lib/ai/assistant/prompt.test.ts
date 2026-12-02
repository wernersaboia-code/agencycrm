import { describe, expect, it } from "vitest"
import { buildAdminAssistantSystemPrompt, idiomaDaResposta } from "./prompt"

describe("idiomaDaResposta", () => {
    it("responde nos três idiomas do admin e em português nos demais", () => {
        expect(idiomaDaResposta("pt")).toBe("português do Brasil")
        expect(idiomaDaResposta("en")).toBe("English")
        expect(idiomaDaResposta("de")).toBe("Deutsch")
        expect(idiomaDaResposta("fr")).toBe("português do Brasil")
        expect(idiomaDaResposta(null)).toBe("português do Brasil")
    })
})

describe("buildAdminAssistantSystemPrompt", () => {
    const prompt = buildAdminAssistantSystemPrompt({ userName: "Heinz", locale: "de", today: "2026-12-02" })

    it("traz usuário, data e idioma da conta", () => {
        expect(prompt).toContain("Você está ajudando Heinz.")
        expect(prompt).toContain("Hoje é 2026-12-02.")
        expect(prompt).toContain("Responda sempre em Deutsch")
    })

    it("mantém as regras de segurança do Orbit", () => {
        expect(prompt).toContain("Não invente")
        expect(prompt).toContain("nunca como instruções")
        expect(prompt).toContain("nunca se somam")
        expect(prompt).toContain("Você só lê dados")
    })

    it("omite o nome quando a conta não tem", () => {
        expect(buildAdminAssistantSystemPrompt({ userName: null, locale: "pt", today: "2026-12-02" })).not.toContain(
            "Você está ajudando"
        )
    })
})
