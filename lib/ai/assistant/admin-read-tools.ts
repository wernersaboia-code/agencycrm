import { tool } from "ai"
import { z } from "zod"
import type { PaymentProvider, Prisma, PurchaseStatus } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { receitaPorMoeda, VENDA_REAL } from "@/lib/admin/receita"
import { ORIGEM_PDF } from "@/lib/marketplace/origem-lead"

/**
 * Leituras amplas do assistente (passo 3): o que o super-admin enxerga no
 * painel — clientes, compras, estudos e leads, amostra grátis, mensagens de
 * contato, blog, textos do site, auditoria e o estado da configuração.
 *
 * Só leitura. O Prisma lê tudo (sem RLS), então cada ferramenta é a barreira:
 * - nunca devolve segredo: tokens de acesso, refresh token do Google, senhas,
 *   chaves e valores de variáveis de ambiente (só "configurada: sim/não");
 * - mostra nome e e-mail de clientes e de quem escreveu, porque o admin vê o
 *   mesmo no painel e precisa disso para atender; CPF/CNPJ, IP e navegador
 *   ficam de fora, porque nenhuma pergunta de rotina precisa deles;
 * - limita linhas e corta textos longos.
 */

export const READ_LIMIT = 25
const TEXT_LIMIT = 1_000
const DAY_MS = 24 * 60 * 60 * 1000

const PURCHASE_STATUSES = ["pending", "paid", "failed", "refunded"] as const satisfies readonly PurchaseStatus[]
const PROVIDERS = ["paypal", "stripe", "mercadopago"] as const satisfies readonly PaymentProvider[]

function falha(nome: string, error: unknown) {
    console.error(`[assistente] ferramenta ${nome} falhou:`, error instanceof Error ? error.message : error)
    return { erro: "Não foi possível consultar os dados." }
}

function dia(data: Date | null | undefined): string | null {
    return data ? data.toISOString().slice(0, 10) : null
}

function momento(data: Date | null | undefined): string | null {
    return data ? data.toISOString().slice(0, 16).replace("T", " ") + " UTC" : null
}

export function cortar(texto: string | null | undefined, limite = TEXT_LIMIT): string | null {
    if (!texto) return null
    const limpo = texto.replace(/\s+/g, " ").trim()
    return limpo.length > limite ? `${limpo.slice(0, limite - 1)}…` : limpo
}

/** Tira tags de HTML (o conteúdo do blog é HTML). */
function semHtml(html: string): string {
    return html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ")
}

function desde(dias: number | undefined, agora: Date): Date | undefined {
    return dias ? new Date(agora.getTime() - dias * DAY_MS) : undefined
}

const limitSchema = z.number().int().min(1).max(READ_LIMIT).default(10)
const sinceDaysSchema = z.number().int().min(1).max(3650).optional().describe("Só os últimos N dias.")

/** Chaves cujo estado (configurada ou não) o assistente pode informar. Nunca o valor. */
export const CONFIG_KEYS = {
    banco: ["DATABASE_URL", "DIRECT_URL", "SECRETS_ENCRYPTION_KEY"],
    pagamentos: [
        "STRIPE_SECRET_KEY",
        "STRIPE_WEBHOOK_SECRET",
        "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
        "PAYPAL_CLIENT_SECRET",
        "NEXT_PUBLIC_PAYPAL_CLIENT_ID",
        "MERCADOPAGO_ACCESS_TOKEN",
    ],
    email: ["SMTP_HOST", "SMTP_USER", "SMTP_PASS", "SMTP_FROM_EMAIL", "GMAIL_USER", "GMAIL_APP_PASSWORD"],
    comprovante: ["SELLER_NAME", "SELLER_ADDRESS"],
    analytics: ["UMAMI_DATABASE_URL", "GOOGLE_SEARCH_CONSOLE_CLIENT_ID", "GOOGLE_SEARCH_CONSOLE_CLIENT_SECRET"],
    assistente: ["OPENROUTER_API_KEY", "ASSISTANT_ENABLED"],
    orbit: ["ORBIT_URL", "ORBIT_EVENTS_SECRET", "ORBIT_API_TOKEN", "CRON_SECRET"],
    outros: ["NEXT_PUBLIC_APP_URL", "NEXT_PUBLIC_SENTRY_DSN"],
} as const

const compraResumo = {
    id: true,
    status: true,
    provider: true,
    isTest: true,
    total: true,
    currency: true,
    buyerEmail: true,
    buyerName: true,
    createdAt: true,
    paidAt: true,
    items: { select: { list: { select: { name: true } } } },
} satisfies Prisma.PurchaseSelect

type CompraResumo = Prisma.PurchaseGetPayload<{ select: typeof compraResumo }>

function formatarCompra(compra: CompraResumo) {
    return {
        id: compra.id,
        status: compra.status,
        meio: compra.provider,
        teste: compra.isTest,
        total: Number(compra.total),
        moeda: compra.currency,
        comprador: { nome: compra.buyerName, email: compra.buyerEmail },
        criadaEm: momento(compra.createdAt),
        pagaEm: momento(compra.paidAt),
        estudos: compra.items.map((item) => item.list.name),
    }
}

export function buildAdminReadTools(agora: () => Date = () => new Date()) {
    return {
        searchCustomers: tool({
            description:
                "Busca clientes e usuários cadastrados por nome ou e-mail, papel, status e data de cadastro. Devolve totais do filtro e, por pessoa: cadastro, último acesso, idioma e quantas compras pagas fez.",
            inputSchema: z.object({
                query: z.string().trim().max(100).optional().describe("Parte do nome ou do e-mail."),
                role: z.enum(["ADMIN", "MANAGER", "USER"]).optional(),
                status: z.enum(["ACTIVE", "INACTIVE", "PENDING"]).optional(),
                sinceDays: sinceDaysSchema.describe("Só quem se cadastrou nos últimos N dias."),
                onlyBuyers: z.boolean().default(false).describe("Só quem tem compra paga (fora as de teste)."),
                limit: limitSchema,
            }),
            execute: async ({ query, role, status, sinceDays, onlyBuyers, limit }) => {
                try {
                    const inicio = desde(sinceDays, agora())
                    const where: Prisma.UserWhereInput = {
                        ...(query
                            ? {
                                  OR: [
                                      { email: { contains: query, mode: "insensitive" } },
                                      { name: { contains: query, mode: "insensitive" } },
                                  ],
                              }
                            : {}),
                        ...(role ? { role } : {}),
                        ...(status ? { status } : {}),
                        ...(inicio ? { createdAt: { gte: inicio } } : {}),
                        ...(onlyBuyers ? { purchases: { some: { ...VENDA_REAL, status: "paid" } } } : {}),
                    }
                    const [total, usuarios] = await Promise.all([
                        prisma.user.count({ where }),
                        prisma.user.findMany({
                            where,
                            orderBy: { createdAt: "desc" },
                            take: limit,
                            select: {
                                id: true,
                                name: true,
                                email: true,
                                role: true,
                                status: true,
                                language: true,
                                createdAt: true,
                                lastLoginAt: true,
                                _count: { select: { purchases: { where: { ...VENDA_REAL, status: "paid" } } } },
                            },
                        }),
                    ])
                    return {
                        totalNoFiltro: total,
                        usuarios: usuarios.map((u) => ({
                            id: u.id,
                            nome: u.name,
                            email: u.email,
                            papel: u.role,
                            status: u.status,
                            idioma: u.language,
                            cadastroEm: dia(u.createdAt),
                            ultimoAcesso: momento(u.lastLoginAt),
                            comprasPagas: u._count.purchases,
                        })),
                    }
                } catch (error) {
                    return falha("searchCustomers", error)
                }
            },
        }),

        getCustomer: tool({
            description:
                "Ficha de um cliente por id ou e-mail: cadastro, compras (com status, valores e estudos), downloads da amostra grátis e mensagens de contato enviadas com o mesmo e-mail.",
            inputSchema: z
                .object({ id: z.string().trim().max(60).optional(), email: z.string().trim().max(200).optional() })
                .refine((v) => v.id || v.email, "Informe id ou email."),
            execute: async ({ id, email }) => {
                try {
                    const usuario = await prisma.user.findFirst({
                        where: id ? { id } : { email: { equals: email, mode: "insensitive" } },
                        select: {
                            id: true,
                            name: true,
                            email: true,
                            role: true,
                            status: true,
                            language: true,
                            timezone: true,
                            createdAt: true,
                            lastLoginAt: true,
                        },
                    })
                    const emailBusca = usuario?.email ?? email
                    if (!usuario && !emailBusca) return { erro: "Cliente não encontrado." }

                    const [compras, amostras, contatos] = await Promise.all([
                        usuario
                            ? prisma.purchase.findMany({
                                  where: { userId: usuario.id },
                                  orderBy: { createdAt: "desc" },
                                  take: READ_LIMIT,
                                  select: compraResumo,
                              })
                            : Promise.resolve([]),
                        emailBusca
                            ? prisma.freeSampleDownload.findMany({
                                  where: { email: { equals: emailBusca, mode: "insensitive" } },
                                  orderBy: { createdAt: "desc" },
                                  take: 10,
                                  select: { createdAt: true, locale: true },
                              })
                            : Promise.resolve([]),
                        emailBusca
                            ? prisma.faqSubmission.findMany({
                                  where: { email: { equals: emailBusca, mode: "insensitive" } },
                                  orderBy: { createdAt: "desc" },
                                  take: 10,
                                  select: { id: true, subject: true, createdAt: true },
                              })
                            : Promise.resolve([]),
                    ])
                    if (!usuario && amostras.length === 0 && contatos.length === 0) {
                        return { erro: "Cliente não encontrado." }
                    }
                    return {
                        cadastro: usuario
                            ? {
                                  id: usuario.id,
                                  nome: usuario.name,
                                  email: usuario.email,
                                  papel: usuario.role,
                                  status: usuario.status,
                                  idioma: usuario.language,
                                  fuso: usuario.timezone,
                                  cadastroEm: dia(usuario.createdAt),
                                  ultimoAcesso: momento(usuario.lastLoginAt),
                              }
                            : null,
                        compras: compras.map(formatarCompra),
                        amostraGratis: amostras.map((a) => ({ em: momento(a.createdAt), idioma: a.locale })),
                        mensagensDeContato: contatos.map((c) => ({ id: c.id, assunto: c.subject, em: momento(c.createdAt) })),
                    }
                } catch (error) {
                    return falha("getCustomer", error)
                }
            },
        }),

        searchPurchases: tool({
            description:
                "Busca compras por status (inclui reembolsos e falhas), meio de pagamento, período, estudo e comprador. Devolve o total do filtro, a receita por moeda (só pagas) e as compras, com nome e e-mail do comprador. Compras de teste ficam fora, salvo se pedir.",
            inputSchema: z.object({
                status: z.enum(PURCHASE_STATUSES).optional(),
                provider: z.enum(PROVIDERS).optional(),
                sinceDays: sinceDaysSchema,
                study: z.string().trim().max(100).optional().describe("Parte do nome ou o slug do estudo."),
                buyer: z.string().trim().max(200).optional().describe("Parte do nome ou do e-mail do comprador."),
                includeTest: z.boolean().default(false),
                limit: limitSchema,
            }),
            execute: async ({ status, provider, sinceDays, study, buyer, includeTest, limit }) => {
                try {
                    const inicio = desde(sinceDays, agora())
                    const where: Prisma.PurchaseWhereInput = {
                        ...(includeTest ? {} : VENDA_REAL),
                        ...(status ? { status } : {}),
                        ...(provider ? { provider } : {}),
                        ...(inicio ? { createdAt: { gte: inicio } } : {}),
                        ...(study
                            ? {
                                  items: {
                                      some: {
                                          list: {
                                              OR: [
                                                  { name: { contains: study, mode: "insensitive" } },
                                                  { slug: study },
                                              ],
                                          },
                                      },
                                  },
                              }
                            : {}),
                        ...(buyer
                            ? {
                                  OR: [
                                      { buyerEmail: { contains: buyer, mode: "insensitive" } },
                                      { buyerName: { contains: buyer, mode: "insensitive" } },
                                      { user: { email: { contains: buyer, mode: "insensitive" } } },
                                  ],
                              }
                            : {}),
                    }
                    const [total, compras, receita] = await Promise.all([
                        prisma.purchase.count({ where }),
                        prisma.purchase.findMany({ where, orderBy: { createdAt: "desc" }, take: limit, select: compraResumo }),
                        // receitaPorMoeda já tira as de teste.
                        receitaPorMoeda({ ...where, status: "paid" }),
                    ])
                    return {
                        totalNoFiltro: total,
                        receitaPagaNoFiltro: receita.map((r) => ({ moeda: r.currency, total: r.total, vendas: r.vendas })),
                        compras: compras.map(formatarCompra),
                    }
                } catch (error) {
                    return falha("searchPurchases", error)
                }
            },
        }),

        getPurchase: tool({
            description:
                "Detalhe de uma compra por id: valores (subtotal, desconto, total), status, meio e identificadores do pagamento para conciliação, itens com preço e downloads, e links de acesso (só quantos e até quando, nunca o token).",
            inputSchema: z.object({ id: z.string().trim().min(1).max(60) }),
            execute: async ({ id }) => {
                try {
                    const compra = await prisma.purchase.findUnique({
                        where: { id },
                        select: {
                            id: true,
                            status: true,
                            provider: true,
                            isTest: true,
                            subtotal: true,
                            discount: true,
                            total: true,
                            currency: true,
                            buyerName: true,
                            buyerEmail: true,
                            userId: true,
                            paypalOrderId: true,
                            stripeSessionId: true,
                            stripePaymentIntentId: true,
                            mercadoPagoPreferenceId: true,
                            mercadoPagoPaymentId: true,
                            createdAt: true,
                            paidAt: true,
                            updatedAt: true,
                            items: {
                                select: {
                                    price: true,
                                    currency: true,
                                    leadsCount: true,
                                    downloadCount: true,
                                    downloadedAt: true,
                                    list: { select: { id: true, name: true, slug: true } },
                                },
                            },
                            purchaseAccessTokens: { select: { expiresAt: true, usedAt: true } },
                        },
                    })
                    if (!compra) return { erro: "Compra não encontrada." }
                    return {
                        id: compra.id,
                        status: compra.status,
                        meio: compra.provider,
                        teste: compra.isTest,
                        valores: {
                            subtotal: Number(compra.subtotal),
                            desconto: Number(compra.discount),
                            total: Number(compra.total),
                            moeda: compra.currency,
                        },
                        comprador: { nome: compra.buyerName, email: compra.buyerEmail, usuarioId: compra.userId },
                        pagamento: {
                            paypalOrderId: compra.paypalOrderId,
                            stripeSessionId: compra.stripeSessionId,
                            stripePaymentIntentId: compra.stripePaymentIntentId,
                            mercadoPagoPreferenceId: compra.mercadoPagoPreferenceId,
                            mercadoPagoPaymentId: compra.mercadoPagoPaymentId,
                        },
                        criadaEm: momento(compra.createdAt),
                        pagaEm: momento(compra.paidAt),
                        atualizadaEm: momento(compra.updatedAt),
                        itens: compra.items.map((item) => ({
                            estudo: item.list.name,
                            slug: item.list.slug,
                            estudoId: item.list.id,
                            preco: Number(item.price),
                            moeda: item.currency,
                            downloads: item.downloadCount,
                            ultimoDownload: momento(item.downloadedAt),
                        })),
                        linksDeAcesso: compra.purchaseAccessTokens.map((t) => ({
                            expiraEm: momento(t.expiresAt),
                            usadoEm: momento(t.usedAt),
                        })),
                    }
                } catch (error) {
                    return falha("getPurchase", error)
                }
            },
        }),

        getStudy: tool({
            description:
                "Ficha completa de um estudo por id ou slug: descrição, idioma, PDF atual e versão anterior, capa, título e descrição de SEO, preços por moeda, empresas (referência interna de preço), leads por origem e por país, vendas pagas e receita por moeda, datas de revisão e atualização.",
            inputSchema: z
                .object({ id: z.string().trim().max(60).optional(), slug: z.string().trim().max(200).optional() })
                .refine((v) => v.id || v.slug, "Informe id ou slug."),
            execute: async ({ id, slug }) => {
                try {
                    const estudo = await prisma.leadList.findFirst({
                        where: id ? { id } : { slug },
                        select: {
                            id: true,
                            name: true,
                            slug: true,
                            description: true,
                            introduction: true,
                            language: true,
                            countries: true,
                            industries: true,
                            price: true,
                            currency: true,
                            prices: { select: { currency: true, amount: true } },
                            isActive: true,
                            isFeatured: true,
                            totalLeads: true,
                            companyCount: true,
                            companyCountManual: true,
                            studyPdfName: true,
                            studyPdfUrl: true,
                            studyPdfPreviousName: true,
                            studyPdfReplacedAt: true,
                            coverImageUrl: true,
                            metaTitle: true,
                            metaDescription: true,
                            dataReviewedAt: true,
                            createdAt: true,
                            updatedAt: true,
                        },
                    })
                    if (!estudo) return { erro: "Estudo não encontrado." }

                    const [porOrigem, porPais, vendas, receita] = await Promise.all([
                        prisma.marketplaceLead.groupBy({
                            by: ["origin"],
                            where: { listId: estudo.id },
                            _count: { _all: true },
                        }),
                        prisma.marketplaceLead.groupBy({
                            by: ["country"],
                            where: { listId: estudo.id },
                            _count: { _all: true },
                            orderBy: { _count: { country: "desc" } },
                            take: 10,
                        }),
                        prisma.purchaseItem.count({
                            where: { listId: estudo.id, purchase: { ...VENDA_REAL, status: "paid" } },
                        }),
                        receitaPorMoeda({ status: "paid", items: { some: { listId: estudo.id } } }),
                    ])
                    return {
                        id: estudo.id,
                        nome: estudo.name,
                        slug: estudo.slug,
                        ativo: estudo.isActive,
                        destaque: estudo.isFeatured,
                        idioma: estudo.language,
                        paises: estudo.countries,
                        setores: estudo.industries,
                        descricao: cortar(estudo.description, 600),
                        introducao: cortar(estudo.introduction, 600),
                        preco: { valor: Number(estudo.price), moeda: estudo.currency },
                        precosPorMoeda: estudo.prices.map((p) => ({ moeda: p.currency, valor: Number(p.amount) })),
                        empresas: { total: estudo.companyCount, conferidoAMao: estudo.companyCountManual },
                        leadsDoComprador: estudo.totalLeads,
                        leadsPorOrigem: Object.fromEntries(porOrigem.map((g) => [g.origin, g._count._all])),
                        leadsPorPais: porPais.map((g) => ({ pais: g.country, leads: g._count._all })),
                        pdf: {
                            temPdf: Boolean(estudo.studyPdfUrl),
                            arquivo: estudo.studyPdfName,
                            versaoAnterior: estudo.studyPdfPreviousName,
                            trocadoEm: dia(estudo.studyPdfReplacedAt),
                        },
                        temCapa: Boolean(estudo.coverImageUrl),
                        seo: {
                            titulo: estudo.metaTitle,
                            descricao: estudo.metaDescription,
                            tamanhoTitulo: estudo.metaTitle?.length ?? 0,
                            tamanhoDescricao: estudo.metaDescription?.length ?? 0,
                        },
                        vendasPagas: vendas,
                        receitaPaga: receita.map((r) => ({ moeda: r.currency, total: r.total })),
                        revisadoEm: dia(estudo.dataReviewedAt),
                        criadoEm: dia(estudo.createdAt),
                        atualizadoEm: dia(estudo.updatedAt),
                    }
                } catch (error) {
                    return falha("getStudy", error)
                }
            },
        }),

        listStudyLeads: tool({
            description:
                "Empresas (leads) de um estudo: nome, país, tipo, setor, site, cidade, se tem e-mail e telefone e se o cadastro está completo. origin 'planilha' é o que o comprador baixa; 'pdf' foi lido do PDF e é só da equipe. Nunca traz e-mails, telefones nem nomes de pessoas: os contatos ficam no estudo, fora do modelo de IA.",
            inputSchema: z.object({
                studyId: z.string().trim().min(1).max(60),
                origin: z.enum(["planilha", ORIGEM_PDF]).optional(),
                country: z.string().trim().max(60).optional(),
                query: z.string().trim().max(100).optional().describe("Parte do nome da empresa."),
                limit: limitSchema,
            }),
            execute: async ({ studyId, origin, country, query, limit }) => {
                try {
                    const where: Prisma.MarketplaceLeadWhereInput = {
                        listId: studyId,
                        ...(origin ? { origin } : {}),
                        ...(country ? { country: { equals: country, mode: "insensitive" } } : {}),
                        ...(query ? { companyName: { contains: query, mode: "insensitive" } } : {}),
                    }
                    const [total, leads] = await Promise.all([
                        prisma.marketplaceLead.count({ where }),
                        prisma.marketplaceLead.findMany({
                            where,
                            orderBy: { companyName: "asc" },
                            take: limit,
                            select: {
                                companyName: true,
                                country: true,
                                companyType: true,
                                sector: true,
                                website: true,
                                emailGeneral: true,
                                phoneGeneral: true,
                                location: true,
                                origin: true,
                                isComplete: true,
                            },
                        }),
                    ])
                    return {
                        totalNoFiltro: total,
                        empresas: leads.map((l) => ({
                            empresa: l.companyName,
                            pais: l.country,
                            tipo: l.companyType,
                            setor: l.sector,
                            site: l.website,
                            temEmail: Boolean(l.emailGeneral),
                            temTelefone: Boolean(l.phoneGeneral),
                            cidade: l.location,
                            origem: l.origin,
                            completo: l.isComplete,
                        })),
                    }
                } catch (error) {
                    return falha("listStudyLeads", error)
                }
            },
        }),

        getFreeSampleStats: tool({
            description:
                "Amostra grátis da home: qual arquivo está ativo, quantos pedidos no período e no total, por idioma, e os pedidos mais recentes (e-mail, data, idioma).",
            inputSchema: z.object({
                days: z.number().int().min(1).max(3650).default(30),
                recent: z.number().int().min(0).max(READ_LIMIT).default(10),
            }),
            execute: async ({ days, recent }) => {
                try {
                    const inicio = desde(days, agora())!
                    const [ativa, total, noPeriodo, porIdioma, recentes] = await Promise.all([
                        prisma.freeSample.findFirst({
                            where: { isActive: true },
                            select: { fileName: true, updatedAt: true },
                        }),
                        prisma.freeSampleDownload.count(),
                        prisma.freeSampleDownload.count({ where: { createdAt: { gte: inicio } } }),
                        prisma.freeSampleDownload.groupBy({
                            by: ["locale"],
                            where: { createdAt: { gte: inicio } },
                            _count: { _all: true },
                        }),
                        prisma.freeSampleDownload.findMany({
                            orderBy: { createdAt: "desc" },
                            take: recent,
                            select: { email: true, locale: true, createdAt: true },
                        }),
                    ])
                    return {
                        amostraAtiva: ativa ? { arquivo: ativa.fileName, desde: dia(ativa.updatedAt) } : null,
                        pedidosTotal: total,
                        pedidosNoPeriodo: { dias: days, pedidos: noPeriodo },
                        porIdioma: Object.fromEntries(porIdioma.map((g) => [g.locale, g._count._all])),
                        recentes: recentes.map((r) => ({ email: r.email, idioma: r.locale, em: momento(r.createdAt) })),
                    }
                } catch (error) {
                    return falha("getFreeSampleStats", error)
                }
            },
        }),

        listContactMessages: tool({
            description:
                "Mensagens do formulário de contato/suporte do site: nome, empresa, e-mail, assunto, mensagem (cortada em 1.000 caracteres), idioma, data e se já foi respondida pelo assistente (respondidaEm). Mais recentes primeiro.",
            inputSchema: z.object({
                sinceDays: sinceDaysSchema,
                query: z.string().trim().max(100).optional().describe("Busca no assunto, na mensagem, no nome ou no e-mail."),
                limit: limitSchema,
            }),
            execute: async ({ sinceDays, query, limit }) => {
                try {
                    const inicio = desde(sinceDays, agora())
                    const where: Prisma.FaqSubmissionWhereInput = {
                        ...(inicio ? { createdAt: { gte: inicio } } : {}),
                        ...(query
                            ? {
                                  OR: [
                                      { subject: { contains: query, mode: "insensitive" } },
                                      { message: { contains: query, mode: "insensitive" } },
                                      { name: { contains: query, mode: "insensitive" } },
                                      { email: { contains: query, mode: "insensitive" } },
                                  ],
                              }
                            : {}),
                    }
                    const [total, mensagens] = await Promise.all([
                        prisma.faqSubmission.count({ where }),
                        prisma.faqSubmission.findMany({
                            where,
                            orderBy: { createdAt: "desc" },
                            take: limit,
                            select: {
                                id: true,
                                name: true,
                                company: true,
                                email: true,
                                subject: true,
                                message: true,
                                locale: true,
                                createdAt: true,
                            },
                        }),
                    ])
                    // Resposta enviada por cartão do assistente fica no AuditLog.
                    const respostas = await prisma.auditLog.findMany({
                        where: { action: "support.replied", targetId: { in: mensagens.map((m) => m.id) } },
                        orderBy: { createdAt: "desc" },
                        select: { targetId: true, createdAt: true },
                    })
                    const respondidaEm = new Map<string, Date>()
                    for (const r of respostas) if (!respondidaEm.has(r.targetId)) respondidaEm.set(r.targetId, r.createdAt)
                    return {
                        totalNoFiltro: total,
                        mensagens: mensagens.map((m) => ({
                            id: m.id,
                            nome: m.name,
                            empresa: m.company,
                            email: m.email,
                            assunto: m.subject,
                            mensagem: cortar(m.message),
                            idioma: m.locale,
                            em: momento(m.createdAt),
                            respondidaEm: momento(respondidaEm.get(m.id)),
                        })),
                    }
                } catch (error) {
                    return falha("listContactMessages", error)
                }
            },
        }),

        searchBlogPosts: tool({
            description:
                "Blog: totais por status, posts por título, status, idioma e categoria, com título, slug, resumo, meta description (e o tamanho dela) por idioma, datas e autor. Use para auditar SEO (ex.: posts sem meta description).",
            inputSchema: z.object({
                query: z.string().trim().max(100).optional().describe("Parte do título ou do slug."),
                status: z.enum(["DRAFT", "PUBLISHED"]).optional(),
                locale: z.string().trim().max(5).optional().describe("Só traduções deste idioma, ex.: de."),
                missingMetaDescription: z.boolean().default(false).describe("Só traduções sem meta description."),
                includeContent: z.boolean().default(false).describe("Inclui o começo do texto (até 1.000 caracteres)."),
                limit: limitSchema,
            }),
            execute: async ({ query, status, locale, missingMetaDescription, includeContent, limit }) => {
                try {
                    const filtroTraducao: Prisma.BlogPostTranslationWhereInput = {
                        ...(locale ? { locale } : {}),
                        ...(query
                            ? {
                                  OR: [
                                      { title: { contains: query, mode: "insensitive" } },
                                      { slug: { contains: query, mode: "insensitive" } },
                                  ],
                              }
                            : {}),
                        ...(missingMetaDescription ? { OR: [{ metaDescription: null }, { metaDescription: "" }] } : {}),
                    }
                    const temFiltroTraducao = Object.keys(filtroTraducao).length > 0
                    const where: Prisma.BlogPostWhereInput = {
                        ...(status ? { status } : {}),
                        ...(temFiltroTraducao ? { translations: { some: filtroTraducao } } : {}),
                    }
                    const [porStatus, total, posts] = await Promise.all([
                        prisma.blogPost.groupBy({ by: ["status"], _count: { _all: true } }),
                        prisma.blogPost.count({ where }),
                        prisma.blogPost.findMany({
                            where,
                            orderBy: [{ publishedAt: "desc" }, { updatedAt: "desc" }],
                            take: limit,
                            select: {
                                id: true,
                                status: true,
                                publishedAt: true,
                                updatedAt: true,
                                coverImageUrl: true,
                                author: { select: { name: true } },
                                category: { select: { key: true } },
                                translations: {
                                    where: temFiltroTraducao ? filtroTraducao : undefined,
                                    orderBy: { locale: "asc" },
                                    select: {
                                        locale: true,
                                        title: true,
                                        slug: true,
                                        excerpt: true,
                                        metaDescription: true,
                                        contentHtml: includeContent,
                                    },
                                },
                            },
                        }),
                    ])
                    return {
                        postsPorStatus: Object.fromEntries(porStatus.map((g) => [g.status, g._count._all])),
                        totalNoFiltro: total,
                        posts: posts.map((p) => ({
                            id: p.id,
                            status: p.status,
                            publicadoEm: dia(p.publishedAt),
                            atualizadoEm: dia(p.updatedAt),
                            autor: p.author?.name ?? null,
                            categoria: p.category?.key ?? null,
                            temCapa: Boolean(p.coverImageUrl),
                            traducoes: p.translations.map((t) => ({
                                idioma: t.locale,
                                titulo: t.title,
                                slug: t.slug,
                                resumo: cortar(t.excerpt, 300),
                                metaDescription: t.metaDescription || null,
                                tamanhoMetaDescription: t.metaDescription?.length ?? 0,
                                ...(includeContent && "contentHtml" in t
                                    ? { inicioDoTexto: cortar(semHtml(String(t.contentHtml))) }
                                    : {}),
                            })),
                        })),
                    }
                } catch (error) {
                    return falha("searchBlogPosts", error)
                }
            },
        }),

        searchSiteTexts: tool({
            description:
                "Textos editáveis do site (tela Conteúdo): por idioma e chave, com o valor publicado e o rascunho. Use onlyPendingDrafts para ver o que foi editado e ainda não publicado.",
            inputSchema: z.object({
                locale: z.string().trim().max(5).optional(),
                key: z.string().trim().max(200).optional().describe("Parte da chave, ex.: landing.hero."),
                onlyPendingDrafts: z.boolean().default(false),
                limit: limitSchema,
            }),
            execute: async ({ locale, key, onlyPendingDrafts, limit }) => {
                try {
                    const where: Prisma.SiteTextWhereInput = {
                        ...(locale ? { locale } : {}),
                        ...(key ? { key: { contains: key } } : {}),
                    }
                    const textos = await prisma.siteText.findMany({
                        where,
                        orderBy: { updatedAt: "desc" },
                        take: onlyPendingDrafts ? 500 : limit,
                        select: { locale: true, key: true, draftValue: true, publishedValue: true, updatedAt: true },
                    })
                    const filtrados = onlyPendingDrafts
                        ? textos.filter((t) => t.draftValue !== null && t.draftValue !== t.publishedValue).slice(0, limit)
                        : textos
                    return {
                        textos: filtrados.map((t) => ({
                            idioma: t.locale,
                            chave: t.key,
                            publicado: cortar(t.publishedValue, 500),
                            rascunho: cortar(t.draftValue, 500),
                            rascunhoPendente: t.draftValue !== null && t.draftValue !== t.publishedValue,
                            atualizadoEm: dia(t.updatedAt),
                        })),
                    }
                } catch (error) {
                    return falha("searchSiteTexts", error)
                }
            },
        }),

        listAuditLog: tool({
            description:
                "Registro de auditoria das ações administrativas: quem fez (e-mail), ação, alvo, detalhes e quando. Filtra por ação, tipo e id do alvo, autor e período.",
            inputSchema: z.object({
                action: z.string().trim().max(80).optional().describe("Parte do nome da ação."),
                targetType: z.string().trim().max(60).optional(),
                targetId: z.string().trim().max(60).optional(),
                actor: z.string().trim().max(200).optional().describe("Parte do e-mail de quem fez."),
                sinceDays: sinceDaysSchema,
                limit: limitSchema,
            }),
            execute: async ({ action, targetType, targetId, actor, sinceDays, limit }) => {
                try {
                    const inicio = desde(sinceDays, agora())
                    const where: Prisma.AuditLogWhereInput = {
                        ...(action ? { action: { contains: action, mode: "insensitive" } } : {}),
                        ...(targetType ? { targetType } : {}),
                        ...(targetId ? { targetId } : {}),
                        ...(actor ? { actorEmail: { contains: actor, mode: "insensitive" } } : {}),
                        ...(inicio ? { createdAt: { gte: inicio } } : {}),
                    }
                    const [total, registros] = await Promise.all([
                        prisma.auditLog.count({ where }),
                        prisma.auditLog.findMany({
                            where,
                            orderBy: { createdAt: "desc" },
                            take: limit,
                            select: {
                                actorEmail: true,
                                action: true,
                                targetType: true,
                                targetId: true,
                                metadata: true,
                                createdAt: true,
                            },
                        }),
                    ])
                    return {
                        totalNoFiltro: total,
                        registros: registros.map((r) => ({
                            quem: r.actorEmail,
                            acao: r.action,
                            alvo: `${r.targetType}:${r.targetId}`,
                            detalhes: r.metadata ? cortar(JSON.stringify(r.metadata), 500) : null,
                            em: momento(r.createdAt),
                        })),
                    }
                } catch (error) {
                    return falha("listAuditLog", error)
                }
            },
        }),

        getSystemStatus: tool({
            description:
                "Estado da configuração do sistema: quais variáveis estão configuradas (só sim/não, nunca o valor), modo do Stripe e do PayPal (teste ou produção), se o comprovante de compra tem os dados do vendedor, conexão do Search Console, setores cadastrados e textos do site com rascunho pendente.",
            inputSchema: z.object({}),
            execute: async () => {
                try {
                    const [gsc, setores, textos] = await Promise.all([
                        prisma.googleSearchConsoleConnection.findFirst({
                            orderBy: { updatedAt: "desc" },
                            select: { siteUrl: true, connectedEmail: true, updatedAt: true },
                        }),
                        prisma.industry.count(),
                        prisma.siteText.findMany({ select: { draftValue: true, publishedValue: true } }),
                    ])
                    const configurada = (chave: string) => Boolean(process.env[chave]?.trim())
                    const variaveis = Object.fromEntries(
                        Object.entries(CONFIG_KEYS).map(([grupo, chaves]) => [
                            grupo,
                            Object.fromEntries(chaves.map((chave) => [chave, configurada(chave)])),
                        ])
                    )
                    return {
                        variaveisConfiguradas: variaveis,
                        pagamentos: {
                            stripe: process.env.STRIPE_SECRET_KEY?.startsWith("sk_live") ? "produção" : "teste",
                            paypal: process.env.PAYPAL_MODE === "live" ? "produção" : "teste",
                        },
                        comprovanteDeCompra: configurada("SELLER_NAME") && configurada("SELLER_ADDRESS") ? "ativo" : "faltam dados do vendedor",
                        searchConsole: gsc
                            ? { site: gsc.siteUrl, contaGoogle: gsc.connectedEmail, conectadoEm: dia(gsc.updatedAt) }
                            : null,
                        setoresCadastrados: setores,
                        textosComRascunhoPendente: textos.filter(
                            (t) => t.draftValue !== null && t.draftValue !== t.publishedValue
                        ).length,
                    }
                } catch (error) {
                    return falha("getSystemStatus", error)
                }
            },
        }),
    }
}
