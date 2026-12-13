import type { Metadata } from "next"
import { Suspense } from "react"
import { notFound } from "next/navigation"
import { GeistSans } from "geist/font/sans"
import { GeistMono } from "geist/font/mono"
import { SiteAnalytics } from "@/components/analytics/site-analytics"
import { UmamiAnalytics } from "@/components/analytics/umami-analytics"
import { SpeedInsights } from "@vercel/speed-insights/next"
import { hasLocale, NextIntlClientProvider } from "next-intl"
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server"
import { semTextosDoAdmin } from "@/lib/i18n/sem-textos-do-admin"
import { routing } from "@/lib/i18n/routing"
import { htmlLangFor, dirForLocale, type Locale } from "@/lib/i18n/locales"
import { robotsForLocale } from "@/lib/seo/indexability"
import { JsonLd } from "@/components/seo/json-ld"
import { buildOrganizationSchema, buildWebSiteSchema } from "@/lib/seo/schema"
import "../globals.css"
import { Providers } from "../providers"
import { MarketplaceHeader } from "@/components/marketplace/marketplace-header"
import { MarketplaceFooter } from "@/components/marketplace/marketplace-footer"
import { SyncLocaleCookie } from "@/components/marketplace/sync-locale-cookie"
import { CartProvider } from "@/contexts/cart-context"
import { CartDrawer } from "@/components/marketplace/cart-drawer"
import { UtmDaVisitaProvider } from "@/components/analytics/utm-da-visita"

export async function generateMetadata({
    params,
}: {
    params: Promise<{ locale: string }>
}): Promise<Metadata> {
    const { locale } = await params

    // Segmento que não é idioma (`/llms.txt`, `/qualquer-coisa`) casa com esta
    // rota e vai terminar em 404 — mas a metadata roda ANTES do `notFound()` do
    // layout. Sem esta saída antecipada, o next-intl é acionado com um locale
    // inválido, cai no cookie e transforma uma página pré-renderizada em
    // dinâmica no meio da requisição: o Next responde 500 no lugar do 404.
    if (!hasLocale(routing.locales, locale)) {
        return {}
    }

    const tMeta = await getTranslations({ locale, namespace: "landing.meta" })

    return {
        // Vinham do layout único que existia acima deste. Como agora ESTE é o
        // root layout do funil, precisam ser declarados aqui: sem
        // `metadataBase`, toda URL relativa de imagem (og:image) sai quebrada
        // no compartilhamento.
        metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "https://www.easyprospect.com.br"),
        manifest: "/manifest.json",
        // Título, descrição e cartões saem das mensagens do idioma. Antes eram
        // três cópias de uma string em português — "Easy Prospect - Leads
        // Qualificados de Comércio Exterior" — servida também ao visitante
        // alemão e holandês, com `keywords` listando "leads" e "prospecção".
        // Era a identidade legível por máquina do site inteiro contradizendo a
        // vitrine, e o que um classificador de risco lê primeiro.
        title: {
            absolute: `${tMeta("title")} | Easy Prospect`,
            template: "%s | Easy Prospect",
        },
        description: tMeta("description"),
        openGraph: {
            type: "website",
            siteName: "Easy Prospect",
            title: `${tMeta("title")} | Easy Prospect`,
            description: tMeta("description"),
            images: [{ url: "/opengraph-image", width: 1200, height: 630 }],
        },
        twitter: {
            card: "summary_large_image",
            title: `${tMeta("title")} | Easy Prospect`,
            description: tMeta("description"),
            images: ["/opengraph-image"],
        },
        robots: robotsForLocale(locale),
    }
}

export function generateStaticParams() {
    return routing.locales.map((locale) => ({ locale }))
}

// Sem `dynamicParams = false` aqui, de propósito. Ele entrou em 28.07 para
// `/llms.txt` e afins darem 404 em vez de 500, mas o Next aplica o valor à rota
// inteira: qualquer segmento abaixo que o declare false faz TODO param fora do
// build virar 404. Com ele, estudo publicado depois do deploy não tinha ficha
// em `/list/[slug]` até o próximo build (13.10.2026, Itália e Espanha OTC).
// O 500 já é evitado sem ele: o `notFound()` abaixo, a saída antecipada da
// `generateMetadata` e o `request.ts` que não lê cookie com segmento presente.
// Conferido num build de produção: `/llms.txt`, `/.env`, `/wp-login.php`,
// `/foo/bar.txt` → 404, sem erro no log.

export default async function MarketplaceLayout({
    children,
    params,
}: {
    children: React.ReactNode
    params: Promise<{ locale: string }>
}) {
    const { locale } = await params
    if (!hasLocale(routing.locales, locale)) notFound()

    // Sem isto as páginas do segmento viram dinâmicas e perdem o ISR.
    setRequestLocale(locale)

    const messages = await getMessages()

    const tA11y = await getTranslations({ locale, namespace: "a11y" })

    return (
        // Este é o root layout do funil: o `<html>` sai daqui, e não de um
        // layout único no topo de `app/`. O motivo é o `lang`: um layout acima
        // do segmento não enxerga `params.locale` e precisaria ler o cookie
        // (`getLocale()`), o que desligava a renderização estática de todas as
        // páginas. Com o locale vindo da própria URL, o funil volta a ser
        // pré-renderizado e servido pela CDN. As áreas internas têm o seu root
        // layout em `app/(app)`.
        <html lang={htmlLangFor(locale as Locale)} dir={dirForLocale(locale as Locale)} suppressHydrationWarning>
        <head>
            <link rel="preconnect" href="https://flagcdn.com" />
        </head>
        <body className={`${GeistSans.variable} ${GeistMono.variable} font-sans antialiased`}>
        <JsonLd data={buildOrganizationSchema()} />
        <JsonLd data={buildWebSiteSchema()} />
        <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
        >
            {tA11y("skipToContent")}
        </a>
        <Providers>
            <NextIntlClientProvider locale={locale} messages={semTextosDoAdmin(messages)}>
                <CartProvider>
                    <UtmDaVisitaProvider>
                    <div className="min-h-screen flex flex-col">
                        <Suspense fallback={<div className="h-16 bg-background border-b" />}>
                            <MarketplaceHeader />
                        </Suspense>

                        <SyncLocaleCookie locale={locale as Locale} />

                        <main id="main-content" className="flex-1">
                            {children}
                        </main>

                        <MarketplaceFooter locale={locale as Locale} />

                        {/* Cart Drawer - Global */}
                        <CartDrawer />
                    </div>
                    </UtmDaVisitaProvider>
                </CartProvider>
            </NextIntlClientProvider>
        </Providers>
        {/* Web Analytics e Speed Insights só existem na Vercel (a variável
            VERCEL é definida por ela no build e na execução). Desde 30.11.2026
            o site também roda em contêiner na VPS, onde os scripts de
            /_vercel/* dão 404 — e cada 404 era uma requisição a mais no
            servidor, sem medir nada. */}
        {process.env.VERCEL ? (
            <>
                <SiteAnalytics />
                <SpeedInsights />
            </>
        ) : process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID ? (
            // Na VPS a contagem é do Umami (ver components/analytics/umami-analytics.tsx).
            <UmamiAnalytics websiteId={process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID} />
        ) : null}
        </body>
        </html>
    )
}
