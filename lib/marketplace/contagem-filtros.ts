// lib/marketplace/contagem-filtros.ts
import { unstable_cache } from "next/cache"
import { prisma } from "@/lib/prisma"
import { TAG_RESUMO_CATALOGO } from "@/lib/marketplace/resumo-catalogo"

/**
 * Quantos estudos há por país, setor e idioma, para a lateral do catálogo.
 *
 * Em cache porque a conta lê TODOS os estudos ativos e o resultado é o mesmo
 * para qualquer filtro: sem isto, cada acesso ao catálogo (quase tudo robô)
 * relia as 213 linhas do Supabase. A tag é a do resumo do catálogo, que o admin
 * já invalida a cada mudança de estudo ou setor; a hora de validade só cobre o
 * que muda por script.
 */
export const getContagemDosFiltros = unstable_cache(
    async () => {
        const lists = await prisma.leadList.findMany({
            where: { isActive: true },
            select: { countries: true, industries: true, language: true },
        })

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
    },
    ["contagem-filtros"],
    { tags: [TAG_RESUMO_CATALOGO], revalidate: 3600 }
)
