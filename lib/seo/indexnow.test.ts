import { readFileSync } from "node:fs"
import { join } from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"
import { INDEXNOW_KEY, enviarIndexNow, indexNowAtivo, montarPedidoIndexNow, urlsDoEstudo, urlsDoPost } from "./indexnow"

const PROD = "https://www.easyprospect.com.br"

afterEach(() => {
    vi.unstubAllEnvs()
})

describe("IndexNow", () => {
    it("o arquivo da chave em public/ contém exatamente a chave", () => {
        // Sem isto o Bing responde 403 e todo aviso é descartado em silêncio.
        const conteudo = readFileSync(join(process.cwd(), "public", `${INDEXNOW_KEY}.txt`), "utf8")
        expect(conteudo).toBe(INDEXNOW_KEY)
        expect(INDEXNOW_KEY).toMatch(/^[a-f0-9]{32}$/)
    })

    it("gera a ficha do estudo em todos os idiomas publicados, pt sem prefixo", () => {
        const urls = urlsDoEstudo("fmcg-austria", PROD)
        expect(urls).toContain(`${PROD}/list/fmcg-austria`)
        expect(urls).toContain(`${PROD}/de/list/fmcg-austria`)
        expect(urls).toContain(`${PROD}/nl/list/fmcg-austria`)
        expect(urls).toHaveLength(7)
    })

    it("gera o post do blog só nos idiomas das traduções publicadas", () => {
        const urls = urlsDoPost(
            [
                { locale: "pt", slug: "exportar-alemanha" },
                { locale: "de", slug: "export-deutschland" },
                { locale: "ar", slug: "x" },
            ],
            PROD
        )
        expect(urls).toEqual([`${PROD}/blog/exportar-alemanha`, `${PROD}/de/blog/export-deutschland`])
    })

    it("monta o pedido com host, chave e local da chave, sem duplicatas nem outro host", () => {
        const pedido = montarPedidoIndexNow(
            [`${PROD}/list/a`, `${PROD}/list/a`, "https://easyprospect.com.br/list/b", "não é url"],
            PROD
        )
        expect(pedido).toEqual({
            host: "www.easyprospect.com.br",
            key: INDEXNOW_KEY,
            keyLocation: `${PROD}/${INDEXNOW_KEY}.txt`,
            urlList: [`${PROD}/list/a`],
        })
    })

    it("só fica ativo no host de produção com NODE_ENV=production", () => {
        vi.stubEnv("NODE_ENV", "production")
        expect(indexNowAtivo(PROD)).toBe(true)
        expect(indexNowAtivo("http://localhost:3001")).toBe(false)
        vi.stubEnv("NODE_ENV", "development")
        expect(indexNowAtivo(PROD)).toBe(false)
    })

    it("fora de produção não chama a rede", async () => {
        vi.stubEnv("NODE_ENV", "test")
        const fetcher = vi.fn()
        expect(await enviarIndexNow([`${PROD}/list/a`], fetcher)).toBeNull()
        expect(fetcher).not.toHaveBeenCalled()
    })

    it("em produção envia o POST e nunca lança, nem com a rede fora", async () => {
        vi.stubEnv("NODE_ENV", "production")
        vi.stubEnv("NEXT_PUBLIC_APP_URL", PROD)
        const ok = vi.fn().mockResolvedValue(new Response(null, { status: 202 }))
        expect(await enviarIndexNow([`${PROD}/list/a`], ok)).toBe(202)
        const [endpoint, init] = ok.mock.calls[0]
        expect(endpoint).toBe("https://api.indexnow.org/indexnow")
        expect(JSON.parse(init.body).urlList).toEqual([`${PROD}/list/a`])

        vi.spyOn(console, "warn").mockImplementation(() => {})
        const quebrado = vi.fn().mockRejectedValue(new Error("offline"))
        expect(await enviarIndexNow([`${PROD}/list/a`], quebrado)).toBeNull()
    })
})
