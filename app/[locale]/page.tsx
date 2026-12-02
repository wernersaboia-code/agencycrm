import type { Metadata } from "next"
import { Suspense } from "react"
import { hasLocale } from "next-intl"
import { getTranslations, setRequestLocale } from "next-intl/server"
import { notFound } from "next/navigation"
import { routing } from "@/lib/i18n/routing"
import { alternatesFor } from "@/lib/i18n/alternates"
import { ogLocaleFor, type Locale } from "@/lib/i18n/locales"
import { toLandingLocale } from "@/components/landing/types"
import { HeroSection } from "@/components/landing/hero-section"
import { IntroSection } from "@/components/landing/intro-section"
import { TargetMarketsSection } from "@/components/landing/target-markets-section"
import { BuyerProfilesSection } from "@/components/landing/buyer-profiles-section"
import { DeliverablesSection } from "@/components/landing/deliverables-section"
import { TITLE_SUFFIX } from "@/lib/seo/meta-length"
import { FeaturedStudiesSection } from "@/components/landing/featured-studies-section"
import { AdvantageSection, DataQualitySection } from "@/components/landing/text-sections"
import { HowItWorksSection } from "@/components/landing/how-it-works-section"
import { BlogTeaserSection } from "@/components/landing/blog-teaser-section"
import { FinalCtaSection } from "@/components/landing/final-cta-section"
import { MobileCatalogBar } from "@/components/landing/mobile-catalog-bar"

function SectionFallback({ className }: { className?: string }) {
    return <div className={`animate-pulse bg-muted/30 ${className ?? "h-64"}`} />
}

export async function generateMetadata({
    params,
}: {
    params: Promise<{ locale: string }>
}): Promise<Metadata> {
    const { locale } = await params

    // Ver o comentário em `layout.tsx`: locale inválido aqui vira 500 no lugar
    // de 404, porque a metadata roda antes do `notFound()`.
    if (!hasLocale(routing.locales, locale)) {
        return {}
    }

    const t = await getTranslations({ locale, namespace: "landing.meta" })

    // O template "%s | Easy Prospect" do layout não vale para a página do
    // MESMO segmento: sem o `absolute` a home saía sem a marca no título, só
    // "Listas de importadores e distribuidores".
    const titulo = `${t("title")}${TITLE_SUFFIX}`

    return {
        title: { absolute: titulo },
        description: t("description"),
        alternates: alternatesFor("/", locale as Locale),
        openGraph: {
            title: titulo,
            description: t("description"),
            locale: ogLocaleFor(locale as Locale),
            // O merge de metadata do Next é raso: declarar `openGraph` aqui
            // substitui o do layout raiz inteiro, levando junto o `images`.
            // Sem esta linha a home é compartilhada sem imagem no LinkedIn,
            // WhatsApp e Slack — o `twitter:image` só sobrevive porque esta
            // página não declara um bloco `twitter`.
            images: [{ url: "/opengraph-image", width: 1200, height: 630 }],
        },
    }
}

export default async function EasyProspectHome({
    params,
}: {
    params: Promise<{ locale: string }>
}) {
    const { locale: routeLocale } = await params

    // O Next renderiza layout e página EM PARALELO: o `notFound()` do layout
    // não impede esta função de rodar com `/ads.txt` no lugar do idioma. Sem a
    // guarda e o `setRequestLocale`, o `Link` do next-intl nas seções pergunta
    // o idioma ao next-intl, que lê os headers da requisição — e a página
    // pré-renderizada vira "Page changed from static to dynamic at runtime",
    // um 500 no lugar do 404 (visto na VPS em 02.12.2026, a cada robô que
    // procura `/keyfile.json`, `/phpinfo.php` etc.).
    if (!hasLocale(routing.locales, routeLocale)) notFound()
    setRequestLocale(routeLocale)

    const locale = toLandingLocale(routeLocale)

    return (
        <div className="min-h-screen bg-background text-foreground">
            <Suspense fallback={<SectionFallback className="h-80" />}>
                <HeroSection locale={locale} />
            </Suspense>
            {/* Os estudos vêm logo depois do hero: antes ficavam na quinta tela,
                atrás de quatro seções de texto, e quem chega quer ver primeiro
                o que está à venda. */}
            <Suspense fallback={<SectionFallback className="h-96" />}>
                <FeaturedStudiesSection locale={locale} />
            </Suspense>
            <Suspense fallback={<SectionFallback className="h-64" />}>
                <IntroSection locale={locale} />
            </Suspense>
            <Suspense fallback={<SectionFallback className="h-96" />}>
                <TargetMarketsSection locale={locale} />
            </Suspense>
            <Suspense fallback={<SectionFallback className="h-96" />}>
                <BuyerProfilesSection locale={locale} />
            </Suspense>
            <Suspense fallback={<SectionFallback className="h-96" />}>
                <DeliverablesSection locale={locale} />
            </Suspense>
            <Suspense fallback={<SectionFallback className="h-48" />}>
                <DataQualitySection locale={locale} />
            </Suspense>
            <Suspense fallback={<SectionFallback className="h-48" />}>
                <AdvantageSection locale={locale} />
            </Suspense>
            <Suspense fallback={<SectionFallback className="h-96" />}>
                <HowItWorksSection locale={locale} />
            </Suspense>
            <Suspense fallback={<SectionFallback className="h-96" />}>
                <BlogTeaserSection locale={locale} />
            </Suspense>
            <Suspense fallback={<SectionFallback className="h-96" />}>
                <FinalCtaSection locale={locale} />
            </Suspense>
            <Suspense fallback={null}>
                <MobileCatalogBar locale={locale} />
            </Suspense>
        </div>
    )
}
