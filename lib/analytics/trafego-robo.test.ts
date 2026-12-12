import { describe, expect, it } from "vitest"
import { condicaoDeTrafego, sqlSessoesDeRobo, tipoDeTrafegoDaTela } from "./trafego-robo"

describe("tipoDeTrafegoDaTela", () => {
    it("mostra pessoas quando a tela não pede nada", () => {
        expect(tipoDeTrafegoDaTela(undefined)).toBe("people")
        expect(tipoDeTrafegoDaTela("qualquer")).toBe("people")
    })
    it("separa robôs e tudo", () => {
        expect(tipoDeTrafegoDaTela("bots")).toBe("bots")
        expect(tipoDeTrafegoDaTela("all")).toBeUndefined()
    })
})

describe("condicaoDeTrafego", () => {
    it("não filtra quando o tipo é tudo", () => {
        expect(condicaoDeTrafego("e.session_id", undefined, "$1")).toBeNull()
    })
    it("exclui ou mantém as sessões de robô", () => {
        expect(condicaoDeTrafego("e.session_id", "people", "$2")).toMatch(/^e\.session_id NOT IN \(SELECT session_id/)
        expect(condicaoDeTrafego("session_id", "bots", "$1")).toMatch(/^session_id IN \(SELECT session_id/)
    })
})

describe("sqlSessoesDeRobo", () => {
    it("usa o placeholder do período e trata navegação interna como sem origem", () => {
        const sql = sqlSessoesDeRobo("$7")
        expect(sql).toContain("$7::timestamptz - INTERVAL '31 days'")
        expect(sql).toContain("'www.easyprospect.com.br'")
        expect(sql).toContain("vizinhas >= 3")
    })
})
