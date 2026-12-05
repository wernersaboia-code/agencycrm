import { describe, expect, it } from "vitest"
import { montarFunil, REGEX_CHECKOUT, REGEX_FICHA } from "./funil"

describe("montarFunil", () => {
    it("percentual da etapa anterior e largura em relação à primeira", () => {
        const etapas = montarFunil({ studyViews: 200, addToCart: 20, checkout: 10, startPayment: 5, paid: 2 })
        expect(etapas.map((e) => [e.etapa, e.total, e.daAnterior, e.largura])).toEqual([
            ["studyViews", 200, null, 100],
            ["addToCart", 20, 10, 10],
            ["checkout", 10, 50, 5],
            ["startPayment", 5, 50, 3],
            ["paid", 2, 40, 1],
        ])
    })

    it("etapa anterior zerada não vira divisão por zero", () => {
        const etapas = montarFunil({ studyViews: 0, addToCart: 0, checkout: 1, startPayment: 0, paid: 0 })
        expect(etapas.map((e) => e.daAnterior)).toEqual([null, null, null, 0, null])
        expect(etapas.every((e) => e.largura === 0)).toBe(true)
    })

    it("largura nunca passa de 100 (quem chega ao checkout sem passar por ficha)", () => {
        const etapas = montarFunil({ studyViews: 2, addToCart: 5, checkout: 1, startPayment: 1, paid: 0 })
        expect(etapas[1].largura).toBe(100)
    })
})

describe("caminhos do funil", () => {
    it("ficha e checkout, com e sem idioma", () => {
        const ficha = new RegExp(REGEX_FICHA)
        const checkout = new RegExp(REGEX_CHECKOUT)
        expect(["/list/horeca", "/de/list/horeca"].every((p) => ficha.test(p))).toBe(true)
        expect(["/catalog", "/de/list/horeca/x", "/list/"].some((p) => ficha.test(p))).toBe(false)
        expect(["/checkout", "/de/checkout", "/en/checkout/"].every((p) => checkout.test(p))).toBe(true)
        expect(["/de/checkout/stripe-return", "/cart"].some((p) => checkout.test(p))).toBe(false)
    })
})
