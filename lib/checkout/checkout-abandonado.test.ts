import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const prismaMock = vi.hoisted(() => ({
    purchase: { findMany: vi.fn() },
    orbitEvent: { findMany: vi.fn() },
}))
const registrarMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }))
vi.mock("@/lib/orbit/events", () => ({ registrarEventoOrbit: registrarMock }))

import {
    ABANDONO_APOS_MS,
    avisarComprasNaoConcluidas,
    comprasNaoConcluidas,
    dadosDoAviso,
    idDoAviso,
    JANELA_AVISO_MS,
} from "./checkout-abandonado"

const AGORA = new Date("2026-12-04T15:00:00.000Z")
const ENV = { ASSISTANT_ENABLED: "true", ORBIT_URL: "https://orbit.test/", ORBIT_EVENTS_SECRET: "segredo" }

function compra(extra: Record<string, unknown> = {}) {
    return {
        id: "p1",
        userId: "u1",
        status: "pending",
        provider: "stripe",
        total: 49,
        currency: "EUR",
        createdAt: new Date("2026-12-04T14:00:00.000Z"),
        buyerEmail: null,
        buyerName: null,
        user: { email: "kai@beispiel.de", name: "Kai Beispiel" },
        items: [{ list: { name: "HoReCa Alemanha" } }],
        ...extra,
    }
}

beforeEach(() => {
    vi.clearAllMocks()
    for (const [chave, valor] of Object.entries(ENV)) vi.stubEnv(chave, valor)
    prismaMock.orbitEvent.findMany.mockResolvedValue([])
    registrarMock.mockImplementation(async (_tipo, _dados, _agora, id) => id)
})
afterEach(() => vi.unstubAllEnvs())

describe("comprasNaoConcluidas", () => {
    it("filtra teste, equipe, status e janela", async () => {
        prismaMock.purchase.findMany.mockResolvedValueOnce([])
        const desde = new Date("2026-12-02T15:00:00Z")
        await comprasNaoConcluidas({ desde, ate: AGORA, status: ["pending"] })
        expect(prismaMock.purchase.findMany.mock.calls[0][0].where).toEqual({
            status: { in: ["pending"] },
            isTest: false,
            user: { role: "USER" },
            createdAt: { gte: desde, lte: AGORA },
        })
    })

    it("de várias tentativas da mesma pessoa fica só a mais nova; quem pagou depois sai", async () => {
        const velha = compra({ id: "p-velha", createdAt: new Date("2026-12-04T13:00:00Z") })
        const nova = compra({ id: "p-nova", createdAt: new Date("2026-12-04T13:10:00Z") })
        const pagouDepois = compra({ id: "p-outra", userId: "u2", createdAt: new Date("2026-12-04T13:20:00Z") })
        prismaMock.purchase.findMany
            .mockResolvedValueOnce([pagouDepois, nova, velha])
            .mockResolvedValueOnce([
                { id: "p-nova", userId: "u1", createdAt: nova.createdAt },
                { id: "p-outra", userId: "u2", createdAt: pagouDepois.createdAt },
                { id: "p-paga", userId: "u2", createdAt: new Date("2026-12-04T13:25:00Z") },
            ])
        const resultado = await comprasNaoConcluidas({ desde: new Date(0), ate: AGORA, status: ["pending"] })
        expect(resultado.map((c) => c.id)).toEqual(["p-nova"])
    })
})

describe("dadosDoAviso", () => {
    it("prefere os dados do comprador aos da conta", () => {
        const dados = dadosDoAviso(compra({ buyerEmail: "compras@firma.de", buyerName: "Firma GmbH" }) as never)
        expect(dados).toEqual({
            purchaseId: "p1",
            email: "compras@firma.de",
            name: "Firma GmbH",
            status: "pending",
            currency: "EUR",
            total: 49,
            provider: "stripe",
            startedAt: "2026-12-04T14:00:00.000Z",
            items: ["HoReCa Alemanha"],
        })
    })

    it("sem estudo não há o que avisar", () => {
        expect(dadosDoAviso(compra({ items: [] }) as never)).toBeNull()
    })
})

describe("avisarComprasNaoConcluidas", () => {
    it("integração desligada não consulta nada", async () => {
        vi.stubEnv("ORBIT_URL", "")
        expect(await avisarComprasNaoConcluidas(AGORA)).toBe(0)
        expect(prismaMock.purchase.findMany).not.toHaveBeenCalled()
    })

    it("avisa de meia hora a 48 h atrás, pendentes e recusadas, uma vez por compra", async () => {
        prismaMock.purchase.findMany
            .mockResolvedValueOnce([compra(), compra({ id: "p2", userId: "u2", status: "failed" })])
            .mockResolvedValueOnce([])
        prismaMock.orbitEvent.findMany.mockResolvedValue([{ id: idDoAviso("p1") }])

        expect(await avisarComprasNaoConcluidas(AGORA)).toBe(1)

        const where = prismaMock.purchase.findMany.mock.calls[0][0].where
        expect(where.status).toEqual({ in: ["pending", "failed"] })
        expect(where.createdAt.lte).toEqual(new Date(AGORA.getTime() - ABANDONO_APOS_MS))
        expect(where.createdAt.gte).toEqual(new Date(AGORA.getTime() - JANELA_AVISO_MS))
        expect(registrarMock).toHaveBeenCalledTimes(1)
        expect(registrarMock).toHaveBeenCalledWith(
            "checkout_abandoned",
            expect.objectContaining({ purchaseId: "p2", status: "failed", email: "kai@beispiel.de" }),
            AGORA,
            "checkout-abandonado-p2"
        )
    })
})
