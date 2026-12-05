import { afterEach, describe, expect, it, vi } from "vitest"
import { registrarEvento } from "./eventos"

afterEach(() => vi.unstubAllGlobals())

describe("registrarEvento", () => {
    it("manda o evento ao Umami com os dados do estudo", () => {
        const track = vi.fn()
        vi.stubGlobal("window", { umami: { track } })
        registrarEvento({ nome: "add-to-cart", dados: { estudo: "horeca-alemanha", moeda: "EUR" } })
        expect(track).toHaveBeenCalledWith("add-to-cart", { estudo: "horeca-alemanha", moeda: "EUR" })
    })

    it("sem Umami carregado, ou com erro nele, não atrapalha a compra", () => {
        vi.stubGlobal("window", {})
        expect(() =>
            registrarEvento({ nome: "start-payment", dados: { provedor: "stripe", moeda: "EUR", itens: 1 } })
        ).not.toThrow()

        vi.stubGlobal("window", {
            umami: {
                track: () => {
                    throw new Error("bloqueado")
                },
            },
        })
        expect(() =>
            registrarEvento({ nome: "start-payment", dados: { provedor: "mercadopago", moeda: "BRL", itens: 2 } })
        ).not.toThrow()
    })
})
