// lib/marketplace/campos-do-cartao.ts
import type { Prisma } from "@prisma/client"

/**
 * As colunas de `LeadList` que o cartão do estudo usa (catálogo e vitrine da
 * home), e só elas.
 *
 * Por que uma lista fechada: a linha inteira tem ~4 KB, quase tudo introdução e
 * textos de SEO que o cartão não mostra. O catálogo é dinâmico e recebe ~2.000
 * acessos por dia, na maioria robôs em combinações de filtro; em 12.2026 isso
 * ajudou a estourar os 5 GB de egress do Supabase gratuito, que ameaçou
 * restringir o projeto. Também é o que mantém fora do código-fonte da página o
 * que é só do admin (`companyCount`) e o caminho do PDF do estudo.
 */
export const CAMPOS_DO_CARTAO = {
    id: true,
    name: true,
    slug: true,
    description: true,
    countries: true,
    industries: true,
    language: true,
    totalLeads: true,
    price: true,
    currency: true,
    isFeatured: true,
    updatedAt: true,
} as const satisfies Prisma.LeadListSelect

export type ListaDoCartao = Prisma.LeadListGetPayload<{ select: typeof CAMPOS_DO_CARTAO }>
