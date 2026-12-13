import { describe, it, expect } from "vitest"
import { comUtm, limparUtm, metadataDeOrigem, origemDoMetadata, utmDaUrl } from "./origem-cadastro"

describe("utmDaUrl", () => {
    it("le as tres utm da query string", () => {
        expect(utmDaUrl("?utm_source=LinkedIn&utm_medium=post&utm_campaign=jan27-horeca")).toEqual({
            source: "linkedin",
            medium: "post",
            campaign: "jan27-horeca",
        })
    })

    it("sem utm devolve null, para o evento nao levar objeto vazio", () => {
        expect(utmDaUrl("?lang=de")).toBeNull()
        expect(utmDaUrl("")).toBeNull()
    })

    it("aceita so parte das utm", () => {
        expect(utmDaUrl("?utm_source=grupos")).toEqual({ source: "grupos", medium: null, campaign: null })
    })
})

describe("limparUtm", () => {
    it("troca caracteres estranhos por hifen e corta em 60", () => {
        expect(limparUtm("  Face Book <script> ")).toBe("face-book-script")
        expect(limparUtm("a".repeat(80))).toHaveLength(60)
    })

    it("vazio ou nao-texto vira null", () => {
        expect(limparUtm("  ")).toBeNull()
        expect(limparUtm("<>")).toBeNull()
        expect(limparUtm(42)).toBeNull()
        expect(limparUtm(undefined)).toBeNull()
    })
})

describe("metadata de ida e volta", () => {
    it("o que vai para o user_metadata volta igual para o evento", () => {
        const origem = { origem: "camara" as const, utm: { source: "parceria", medium: null, campaign: "ahk" } }
        const meta = metadataDeOrigem(origem)
        expect(meta).toEqual({ origem_declarada: "camara", utm_source: "parceria", utm_campaign: "ahk" })
        expect(origemDoMetadata({ ...meta, locale: "de", name: "X" })).toEqual(origem)
    })

    it("sem origem nenhuma, o metadata nao ganha chave", () => {
        expect(metadataDeOrigem({ origem: null, utm: null })).toEqual({})
        expect(origemDoMetadata({ locale: "pt" })).toEqual({ origem: null, utm: null })
        expect(origemDoMetadata(undefined)).toEqual({ origem: null, utm: null })
    })

    it("origem fora da lista e descartada", () => {
        expect(origemDoMetadata({ origem_declarada: "tiktok" }).origem).toBeNull()
    })
})

describe("comUtm", () => {
    const utm = { source: "linkedin", medium: "post", campaign: null }

    it("acrescenta a utm mantendo a query que ja existe", () => {
        expect(comUtm("/sign-in?redirect=/checkout&lang=de", utm)).toBe(
            "/sign-in?redirect=%2Fcheckout&lang=de&utm_source=linkedin&utm_medium=post"
        )
        expect(comUtm("/sign-up", utm)).toBe("/sign-up?utm_source=linkedin&utm_medium=post")
    })

    it("sem utm, o endereco fica igual", () => {
        expect(comUtm("/sign-up?lang=de", null)).toBe("/sign-up?lang=de")
    })

    it("nao sobrescreve utm que o endereco ja traz", () => {
        expect(comUtm("/sign-up?utm_source=grupos", utm)).toBe("/sign-up?utm_source=grupos")
    })

    it("preserva a ancora", () => {
        expect(comUtm("/sign-up?lang=pt#form", utm)).toBe("/sign-up?lang=pt&utm_source=linkedin&utm_medium=post#form")
    })
})
