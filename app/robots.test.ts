import { describe, it, expect } from "vitest"
import robots from "./robots"

describe("robots", () => {
    const { rules } = robots()
    const grupos = Array.isArray(rules) ? rules : [rules]
    const curinga = grupos.find((g) => g.userAgent === "*")!
    const ia = grupos.find((g) => Array.isArray(g.userAgent))!

    it("tem um grupo explícito para os robôs de IA", () => {
        expect(ia.userAgent).toEqual(expect.arrayContaining(["GPTBot", "OAI-SearchBot", "ClaudeBot", "PerplexityBot", "Google-Extended"]))
        expect(ia.allow).toBe("/")
    })

    // Robô com grupo próprio ignora o `*`: se o grupo de IA perder algum
    // bloqueio, esses robôs voltam a varrer filtros do catálogo e áreas privadas.
    it("o grupo de IA bloqueia exatamente o mesmo que o curinga", () => {
        expect(ia.disallow).toEqual(curinga.disallow)
        expect(curinga.disallow).toEqual(expect.arrayContaining(["/super-admin", "/api/", "/*catalog?*countries="]))
    })
})
