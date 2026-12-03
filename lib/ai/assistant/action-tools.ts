import { tool } from "ai"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { LIMITES_DE_POST } from "@/lib/validations/blog"
import { BLOG_LOCALES } from "@/lib/blog/locales"
import { editableLocales, editableNamespaces } from "@/lib/site-content/config"

/**
 * Ações do assistente (passo 4). A IA nunca grava nem envia nada sozinha.
 *
 * Dois tipos:
 * - Cartão de confirmação: a ferramenta só PREPARA — confere no banco, monta a
 *   prévia com dados verdadeiros (destinatário, compra, texto atual) e devolve
 *   `{ status: "pending" }`. A tela mostra o cartão; o envio ou a gravação só
 *   acontece no clique do admin, em confirmAssistantAction, que relê a prévia
 *   gravada na conversa (não o que o navegador mandar) e registra auditoria e
 *   memória. E-mail real só sai assim.
 * - Rascunho sem gravação: preço, publicação e SEO do estudo. Por decisão do
 *   Werner, no começo nada disso é gravado: o cartão mostra a sugestão ao lado
 *   do valor atual e leva à tela onde o admin aplica, se quiser.
 */

export const CONFIRMABLE_TOOLS = [
    "prepareReceiptResend",
    "draftCustomerEmail",
    "draftSupportReply",
    "draftSiteText",
    "draftBlogPost",
    // Passo 7: criar no Orbit (ferramentas em orbit-tools.ts).
    "draftOrbitLead",
    "draftOrbitTask",
] as const
export type ConfirmableTool = (typeof CONFIRMABLE_TOOLS)[number]

export const EMAIL_SUBJECT_MAX = 200
export const EMAIL_BODY_MAX = 8_000

const PENDING = "pending" as const

function falha(nome: string, error: unknown) {
    console.error(`[assistente] ferramenta ${nome} falhou:`, error instanceof Error ? error.message : error)
    return { erro: "Não foi possível preparar a ação agora." }
}

function isEditableKey(key: string) {
    return editableNamespaces.some((namespace) => key === namespace || key.startsWith(`${namespace}.`))
}

/**
 * Destinatário precisa ser alguém que já está no sistema: cliente, comprador,
 * quem escreveu pelo contato ou pediu a amostra. Barra o e-mail para um
 * endereço que veio de texto de terceiros (injeção de prompt num contato).
 */
export async function knownRecipient(email: string): Promise<{ email: string; nome: string | null } | null> {
    const igual = { equals: email, mode: "insensitive" as const }
    const [usuario, compra, contato, amostra] = await Promise.all([
        prisma.user.findFirst({ where: { email: igual }, select: { email: true, name: true } }),
        prisma.purchase.findFirst({ where: { buyerEmail: igual }, select: { buyerEmail: true, buyerName: true } }),
        prisma.faqSubmission.findFirst({ where: { email: igual }, select: { email: true, name: true } }),
        prisma.freeSampleDownload.findFirst({ where: { email: igual }, select: { email: true } }),
    ])
    if (usuario) return { email: usuario.email, nome: usuario.name }
    if (compra?.buyerEmail) return { email: compra.buyerEmail, nome: compra.buyerName }
    if (contato) return { email: contato.email, nome: contato.name }
    if (amostra) return { email: amostra.email, nome: null }
    return null
}

const emailBody = z.string().trim().min(1).max(EMAIL_BODY_MAX).describe("Texto do e-mail, sem HTML. Quebras de linha viram parágrafos.")
const emailSubject = z.string().trim().min(1).max(EMAIL_SUBJECT_MAX)

export function buildActionTools() {
    return {
        prepareReceiptResend: tool({
            description:
                "Prepara o reenvio do e-mail de confirmação da compra (com o comprovante e um link de acesso novo, válido por 24 h) ao comprador. Só para compras pagas. Nada é enviado: o admin confirma no cartão.",
            inputSchema: z.object({ purchaseId: z.string().trim().min(1).max(60) }),
            execute: async ({ purchaseId }) => {
                try {
                    const compra = await prisma.purchase.findUnique({
                        where: { id: purchaseId },
                        select: {
                            id: true,
                            status: true,
                            total: true,
                            currency: true,
                            paidAt: true,
                            user: { select: { email: true, name: true } },
                            items: { select: { list: { select: { name: true } } } },
                        },
                    })
                    if (!compra) return { erro: "Compra não encontrada." }
                    if (compra.status !== "paid") return { erro: `A compra está "${compra.status}"; só compra paga tem comprovante.` }
                    return {
                        status: PENDING,
                        compra: {
                            id: compra.id,
                            para: compra.user.email,
                            nome: compra.user.name,
                            total: Number(compra.total),
                            moeda: compra.currency,
                            pagaEm: compra.paidAt?.toISOString().slice(0, 10) ?? null,
                            estudos: compra.items.map((item) => item.list.name),
                        },
                    }
                } catch (error) {
                    return falha("prepareReceiptResend", error)
                }
            },
        }),

        draftCustomerEmail: tool({
            description:
                "Rascunho de e-mail a um cliente que já está no sistema (cadastro, compra, contato ou amostra). O admin revisa, pode editar e envia no cartão; nada sai sem o clique. Não serve para responder mensagem de contato: use draftSupportReply.",
            inputSchema: z.object({
                to: z.string().trim().email().max(200),
                subject: emailSubject,
                body: emailBody,
            }),
            execute: async ({ to, subject, body }) => {
                try {
                    const destinatario = await knownRecipient(to)
                    if (!destinatario) {
                        return { erro: "Esse e-mail não é de nenhum cliente, comprador ou contato do sistema; não preparo envio para ele." }
                    }
                    return { status: PENDING, email: { para: destinatario.email, nome: destinatario.nome, assunto: subject, texto: body } }
                } catch (error) {
                    return falha("draftCustomerEmail", error)
                }
            },
        }),

        draftSupportReply: tool({
            description:
                "Rascunho de resposta a uma mensagem do formulário de contato (pelo id). Vai para o e-mail de quem escreveu. O admin revisa, pode editar e envia no cartão; nada sai sem o clique.",
            inputSchema: z.object({
                messageId: z.string().trim().min(1).max(60),
                subject: emailSubject.optional().describe("Sem assunto, usa \"Re: \" + o assunto original."),
                body: emailBody,
            }),
            execute: async ({ messageId, subject, body }) => {
                try {
                    const mensagem = await prisma.faqSubmission.findUnique({
                        where: { id: messageId },
                        select: { id: true, name: true, email: true, subject: true, locale: true, createdAt: true },
                    })
                    if (!mensagem) return { erro: "Mensagem de contato não encontrada." }
                    return {
                        status: PENDING,
                        email: {
                            para: mensagem.email,
                            nome: mensagem.name,
                            assunto: (subject ?? `Re: ${mensagem.subject}`).slice(0, EMAIL_SUBJECT_MAX),
                            texto: body,
                        },
                        mensagemOriginal: {
                            id: mensagem.id,
                            assunto: mensagem.subject,
                            idioma: mensagem.locale,
                            em: mensagem.createdAt.toISOString().slice(0, 10),
                        },
                    }
                } catch (error) {
                    return falha("draftSupportReply", error)
                }
            },
        }),

        draftSiteText: tool({
            description:
                "Propõe um texto novo para uma chave editável do site (tela Conteúdo). Ao confirmar, grava só o RASCUNHO; publicar continua sendo na tela Conteúdo. Use searchSiteTexts antes para achar a chave.",
            inputSchema: z.object({
                locale: z.enum(editableLocales),
                key: z.string().trim().regex(/^[a-zA-Z0-9_.-]+$/).max(180),
                value: z.string().trim().min(1).max(12_000),
            }),
            execute: async ({ locale, key, value }) => {
                try {
                    if (!isEditableKey(key)) {
                        return { erro: `A chave "${key}" não é editável pela tela Conteúdo.` }
                    }
                    const atual = await prisma.siteText.findUnique({
                        where: { locale_key: { locale, key } },
                        select: { draftValue: true, publishedValue: true },
                    })
                    return {
                        status: PENDING,
                        texto: {
                            idioma: locale,
                            chave: key,
                            novo: value,
                            publicadoAtual: atual?.publishedValue ?? null,
                            rascunhoAtual: atual?.draftValue ?? null,
                        },
                    }
                } catch (error) {
                    return falha("draftSiteText", error)
                }
            },
        }),

        draftBlogPost: tool({
            description:
                "Propõe um post novo para o blog, num idioma. Ao confirmar, cria o post como RASCUNHO (nunca publicado); revisar e publicar continua sendo na tela do blog.",
            inputSchema: z.object({
                locale: z.enum(BLOG_LOCALES),
                title: z.string().trim().min(1).max(LIMITES_DE_POST.title),
                slug: z.string().trim().min(1).max(LIMITES_DE_POST.slug).regex(/^[a-z0-9-]+$/),
                excerpt: z.string().trim().max(LIMITES_DE_POST.excerpt),
                metaDescription: z.string().trim().max(LIMITES_DE_POST.metaDescription).optional(),
                contentHtml: z.string().max(60_000).describe("Corpo do post em HTML simples (p, h2, h3, ul, li, strong, a)."),
            }),
            execute: async (input) => {
                try {
                    const repetido = await prisma.blogPostTranslation.findFirst({
                        where: { locale: input.locale, slug: input.slug },
                        select: { id: true },
                    })
                    if (repetido) return { erro: `Já existe um post em ${input.locale} com o slug "${input.slug}".` }
                    return { status: PENDING, post: input }
                } catch (error) {
                    return falha("draftBlogPost", error)
                }
            },
        }),

        draftStudyChange: tool({
            description:
                "Sugestão de mudança num estudo — preço numa moeda, publicar ou despublicar, título ou descrição de SEO — mostrada ao lado do valor atual. NÃO grava nada: o admin aplica na tela do estudo, se quiser.",
            inputSchema: z.object({
                studyId: z.string().trim().min(1).max(60),
                price: z
                    .object({ currency: z.string().trim().length(3), amount: z.number().positive().max(100_000) })
                    .optional(),
                publish: z.boolean().optional().describe("true para publicar (ativar), false para despublicar."),
                metaTitle: z.string().trim().max(120).optional(),
                metaDescription: z.string().trim().max(320).optional(),
                reason: z.string().trim().max(500).describe("Por que sugerir a mudança, em uma ou duas frases."),
            }),
            execute: async ({ studyId, price, publish, metaTitle, metaDescription, reason }) => {
                try {
                    const estudo = await prisma.leadList.findUnique({
                        where: { id: studyId },
                        select: {
                            id: true,
                            name: true,
                            isActive: true,
                            studyPdfUrl: true,
                            metaTitle: true,
                            metaDescription: true,
                            prices: { select: { currency: true, amount: true } },
                        },
                    })
                    if (!estudo) return { erro: "Estudo não encontrado." }
                    const moeda = price?.currency.toUpperCase()
                    const precoAtual = moeda ? estudo.prices.find((p) => p.currency === moeda) : undefined
                    return {
                        status: "draft" as const,
                        estudo: { id: estudo.id, nome: estudo.name, link: `/super-admin/marketplace/lists/${estudo.id}` },
                        motivo: reason,
                        preco: price
                            ? { moeda, atual: precoAtual ? Number(precoAtual.amount) : null, sugerido: price.amount }
                            : undefined,
                        publicacao:
                            publish === undefined
                                ? undefined
                                : {
                                      atual: estudo.isActive,
                                      sugerido: publish,
                                      aviso: publish && !estudo.studyPdfUrl ? "O estudo ainda não tem PDF." : undefined,
                                  },
                        seo:
                            metaTitle || metaDescription
                                ? {
                                      tituloAtual: estudo.metaTitle,
                                      tituloSugerido: metaTitle,
                                      descricaoAtual: estudo.metaDescription,
                                      descricaoSugerida: metaDescription,
                                  }
                                : undefined,
                    }
                } catch (error) {
                    return falha("draftStudyChange", error)
                }
            },
        }),
    }
}
