import { createHmac } from "node:crypto"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const prismaMock = vi.hoisted(() => ({
    orbitEvent: { create: vi.fn(), findUnique: vi.fn(), update: vi.fn(), findMany: vi.fn() },
    purchase: { findUnique: vi.fn() },
}))
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }))
// `after` só existe dentro de uma requisição; aqui roda a tarefa na hora.
vi.mock("next/server", () => ({ after: (tarefa: () => Promise<unknown>) => void tarefa() }))

import {
    classificarResposta,
    dadosDaCompra,
    enviarEventoOrbit,
    esperaMinutos,
    MAX_TENTATIVAS,
    notificarOrbit,
    reenviarEventosOrbit,
} from "./events"
import { orbitSignatureHeader } from "./signature"

const AGORA = new Date("2026-12-03T12:00:00Z")
const ENV = { ASSISTANT_ENABLED: "true", ORBIT_URL: "https://orbit.test/", ORBIT_EVENTS_SECRET: "segredo" }

function evento(extra: Record<string, unknown> = {}) {
    return {
        id: "evt-1",
        type: "signup",
        payload: { occurredAt: "2026-12-03T11:00:00.000Z", data: { userId: "u1", email: "a@b.de" } },
        attempts: 0,
        nextAttemptAt: AGORA,
        sentAt: null,
        lastError: null,
        createdAt: AGORA,
        ...extra,
    }
}

const fetchMock = vi.fn()

beforeEach(() => {
    vi.resetAllMocks()
    for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v)
    vi.stubGlobal("fetch", fetchMock)
    prismaMock.orbitEvent.create.mockResolvedValue({ id: "evt-1" })
    prismaMock.orbitEvent.update.mockResolvedValue({})
})

afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
})

describe("regras de reenvio", () => {
    it("espera cresce e para em 6 horas", () => {
        expect(esperaMinutos(1)).toBe(2)
        expect(esperaMinutos(3)).toBe(8)
        expect(esperaMinutos(20)).toBe(360)
    })

    it("erro do próprio pedido não é reenviado; queda e configuração são", () => {
        expect(classificarResposta(200)).toBe("enviado")
        expect(classificarResposta(422)).toBe("falhou")
        expect(classificarResposta(400)).toBe("falhou")
        expect(classificarResposta(500)).toBe("adiado")
        expect(classificarResposta(409)).toBe("adiado")
        expect(classificarResposta(401)).toBe("adiado")
        expect(classificarResposta(503)).toBe("adiado")
    })
})

describe("assinatura", () => {
    it("é o mesmo HMAC que o Orbit confere", () => {
        const corpo = '{"id":"evt-1"}'
        const esperado = createHmac("sha256", "segredo").update(`1700000000.${corpo}`).digest("hex")
        expect(orbitSignatureHeader("segredo", 1700000000, corpo)).toBe(`t=1700000000,v1=${esperado}`)
    })
})

describe("notificarOrbit", () => {
    it("não grava nada com ASSISTANT_ENABLED desligado", async () => {
        vi.stubEnv("ASSISTANT_ENABLED", "false")
        const dados = vi.fn()
        await notificarOrbit("purchase", dados)
        expect(dados).not.toHaveBeenCalled()
        expect(prismaMock.orbitEvent.create).not.toHaveBeenCalled()
    })

    it("não grava nada sem a URL do Orbit", async () => {
        vi.stubEnv("ORBIT_URL", "")
        await notificarOrbit("signup", { email: "a@b.de" })
        expect(prismaMock.orbitEvent.create).not.toHaveBeenCalled()
    })

    it("grava o evento antes de enviar e entrega com assinatura", async () => {
        prismaMock.orbitEvent.findUnique.mockResolvedValue(evento())
        fetchMock.mockResolvedValue(new Response("{}", { status: 200 }))

        await notificarOrbit("signup", { userId: "u1", email: "a@b.de" })
        await vi.waitFor(() => expect(prismaMock.orbitEvent.update).toHaveBeenCalled())

        expect(prismaMock.orbitEvent.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({ type: "signup", payload: expect.objectContaining({ data: { userId: "u1", email: "a@b.de" } }) }),
            })
        )
        const [url, init] = fetchMock.mock.calls[0]
        expect(url).toBe("https://orbit.test/api/integrations/easyprospect")
        expect(JSON.parse(init.body)).toMatchObject({ id: "evt-1", type: "signup", data: { email: "a@b.de" } })
        expect(init.headers["X-Orbit-Signature"]).toMatch(/^t=\d+,v1=[0-9a-f]{64}$/)
    })

    it("nunca lança, nem com o banco fora", async () => {
        prismaMock.orbitEvent.create.mockRejectedValue(new Error("banco fora"))
        await expect(notificarOrbit("signup", { email: "a@b.de" })).resolves.toBeUndefined()
    })

    it("compra sem pagamento não gera evento", async () => {
        prismaMock.purchase.findUnique.mockResolvedValue({ paidAt: null, items: [] })
        await notificarOrbit("purchase", () => dadosDaCompra("p1"))
        expect(prismaMock.orbitEvent.create).not.toHaveBeenCalled()
    })
})

describe("enviarEventoOrbit", () => {
    it("marca como entregue no 2xx", async () => {
        prismaMock.orbitEvent.findUnique.mockResolvedValue(evento())
        fetchMock.mockResolvedValue(new Response("{}", { status: 200 }))
        expect(await enviarEventoOrbit("evt-1", () => AGORA)).toBe("enviado")
        expect(prismaMock.orbitEvent.update.mock.calls[0][0].data).toMatchObject({
            attempts: 1,
            sentAt: AGORA,
            nextAttemptAt: null,
            lastError: null,
        })
    })

    it("Orbit fora do ar: adia com espera e guarda o erro", async () => {
        prismaMock.orbitEvent.findUnique.mockResolvedValue(evento({ attempts: 2 }))
        fetchMock.mockRejectedValue(new Error("ECONNREFUSED"))
        expect(await enviarEventoOrbit("evt-1", () => AGORA)).toBe("adiado")
        const data = prismaMock.orbitEvent.update.mock.calls[0][0].data
        expect(data.attempts).toBe(3)
        expect(data.sentAt).toBeNull()
        expect(data.nextAttemptAt).toEqual(new Date(AGORA.getTime() + 8 * 60_000))
        expect(data.lastError).toContain("ECONNREFUSED")
    })

    it("422 desiste na hora", async () => {
        prismaMock.orbitEvent.findUnique.mockResolvedValue(evento())
        fetchMock.mockResolvedValue(new Response('{"error":"invalid_event"}', { status: 422 }))
        expect(await enviarEventoOrbit("evt-1", () => AGORA)).toBe("falhou")
        expect(prismaMock.orbitEvent.update.mock.calls[0][0].data).toMatchObject({ nextAttemptAt: null, sentAt: null })
    })

    it("desiste depois da última tentativa", async () => {
        prismaMock.orbitEvent.findUnique.mockResolvedValue(evento({ attempts: MAX_TENTATIVAS - 1 }))
        fetchMock.mockResolvedValue(new Response("", { status: 500 }))
        expect(await enviarEventoOrbit("evt-1", () => AGORA)).toBe("falhou")
        expect(prismaMock.orbitEvent.update.mock.calls[0][0].data.nextAttemptAt).toBeNull()
    })

    it("não reenvia evento já entregue", async () => {
        prismaMock.orbitEvent.findUnique.mockResolvedValue(evento({ sentAt: AGORA }))
        expect(await enviarEventoOrbit("evt-1")).toBe("ignorado")
        expect(fetchMock).not.toHaveBeenCalled()
    })
})

describe("reenviarEventosOrbit", () => {
    it("só pega pendentes vencidos e conta o resultado", async () => {
        prismaMock.orbitEvent.findMany.mockResolvedValue([{ id: "a" }, { id: "b" }])
        prismaMock.orbitEvent.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) => evento({ id: where.id }))
        fetchMock
            .mockResolvedValueOnce(new Response("{}", { status: 200 }))
            .mockResolvedValueOnce(new Response("", { status: 503 }))

        expect(await reenviarEventosOrbit(50, () => AGORA)).toEqual({ enviados: 1, adiados: 1, falhos: 0 })
        expect(prismaMock.orbitEvent.findMany.mock.calls[0][0].where).toEqual({ sentAt: null, nextAttemptAt: { lte: AGORA } })
    })
})

describe("dadosDaCompra", () => {
    it("monta o evento com os itens e o e-mail do comprador", async () => {
        prismaMock.purchase.findUnique.mockResolvedValue({
            id: "p1",
            provider: "stripe",
            subtotal: "290.00",
            discount: "0",
            total: "290.00",
            currency: "EUR",
            paidAt: AGORA,
            buyerEmail: null,
            buyerName: null,
            buyerTaxId: null,
            user: { email: "kunde@firma.de", name: "Kunde" },
            items: [{ price: "290.00", leadsCount: 412, list: { name: "Estudo Áustria" } }],
        })
        expect(await dadosDaCompra("p1")).toEqual({
            purchaseId: "p1",
            email: "kunde@firma.de",
            name: "Kunde",
            taxId: null,
            currency: "EUR",
            subtotal: 290,
            discount: 0,
            total: 290,
            paidAt: AGORA.toISOString(),
            provider: "stripe",
            items: [{ title: "Estudo Áustria", price: 290, leadsCount: 412 }],
        })
    })
})
