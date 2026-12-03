import "server-only"

import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { recordAudit, type AuditAction } from "@/lib/audit"
import { sendEmail } from "@/lib/email"
import { getSystemSmtpConfig } from "@/lib/email/system-smtp"
import { sendPurchaseConfirmationEmail } from "@/lib/email/purchase"
import { generateMagicLinkUrl, generatePurchaseAccessToken } from "@/lib/auth/magic-link"
import { saveSiteTextDraft } from "@/actions/admin/site-content"
import { createPost } from "@/actions/admin/blog"
import { CONFIRMABLE_TOOLS, EMAIL_BODY_MAX, EMAIL_SUBJECT_MAX, knownRecipient, type ConfirmableTool } from "./action-tools"
import { recordDone } from "./memory"
import { criarNoOrbit } from "@/lib/orbit/api"

/**
 * Execução dos cartões de confirmação do assistente.
 *
 * O cartão vive na mensagem gravada da conversa: a ferramenta devolveu
 * `{ status: "pending", ... }` e isso foi salvo. Confirmar:
 * 1. confere que a conversa é do admin e que o cartão ainda está pendente;
 * 2. troca o status para "processing" numa escrita condicional (só passa se a
 *    mensagem não mudou desde a leitura) — dois cliques não enviam dois e-mails;
 * 3. executa a partir da prévia GRAVADA: o destinatário, a compra e a chave
 *    vêm dela, nunca do navegador; do navegador só vêm assunto e texto
 *    editados, com os mesmos limites;
 * 4. grava o resultado no cartão, registra AuditLog e uma memória "feito".
 */

export class ActionError extends Error {}

type Admin = { id: string; email: string }
type Edits = { subject?: string; body?: string }
type Output = Record<string, unknown> & { status?: string }
type ToolPart = { type: string; toolCallId?: string; state?: string; output?: Output }

export type ConfirmResult = { ok: true; output: Output } | { ok: false; error: string }

const OPEN_STATUSES = new Set(["pending", "failed"])

function toolName(part: ToolPart): ConfirmableTool | null {
    const name = part.type.startsWith("tool-") ? part.type.slice(5) : ""
    return (CONFIRMABLE_TOOLS as readonly string[]).includes(name) ? (name as ConfirmableTool) : null
}

function escapeHtml(value: string) {
    return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
}

/** Texto simples em HTML de e-mail: parágrafos por linha em branco, <br> nas demais. */
export function textToEmailHtml(text: string): string {
    const paragrafos = text
        .trim()
        .split(/\n{2,}/)
        .map((p) => `<p style="margin:0 0 16px">${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
        .join("")
    return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#111827">${paragrafos}</div>`
}

function editado(valor: string | undefined, original: unknown, max: number, campo: string): string {
    const texto = (valor ?? (typeof original === "string" ? original : "")).trim()
    if (!texto) throw new ActionError(`${campo} vazio.`)
    if (texto.length > max) throw new ActionError(`${campo} passa de ${max} caracteres.`)
    return texto
}

async function enviarEmail(para: string, assunto: string, texto: string) {
    const smtp = getSystemSmtpConfig()
    if (!smtp) throw new ActionError("O SMTP do sistema não está configurado; nada foi enviado.")
    const resultado = await sendEmail({ to: para, subject: assunto, html: textToEmailHtml(texto) }, smtp)
    if (!resultado.success) throw new ActionError(`O envio falhou: ${resultado.error ?? "erro desconhecido"}.`)
}

type Execucao = {
    resultado: Record<string, unknown>
    audit: { action: AuditAction; targetType: string; targetId: string; metadata?: Record<string, unknown> }
    feito: string
}

async function executar(nome: ConfirmableTool, output: Output, edits: Edits): Promise<Execucao> {
    switch (nome) {
        case "prepareReceiptResend": {
            const { id } = output.compra as { id: string }
            const compra = await prisma.purchase.findUnique({
                where: { id },
                select: { id: true, status: true, userId: true, user: { select: { email: true } } },
            })
            if (!compra || compra.status !== "paid") throw new ActionError("A compra não está mais paga; nada foi enviado.")
            const token = await generatePurchaseAccessToken(compra.userId, compra.id, 24)
            const envio = await sendPurchaseConfirmationEmail({
                userId: compra.userId,
                purchaseId: compra.id,
                accessToken: token,
                accessUrl: generateMagicLinkUrl(token),
            })
            if (!envio.success) throw new ActionError(`O envio falhou: ${envio.error ?? "erro desconhecido"}.`)
            return {
                resultado: { enviadoPara: compra.user.email },
                audit: { action: "purchase.receipt_resent", targetType: "purchase", targetId: compra.id },
                feito: `Comprovante da compra ${compra.id} reenviado para ${compra.user.email}.`,
            }
        }

        case "draftCustomerEmail":
        case "draftSupportReply": {
            const email = output.email as { para: string; assunto: string; texto: string }
            const assunto = editado(edits.subject, email.assunto, EMAIL_SUBJECT_MAX, "Assunto")
            const texto = editado(edits.body, email.texto, EMAIL_BODY_MAX, "Texto")
            const suporte = nome === "draftSupportReply"
            const original = output.mensagemOriginal as { id: string } | undefined
            if (suporte) {
                const mensagem = original && (await prisma.faqSubmission.findUnique({ where: { id: original.id }, select: { email: true } }))
                if (!mensagem || mensagem.email !== email.para) throw new ActionError("A mensagem de contato não existe mais; nada foi enviado.")
            } else if (!(await knownRecipient(email.para))) {
                throw new ActionError("O destinatário não está mais no sistema; nada foi enviado.")
            }
            await enviarEmail(email.para, assunto, texto)
            return {
                resultado: { enviadoPara: email.para, assunto },
                audit: suporte
                    ? { action: "support.replied", targetType: "faq_submission", targetId: original!.id, metadata: { para: email.para, assunto } }
                    : { action: "assistant.email_sent", targetType: "email", targetId: email.para, metadata: { assunto } },
                feito: suporte
                    ? `Resposta ao contato de ${email.para} enviada: "${assunto}".`
                    : `E-mail enviado para ${email.para}: "${assunto}".`,
            }
        }

        case "draftSiteText": {
            const texto = output.texto as { idioma: string; chave: string; novo: string }
            const valor = editado(edits.body, texto.novo, 12_000, "Texto")
            const salvo = await saveSiteTextDraft({ locale: texto.idioma, key: texto.chave, value: valor })
            if (!salvo.success) throw new ActionError("A tela Conteúdo recusou o texto; nada foi gravado.")
            return {
                resultado: { rascunhoSalvo: true, link: "/super-admin/content" },
                audit: { action: "site_text.draft_saved", targetType: "site_text", targetId: `${texto.idioma}:${texto.chave}` },
                feito: `Rascunho do texto ${texto.chave} (${texto.idioma}) salvo; falta publicar na tela Conteúdo.`,
            }
        }

        case "draftBlogPost": {
            const post = output.post as Record<string, string | undefined>
            const criado = await createPost({
                status: "DRAFT",
                translations: [
                    {
                        locale: post.locale,
                        title: post.title,
                        slug: post.slug,
                        excerpt: post.excerpt ?? "",
                        contentHtml: post.contentHtml ?? "",
                        ...(post.metaDescription ? { metaDescription: post.metaDescription } : {}),
                    },
                ],
            })
            if (!criado.success) throw new ActionError("O blog recusou o post (confira slug e tamanhos); nada foi gravado.")
            return {
                resultado: { postId: criado.id, link: `/super-admin/blog/${criado.id}` },
                audit: { action: "blog.draft_created", targetType: "blog_post", targetId: criado.id, metadata: { slug: post.slug } },
                feito: `Rascunho de post "${post.title}" (${post.locale}) criado no blog; não publicado.`,
            }
        }

        case "draftOrbitLead": {
            const lead = output.lead as { name: string; email?: string; phone?: string; company?: string; description?: string }
            const criado = await criarNoOrbit("leads", lead)
            if (!criado.ok) throw new ActionError(`${criado.erro} Nada foi criado.`)
            const id = String(criado.data.id ?? "")
            return {
                resultado: { orbitId: id },
                audit: { action: "orbit.lead_created", targetType: "orbit_lead", targetId: id, metadata: { nome: lead.name, email: lead.email ?? null } },
                feito: `Lead "${lead.name}" criado no Orbit.`,
            }
        }

        case "draftOrbitTask": {
            const tarefa = output.tarefa as {
                projetoId: string
                projeto: string
                nome: string
                descricao: string | null
                prazo: string | null
                prioridadeNumero: number
            }
            const criado = await criarNoOrbit("tasks", {
                project_id: tarefa.projetoId,
                name: tarefa.nome,
                ...(tarefa.descricao ? { description: tarefa.descricao } : {}),
                ...(tarefa.prazo ? { due_date: tarefa.prazo } : {}),
                priority: tarefa.prioridadeNumero,
            })
            if (!criado.ok) throw new ActionError(`${criado.erro} Nada foi criado.`)
            const id = String(criado.data.id ?? "")
            return {
                resultado: { orbitId: id },
                audit: { action: "orbit.task_created", targetType: "orbit_task", targetId: id, metadata: { nome: tarefa.nome, projeto: tarefa.projeto } },
                feito: `Tarefa "${tarefa.nome}" criada no projeto ${tarefa.projeto} do Orbit.`,
            }
        }
    }
}

export async function decidePendingAction(input: {
    admin: Admin
    threadId: string
    messageId: string
    toolCallId: string
    decision: "confirm" | "discard"
    edits?: Edits
}): Promise<ConfirmResult> {
    const thread = await prisma.assistantThread.findFirst({
        where: { id: input.threadId, userId: input.admin.id },
        select: { id: true },
    })
    if (!thread) return { ok: false, error: "Conversa não encontrada." }

    const mensagem = await prisma.assistantMessage.findUnique({
        where: { threadId_uiId: { threadId: input.threadId, uiId: input.messageId } },
        select: { id: true, parts: true },
    })
    const parts = (Array.isArray(mensagem?.parts) ? mensagem.parts : []) as unknown as ToolPart[]
    const indice = parts.findIndex((part) => part.toolCallId === input.toolCallId)
    const part = parts[indice]
    const nome = part ? toolName(part) : null
    if (!mensagem || !part || !nome || part.state !== "output-available" || !part.output) {
        return { ok: false, error: "Cartão não encontrado. Espere a resposta terminar e tente de novo." }
    }
    if (!OPEN_STATUSES.has(part.output.status ?? "")) return { ok: false, error: "Este cartão já foi resolvido." }

    const comOutput = (output: Output) =>
        parts.map((p, i) => (i === indice ? { ...p, output } : p)) as unknown as Prisma.InputJsonValue

    const reservado = await prisma.assistantMessage.updateMany({
        where: { id: mensagem.id, parts: { equals: mensagem.parts as Prisma.InputJsonValue } },
        data: { parts: comOutput({ ...part.output, status: "processing" }) },
    })
    if (reservado.count === 0) return { ok: false, error: "Este cartão já está sendo resolvido." }

    const decididoEm = new Date().toISOString()
    let final: Output
    if (input.decision === "discard") {
        final = { ...part.output, status: "discarded", decididoEm }
    } else {
        try {
            const execucao = await executar(nome, part.output, input.edits ?? {})
            final = { ...part.output, status: "done", decididoEm, resultado: execucao.resultado }
            await recordAudit({ actorId: input.admin.id, actorEmail: input.admin.email, ...execucao.audit })
            await recordDone({ userId: input.admin.id, content: execucao.feito }).catch((error) =>
                console.error("[assistente] falha ao registrar o feito:", error instanceof Error ? error.message : error)
            )
        } catch (error) {
            const motivo = error instanceof ActionError ? error.message : "Não foi possível concluir a ação; nada foi alterado."
            if (!(error instanceof ActionError)) {
                console.error(`[assistente] ação ${nome} falhou:`, error instanceof Error ? error.message : error)
            }
            final = { ...part.output, status: "failed", decididoEm, erroDaAcao: motivo }
        }
    }

    await prisma.assistantMessage.update({ where: { id: mensagem.id }, data: { parts: comOutput(final) } })
    return { ok: true, output: final }
}
