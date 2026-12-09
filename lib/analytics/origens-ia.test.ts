import { describe, expect, it } from "vitest"
import { DOMINIOS_DE_IA, agruparPorAssistente, assistenteDoDominio, normalizarDominio } from "./origens-ia"

describe("origens de IA", () => {
    it("reconhece o domínio com e sem www e ignora maiúsculas", () => {
        expect(assistenteDoDominio("chatgpt.com")).toBe("ChatGPT")
        expect(assistenteDoDominio("www.Perplexity.ai")).toBe("Perplexity")
        expect(assistenteDoDominio("google.com")).toBeNull()
        expect(assistenteDoDominio(null)).toBeNull()
    })

    it("a lista que vai para o SQL já está normalizada", () => {
        // O SQL compara com o domínio normalizado; um item com www ou
        // maiúscula aqui nunca casaria.
        for (const dominio of DOMINIOS_DE_IA) expect(normalizarDominio(dominio)).toBe(dominio)
    })

    it("junta domínios do mesmo assistente e ordena por visitantes", () => {
        const linhas = agruparPorAssistente([
            { label: "perplexity.ai", pageviews: 3, visitors: 3 },
            { label: "chatgpt.com", pageviews: 4, visitors: 2 },
            { label: "chat.openai.com", pageviews: 1, visitors: 1 },
            { label: "bing.com", pageviews: 9, visitors: 9 },
        ])
        expect(linhas).toEqual([
            { label: "ChatGPT", pageviews: 5, visitors: 3 },
            { label: "Perplexity", pageviews: 3, visitors: 3 },
        ])
    })
})
