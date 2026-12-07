import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

// No contêiner da VPS o `request.url` das rotas vem como http://0.0.0.0:3000,
// o endereço em que o servidor escuta. De 30.11 a 07.12.2026 o link de
// confirmação de cadastro mandava o cliente novo para esse endereço.
vi.mock("@/lib/supabase/server", () => ({
    createClient: async () => ({
        auth: {
            verifyOtp: async () => ({ error: null }),
            exchangeCodeForSession: async () => ({ error: null }),
        },
    }),
}))
vi.mock("@/lib/auth", () => ({
    getAuthenticatedUser: async () => null,
    getAuthenticatedDbUser: async () => null,
    getAuthenticatedUserId: async () => null,
}))

const SITE = "https://www.easyprospect.com.br"
const INTERNO = "http://0.0.0.0:3000"

describe("redirecionamentos saem com o endereço público do site", () => {
    beforeEach(() => {
        vi.resetModules()
        vi.stubEnv("NEXT_PUBLIC_APP_URL", SITE)
    })
    afterEach(() => vi.unstubAllEnvs())

    it.each([
        ["confirmação de cadastro", "/auth/confirm?token_hash=x", "/my-purchases"],
        ["confirmação sem token", "/auth/confirm", "/sign-in?erro=link_incompleto"],
    ])("%s", async (_nome, caminho, destino) => {
        const { GET } = await import("@/app/(app)/auth/confirm/route")
        const resposta = await GET(new Request(INTERNO + caminho))
        expect(resposta.headers.get("location")).toBe(SITE + destino)
    })

    it.each([
        ["código válido", "/auth/callback?code=x&next=/cart", "/cart"],
        ["sem código", "/auth/callback", "/sign-in?erro=link_incompleto"],
    ])("callback: %s", async (_nome, caminho, destino) => {
        const { GET } = await import("@/app/(app)/auth/callback/route")
        const resposta = await GET(new Request(INTERNO + caminho))
        expect(resposta.headers.get("location")).toBe(SITE + destino)
    })

    it("estudo grátis sem sessão leva ao login", async () => {
        const { GET } = await import("@/app/api/free-sample/account/route")
        const { NextRequest } = await import("next/server")
        const resposta = await GET(new NextRequest(`${INTERNO}/api/free-sample/account`))
        expect(resposta.headers.get("location")).toMatch(new RegExp(`^${SITE}/sign-in`))
    })
})
