import { MARCA_EQUIPE, PAGINAS_DE_ENTRADA } from "@/lib/analytics/trafego-interno"

/**
 * Contagem de visitas pelo Umami da VPS (ver lib/analytics/umami-web-analytics.ts).
 *
 * O script vem do próprio domínio (/u/script.js, servido pelo Caddy), então a
 * CSP do site continua só com 'self'. A regra de quem conta é a mesma do
 * Vercel Analytics (lib/analytics/trafego-interno.ts): navegador da equipe não
 * conta, e na área logada só contam /sign-in e /sign-up. Ela roda no
 * navegador, num `data-before-send` do Umami: devolver `false` descarta a
 * visita antes do envio.
 *
 * `data-domains` restringe a contagem ao domínio de produção: o localhost e
 * qualquer outro endereço não entram nos números. Vale também para os eventos
 * de funil (lib/analytics/eventos.ts), que passam pelo mesmo filtro.
 */
export function UmamiAnalytics({ websiteId, somenteEntrada = false }: { websiteId: string; somenteEntrada?: boolean }) {
    const filtro = `window.epUmamiBeforeSend=function(t,p){try{if(localStorage.getItem(${JSON.stringify(MARCA_EQUIPE)})==="1")return false}catch(e){}${
        somenteEntrada
            ? `var c=String((p&&p.url)||location.pathname).split("?")[0];if(!${JSON.stringify(PAGINAS_DE_ENTRADA)}.some(function(x){return c===x||c.indexOf(x+"/")===0}))return false;`
            : ""
    }return p}`

    return (
        <>
            <script dangerouslySetInnerHTML={{ __html: filtro }} />
            <script
                defer
                src="/u/script.js"
                data-website-id={websiteId}
                data-domains="www.easyprospect.com.br"
                data-before-send="epUmamiBeforeSend"
            />
        </>
    )
}
