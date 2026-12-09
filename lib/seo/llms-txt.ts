// lib/seo/llms-txt.ts
//
// Monta o /llms.txt (https://llmstxt.org): um resumo em Markdown do site para
// motores de resposta (ChatGPT, Perplexity, Claude…) que leem o domínio antes
// de citar. Função pura — a rota em app/llms.txt/route.ts só busca os dados.
//
// Em inglês de propósito: é o idioma em que esses modelos mais leem e o dos
// títulos dos estudos (vêm da capa do PDF). Os links apontam para as páginas
// em /en, e uma linha avisa que o site existe nos outros idiomas publicados.
//
// Regras de voz e de honestidade do site valem aqui também — este arquivo é
// copy, só que lido por máquina, e o que ele afirma pode ser repetido numa
// resposta de IA com o nosso nome:
// - toda afirmação de metodologia sai de content/about/about.en.ts (texto
//   aprovado); nada de equipe, banco proprietário, cadência de atualização;
// - IA não é argumento de venda e não aparece;
// - nenhum número: nem total de estudos, nem de empresas (companyCount é só do
//   admin, ver CAMPOS_SO_DO_ADMIN), nem preço;
// - ninguém nomeado.

import { nomeDePais, excecoesDoIdioma } from "@/lib/i18n/nome-de-pais"
import { nomesDosSetoresDaLista, type Setor } from "@/lib/marketplace/setores"

const IDIOMA = "en"

/** Só o que é público na ficha do estudo. */
export interface EstudoNoLlmsTxt {
    slug: string
    name: string
    description: string | null
    metaDescription: string | null
    countries: string[]
    industries: string[]
}

/** Descrição curta numa linha: o formato pede "- [nome](url): notas". */
export const MAX_NOTA = 200

function nota(estudo: EstudoNoLlmsTxt): string | null {
    const bruto = (estudo.metaDescription || estudo.description || "").replace(/\s+/g, " ").trim()
    if (!bruto) return null
    if (bruto.length <= MAX_NOTA) return bruto
    const cortado = bruto.slice(0, MAX_NOTA)
    const ultimoEspaco = cortado.lastIndexOf(" ")
    return `${(ultimoEspaco > 0 ? cortado.slice(0, ultimoEspaco) : cortado).replace(/[,;:.\s]+$/, "")}…`
}

// O nome vai dentro de [colchetes] do link Markdown.
function escapaTextoDeLink(texto: string): string {
    return texto.replace(/[[\]]/g, (c) => `\\${c}`)
}

function url(base: string, caminho: string): string {
    return `${base}/${IDIOMA}${caminho === "/" ? "" : caminho}`
}

/**
 * Estudos agrupados por país, países em ordem alfabética do nome em inglês.
 * Estudo de vários países entra uma vez, no primeiro — repetir a mesma ficha
 * em cada país incharia o arquivo sem informar nada novo. Estudo sem país vai
 * para "Multiple markets".
 */
function secaoDeEstudos(base: string, estudos: EstudoNoLlmsTxt[], setores: readonly Setor[]): string[] {
    const excecoes = excecoesDoIdioma(IDIOMA)
    const porPais = new Map<string, EstudoNoLlmsTxt[]>()
    for (const estudo of estudos) {
        const pais = estudo.countries[0] ? nomeDePais(estudo.countries[0], IDIOMA, excecoes) : "Multiple markets"
        const grupo = porPais.get(pais) ?? []
        grupo.push(estudo)
        porPais.set(pais, grupo)
    }

    const linhas: string[] = []
    for (const pais of [...porPais.keys()].sort((a, b) => a.localeCompare(b, IDIOMA))) {
        linhas.push(`### ${pais}`, "")
        const grupo = porPais.get(pais)!.sort((a, b) => a.name.localeCompare(b.name, IDIOMA))
        for (const estudo of grupo) {
            const extras: string[] = []
            if (estudo.countries.length > 1) {
                extras.push(`Countries: ${estudo.countries.map((c) => nomeDePais(c, IDIOMA, excecoes)).join(", ")}`)
            }
            if (estudo.industries.length > 0) {
                extras.push(`Sector: ${nomesDosSetoresDaLista(estudo.industries, setores, IDIOMA).join(", ")}`)
            }
            const texto = [nota(estudo), extras.join(". ")].filter(Boolean).join(" — ")
            const link = `[${escapaTextoDeLink(estudo.name.trim())}](${url(base, `/list/${estudo.slug}`)})`
            linhas.push(texto ? `- ${link}: ${texto}` : `- ${link}`)
        }
        linhas.push("")
    }
    return linhas
}

/**
 * `estudos` nulo quer dizer que a leitura do catálogo falhou: o arquivo sai
 * sem a seção de estudos, mas com o link do catálogo — melhor um resumo sem a
 * lista do que um 500 para o robô.
 */
export function montarLlmsTxt(input: {
    baseUrl: string
    estudos: EstudoNoLlmsTxt[] | null
    setores: readonly Setor[]
}): string {
    const base = input.baseUrl.replace(/\/+$/, "")

    const linhas = [
        "# Easy Prospect",
        "",
        "> Market entry studies for manufacturers, brand companies and exporters. Each study is a PDF for one target market and industry that combines market information with a directory of relevant importers and distributors.",
        "",
        "All information in the studies comes exclusively from publicly accessible sources — among them company websites, chambers of commerce, industry associations, trade fair catalogues, company directories and specialist portals. Every company is reviewed on the basis of publicly available information before being included in a directory: whether it operates in the relevant industry, whether import or distribution activities are identifiable and whether current contact details are available.",
        "",
        "Depending on the industry, a study includes, among other things: an overview of the target market, the industry situation, market potential and current trends, market access requirements, sales and distribution structures, the directory of importers and distributors, and recommendations for approaching potential business partners.",
        "",
        "The directories are not intended for impersonal mass mailings; they are a basis for an individual approach to potential business partners. The review does not replace the buyer's own sales qualification, and no study can guarantee that a company will respond or that a business relationship will result.",
        "",
        "The site is available in English, German, Portuguese, Spanish, French, Italian and Dutch. The links below point to the English version.",
        "",
        "## Main pages",
        "",
        `- [Catalog of market entry studies](${url(base, "/catalog")}): all studies, filterable by country and industry`,
        `- [Why Easy Prospect](${url(base, "/about")}): methodology, origin of the data, how each company is reviewed and what a study contains`,
        `- [FAQ](${url(base, "/faq")}): where the data comes from, formats, payment and data protection`,
        `- [Blog](${url(base, "/blog")}): articles on export markets and market entry`,
        "",
    ]

    if (input.estudos && input.estudos.length > 0) {
        linhas.push("## Market entry studies", "", ...secaoDeEstudos(base, input.estudos, input.setores))
    }

    linhas.push(
        "## Optional",
        "",
        `- [Terms of use](${url(base, "/terms")})`,
        `- [Privacy policy](${url(base, "/privacy")})`,
        `- [Refund policy](${url(base, "/refund")})`,
        ""
    )

    return linhas.join("\n")
}
