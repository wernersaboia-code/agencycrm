// actions/admin/lists.ts
"use server"

import { revalidatePath, updateTag } from "next/cache"
import { avisarIndexNow, urlsDoEstudo } from "@/lib/seo/indexnow"
import { LEADS_DO_COMPRADOR } from "@/lib/marketplace/origem-lead"
import { prisma } from "@/lib/prisma"
import { requireAdmin } from "@/lib/auth"
import type { MarketplaceLeadData } from "@/lib/constants/marketplace-csv.constants"
import type { LeadList } from "@prisma/client"
import { z } from "zod"
import { recordAudit } from "@/lib/audit"
import { canPublishList } from "@/lib/marketplace/list-publishing"
import { checkAdminRateLimit } from "@/lib/rate-limit"
import { DEFAULT_CURRENCY } from "@/lib/currency"
import { writeListPrices } from "@/lib/marketplace/list-prices"
import { describeListError, type ActionResult } from "@/lib/admin/action-errors"
import { TAG_RESUMO_CATALOGO } from "@/lib/marketplace/resumo-catalogo"
import { LOCALES } from "@/lib/i18n/locales"
import { normalizarTextoColado } from "@/lib/marketplace/texto-colado"
import { introducaoParaGravar } from "@/lib/marketplace/resumo-formatado"
import { contarEmpresasDoPdf, extrairResumoDoPdf } from "@/lib/marketplace/pdf-do-estudo"
import { downloadListPdf } from "@/lib/supabase/list-studies"

interface CreateListData {
    name: string
    slug: string
    description?: string
    introduction?: string
    language?: string
    countries: string[]
    industries: string[]
    // A lista não tem mais UMA moeda: tem um preço por moeda oferecida.
    prices: {
        EUR: number
        BRL: number
        USD?: number
    }
    totalLeads?: number
    /**
     * Empresas do diretório, conferidas pelo admin. Só é enviado quando o campo
     * mudou; `undefined` mantém o número atual (estimado ou conferido).
     */
    companyCount?: number
    isActive: boolean
    isFeatured: boolean
    /** URL pública da capa do estudo. Vazio = sem capa (fallback da marca). */
    coverImageUrl?: string
}

const listDataSchema = z.object({
    name: z.string().trim().min(3).max(160),
    slug: z.string().trim().min(3).max(180).regex(/^[a-z0-9-]+$/),
    description: z.string().trim().max(5000).optional(),
    // A introdução agora guarda HTML (negrito, itálico, listas), então o teto
    // é maior que o do texto puro: as tags contam e o conteúdo visível é o
    // mesmo de antes.
    introduction: z.string().trim().max(50000).optional(),
    language: z.enum(["pt", "en", "de", "fr", "es", "it", "nl"]).optional(),
    countries: z.array(z.string().trim().min(2).max(3)).min(1).max(100),
    industries: z.array(z.string().trim().min(1).max(80)).max(100),
    // EUR é a moeda de referência e o fallback da vitrine; BRL é a moeda da
    // cobrança (o Mercado Pago só cobra em reais). Os dois são obrigatórios.
    prices: z.object({
        EUR: z.number().finite().positive().max(999999),
        BRL: z.number().finite().positive().max(999999),
        USD: z.number().finite().positive().max(999999).optional(),
    }),
    // Número declarado manualmente pelo admin. A importação de leads
    // sobrescreve com a contagem real (fonte mais confiável quando existe).
    totalLeads: z.number().int().min(0).max(999999999).optional(),
    companyCount: z.number().int().min(0).max(100000).optional(),
    isActive: z.boolean(),
    isFeatured: z.boolean(),
    // Capa do estudo. String vazia é aceita e normalizada para null: limpar o
    // campo na edição precisa REMOVER a capa, não preservar a anterior.
    coverImageUrl: z.union([z.literal(""), z.string().trim().url().max(1000)]).optional(),
})

/** Capa vazia vira `null`; o schema do Product cai na imagem padrão. */
function normalizarCapa(valor: string | undefined): string | null {
    const trimmed = valor?.trim()
    return trimmed ? trimmed : null
}

/**
 * Descrição colada de um estudo em PDF, pronta para gravar.
 *
 * A descrição continua TEXTO PURO copiado do documento, então chega com as
 * quebras de linha visuais do PDF no meio do texto. A limpeza junta cada
 * parágrafo de volta (ver lib/marketplace/texto-colado.ts). Vazio depois da
 * limpeza vira `null` — string em branco no banco não é conteúdo.
 */
function descricaoParaGravar(valor: string | undefined): string | null {
    const limpo = normalizarTextoColado(valor)
    return limpo ? limpo : null
}

// Tipo serializado para retornar ao client
interface SerializedList {
    id: string
    name: string
    slug: string
    description: string | null
    introduction: string | null
    language: string | null
    studyPdfUrl: string | null
    studyPdfName: string | null
    countries: string[]
    industries: string[]
    totalLeads: number
    companyCount: number | null
    companyCountManual: boolean
    price: number
    currency: string
    isActive: boolean
    isFeatured: boolean
    coverImageUrl: string | null
    previewData: unknown
    createdAt: string
    updatedAt: string
    dataReviewedAt: string | null
}

// Função auxiliar para serializar lista
function serializeList(list: LeadList): SerializedList {
    return {
        ...list,
        price: Number(list.price),
        createdAt: list.createdAt.toISOString(),
        updatedAt: list.updatedAt.toISOString(),
        dataReviewedAt: list.dataReviewedAt?.toISOString() ?? null,
    }
}

// Helper para revalidar todas as rotas relacionadas
function revalidateListPaths(listSlug?: string) {
    // Super Admin
    revalidatePath("/super-admin/marketplace")
    revalidatePath("/super-admin/marketplace/lists")

    // Catálogo público
    revalidatePath("/catalog")

    // Ficha do estudo, em cada idioma. Tem que ser o caminho INTERNO
    // (`/pt/list/x`), não o do navegador (`/list/x`): com localePrefix
    // "as-needed" o proxy reescreve `/list/x` para `/pt/list/x`, e
    // revalidatePath só acerta o destino da reescrita (doc do revalidatePath,
    // "Using revalidatePath with rewrites"). `/list/x` sozinho não invalidava
    // nada; a ficha só mudava quando o revalidate da página vencia.
    if (listSlug) {
        for (const locale of LOCALES) {
            revalidatePath(`/${locale}/list/${listSlug}`)
        }
    }

    // A faixa de números da home lê de `unstable_cache` com tag. Sem esta
    // linha ela congela no primeiro valor: o admin publica o estudo 62 e a
    // home segue anunciando 61. `updateTag` (e não `revalidateTag`) porque
    // isto roda dentro de Server Action e precisa de expiração imediata —
    // motivo detalhado em actions/admin/free-sample.ts:32.
    updateTag(TAG_RESUMO_CATALOGO)

    // Vitrine de destaques da home, nos 8 idiomas. A home virou estática em
    // 30.11.2026 (o preço passou a ser escolhido no navegador) e só se refaz
    // uma vez por dia; sem isto, marcar ou editar um destaque esperaria até lá.
    // O padrão da rota, e não `/`, pelo mesmo motivo da ficha acima.
    revalidatePath("/[locale]", "page")
}

/**
 * Falha previsível volta como valor, não como exceção: em produção o Next
 * apaga a mensagem de tudo que é lançado dentro de uma server action, e o
 * admin recebia "An error occurred in the Server Components render" sem
 * qualquer pista — inclusive para um simples slug repetido.
 */
export async function createList(data: CreateListData): Promise<ActionResult<SerializedList>> {
    const admin = await requireAdmin()
    await checkAdminRateLimit("list.create", admin.id, 10, 60_000)

    try {
        return { success: true, data: await criarLista(data) }
    } catch (error) {
        console.error("Erro ao criar lista:", error)
        return { success: false, error: describeListError(error) }
    }
}

/**
 * Setor fora do cadastro deixaria o estudo com um slug cru no card e sem
 * faceta que o encontre no catálogo. O formulário só oferece os cadastrados;
 * isto cobre a chamada direta à action.
 */
async function garantirSetoresCadastrados(ids: string[]): Promise<void> {
    if (ids.length === 0) return
    const cadastrados = await prisma.industry.findMany({
        where: { id: { in: ids } },
        select: { id: true },
    })
    const conhecidos = new Set(cadastrados.map((setor) => setor.id))
    const desconhecidos = ids.filter((id) => !conhecidos.has(id))
    if (desconhecidos.length > 0) {
        throw new Error(`Setor não cadastrado: ${desconhecidos.join(", ")}. Cadastre em Setores do catálogo.`)
    }
}

async function criarLista(data: CreateListData): Promise<SerializedList> {
    const validated = listDataSchema.parse(data)
    await garantirSetoresCadastrados(validated.industries)

    // O estudo em PDF só é enviado depois que a lista existe (rota de upload
    // precisa do id). Uma lista recém-criada nunca tem studyPdfUrl ainda, então
    // não há como nascer ativa: força inativa e exige ativação explícita depois
    // (via updateList), quando o gate de canPublishList corre contra o
    // studyPdfUrl já anexado.
    const list = await prisma.leadList.create({
        data: {
            name: validated.name,
            slug: validated.slug,
            description: descricaoParaGravar(validated.description),
            introduction: introducaoParaGravar(validated.introduction),
            language: validated.language || null,
            countries: validated.countries,
            industries: validated.industries,
            price: validated.prices.EUR,
            currency: DEFAULT_CURRENCY,
            totalLeads: validated.totalLeads ?? 0,
            // Número digitado na criação é conferido; sem ele, a contagem vem
            // do PDF quando o estudo for enviado.
            ...(validated.companyCount !== undefined
                ? { companyCount: validated.companyCount, companyCountManual: true }
                : {}),
            isActive: false,
            isFeatured: validated.isFeatured,
            coverImageUrl: normalizarCapa(validated.coverImageUrl),
        },
    })

    // Caminho único de escrita de preço: é ele que mantém LeadList.price e a
    // linha EUR de LeadListPrice em sincronia.
    await writeListPrices(prisma, list.id, validated.prices)

    revalidateListPaths(list.slug)

    return serializeList(list)
}

export async function updateList(
    id: string,
    data: CreateListData
): Promise<ActionResult<SerializedList>> {
    const admin = await requireAdmin()
    await checkAdminRateLimit("list.update", admin.id, 20, 60_000)

    try {
        return { success: true, data: await atualizarLista(id, data) }
    } catch (error) {
        console.error("Erro ao atualizar lista:", error)
        return { success: false, error: describeListError(error) }
    }
}

async function atualizarLista(id: string, data: CreateListData): Promise<SerializedList> {
    const validated = listDataSchema.parse(data)
    await garantirSetoresCadastrados(validated.industries)

    if (validated.isActive) {
        const current = await prisma.leadList.findUnique({
            where: { id },
            select: { studyPdfUrl: true, dataReviewedAt: true },
        })
        const check = canPublishList({
            studyPdfUrl: current?.studyPdfUrl ?? null,
            dataReviewedAt: current?.dataReviewedAt ?? null,
            // Os países que ESTÃO SENDO gravados, não os do banco: é a edição
            // atual que precisa ser publicável.
            countries: validated.countries,
        })
        if (!check.ok) {
            throw new Error(check.reason)
        }
    }

    // Slug de antes da edição: se mudou, o endereço antigo também precisa ser
    // reavisado ao IndexNow (agora responde 404).
    const anterior = await prisma.leadList.findUnique({ where: { id }, select: { slug: true } })

    const list = await prisma.leadList.update({
        where: { id },
        data: {
            name: validated.name,
            slug: validated.slug,
            description: descricaoParaGravar(validated.description),
            introduction: introducaoParaGravar(validated.introduction),
            language: validated.language || null,
            countries: validated.countries,
            industries: validated.industries,
            // price/currency não são gravados aqui: o espelho em EUR sai de
            // writeListPrices, logo abaixo.
            // undefined = form não enviou o campo: preserva o valor atual
            // em vez de zerar uma contagem já existente.
            ...(validated.totalLeads !== undefined
                ? { totalLeads: validated.totalLeads }
                : {}),
            // O formulário só envia o número quando o admin o mudou: daí em
            // diante ele é conferido, e a recontagem pelo PDF não o toca.
            ...(validated.companyCount !== undefined
                ? { companyCount: validated.companyCount, companyCountManual: true }
                : {}),
            isActive: validated.isActive,
            isFeatured: validated.isFeatured,
            coverImageUrl: normalizarCapa(validated.coverImageUrl),
        },
    })

    await writeListPrices(prisma, list.id, validated.prices)

    revalidateListPaths(list.slug)
    // Ativa ou inativa, a ficha mudou: publicada entra no índice, tirada do ar
    // passa a dar 404 e o buscador fica sabendo sem esperar o robô voltar.
    avisarIndexNow([
        ...urlsDoEstudo(list.slug),
        ...(anterior && anterior.slug !== list.slug ? urlsDoEstudo(anterior.slug) : []),
    ])

    // `list` foi lido antes da escrita dos preços: sem este ajuste o retorno
    // traria o preço anterior à edição.
    return { ...serializeList(list), price: validated.prices.EUR, currency: DEFAULT_CURRENCY }
}

export async function deleteList(id: string): Promise<{ success: true } | { success: false; error: string }> {
    try {
        const admin = await requireAdmin()
        await checkAdminRateLimit("list.delete", admin.id, 5, 60_000)

        const list = await prisma.leadList.findUnique({
            where: { id },
            select: { slug: true, name: true }
        })

        if (!list) {
            return { success: false, error: "Lista não encontrada" }
        }

        const purchaseCount = await prisma.purchaseItem.count({
            where: { listId: id },
        })

        if (purchaseCount > 0) {
            return {
                success: false,
                error: `Esta lista não pode ser excluída porque já foi comprada por ${purchaseCount} cliente(s).`
            }
        }

        await prisma.leadList.delete({
            where: { id },
        })

        await recordAudit({
            actorId: admin.id,
            actorEmail: admin.email,
            action: "list.deleted",
            targetType: "list",
            targetId: id,
            metadata: { name: list.name },
        })

        revalidateListPaths(list.slug)
        avisarIndexNow(urlsDoEstudo(list.slug))

        return { success: true }
    } catch (error) {
        console.error("Erro ao excluir lista:", error)
        return { success: false, error: "Erro ao excluir lista. Tente novamente mais tarde." }
    }
}

/**
 * Registra que os DADOS da lista foram efetivamente revisados agora.
 *
 * Deliberadamente separado de updateList: `updatedAt` muda a qualquer edição
 * (preço, typo na descrição) e por isso não serve como sinal de frescor. Só
 * esta ação, chamada explicitamente pelo admin, move `dataReviewedAt`.
 */
export async function markListReviewed(listId: string): Promise<string> {
    const admin = await requireAdmin()

    const reviewedAt = new Date()

    const list = await prisma.leadList.update({
        where: { id: listId },
        data: { dataReviewedAt: reviewedAt },
        select: { slug: true, name: true, dataReviewedAt: true },
    })

    await recordAudit({
        actorId: admin.id,
        actorEmail: admin.email,
        action: "list.reviewed",
        targetType: "list",
        targetId: listId,
        metadata: { name: list.name, dataReviewedAt: reviewedAt.toISOString() },
    })

    revalidateListPaths(list.slug)
    // A data de revisão aparece na ficha e no schema (lastReviewed).
    avisarIndexNow(urlsDoEstudo(list.slug))

    return reviewedAt.toISOString()
}

/**
 * Lê o resumo executivo do PDF do estudo e devolve o texto para a introdução.
 *
 * NÃO grava: quem grava é o formulário, depois que o admin leu o texto. A
 * introdução é a primeira coisa que o visitante lê na página da lista, então
 * uma extração que saiu errada precisa poder ser descartada antes de ir ao ar —
 * e o PDF pode estar em outro idioma do que o esperado, o que só uma pessoa
 * percebe.
 */
export async function gerarResumoDoEstudo(
    listId: string
): Promise<ActionResult<{ introduction: string }>> {
    const admin = await requireAdmin()
    await checkAdminRateLimit("list.resumo", admin.id, 10, 60_000)

    try {
        const lista = await prisma.leadList.findUnique({
            where: { id: listId },
            select: { studyPdfUrl: true },
        })

        if (!lista?.studyPdfUrl) {
            return {
                success: false,
                error: "Anexe o estudo em PDF e salve a lista antes de importar o resumo.",
            }
        }

        const resumo = await extrairResumoDoPdf(await downloadListPdf(lista.studyPdfUrl))

        if (!resumo) {
            return {
                success: false,
                error: "Não foi possível identificar o resumo executivo neste PDF. Copie o texto à mão.",
            }
        }

        return { success: true, data: { introduction: resumo } }
    } catch (error) {
        console.error("Erro ao ler o resumo do estudo:", error)
        return { success: false, error: "Falha ao ler o PDF do estudo. Tente novamente." }
    }
}

export async function uploadLeadsToList(listId: string, leads: MarketplaceLeadData[]) {
    const admin = await requireAdmin()
    await checkAdminRateLimit("list.upload_leads", admin.id, 5, 60_000)

    const listExists = await prisma.leadList.findUnique({
        where: { id: listId },
        select: { id: true },
    })

    if (!listExists) {
        throw new Error("Lista nao encontrada")
    }

    // Criar leads em batch
    const created = await prisma.marketplaceLead.createMany({
        data: leads.map((lead) => {
            // Verificar se o lead está completo (tem email)
            const isComplete = Boolean(lead.emailGeneral?.trim())

            return {
                listId,
                // Obrigatórios
                country: lead.country.trim(),
                companyName: lead.companyName.trim(),
                // Email (agora opcional)
                emailGeneral: lead.emailGeneral?.trim().toLowerCase() || null,
                // Flag de completude
                isComplete,
                // Empresa
                companyType: lead.companyType?.trim() || null,
                sector: lead.sector?.trim() || null,
                website: lead.website?.trim() || null,
                contactForm: lead.contactForm?.trim() || null,
                // Telefones
                phoneGeneral: lead.phoneGeneral?.trim() || null,
                phonePurchasing: lead.phonePurchasing?.trim() || null,
                // Emails
                emailPurchasing: lead.emailPurchasing?.trim().toLowerCase() || null,
                // Contatos
                manager: lead.manager?.trim() || null,
                purchasingPerson: lead.purchasingPerson?.trim() || null,
                // Detalhes do negócio
                productPortfolio: lead.productPortfolio?.trim() || null,
                specialty: lead.specialty?.trim() || null,
                customerTypes: lead.customerTypes?.trim() || null,
                productTypes: lead.productTypes?.trim() || null,
                sourcing: lead.sourcing?.trim() || null,
                exportSales: lead.exportSales?.trim() || null,
                specialFocus: lead.specialFocus?.trim() || null,
                productKeywords: lead.productKeywords?.trim() || null,
                salesPointsCount: lead.salesPointsCount?.trim() || null,
                // Metadados
                emailVerified: false,
            }
        }),
        skipDuplicates: true,
    })

    // Atualizar contador e preview da lista
    const count = await prisma.marketplaceLead.count({
        where: { listId, ...LEADS_DO_COMPRADOR },
    })

    // Extrair países únicos.
    //
    // Setores NÃO saem da planilha: a coluna "Sector" é texto livre
    // ("Großhandel", "Food retail"…), e gravá-la em `industries` apagava os
    // setores curados que o admin acabou de marcar no formulário — o estudo
    // ficava com slugs crus e sumia do filtro do catálogo.
    const uniqueCountries = [...new Set(leads.map((l) => l.country.trim()))]

    const list = await prisma.leadList.update({
        where: { id: listId },
        data: {
            totalLeads: count,
            countries: uniqueCountries,
            previewData: await generatePreviewData(listId),
        },
    })

    revalidatePath(`/super-admin/marketplace/lists/${listId}/leads`)
    revalidateListPaths(list.slug)

    return { count: created.count }
}

export async function deleteMarketplaceLead(leadId: string, listId: string) {
    const admin = await requireAdmin()

    const lead = await prisma.marketplaceLead.findFirst({
        where: { id: leadId, listId },
        select: { id: true, companyName: true },
    })

    if (!lead) {
        throw new Error("Lead nao encontrado")
    }

    await prisma.marketplaceLead.delete({
        where: { id: lead.id },
    })

    await recordAudit({
        actorId: admin.id,
        actorEmail: admin.email,
        action: "marketplace_lead.deleted",
        targetType: "marketplace_lead",
        targetId: leadId,
        metadata: { label: lead.companyName ?? null, listId },
    })

    // Atualizar contador
    const count = await prisma.marketplaceLead.count({
        where: { listId, ...LEADS_DO_COMPRADOR },
    })

    const list = await prisma.leadList.update({
        where: { id: listId },
        data: {
            totalLeads: count,
            previewData: await generatePreviewData(listId),
        },
    })

    revalidatePath(`/super-admin/marketplace/lists/${listId}/leads`)
    revalidateListPaths(list.slug)
}

// Função para gerar preview mascarado
async function generatePreviewData(listId: string) {
    const leads = await prisma.marketplaceLead.findMany({
        where: { listId, ...LEADS_DO_COMPRADOR },
        take: 5,
        orderBy: { createdAt: "asc" },
        select: {
            companyName: true,
            country: true,
            sector: true,
            emailGeneral: true,
        },
    })

    return leads.map((lead) => ({
        companyName: lead.companyName,
        country: lead.country,
        sector: lead.sector || "",
        email: lead.emailGeneral ? maskEmail(lead.emailGeneral) : "—",
    }))
}

function maskEmail(email: string): string {
    const [local, domain] = email.split("@")
    if (!domain) return email

    const maskedLocal = local.slice(0, 3) + "****"
    return `${maskedLocal}@${domain}`
}

function normalizePagination(page = 1, limit = 50) {
    return {
        page: Math.max(1, Math.floor(page)),
        limit: Math.min(100, Math.max(1, Math.floor(limit))),
    }
}

// Buscar leads de uma lista
export async function getListLeads(listId: string, page: number = 1, limit: number = 50) {
    await requireAdmin()

    const pagination = normalizePagination(page, limit)
    const skip = (pagination.page - 1) * pagination.limit

    const [leads, total] = await Promise.all([
        prisma.marketplaceLead.findMany({
            where: { listId },
            orderBy: { createdAt: "desc" },
            skip,
            take: pagination.limit,
        }),
        prisma.marketplaceLead.count({
            where: { listId },
        }),
    ])

    return {
        leads,
        total,
        pages: Math.ceil(total / pagination.limit),
        currentPage: pagination.page,
    }
}

// Estatísticas de uma lista
export async function getListStats(listId: string) {
    await requireAdmin()

    const leads = await prisma.marketplaceLead.findMany({
        where: { listId },
        select: {
            country: true,
            sector: true,
            emailVerified: true,
            isComplete: true,
        },
    })

    const countries = [...new Set(leads.map((l) => l.country))]
    const sectors = [...new Set(leads.map((l) => l.sector).filter(Boolean))]
    const verified = leads.filter((l) => l.emailVerified).length
    const complete = leads.filter((l) => l.isComplete).length
    const incomplete = leads.filter((l) => !l.isComplete).length

    return {
        total: leads.length,
        countries: countries.length,
        sectors: sectors.length,
        verified,
        verifiedPercentage: leads.length > 0 ? Math.round((verified / leads.length) * 100) : 0,
        complete,
        incomplete,
    }
}

/**
 * Recalcula pelo PDF a estimativa de empresas do diretório (ver
 * lib/marketplace/contagem-empresas.ts). Substitui inclusive o número
 * conferido à mão: é o botão "Recontar pelo PDF", e o admin o aperta sabendo.
 */
export async function recontarEmpresas(listId: string): Promise<ActionResult<{ total: number }>> {
    const admin = await requireAdmin()
    await checkAdminRateLimit("list.recount_companies", admin.id, 20, 60_000)

    const lista = await prisma.leadList.findUnique({
        where: { id: listId },
        select: { slug: true, studyPdfUrl: true },
    })
    if (!lista) return { success: false, error: "Lista não encontrada." }
    if (!lista.studyPdfUrl) return { success: false, error: "A lista ainda não tem o estudo em PDF." }

    const contagem = await contarEmpresasDoPdf(await downloadListPdf(lista.studyPdfUrl))
    if (!contagem) {
        return {
            success: false,
            error: "Não encontrei o capítulo do diretório neste PDF. Digite o número de empresas à mão.",
        }
    }

    await prisma.leadList.update({
        where: { id: listId },
        data: { companyCount: contagem.total, companyCountManual: false },
    })
    revalidatePath("/super-admin/marketplace/lists")
    revalidatePath(`/super-admin/marketplace/lists/${listId}`)
    return { success: true, data: { total: contagem.total } }
}
