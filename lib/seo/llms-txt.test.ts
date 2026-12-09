import { describe, it, expect } from "vitest"
import { MAX_NOTA, montarLlmsTxt, type EstudoNoLlmsTxt } from "./llms-txt"
import type { Setor } from "@/lib/marketplace/setores"

const BASE = "https://www.easyprospect.com.br"

const setores: Setor[] = [
    { id: "horeca", labels: { en: "HoReCa & Foodservice", pt: "HoReCa" }, sortOrder: 1 },
    { id: "baby_toddler_products", labels: { en: "Baby & Toddler Products" }, sortOrder: 2 },
]

function estudo(parcial: Partial<EstudoNoLlmsTxt>): EstudoNoLlmsTxt {
    return {
        slug: "x",
        name: "X",
        description: null,
        metaDescription: null,
        countries: [],
        industries: [],
        ...parcial,
    }
}

describe("montarLlmsTxt", () => {
    it("começa com o título H1 e o resumo em blockquote, como pede o formato", () => {
        const txt = montarLlmsTxt({ baseUrl: BASE, estudos: [], setores })
        const linhas = txt.split("\n")
        expect(linhas[0]).toBe("# Easy Prospect")
        expect(linhas[2].startsWith("> ")).toBe(true)
    })

    it("aponta os links para a versão em inglês, sem barra dupla", () => {
        const txt = montarLlmsTxt({ baseUrl: `${BASE}/`, estudos: [], setores })
        expect(txt).toContain(`(${BASE}/en/catalog)`)
        expect(txt).toContain(`(${BASE}/en/about)`)
        expect(txt).not.toContain("//en")
    })

    it("agrupa os estudos por país, em ordem alfabética, com setor no idioma inglês", () => {
        const txt = montarLlmsTxt({
            baseUrl: BASE,
            setores,
            estudos: [
                estudo({ slug: "horeca-serbia", name: "HoReCa Market Serbia", countries: ["RS"], industries: ["horeca"] }),
                estudo({ slug: "baby-austria", name: "Baby Products Austria", countries: ["AT"], industries: ["baby_toddler_products"], description: "Importers of baby products." }),
            ],
        })
        const austria = txt.indexOf("### Austria")
        const servia = txt.indexOf("### Serbia")
        expect(austria).toBeGreaterThan(-1)
        expect(servia).toBeGreaterThan(austria)
        expect(txt).toContain(
            `- [Baby Products Austria](${BASE}/en/list/baby-austria): Importers of baby products. — Sector: Baby & Toddler Products`
        )
        expect(txt).toContain(`- [HoReCa Market Serbia](${BASE}/en/list/horeca-serbia): Sector: HoReCa & Foodservice`)
    })

    it("prefere metaDescription e corta nota longa na palavra", () => {
        const longa = "word ".repeat(100)
        const txt = montarLlmsTxt({
            baseUrl: BASE,
            setores,
            estudos: [
                estudo({ slug: "a", name: "A", countries: ["DE"], metaDescription: "Meta wins.", description: "Ignored." }),
                estudo({ slug: "b", name: "B", countries: ["DE"], description: longa }),
            ],
        })
        expect(txt).toContain("(https://www.easyprospect.com.br/en/list/a): Meta wins.")
        expect(txt).not.toContain("Ignored.")
        const linhaB = txt.split("\n").find((l) => l.includes("/en/list/b"))!
        const notaB = linhaB.split("): ")[1]
        expect(notaB.length).toBeLessThanOrEqual(MAX_NOTA + 1)
        expect(notaB.endsWith("word…")).toBe(true)
    })

    it("lista os países de estudo multipaís e escapa colchetes no nome", () => {
        const txt = montarLlmsTxt({
            baseUrl: BASE,
            setores,
            estudos: [estudo({ slug: "dach", name: "DACH [2026]", countries: ["DE", "AT", "CH"] })],
        })
        expect(txt).toContain("### Germany")
        expect(txt).toContain("[DACH \\[2026\\]]")
        expect(txt).toContain("Countries: Germany, Austria, Switzerland")
    })

    it("sem catálogo (leitura falhou) sai sem a seção de estudos, mas com o resto", () => {
        const txt = montarLlmsTxt({ baseUrl: BASE, estudos: null, setores })
        expect(txt).not.toContain("## Market entry studies")
        expect(txt).toContain("## Main pages")
        expect(txt).toContain("## Optional")
    })

    it("não traz números nem IA como argumento (regras de voz do site)", () => {
        const txt = montarLlmsTxt({
            baseUrl: BASE,
            setores,
            estudos: [estudo({ slug: "s", name: "Study", countries: ["DE"] })],
        })
        const semUrls = txt.replace(/\(https?:\/\/[^)]+\)/g, "")
        expect(semUrls).not.toMatch(/\d/)
        expect(semUrls).not.toMatch(/\bAI\b|artificial intelligence/i)
    })
})
