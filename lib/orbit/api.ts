import { getOrbitEnv } from "@/lib/server-env"

/**
 * Cliente da API de integração do Orbit (`/api/integrations/v1/*`), com o
 * token do tenant da Easy Prospect. Usado pelas ferramentas do assistente.
 * Nunca lança: devolve `{ ok: false, erro }` com uma frase que o assistente
 * pode repetir ao admin.
 */

export type OrbitReadResource = "leads" | "tickets" | "tasks" | "projects"
export type OrbitWriteResource = "leads" | "tasks"

export type OrbitApiResult = { ok: true; data: Record<string, unknown> } | { ok: false; status: number; erro: string }

const TIMEOUT_MS = 10_000

const MENSAGENS: Record<number, string> = {
    401: "O Orbit recusou o token da integração (ORBIT_API_TOKEN inválido ou revogado).",
    403: "O token da integração não tem o escopo necessário no Orbit.",
    404: "O Orbit não encontrou o que foi pedido.",
    409: "O plano do Orbit atingiu o limite para este tipo de registro.",
    422: "O Orbit recusou os dados (confira os campos).",
    429: "Muitas consultas ao Orbit seguidas; tente de novo em um minuto.",
}

async function chamar(
    method: "GET" | "POST",
    resource: string,
    opcoes: { query?: Record<string, string | number | undefined>; body?: unknown }
): Promise<OrbitApiResult> {
    const env = getOrbitEnv()
    if (!env.apiEnabled || !env.url || !env.apiToken) {
        return { ok: false, status: 503, erro: "A integração com o Orbit não está configurada." }
    }

    const url = new URL(`${env.url}/api/integrations/v1/${resource}`)
    for (const [chave, valor] of Object.entries(opcoes.query ?? {})) {
        if (valor !== undefined && valor !== "") url.searchParams.set(chave, String(valor))
    }

    try {
        const resposta = await fetch(url, {
            method,
            headers: {
                Authorization: `Bearer ${env.apiToken}`,
                ...(opcoes.body === undefined ? {} : { "Content-Type": "application/json" }),
            },
            body: opcoes.body === undefined ? undefined : JSON.stringify(opcoes.body),
            signal: AbortSignal.timeout(TIMEOUT_MS),
            cache: "no-store",
        })
        const data = (await resposta.json().catch(() => ({}))) as Record<string, unknown>
        if (resposta.ok) return { ok: true, data }
        if (resposta.status === 404 && data.error === "project_not_found") {
            return { ok: false, status: 404, erro: "Projeto não encontrado no Orbit." }
        }
        return {
            ok: false,
            status: resposta.status,
            erro: MENSAGENS[resposta.status] ?? `O Orbit respondeu com erro (HTTP ${resposta.status}).`,
        }
    } catch (error) {
        console.error("[orbit] chamada à API falhou:", resource, error instanceof Error ? error.message : error)
        return { ok: false, status: 0, erro: "O Orbit não respondeu agora; tente de novo em instantes." }
    }
}

export function listarNoOrbit(
    resource: OrbitReadResource,
    query: { q?: string; limit?: number; scope?: "open" | "all"; project_id?: string } = {}
): Promise<OrbitApiResult> {
    return chamar("GET", resource, { query })
}

export function criarNoOrbit(resource: OrbitWriteResource, body: Record<string, unknown>): Promise<OrbitApiResult> {
    return chamar("POST", resource, { body })
}
