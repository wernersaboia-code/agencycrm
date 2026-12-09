import { montarLlmsTxt, type EstudoNoLlmsTxt } from "@/lib/seo/llms-txt"
import type { Setor } from "@/lib/marketplace/setores"

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL || "https://www.easyprospect.com.br"

// Mesma janela do sitemap, e pelo mesmo motivo: estudo tirado do ar não pode
// continuar oferecido aos robôs até o próximo deploy, e o arquivo não pode ser
// reconstruído (lendo o banco) a cada visita de robô — cota de egress do
// Supabase. O segmento estático `llms.txt` ganha do `[locale]`, que antes
// respondia 404 a este caminho.
export const revalidate = 3600

export async function GET() {
    let estudos: EstudoNoLlmsTxt[] | null = null
    let setores: Setor[] = []
    try {
        // Import dinâmico como no sitemap: falha ao CARREGAR o cliente do banco
        // também precisa cair no catch, não derrubar a rota.
        const { prisma } = await import("@/lib/prisma")
        const { getSetores } = await import("@/lib/marketplace/setores-servidor")
        ;[estudos, setores] = await Promise.all([
            // Só campos públicos da ficha: nada de companyCount, preço ou
            // previewData (ver CAMPOS_SO_DO_ADMIN).
            prisma.leadList.findMany({
                where: { isActive: true },
                select: {
                    slug: true,
                    name: true,
                    description: true,
                    metaDescription: true,
                    countries: true,
                    industries: true,
                },
                take: 1000,
            }),
            getSetores(),
        ])
    } catch {
        estudos = null
    }

    return new Response(montarLlmsTxt({ baseUrl: BASE_URL, estudos, setores }), {
        headers: { "Content-Type": "text/plain; charset=utf-8" },
    })
}
