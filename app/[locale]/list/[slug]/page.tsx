import { notFound } from "next/navigation"
import { Link } from "@/lib/i18n/navigation"
import { Suspense } from "react"
import type { ComponentType, ReactNode } from "react"
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server"
import { prisma } from "@/lib/prisma"
import { ListPreview, toRows } from "@/components/marketplace/list-preview"
import { ListPriceBox, ListPriceBar } from "@/components/marketplace/list-price-box"
import { FreeStudyOffer } from "@/components/marketplace/free-study-offer"
import { Badge } from "@/components/ui/badge"
import { getListLanguage } from "@/lib/constants/list-languages"
import type { Locale } from "@/lib/i18n/locales"
import { FlagIcon } from "@/components/ui/flag-icon"
import { JsonLd } from "@/components/seo/json-ld"
import { buildProductSchema, buildBreadcrumbSchema, buildListBreadcrumbTrail, buildListPageSchema } from "@/lib/seo/schema"
import { alternatesFor } from "@/lib/i18n/alternates"
import { ROBOTS_NAO_ENCONTRADO } from "@/lib/seo/indexability"
import { htmlDaIntroducao } from "@/lib/marketplace/resumo-formatado"
import { getSetores } from "@/lib/marketplace/setores-servidor"
import { nomesDosSetoresDaLista } from "@/lib/marketplace/setores"
import { CAMPOS_SO_DO_ADMIN } from "@/lib/marketplace/campos-do-admin"
import {
    ArrowLeft,
    BadgeCheck,
    Building2,
    Calendar,
    FileText,
    Globe,
    Shield,
    Target,
    Users,
} from "lucide-react"

/**
 * A ficha do estudo é pré-renderizada e revalidada uma vez por dia, em vez de
 * montada a cada requisição. Antes ela era dinâmica sem precisar: o único
 * pedaço que dependia da requisição era a moeda do cookie, que foi para o
 * cliente (ListPriceBox).
 *
 * O que isso muda para a indexação: são 77 fichas, e cada visita do Googlebot
 * custava um render de origem com duas consultas ao banco, sem nada em cache
 * na CDN (`Cache-Control: private, no-store`). Página estática é servida da
 * borda, e o rastreio deixa de competir com o tráfego real pelo mesmo custo.
 *
 * Um dia, não uma hora. Com uma hora eram ~1.400 fichas (estudos × 8 idiomas)
 * refeitas de hora em hora pelos robôs: 10–15 mil ISR writes por dia, 480 mil
 * no mês contra 200 mil do Hobby, e a Vercel pausou o site em 18.11.2026.
 *
 * O que antes justificava uma hora — lista tirada do ar não sobreviver muito
 * à decisão (23.08.2026) — agora é coberto pelo admin: toda alteração de
 * estudo revalida a ficha nos 8 idiomas na hora (revalidateListPaths em
 * actions/admin/lists.ts). O tempo aqui só pega o que muda sem passar pelo
 * admin, como o preço lido do banco por script.
 */
export const revalidate = 86400

/**
 * Pré-renderiza as fichas de todos os estudos ativos.
 *
 * Sem isto o Next trata a rota como dinâmica por não conhecer nenhum slug no
 * build — e `revalidate` sozinho não muda isso. A página era montada a cada
 * requisição, com duas consultas ao banco e `Cache-Control: no-store`; cada
 * visita do Googlebot a cada uma das 77 fichas pagava esse preço, para chegar
 * sempre no mesmo HTML (robô não manda cookie de moeda).
 *
 * Devolve só `{ slug }`: o Next combina com os params do layout de `[locale]`,
 * o que dá os 8 idiomas por estudo.
 *
 * Estudo publicado depois do deploy não está nesta lista e é montado na
 * primeira visita, depois servido do cache como os demais. Isso depende de
 * nenhum segmento acima declarar `dynamicParams = false`: o Next aplica o
 * valor à rota inteira, e um `true` aqui não o desfaz. Foi o que derrubou as
 * fichas da Itália e da Espanha OTC em 13.10.2026 (404 até o próximo build).
 */
export async function generateStaticParams() {
    const lists = await prisma.leadList.findMany({
        where: { isActive: true },
        select: { slug: true },
        take: 1000,
    })

    return lists.map((list) => ({ slug: list.slug }))
}

interface ListPageProps {
    params: Promise<{ locale: string; slug: string }>
}

async function getList(slug: string) {
    return prisma.leadList.findUnique({
        where: {
            slug,
            isActive: true,
        },
        omit: CAMPOS_SO_DO_ADMIN,
    })
}

export async function generateMetadata({ params }: ListPageProps) {
    const { locale, slug } = await params
    const [list, t] = await Promise.all([getList(slug), getTranslations("listing")])

    if (!list) {
        return { title: t("notFound"), robots: ROBOTS_NAO_ENCONTRADO }
    }

    return {
        // metaTitle/metaDescription são escritos no idioma do estudo e com o
        // vocabulário que o comprador digita na busca; name/description vêm da
        // capa do PDF, em inglês. Quando os primeiros existem, mandam.
        title: list.metaTitle || list.name,
        description: list.metaDescription || list.description || t("metaFallbackDescription"),
        // Self-canonical + hreflang recíproco: cada variante de idioma é uma
        // versão legítima da mesma lista (a interface é traduzida). A
        // estratégia anterior — canonicalizar todas para a URL pt — não era
        // respeitada pelo Google, que indexava as variantes mesmo assim e
        // deixava canônicas de fora. Ver lib/i18n/alternates.ts e app/sitemap.ts.
        alternates: alternatesFor(`/list/${slug}`, locale as Locale),
    }
}

export default async function ListPage({ params }: ListPageProps) {
    const { locale, slug } = await params
    // Sem isto, o next-intl resolve o idioma lendo o header da requisição e a
    // rota volta a ser dinâmica — o layout já chama setRequestLocale, mas a
    // chamada é por segmento renderizado, e `[slug]` não é conhecido no build.
    setRequestLocale(locale)

    const [list, t, setores, format] = await Promise.all([
        getList(slug),
        getTranslations("listing"),
        getSetores(),
        getFormatter(),
    ])

    if (!list) {
        notFound()
    }

    const priceRows = await prisma.leadListPrice.findMany({
        where: { listId: list.id },
        select: { currency: true, amount: true },
    })
    // Formatado no locale ativo: "fev. de 2026" para um leitor alemão é ruído.
    const dateFormat = { day: "2-digit", month: "short", year: "numeric" } as const
    const updatedAt = format.dateTime(new Date(list.updatedAt), dateFormat)
    // Sinal de frescor real. Quando nunca houve revisão registrada o campo
    // simplesmente não aparece — cair de volta em updatedAt (que muda a
    // qualquer edição) seria exibir um frescor que não existe.
    const dataReviewedAt = list.dataReviewedAt
        ? format.dateTime(new Date(list.dataReviewedAt), dateFormat)
        : null
    // Mesmo filtro de toRows() (list-preview.tsx): entradas sem companyName não
    // viram linha na tabela, então não podem contar para o "amostra de N".
    const previewCount = toRows(list.previewData).length
    const language = getListLanguage(list.language)
    // O servidor não escolhe mais UMA moeda — manda todas e quem elege é o
    // cliente (ListPriceBox). Ler o cookie de moeda aqui tornava a ficha
    // dinâmica, e são 77 delas: cada visita do Googlebot custava um render de
    // origem sem nada em cache, para chegar sempre no euro (robô não manda
    // cookie). O JSON-LD já operava assim, declarando as ofertas que existem
    // em vez de eleger uma — agora a caixa de preço segue o mesmo princípio.
    //
    // NUNCA junte um valor com `list.currency`: são pares de fontes diferentes
    // e o resultado é um número com o código de moeda errado.
    const precos = priceRows.map((row) => ({ currency: row.currency, amount: Number(row.amount) }))
    const precoLegado = { amount: Number(list.price), currency: list.currency }
    const listaDoPreco = { id: list.id, name: list.name, slug: list.slug, totalLeads: list.totalLeads }
    const ofertas = precos.length > 0
        ? precos.map((row) => ({ price: row.amount, currency: row.currency }))
        : [{ price: precoLegado.amount, currency: precoLegado.currency }]
    // A introdução pode estar em dois formatos: texto puro (listas antigas,
    // com as quebras de linha do PDF) ou HTML (editada com formatação). Quem
    // resolve os dois é htmlDaIntroducao, que também sanitiza antes de ir para
    // a tela.
    const introducaoHtml = htmlDaIntroducao(list.introduction)

    return (
        <div className="min-h-screen bg-muted/40">
            <JsonLd
                data={buildProductSchema({
                    name: list.name,
                    slug: list.slug,
                    description: list.description,
                    offers: ofertas,
                    isActive: list.isActive,
                    locale,
                    // Sem capa cadastrada o schema usa a imagem padrão da marca
                    // (ver DEFAULT_PRODUCT_IMAGE_URL em lib/seo/schema.ts).
                    imageUrl: list.coverImageUrl,
                })}
            />
            <JsonLd
                data={buildListPageSchema({
                    name: list.name,
                    slug: list.slug,
                    locale,
                    dataReviewedAt: list.dataReviewedAt,
                })}
            />
            <JsonLd
                data={buildBreadcrumbSchema(
                    buildListBreadcrumbTrail({
                        catalogLabel: t("breadcrumbCatalog"),
                        listName: list.name,
                        slug: list.slug,
                        locale,
                    })
                )}
            />
            <div className="border-b bg-card">
                <div className="container mx-auto px-4 py-6">
                    <Link
                        href="/catalog"
                        className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-brand"
                    >
                        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                        {t("back")}
                    </Link>

                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_360px] lg:items-start">
                        <div>
                            <div className="mb-3 flex flex-wrap items-center gap-2">
                                {list.isFeatured && (
                                    <Badge className="bg-brand text-brand-foreground hover:bg-brand">
                                        {t("featured")}
                                    </Badge>
                                )}
                                <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-1 text-xs font-medium text-primary">
                                    <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                    {t("readyBadge")}
                                </span>
                            </div>
                            <h1 className="max-w-3xl text-3xl font-bold tracking-tight text-foreground md:text-4xl">
                                {list.name}
                            </h1>
                            {list.description && (
                                <p className="mt-3 max-w-2xl text-base text-muted-foreground">
                                    {list.description}
                                </p>
                            )}
                            {introducaoHtml && (
                                <div className="mt-6">
                                    <h2 className="text-lg font-semibold text-foreground">{t("introductionTitle")}</h2>
                                    <div
                                        // O espaçamento vem todo das margens do `prose`:
                                        // `space-y-*` somado a `prose-p:my-0` zerava a
                                        // distância entre parágrafos. Subtítulo fica um
                                        // degrau abaixo do título da seção (text-lg).
                                        // `[&_li>p]:my-0`: o editor do admin grava
                                        // `<li><p>…</p></li>`; sem isso, a lista de um
                                        // resumo salvo por lá ficaria mais espaçada
                                        // que a de um resumo que nunca passou por ele.
                                        className="prose prose-sm mt-2 max-w-2xl text-sm text-muted-foreground dark:prose-invert prose-p:my-3 prose-headings:mb-2 prose-headings:mt-6 prose-headings:text-base prose-headings:font-semibold prose-ul:my-3 prose-ol:my-3 prose-li:my-1 [&_li>p]:my-0 [&>*:first-child]:mt-0 [&>*:last-child]:mb-0 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
                                        dangerouslySetInnerHTML={{ __html: introducaoHtml }}
                                    />
                                </div>
                            )}
                        </div>

                        {/* No desktop a caixa de preço mora AQUI, e acompanha a
                            rolagem da introdução: antes ela ficava no bloco de
                            baixo, e numa ficha com introdução longa o preço e
                            o botão de compra só apareciam depois de duas telas
                            de texto. No celular quem cumpre esse papel é a
                            barra fixa (ListPriceBar), e a caixa segue embaixo. */}
                        <div className="space-y-4 lg:sticky lg:top-24">
                            <div className="rounded-lg border bg-muted/40 p-4">
                                <div className="grid grid-cols-2 gap-3">
                                    <QuickMetric label={t("quickCountries")} value={format.number(list.countries.length)} />
                                    <QuickMetric label={t("quickLanguage")} value={<LanguageValue language={language} fallback={t("notInformed")} />} />
                                    {dataReviewedAt && (
                                        <QuickMetric label={t("quickReviewed")} value={dataReviewedAt} />
                                    )}
                                </div>
                            </div>
                            <div className="hidden lg:block">
                                <ListPriceBox list={listaDoPreco} precos={precos} precoLegado={precoLegado} />
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* grid-cols-1 é minmax(0, 1fr): sem ele a coluna implícita do celular
                cresce até o texto `truncate` mais longo e a página rola de lado. */}
            <div className="container mx-auto grid grid-cols-1 gap-6 px-4 pb-28 pt-6 lg:grid-cols-[1fr_360px] lg:items-start lg:pb-6">
                <div className="space-y-6">
                    <section className="rounded-lg border bg-card p-6">
                        <div className="mb-5 flex items-center justify-between gap-4">
                            <div>
                                <h2 className="text-lg font-semibold text-foreground">{t("coverageTitle")}</h2>
                                <p className="text-sm text-muted-foreground">{t("coverageSubtitle")}</p>
                            </div>
                        </div>
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <DataItem label={t("fieldName")} value={list.name} icon={Building2} fallback={t("notInformed")} />
                            <DataItem label={t("fieldCountries")} value={list.countries.join(", ")} icon={Globe} fallback={t("notInformed")} />
                            <DataItem
                                label={t("fieldLanguage")}
                                value={<LanguageValue language={language} fallback={t("notInformed")} />}
                                icon={Globe}
                                fallback={t("notInformed")}
                            />
                            <DataItem
                                label={t("fieldIndustries")}
                                value={nomesDosSetoresDaLista(list.industries, setores, locale).join(", ")}
                                icon={Target}
                                fallback={t("notInformed")}
                            />
                            {dataReviewedAt && (
                                <DataItem label={t("fieldReviewedAt")} value={dataReviewedAt} icon={BadgeCheck} fallback={t("notInformed")} />
                            )}
                            <DataItem label={t("fieldUpdatedAt")} value={updatedAt} icon={Calendar} fallback={t("notInformed")} />
                        </div>
                    </section>

                    {previewCount > 0 && (
                        <section className="rounded-lg border bg-card p-6">
                            <div className="mb-4 flex flex-col gap-1">
                                <h2 className="text-lg font-semibold text-foreground">{t("previewTitle")}</h2>
                                <p className="text-sm text-muted-foreground">
                                    {t("previewSubtitle", { count: previewCount })}
                                </p>
                            </div>
                            <Suspense fallback={<div className="h-48 animate-pulse rounded-lg bg-muted" />}>
                                <ListPreview previewData={list.previewData} locale={locale} />
                            </Suspense>
                        </section>
                    )}

                    <section className="rounded-lg border bg-card p-6">
                        <h2 className="mb-4 text-lg font-semibold text-foreground">{t("includedTitle")}</h2>
                        <div className="grid gap-3 sm:grid-cols-2">
                            <IncludedItem icon={Building2} text={t("includedCompany")} />
                            <IncludedItem icon={Globe} text={t("includedEmail")} />
                            <IncludedItem icon={Shield} text={t("includedPhone")} />
                            <IncludedItem icon={Target} text={t("includedLocation")} />
                            <IncludedItem icon={Users} text={t("includedIndustry")} />
                            <IncludedItem icon={FileText} text={t("includedFormats")} />
                        </div>
                    </section>
                </div>

                <aside className="lg:sticky lg:top-24">
                    {/* Só abaixo de `lg`: no desktop a caixa está no topo. */}
                    <div className="mb-4 lg:hidden">
                        <ListPriceBox list={listaDoPreco} precos={precos} precoLegado={precoLegado} />
                    </div>

                    {/* Quem ainda hesita em pagar ganha uma saída que não é
                        ir embora: ver um estudo inteiro antes. */}
                    <FreeStudyOffer layout="stack" />
                </aside>
            </div>

            <ListPriceBar
                list={listaDoPreco}
                precos={precos}
                precoLegado={precoLegado}
            />
        </div>
    )
}

function QuickMetric({ label, value }: { label: string; value: ReactNode }) {
    return (
        <div className="rounded-md bg-card p-3">
            <div className="text-xs font-medium uppercase text-muted-foreground">{label}</div>
            <div className="mt-1 truncate text-sm font-semibold text-foreground">{value}</div>
        </div>
    )
}

function DataItem({
    label,
    value,
    icon: Icon,
    fallback,
}: {
    label: string
    value: ReactNode
    icon: ComponentType<{ className?: string }>
    fallback: string
}) {
    return (
        <div className="flex items-start gap-3 rounded-lg border bg-muted/40 p-4">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-card text-muted-foreground">
                <Icon className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
                <div className="text-xs text-muted-foreground">{label}</div>
                <div className="mt-1 truncate font-semibold text-foreground">{value || fallback}</div>
            </div>
        </div>
    )
}

function LanguageValue({
    language,
    fallback,
}: {
    language: ReturnType<typeof getListLanguage>
    fallback: string
}) {
    if (!language) return <>{fallback}</>
    return (
        <span className="flex items-center gap-1.5">
            <FlagIcon code={language.flagCode} size="sm" decorative />
            {language.label}
        </span>
    )
}

function IncludedItem({
    icon: Icon,
    text,
}: {
    icon: ComponentType<{ className?: string }>
    text: string
}) {
    return (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Icon className="h-4 w-4 shrink-0 text-brand-accent-strong" />
            {text}
        </div>
    )
}

