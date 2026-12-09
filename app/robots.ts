import type { MetadataRoute } from "next"

// /my-purchases vive no segmento [locale], então precisa das duas formas: a
// sem prefixo e o curinga /*/my-purchases para /de/my-purchases e demais
// idiomas. As outras entradas ficam fora de [locale] e nunca ganham prefixo.
const DISALLOW = [
    "/super-admin",
    "/api/",
    "/my-purchases",
    "/*/my-purchases",
    // Catálogo filtrado ou reordenado: são recortes que já canonizam para
    // /catalog, e os robôs percorriam as combinações ~2.000 vezes por dia, cada
    // uma lendo o banco (cota de egress do Supabase, 12.2026). `?page=N` sem
    // filtro continua liberado: é por ele que o buscador chega aos estudos da
    // página 2 em diante.
    "/*catalog?*countries=",
    "/*catalog?*industries=",
    "/*catalog?*languages=",
    "/*catalog?*search=",
    "/*catalog?*sort=",
]

// Robôs de IA liberados de forma explícita (09.12.2026, decisão do Werner):
// queremos ser lidos e citados por motores de resposta — ver /llms.txt.
// Eles já passavam pela regra `*`, mas um grupo próprio deixa a decisão
// registrada e não depende de cada empresa tratar o curinga do mesmo jeito.
//
// Atenção: robô que encontra um grupo com o próprio nome IGNORA o grupo `*`
// inteiro. Por isso o grupo repete o mesmo DISALLOW — sem ele, estes robôs
// voltariam a varrer as combinações de filtro do catálogo.
//
// Inclui tanto os robôs de busca/citação (OAI-SearchBot, Claude-SearchBot,
// PerplexityBot…) quanto os de treino (GPTBot, ClaudeBot, Google-Extended,
// Applebot-Extended, CCBot): o pedido foi liberar, e estar no treino também
// ajuda o modelo a conhecer a marca.
const ROBOS_DE_IA = [
    // OpenAI
    "GPTBot",
    "OAI-SearchBot",
    "ChatGPT-User",
    // Anthropic
    "ClaudeBot",
    "Claude-SearchBot",
    "Claude-User",
    // Perplexity
    "PerplexityBot",
    "Perplexity-User",
    // Google (Gemini e AI Overviews usam o Googlebot; Google-Extended é o
    // controle de uso para treino e grounding do Gemini)
    "Google-Extended",
    // Apple Intelligence
    "Applebot-Extended",
    // Microsoft Copilot usa o Bingbot, que já está no `*`
    // Meta AI
    "meta-externalagent",
    // Mistral
    "MistralAI-User",
    // DuckDuckGo Assist
    "DuckAssistBot",
    // Common Crawl, base de treino de vários modelos
    "CCBot",
]

export default function robots(): MetadataRoute.Robots {
    return {
        rules: [
            { userAgent: "*", allow: "/", disallow: DISALLOW },
            { userAgent: ROBOS_DE_IA, allow: "/", disallow: DISALLOW },
        ],
        sitemap: `${process.env.NEXT_PUBLIC_APP_URL || "https://www.easyprospect.com.br"}/sitemap.xml`,
    }
}
