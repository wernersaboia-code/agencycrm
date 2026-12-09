/**
 * Construtores de JSON-LD (schema.org).
 *
 * São funções PURAS: recebem dados e devolvem objetos. Nenhuma faz I/O, para
 * poderem ser testadas sem banco nem request.
 *
 * Regra do projeto: schema só afirma o que existe de fato. Nada de
 * aggregateRating, review ou contagem de clientes enquanto não houver esse
 * dado real no banco.
 */

import { getPathname } from "@/lib/i18n/navigation"
import type { Locale } from "@/lib/i18n/locales"

export const BASE_URL =
    process.env.NEXT_PUBLIC_APP_URL || "https://www.easyprospect.com.br"

export const ORGANIZATION_ID = `${BASE_URL}#organization`

const ORGANIZATION_NAME = "Easy Prospect"

/**
 * Imagem de reserva do Product quando a lista não tem capa cadastrada.
 *
 * É a imagem social da marca (`app/opengraph-image.tsx`), a mesma já usada no
 * `og:image` de todas as páginas: real e estável, nunca uma imagem inventada
 * do estudo específico. Sem `image` o rich result de Product é reprovado no
 * Search Console (era o erro crítico "O campo image não foi encontrado").
 */
export const DEFAULT_PRODUCT_IMAGE_URL = `${BASE_URL}/opengraph-image`

/**
 * Perfis oficiais da marca fora do site. Liga a entidade "Easy Prospect" aos
 * perfis que a confirmam, para buscador e motor de resposta não a confundirem
 * com homônimos. Só perfil que existe e é da empresa (confirmado pelo Werner);
 * acrescentar aqui quando surgir outro.
 */
export const PERFIS_OFICIAIS = ["https://www.linkedin.com/company/easyprospectbr/"] as const

export function buildOrganizationSchema(): Record<string, unknown> {
    return {
        "@context": "https://schema.org",
        "@type": "Organization",
        "@id": ORGANIZATION_ID,
        name: ORGANIZATION_NAME,
        url: BASE_URL,
        logo: `${BASE_URL}/logo-icon.png`,
        sameAs: [...PERFIS_OFICIAIS],
    }
}

export function buildWebSiteSchema(): Record<string, unknown> {
    return {
        "@context": "https://schema.org",
        "@type": "WebSite",
        "@id": `${BASE_URL}#website`,
        name: ORGANIZATION_NAME,
        url: BASE_URL,
        publisher: { "@id": ORGANIZATION_ID },
    }
}

export interface FaqItem {
    question: string
    answer: string
}

/**
 * Só entram itens com pergunta E resposta preenchidas: FAQPage com Question
 * vazia é erro de rich result no Search Console.
 */
export function buildFaqSchema(items: FaqItem[]): Record<string, unknown> {
    return {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: items
            .filter((item) => item.question.trim() && item.answer.trim())
            .map((item) => ({
                "@type": "Question",
                name: item.question,
                acceptedAnswer: { "@type": "Answer", text: item.answer },
            })),
    }
}

export interface ProductSchemaInput {
    name: string
    slug: string
    description: string | null
    offers: Array<{ price: number; currency: string }>
    isActive: boolean
    locale: string
    /** Capa do estudo (`LeadList.coverImageUrl`). Sem valor, usa a padrão. */
    imageUrl?: string | null
}

/**
 * `price` sai como string com 2 casas: o schema.org espera o valor em texto,
 * e Number.toFixed evita "149.9" (que alguns validadores rejeitam).
 *
 * `brand` é um nó `Brand`, não uma referência `{"@id": ...}` para a
 * Organization: o Search Console acusa o segundo como "O tipo de objeto do
 * campo brand não é válido".
 *
 * Sem aggregateRating/review de propósito — não há avaliação real no banco,
 * e rich result inventado é penalizável além de desonesto.
 */
export function buildProductSchema(input: ProductSchemaInput): Record<string, unknown> {
    const url = `${BASE_URL}${getPathname({ href: `/list/${input.slug}`, locale: input.locale as Locale })}`
    const imageUrl = input.imageUrl?.trim() || DEFAULT_PRODUCT_IMAGE_URL

    return {
        "@context": "https://schema.org",
        "@type": "Product",
        "@id": `${url}#product`,
        name: input.name,
        ...(input.description ? { description: input.description } : {}),
        url,
        inLanguage: input.locale,
        image: [imageUrl],
        brand: { "@type": "Brand", name: ORGANIZATION_NAME },
        // Um Offer por moeda cadastrada. O crawler não tem cookie de moeda:
        // emitir só euro enquanto a página é renderizada em real seria dado
        // estruturado amplificando divergência — exatamente o que este projeto
        // decidiu não fazer.
        offers: input.offers.map((offer) => ({
            "@type": "Offer",
            price: Number(offer.price).toFixed(2),
            priceCurrency: offer.currency,
            availability: input.isActive
                ? "https://schema.org/InStock"
                : "https://schema.org/OutOfStock",
            url,
            seller: { "@id": ORGANIZATION_ID },
        })),
    }
}

export interface ListPageSchemaInput {
    name: string
    slug: string
    locale: string
    /** `LeadList.dataReviewedAt`: quando os dados foram conferidos de fato. */
    dataReviewedAt: Date | string | null
}

/**
 * A página do estudo como `ItemPage`, apontando para o Product pelo `@id`.
 *
 * Existe para carregar `lastReviewed` — "data em que o conteúdo da página foi
 * conferido pela última vez quanto a exatidão" no schema.org, que é o que
 * `dataReviewedAt` significa. `Product` não tem campo de data, e
 * `dateModified` diria outra coisa (qualquer edição da ficha). Motor de
 * resposta prefere fonte datada; a data é a mesma que a ficha mostra.
 *
 * Sem revisão registrada o campo some, pelo mesmo motivo da ficha: cair em
 * updatedAt seria inventar frescor.
 */
export function buildListPageSchema(input: ListPageSchemaInput): Record<string, unknown> {
    const url = `${BASE_URL}${getPathname({ href: `/list/${input.slug}`, locale: input.locale as Locale })}`
    const revisado = input.dataReviewedAt ? new Date(input.dataReviewedAt) : null

    return {
        "@context": "https://schema.org",
        "@type": "ItemPage",
        "@id": url,
        url,
        name: input.name,
        inLanguage: input.locale,
        isPartOf: { "@id": `${BASE_URL}#website` },
        mainEntity: { "@id": `${url}#product` },
        ...(revisado && !Number.isNaN(revisado.getTime())
            ? { lastReviewed: revisado.toISOString().slice(0, 10) }
            : {}),
    }
}

export interface ListBreadcrumbInput {
    catalogLabel: string
    listName: string
    slug: string
    locale: string
}

/**
 * Trilha de breadcrumb da página de lista. Extraída como função pura (em vez
 * de montada inline na página) pelo mesmo motivo de buildProductSchema: as
 * URLs precisam do prefixo de locale via getPathname, e isso só é seguro de
 * verificar com um teste direto — a bug anterior (URLs sem prefixo /de)
 * passou batido justamente por não ter teste algum.
 */
export function buildListBreadcrumbTrail(
    input: ListBreadcrumbInput
): { name: string; url: string }[] {
    const locale = input.locale as Locale
    return [
        {
            name: input.catalogLabel,
            url: `${BASE_URL}${getPathname({ href: "/catalog", locale })}`,
        },
        {
            name: input.listName,
            url: `${BASE_URL}${getPathname({ href: `/list/${input.slug}`, locale })}`,
        },
    ]
}

export function buildBreadcrumbSchema(
    trail: { name: string; url: string }[]
): Record<string, unknown> {
    return {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: trail.map((entry, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: entry.name,
            item: entry.url,
        })),
    }
}

export interface BlogPostingSchemaInput {
    title: string
    description: string | null
    slug: string
    locale: string
    publishedAt: Date | string
    updatedAt: Date | string
    imageUrl?: string | null
}

/**
 * Sem `author` de pessoa física: o projeto não tem entidade de autor
 * publicada. O publisher (a organização) é o sinal honesto disponível.
 * Quando existir página de autor, acrescentar `author` apontando para ela.
 */
export function buildBlogPostingSchema(
    input: BlogPostingSchemaInput
): Record<string, unknown> {
    const toIso = (value: Date | string) =>
        value instanceof Date ? value.toISOString() : new Date(value).toISOString()

    return {
        "@context": "https://schema.org",
        "@type": "BlogPosting",
        headline: input.title,
        ...(input.description ? { description: input.description } : {}),
        ...(input.imageUrl ? { image: input.imageUrl } : {}),
        datePublished: toIso(input.publishedAt),
        dateModified: toIso(input.updatedAt),
        inLanguage: input.locale,
        publisher: { "@id": ORGANIZATION_ID },
        mainEntityOfPage: `${BASE_URL}${getPathname({ href: `/blog/${input.slug}`, locale: input.locale as Locale })}`,
    }
}

/**
 * JSON.stringify não escapa `<`: um valor com "</script>" (nome/descrição
 * vindos do banco) fecharia a tag <script> e quebraria para fora do JSON-LD.
 * Os três escapes abaixo continuam válidos dentro de uma string JSON.
 */
export function serializeJsonLd(data: Record<string, unknown>): string {
    return JSON.stringify(data)
        .replace(/</g, "\\u003c")
        .replace(/>/g, "\\u003e")
        .replace(/&/g, "\\u0026")
}
