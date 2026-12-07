export default function robots() {
    return {
        rules: [
            {
                userAgent: "*",
                allow: "/",
                // /my-purchases vive no segmento [locale], então precisa das
                // duas formas: a sem prefixo e o curinga /*/my-purchases para
                // /de/my-purchases e demais idiomas. As outras entradas ficam
                // fora de [locale] e nunca ganham prefixo.
                disallow: [
                    "/super-admin",
                    "/api/",
                    "/my-purchases",
                    "/*/my-purchases",
                    // Catálogo filtrado ou reordenado: são recortes que já
                    // canonizam para /catalog, e os robôs percorriam as
                    // combinações ~2.000 vezes por dia, cada uma lendo o banco
                    // (cota de egress do Supabase, 12.2026). `?page=N` sem
                    // filtro continua liberado: é por ele que o buscador chega
                    // aos estudos da página 2 em diante.
                    "/*catalog?*countries=",
                    "/*catalog?*industries=",
                    "/*catalog?*languages=",
                    "/*catalog?*search=",
                    "/*catalog?*sort=",
                ],
            },
        ],
        sitemap: `${process.env.NEXT_PUBLIC_APP_URL || "https://www.easyprospect.com.br"}/sitemap.xml`,
    }
}
