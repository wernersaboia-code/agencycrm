// actions/marketplace.ts
"use server"

import { prisma } from "@/lib/prisma"
import type { LeadList, Prisma } from "@prisma/client"
import { getActiveCurrency } from "@/lib/currency/server"
import { pickPrice, resolveListPrices } from "@/lib/marketplace/list-prices"
import { DEFAULT_CURRENCY } from "@/lib/currency"
import { CAMPOS_SO_DO_ADMIN } from "@/lib/marketplace/campos-do-admin"
import { lerOrdenacao, ordenaPorNome, ordenarPorNome } from "@/lib/marketplace/ordenacao-catalogo"
import { getSetores } from "@/lib/marketplace/setores-servidor"
import { mapaDeNomes } from "@/lib/marketplace/setores"
import { excecoesDoIdioma, nomeDePais } from "@/lib/i18n/nome-de-pais"
import { DEFAULT_LOCALE } from "@/lib/i18n/locales"

type ListaPublica = Omit<LeadList, keyof typeof CAMPOS_SO_DO_ADMIN>

/**
 * O card recebe o preço JÁ resolvido: `price` e `currency` passam a significar
 * "o que esta pessoa vê", não "o que a lista custa em euro". Lista sem preço
 * na moeda ativa mantém o valor da coluna antiga em vez de sumir da vitrine.
 *
 * Fica separado porque o catálogo e a home precisam do mesmo tratamento, e um
 * preço resolvido só num dos dois lugares é pior que preço nenhum: a home
 * anunciaria um valor e a página da lista mostraria outro.
 */
async function comPrecoDoVisitante(lists: ListaPublica[]) {
    const currency = await getActiveCurrency()
    const prices = await resolveListPrices(prisma, lists.map((l) => l.id), currency)

    return lists.map((list) => {
        const resolved = prices.get(list.id)
        return {
            ...list,
            price: resolved ? resolved.amount : Number(list.price),
            currency: resolved ? resolved.currency : list.currency,
            priceIsFallback: resolved?.isFallback ?? false,
        }
    })
}

/**
 * Estudos marcados como destaque no admin, para a vitrine da home.
 *
 * `isFeatured` já existia — coluna indexada, toggle no formulário do admin,
 * selo no card e ordenação do catálogo. Só não havia nada na home consumindo.
 *
 * Devolver lista vazia é resultado legítimo, e a seção some: home com bloco de
 * destaques vazio é promessa que a página não cumpre, o mesmo critério que já
 * vale para a amostra grátis e para as facetas do catálogo.
 */
export async function getFeaturedLists(limite = 4) {
    const lists = await prisma.leadList.findMany({
        where: { isActive: true, isFeatured: true },
        orderBy: { updatedAt: "desc" },
        take: limite,
        omit: CAMPOS_SO_DO_ADMIN,
    })

    return comTodosOsPrecos(lists)
}

/**
 * Mesmo contrato da ficha do estudo (ListPriceBox): o servidor manda TODAS as
 * moedas cadastradas e o cartão escolhe a do visitante no navegador.
 *
 * Ler o cookie de moeda aqui (`comPrecoDoVisitante`) tornava a home inteira
 * dinâmica: cada visita, de gente ou de robô, era um render de origem cobrado
 * em Fluid Active CPU, e foi a CPU que pausou a conta nova da Vercel em
 * 30.11.2026. O HTML pré-renderizado sai em euro, que é o que qualquer
 * visitante sem cookie já via.
 */
async function comTodosOsPrecos(lists: ListaPublica[]) {
    const rows = await prisma.leadListPrice.findMany({
        where: { listId: { in: lists.map((l) => l.id) } },
        select: { listId: true, currency: true, amount: true },
    })

    return lists.map((list) => {
        const precos = rows
            .filter((row) => row.listId === list.id)
            .map((row) => ({ currency: row.currency, amount: Number(row.amount) }))
        const padrao = pickPrice(precos, DEFAULT_CURRENCY)
        return {
            ...list,
            price: padrao ? padrao.amount : Number(list.price),
            currency: padrao ? padrao.currency : list.currency,
            priceIsFallback: padrao?.isFallback ?? false,
            precos,
        }
    })
}

interface GetListsParams {
    countries?: string[]
    industries?: string[]
    languages?: string[]
    search?: string
    page?: number
    limit?: number
    /** Valor cru de `?sort=`; desconhecido cai no padrão. */
    sort?: string
    /** Idioma da página: país e setor são ordenados pelo nome traduzido. */
    locale?: string
}

export async function getMarketplaceLists(params: GetListsParams = {}) {
    const {
        countries = [],
        industries = [],
        languages = [],
        search = "",
        page = 1,
        limit = 12,
        locale = DEFAULT_LOCALE,
    } = params
    const ordenacao = lerOrdenacao(params.sort)

    const skip = (page - 1) * limit

    // Construir filtros dinâmicos
    const where: Prisma.LeadListWhereInput = {
        isActive: true,
    }

    // Filtro de países (lista tem array de países)
    if (countries.length > 0) {
        where.countries = {
            hasSome: countries,
        }
    }

    // Filtro de indústrias
    if (industries.length > 0) {
        where.industries = {
            hasSome: industries,
        }
    }

    // `language` é coluna escalar, não array: casa por inclusão, não por hasSome.
    if (languages.length > 0) {
        where.language = { in: languages }
    }

    // Busca por nome ou descrição
    if (search.trim()) {
        where.OR = [
            { name: { contains: search, mode: "insensitive" } },
            { description: { contains: search, mode: "insensitive" } },
        ]
    }

    const [lists, total] = ordenaPorNome(ordenacao)
        ? await paginaOrdenadaPorNome(where, ordenacao, locale, skip, limit)
        : await Promise.all([
              prisma.leadList.findMany({
                  where,
                  // `id` no fim: sem desempate único, estudos criados no
                  // mesmo instante podem trocar de página entre requisições.
                  orderBy:
                      ordenacao === "recent"
                          ? [{ createdAt: "desc" }, { id: "asc" }]
                          : [{ isFeatured: "desc" }, { createdAt: "desc" }, { id: "asc" }],
                  skip,
                  take: limit,
                  omit: CAMPOS_SO_DO_ADMIN,
              }),
              prisma.leadList.count({ where }),
          ])

    const listsWithPrice = await comPrecoDoVisitante(lists)

    return {
        lists: listsWithPrice,
        total,
        pages: Math.ceil(total / limit),
    }
}

/**
 * Página do catálogo ordenada por nome de país ou de setor.
 *
 * O nome depende do idioma do visitante e o país é um array, então o banco não
 * sabe ordenar: busca-se só o necessário de todos os estudos que passam no
 * filtro, ordena-se em memória e só a página pedida é carregada por inteiro.
 * São poucas centenas de linhas de quatro colunas.
 */
async function paginaOrdenadaPorNome(
    where: Prisma.LeadListWhereInput,
    ordenacao: "country" | "industry",
    locale: string,
    skip: number,
    limit: number
): Promise<[ListaPublica[], number]> {
    const [todos, setores] = await Promise.all([
        prisma.leadList.findMany({
            where,
            select: { id: true, countries: true, industries: true, createdAt: true },
        }),
        getSetores(),
    ])

    const nomesDeSetor = mapaDeNomes(setores, locale)
    const excecoes = excecoesDoIdioma(locale)
    const ordenados = ordenarPorNome(
        todos,
        ordenacao,
        {
            pais: (codigo) => nomeDePais(codigo, locale, excecoes),
            setor: (id) => nomesDeSetor[id] ?? id,
        },
        locale
    )

    const idsDaPagina = ordenados.slice(skip, skip + limit).map((item) => item.id)
    const linhas = await prisma.leadList.findMany({
        where: { id: { in: idsDaPagina } },
        omit: CAMPOS_SO_DO_ADMIN,
    })
    const porId = new Map(linhas.map((linha) => [linha.id, linha]))

    return [idsDaPagina.flatMap((id) => porId.get(id) ?? []), todos.length]
}

// Action para obter contadores de filtros (sidebar)
export async function getFilterCounts() {
    const lists = await prisma.leadList.findMany({
        where: { isActive: true },
        select: {
            countries: true,
            industries: true,
            language: true,
        },
    })

    // Contar ocorrências de países
    const countryCounts: Record<string, number> = {}
    const industryCounts: Record<string, number> = {}
    const languageCounts: Record<string, number> = {}

    lists.forEach((list) => {
        list.countries.forEach((country) => {
            countryCounts[country] = (countryCounts[country] || 0) + 1
        })
        list.industries.forEach((industry) => {
            industryCounts[industry] = (industryCounts[industry] || 0) + 1
        })
        if (list.language) {
            languageCounts[list.language] = (languageCounts[list.language] || 0) + 1
        }
    })

    return { countryCounts, industryCounts, languageCounts }
}
