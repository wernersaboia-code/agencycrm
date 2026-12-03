import { tool } from "ai"
import { z } from "zod"
import { listarNoOrbit, type OrbitReadResource } from "@/lib/orbit/api"

/**
 * Ferramentas do assistente no Orbit (passo 7). Só entram no chat quando a
 * integração está configurada (`getOrbitEnv().apiEnabled`).
 *
 * Leitura vai direto à API do Orbit com o token do tenant. Criar lead ou
 * tarefa segue a regra do passo 4: a ferramenta só PREPARA o cartão, e a
 * gravação no Orbit acontece no clique do admin (confirm.ts), a partir da
 * prévia gravada na conversa.
 */

export const ORBIT_CONFIRMABLE_TOOLS = ["draftOrbitLead", "draftOrbitTask"] as const

const PENDING = "pending" as const

const busca = z.string().trim().max(100).optional().describe("Texto para filtrar (nome, e-mail, assunto).")
const limite = z.number().int().min(1).max(50).default(15)
const escopo = z
    .enum(["open", "all"])
    .default("open")
    .describe("open = só em aberto (leads não convertidos, tickets abertos, tarefas não concluídas); all = todos.")

async function ler(resource: OrbitReadResource, query: Parameters<typeof listarNoOrbit>[1]) {
    const resultado = await listarNoOrbit(resource, query)
    return resultado.ok ? resultado.data : { erro: resultado.erro }
}

const TASK_PRIORITIES = { baixa: 1, media: 2, alta: 3, urgente: 4 } as const

export function buildOrbitTools() {
    return {
        orbitLeads: tool({
            description:
                "Lista leads do Orbit (o CRM da equipe), mais novos primeiro: cadastros, amostras baixadas e leads criados à mão. Traz status, origem e se já converteu.",
            inputSchema: z.object({ q: busca, scope: escopo, limit: limite }),
            execute: ({ q, scope, limit }) => ler("leads", { q, scope, limit }),
        }),

        orbitTickets: tool({
            description:
                "Lista tickets do Orbit, mais novos primeiro. As mensagens do formulário de contato do site viram ticket com origem \"integration\".",
            inputSchema: z.object({ q: busca, scope: escopo, limit: limite }),
            execute: ({ q, scope, limit }) => ler("tickets", { q, scope, limit }),
        }),

        orbitTasks: tool({
            description: "Lista tarefas do Orbit, por prazo. Pode filtrar por projeto (id de orbitProjects).",
            inputSchema: z.object({
                q: busca,
                scope: escopo,
                limit: limite,
                projectId: z.string().uuid().optional(),
            }),
            execute: ({ q, scope, limit, projectId }) => ler("tasks", { q, scope, limit, project_id: projectId }),
        }),

        orbitProjects: tool({
            description: "Lista projetos do Orbit. Toda tarefa precisa de um projeto: use antes de draftOrbitTask.",
            inputSchema: z.object({ q: busca, scope: escopo, limit: limite }),
            execute: ({ q, scope, limit }) => ler("projects", { q, scope, limit }),
        }),

        draftOrbitLead: tool({
            description:
                "Prepara a criação de um lead no Orbit. Nada é gravado: o admin confirma no cartão. Antes, confira com orbitLeads se a pessoa já não é lead.",
            inputSchema: z.object({
                name: z.string().trim().min(1).max(200),
                email: z.string().trim().email().max(200).optional(),
                phone: z.string().trim().max(50).optional(),
                company: z.string().trim().max(200).optional(),
                description: z.string().trim().max(5_000).optional(),
            }),
            execute: async (lead) => ({ status: PENDING, lead }),
        }),

        draftOrbitTask: tool({
            description:
                "Prepara a criação de uma tarefa num projeto do Orbit (projectId de orbitProjects). Nada é gravado: o admin confirma no cartão.",
            inputSchema: z.object({
                projectId: z.string().uuid(),
                name: z.string().trim().min(1).max(300),
                description: z.string().trim().max(5_000).optional(),
                dueDate: z.iso.date().optional().describe("Prazo, AAAA-MM-DD."),
                priority: z.enum(["baixa", "media", "alta", "urgente"]).default("media"),
            }),
            execute: async ({ projectId, name, description, dueDate, priority }) => {
                const projetos = await listarNoOrbit("projects", { scope: "all", limit: 50 })
                if (!projetos.ok) return { erro: projetos.erro }
                const lista = (projetos.data.projetos ?? []) as { id: string; nome: string }[]
                const projeto = lista.find((p) => p.id === projectId)
                if (!projeto) return { erro: "Projeto não encontrado no Orbit; use orbitProjects para achar o id." }
                return {
                    status: PENDING,
                    tarefa: {
                        projetoId: projeto.id,
                        projeto: projeto.nome,
                        nome: name,
                        descricao: description ?? null,
                        prazo: dueDate ?? null,
                        prioridade: priority,
                        prioridadeNumero: TASK_PRIORITIES[priority],
                    },
                }
            },
        }),
    }
}
