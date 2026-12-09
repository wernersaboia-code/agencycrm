// lib/seo/indexnow.ts
//
// IndexNow (https://www.indexnow.org): avisa Bing, Yandex, Seznam e Naver no
// momento em que uma página muda, em vez de esperar o robô voltar. Importa para
// GEO porque a busca do ChatGPT e o Copilot leem do índice do Bing.
//
// A chave NÃO é segredo: o protocolo exige que ela fique pública em
// /<chave>.txt (public/), para o buscador confirmar que quem avisa é o dono do
// domínio. Trocar a chave = trocar a constante e o arquivo juntos (o teste
// confere os dois).
//
// Só avisa a partir de produção. O banco local É o de produção, então uma ação
// do admin rodando em localhost passaria por aqui — com NEXT_PUBLIC_APP_URL
// apontando para localhost, o host não bate e nada é enviado.

import { after } from "next/server"
import { getPathname } from "@/lib/i18n/navigation"
import { PUBLISHED_LOCALES, type Locale } from "@/lib/i18n/locales"

export const INDEXNOW_KEY = "0686bd2ec3f35131ee6c0d63e27e8017"

const HOST_DE_PRODUCAO = "www.easyprospect.com.br"
const ENDPOINT = "https://api.indexnow.org/indexnow"

function baseUrl(): string {
    return (process.env.NEXT_PUBLIC_APP_URL || `https://${HOST_DE_PRODUCAO}`).replace(/\/+$/, "")
}

/** A ficha do estudo em todos os idiomas publicados — são todas indexáveis. */
export function urlsDoEstudo(slug: string, base = baseUrl()): string[] {
    return PUBLISHED_LOCALES.map((locale) => `${base}${getPathname({ href: `/list/${slug}`, locale })}`)
}

/** Um post do blog: cada tradução tem slug próprio e só existe no seu idioma. */
export function urlsDoPost(traducoes: { locale: string; slug: string }[], base = baseUrl()): string[] {
    return traducoes
        .filter((t) => (PUBLISHED_LOCALES as readonly string[]).includes(t.locale))
        .map((t) => `${base}${getPathname({ href: `/blog/${t.slug}`, locale: t.locale as Locale })}`)
}

/** Corpo do POST. Só URLs do próprio host: o protocolo rejeita o lote inteiro se houver outro. */
export function montarPedidoIndexNow(urls: string[], base = baseUrl()) {
    const host = new URL(base).host
    const urlList = [...new Set(urls)].filter((url) => {
        try {
            return new URL(url).host === host
        } catch {
            return false
        }
    })
    return { host, key: INDEXNOW_KEY, keyLocation: `${base}/${INDEXNOW_KEY}.txt`, urlList }
}

export function indexNowAtivo(base = baseUrl()): boolean {
    try {
        return new URL(base).host === HOST_DE_PRODUCAO && process.env.NODE_ENV === "production"
    } catch {
        return false
    }
}

/**
 * Envia o aviso e devolve o status HTTP (ou null se não enviou). Nunca lança:
 * aviso de indexação perdido não pode virar erro para o admin — o robô acaba
 * passando de qualquer jeito, só que mais tarde.
 */
export async function enviarIndexNow(urls: string[], fetcher: typeof fetch = fetch): Promise<number | null> {
    if (!indexNowAtivo()) return null
    const pedido = montarPedidoIndexNow(urls)
    if (pedido.urlList.length === 0) return null
    try {
        const resposta = await fetcher(ENDPOINT, {
            method: "POST",
            headers: { "Content-Type": "application/json; charset=utf-8" },
            body: JSON.stringify(pedido),
            signal: AbortSignal.timeout(10_000),
        })
        // 200 e 202 são sucesso. 403 = chave não encontrada em keyLocation;
        // 422 = URL de outro host; 429 = avisos demais.
        if (resposta.status !== 200 && resposta.status !== 202) {
            console.warn(`[indexnow] resposta ${resposta.status} para ${pedido.urlList.length} URL(s)`)
        }
        return resposta.status
    } catch (erro) {
        console.warn("[indexnow] falha ao avisar:", erro instanceof Error ? erro.message : erro)
        return null
    }
}

/** Agenda o aviso para depois da resposta, sem atrasar a ação do admin. */
export function avisarIndexNow(urls: string[]): void {
    if (!indexNowAtivo() || urls.length === 0) return
    after(() => enviarIndexNow(urls))
}
