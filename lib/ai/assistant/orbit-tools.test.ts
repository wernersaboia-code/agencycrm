import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { buildOrbitTools } from "./orbit-tools"
import { CONFIRMABLE_TOOLS } from "./action-tools"

const fetchMock = vi.fn()
const opcoes = { toolCallId: "t", messages: [] } as never

beforeEach(() => {
    vi.resetAllMocks()
    vi.stubEnv("ASSISTANT_ENABLED", "true")
    vi.stubEnv("ORBIT_URL", "https://orbit.test")
    vi.stubEnv("ORBIT_API_TOKEN", "orb_token")
    vi.stubGlobal("fetch", fetchMock)
})

afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
})

const PROJETO = "3f1c1d2e-8a4b-4c5d-9e6f-0a1b2c3d4e5f"

describe("ferramentas do assistente no Orbit", () => {
    it("os cartões do Orbit passam pela confirmação", () => {
        expect(CONFIRMABLE_TOOLS).toContain("draftOrbitLead")
        expect(CONFIRMABLE_TOOLS).toContain("draftOrbitTask")
    })

    it("leitura usa o token e devolve os dados do Orbit", async () => {
        fetchMock.mockResolvedValue(Response.json({ leads: [{ id: "l1", nome: "Ana" }] }))
        const resultado = await buildOrbitTools().orbitLeads.execute!({ q: "ana", scope: "open", limit: 5 }, opcoes)

        expect(resultado).toEqual({ leads: [{ id: "l1", nome: "Ana" }] })
        const [url, init] = fetchMock.mock.calls[0]
        expect(String(url)).toBe("https://orbit.test/api/integrations/v1/leads?q=ana&scope=open&limit=5")
        expect(init.headers.Authorization).toBe("Bearer orb_token")
    })

    it("erro do Orbit vira frase para o admin, sem lançar", async () => {
        fetchMock.mockResolvedValue(Response.json({ error: "unauthorized" }, { status: 401 }))
        const resultado = await buildOrbitTools().orbitTickets.execute!({ scope: "open", limit: 5 }, opcoes)
        expect(resultado).toEqual({ erro: expect.stringContaining("token") })
    })

    it("sem configuração, avisa em vez de chamar", async () => {
        vi.stubEnv("ORBIT_API_TOKEN", "")
        const resultado = await buildOrbitTools().orbitTasks.execute!({ scope: "open", limit: 5 }, opcoes)
        expect(resultado).toEqual({ erro: expect.stringContaining("não está configurada") })
        expect(fetchMock).not.toHaveBeenCalled()
    })

    it("criar lead só prepara o cartão, sem chamar o Orbit", async () => {
        const resultado = await buildOrbitTools().draftOrbitLead.execute!({ name: "Ana", email: "ana@firma.de" }, opcoes)
        expect(resultado).toEqual({ status: "pending", lead: { name: "Ana", email: "ana@firma.de" } })
        expect(fetchMock).not.toHaveBeenCalled()
    })

    it("criar tarefa confere o projeto e só prepara o cartão", async () => {
        fetchMock.mockResolvedValue(Response.json({ projetos: [{ id: PROJETO, nome: "Lançamento" }] }))
        const resultado = await buildOrbitTools().draftOrbitTask.execute!(
            { projectId: PROJETO, name: "Ligar para a Ana", priority: "alta", dueDate: "2026-12-10" },
            opcoes
        )
        expect(resultado).toEqual({
            status: "pending",
            tarefa: {
                projetoId: PROJETO,
                projeto: "Lançamento",
                nome: "Ligar para a Ana",
                descricao: null,
                prazo: "2026-12-10",
                prioridade: "alta",
                prioridadeNumero: 3,
            },
        })
        expect(fetchMock).toHaveBeenCalledTimes(1)
        expect(fetchMock.mock.calls[0][1].method).toBe("GET")
    })

    it("tarefa em projeto que não existe não vira cartão", async () => {
        fetchMock.mockResolvedValue(Response.json({ projetos: [] }))
        const resultado = await buildOrbitTools().draftOrbitTask.execute!(
            { projectId: PROJETO, name: "X", priority: "media" },
            opcoes
        )
        expect(resultado).toEqual({ erro: expect.stringContaining("Projeto não encontrado") })
    })
})
