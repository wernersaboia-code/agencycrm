import { beforeEach, describe, expect, it, vi } from "vitest"

const prismaMock = vi.hoisted(() => ({
    assistantThread: { findFirst: vi.fn() },
    assistantMessage: { findUnique: vi.fn(), updateMany: vi.fn(), update: vi.fn() },
    purchase: { findUnique: vi.fn() },
    faqSubmission: { findUnique: vi.fn() },
}))
const auditMock = vi.hoisted(() => vi.fn())
const sendEmailMock = vi.hoisted(() => vi.fn())
const smtpMock = vi.hoisted(() => vi.fn())
const receiptMock = vi.hoisted(() => vi.fn())
const tokenMock = vi.hoisted(() => vi.fn())
const siteDraftMock = vi.hoisted(() => vi.fn())
const createPostMock = vi.hoisted(() => vi.fn())
const recordDoneMock = vi.hoisted(() => vi.fn())
const knownRecipientMock = vi.hoisted(() => vi.fn())
const criarNoOrbitMock = vi.hoisted(() => vi.fn())

vi.mock("server-only", () => ({}))
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }))
vi.mock("@/lib/audit", () => ({ recordAudit: auditMock }))
vi.mock("@/lib/email", () => ({ sendEmail: sendEmailMock }))
vi.mock("@/lib/email/system-smtp", () => ({ getSystemSmtpConfig: smtpMock }))
vi.mock("@/lib/email/purchase", () => ({ sendPurchaseConfirmationEmail: receiptMock }))
vi.mock("@/lib/auth/magic-link", () => ({
    generatePurchaseAccessToken: tokenMock,
    generateMagicLinkUrl: (token: string) => `https://site/acesso/${token}`,
}))
vi.mock("@/actions/admin/site-content", () => ({ saveSiteTextDraft: siteDraftMock }))
vi.mock("@/actions/admin/blog", () => ({ createPost: createPostMock }))
vi.mock("./memory", () => ({ recordDone: recordDoneMock }))
vi.mock("@/lib/orbit/api", () => ({ criarNoOrbit: criarNoOrbitMock }))
vi.mock("./action-tools", async (original) => ({
    ...(await original<typeof import("./action-tools")>()),
    knownRecipient: knownRecipientMock,
}))

import { decidePendingAction, textToEmailHtml } from "./confirm"

const admin = { id: "u1", email: "werner@x.de" }
const base = { admin, threadId: "conversa_1", messageId: "a1", toolCallId: "call_1" }

function mensagemCom(type: string, output: Record<string, unknown>) {
    const parts = [
        { type: "text", text: "Preparei o cartão." },
        { type, toolCallId: "call_1", state: "output-available", input: {}, output },
    ]
    prismaMock.assistantMessage.findUnique.mockResolvedValue({ id: "row1", parts })
    return parts
}

const emailPendente = { status: "pending", email: { para: "ana@x.de", nome: "Ana", assunto: "Oi", texto: "Olá Ana" } }

function outputGravado() {
    const { data } = prismaMock.assistantMessage.update.mock.calls[0][0]
    return data.parts[1].output
}

beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, "error").mockImplementation(() => {})
    prismaMock.assistantThread.findFirst.mockResolvedValue({ id: "conversa_1" })
    prismaMock.assistantMessage.updateMany.mockResolvedValue({ count: 1 })
    prismaMock.assistantMessage.update.mockResolvedValue({})
    smtpMock.mockReturnValue({ user: "contato@x", pass: "p" })
    sendEmailMock.mockResolvedValue({ success: true })
    knownRecipientMock.mockResolvedValue({ email: "ana@x.de", nome: "Ana" })
    recordDoneMock.mockResolvedValue({})
})

describe("textToEmailHtml", () => {
    it("escapa HTML e monta parágrafos", () => {
        const html = textToEmailHtml("Olá <b>Ana</b>\nlinha 2\n\nTchau")
        expect(html).toContain("Olá &lt;b&gt;Ana&lt;/b&gt;<br>linha 2")
        expect(html.match(/<p /g)).toHaveLength(2)
    })
})

describe("decidePendingAction", () => {
    it("recusa conversa de outro admin sem tocar na mensagem", async () => {
        prismaMock.assistantThread.findFirst.mockResolvedValue(null)
        expect(await decidePendingAction({ ...base, decision: "confirm" })).toEqual({ ok: false, error: "Conversa não encontrada." })
        expect(prismaMock.assistantThread.findFirst).toHaveBeenCalledWith({
            where: { id: "conversa_1", userId: "u1" },
            select: { id: true },
        })
        expect(prismaMock.assistantMessage.updateMany).not.toHaveBeenCalled()
    })

    it("envia o e-mail para o destinatário GRAVADO, com o texto editado, e registra auditoria e memória", async () => {
        const parts = mensagemCom("tool-draftCustomerEmail", emailPendente)

        const resultado = await decidePendingAction({
            ...base,
            decision: "confirm",
            edits: { subject: "Assunto novo", body: "Texto revisado" },
        })

        // Reserva condicional: só passa se a mensagem não mudou.
        expect(prismaMock.assistantMessage.updateMany).toHaveBeenCalledWith({
            where: { id: "row1", parts: { equals: parts } },
            data: { parts: [parts[0], expect.objectContaining({ output: expect.objectContaining({ status: "processing" }) })] },
        })
        expect(sendEmailMock).toHaveBeenCalledWith(
            expect.objectContaining({ to: "ana@x.de", subject: "Assunto novo", html: expect.stringContaining("Texto revisado") }),
            { user: "contato@x", pass: "p" }
        )
        expect(auditMock).toHaveBeenCalledWith(
            expect.objectContaining({ actorId: "u1", action: "assistant.email_sent", targetId: "ana@x.de" })
        )
        expect(recordDoneMock).toHaveBeenCalledWith({ userId: "u1", content: 'E-mail enviado para ana@x.de: "Assunto novo".' })
        expect(resultado).toMatchObject({ ok: true, output: { status: "done", resultado: { enviadoPara: "ana@x.de" } } })
        expect(outputGravado().status).toBe("done")
    })

    it("dois cliques não enviam duas vezes: o segundo perde a reserva", async () => {
        mensagemCom("tool-draftCustomerEmail", emailPendente)
        prismaMock.assistantMessage.updateMany.mockResolvedValue({ count: 0 })
        expect(await decidePendingAction({ ...base, decision: "confirm" })).toEqual({
            ok: false,
            error: "Este cartão já está sendo resolvido.",
        })
        expect(sendEmailMock).not.toHaveBeenCalled()
    })

    it("cartão já resolvido não roda de novo", async () => {
        mensagemCom("tool-draftCustomerEmail", { ...emailPendente, status: "done" })
        expect(await decidePendingAction({ ...base, decision: "confirm" })).toEqual({
            ok: false,
            error: "Este cartão já foi resolvido.",
        })
    })

    it("ignora ferramenta que não é cartão", async () => {
        mensagemCom("tool-searchCustomers", { status: "pending" })
        expect((await decidePendingAction({ ...base, decision: "confirm" })).ok).toBe(false)
    })

    it("descartar não envia nada", async () => {
        mensagemCom("tool-draftCustomerEmail", emailPendente)
        expect(await decidePendingAction({ ...base, decision: "discard" })).toMatchObject({
            ok: true,
            output: { status: "discarded" },
        })
        expect(sendEmailMock).not.toHaveBeenCalled()
        expect(auditMock).not.toHaveBeenCalled()
    })

    it("sem SMTP o cartão fica como falha, sem auditoria, e pode tentar de novo", async () => {
        mensagemCom("tool-draftCustomerEmail", emailPendente)
        smtpMock.mockReturnValue(null)
        const resultado = await decidePendingAction({ ...base, decision: "confirm" })
        expect(resultado).toMatchObject({ ok: true, output: { status: "failed", erroDaAcao: expect.stringContaining("SMTP") } })
        expect(auditMock).not.toHaveBeenCalled()

        vi.clearAllMocks()
        prismaMock.assistantThread.findFirst.mockResolvedValue({ id: "conversa_1" })
        prismaMock.assistantMessage.updateMany.mockResolvedValue({ count: 1 })
        mensagemCom("tool-draftCustomerEmail", { ...emailPendente, status: "failed" })
        smtpMock.mockReturnValue({ user: "contato@x", pass: "p" })
        sendEmailMock.mockResolvedValue({ success: true })
        knownRecipientMock.mockResolvedValue({ email: "ana@x.de", nome: null })
        recordDoneMock.mockResolvedValue({})
        expect((await decidePendingAction({ ...base, decision: "confirm" })) as { output: { status: string } }).toMatchObject({
            output: { status: "done" },
        })
    })

    it("resposta de suporte confere a mensagem original e marca support.replied", async () => {
        mensagemCom("tool-draftSupportReply", {
            ...emailPendente,
            email: { ...emailPendente.email, para: "c@x.de" },
            mensagemOriginal: { id: "f1", assunto: "Rechnung" },
        })
        prismaMock.faqSubmission.findUnique.mockResolvedValue({ email: "c@x.de" })
        await decidePendingAction({ ...base, decision: "confirm" })
        expect(auditMock).toHaveBeenCalledWith(
            expect.objectContaining({ action: "support.replied", targetType: "faq_submission", targetId: "f1" })
        )
    })

    it("reenvio de comprovante gera link novo e usa o e-mail da compra", async () => {
        mensagemCom("tool-prepareReceiptResend", { status: "pending", compra: { id: "p1", para: "b@x.de" } })
        prismaMock.purchase.findUnique.mockResolvedValue({ id: "p1", status: "paid", userId: "u9", user: { email: "b@x.de" } })
        tokenMock.mockResolvedValue("tok")
        receiptMock.mockResolvedValue({ success: true })

        await decidePendingAction({ ...base, decision: "confirm" })

        expect(tokenMock).toHaveBeenCalledWith("u9", "p1", 24)
        expect(receiptMock).toHaveBeenCalledWith({
            userId: "u9",
            purchaseId: "p1",
            accessToken: "tok",
            accessUrl: "https://site/acesso/tok",
        })
        expect(auditMock).toHaveBeenCalledWith(expect.objectContaining({ action: "purchase.receipt_resent", targetId: "p1" }))
    })

    it("texto do site vira só rascunho e post do blog nasce como DRAFT", async () => {
        mensagemCom("tool-draftSiteText", { status: "pending", texto: { idioma: "de", chave: "landing.hero.title", novo: "Neu" } })
        siteDraftMock.mockResolvedValue({ success: true })
        await decidePendingAction({ ...base, decision: "confirm" })
        expect(siteDraftMock).toHaveBeenCalledWith({ locale: "de", key: "landing.hero.title", value: "Neu" })

        vi.clearAllMocks()
        prismaMock.assistantThread.findFirst.mockResolvedValue({ id: "conversa_1" })
        prismaMock.assistantMessage.updateMany.mockResolvedValue({ count: 1 })
        recordDoneMock.mockResolvedValue({})
        mensagemCom("tool-draftBlogPost", {
            status: "pending",
            post: { locale: "de", title: "T", slug: "t", excerpt: "e", contentHtml: "<p>x</p>" },
        })
        createPostMock.mockResolvedValue({ success: true, id: "post1" })
        const resultado = await decidePendingAction({ ...base, decision: "confirm" })
        expect(createPostMock.mock.calls[0][0].status).toBe("DRAFT")
        expect(resultado).toMatchObject({ output: { resultado: { link: "/super-admin/blog/post1" } } })
    })

    it("lead do Orbit é criado com os dados GRAVADOS no cartão e auditado", async () => {
        mensagemCom("tool-draftOrbitLead", { status: "pending", lead: { name: "Ana", email: "ana@firma.de" } })
        criarNoOrbitMock.mockResolvedValue({ ok: true, data: { id: "lead-9", nome: "Ana" } })

        const resultado = await decidePendingAction({ ...base, decision: "confirm" })

        expect(resultado.ok).toBe(true)
        expect(criarNoOrbitMock).toHaveBeenCalledWith("leads", { name: "Ana", email: "ana@firma.de" })
        expect(outputGravado()).toMatchObject({ status: "done", resultado: { orbitId: "lead-9" } })
        expect(auditMock).toHaveBeenCalledWith(expect.objectContaining({ action: "orbit.lead_created", targetId: "lead-9" }))
    })

    it("tarefa do Orbit leva projeto, prazo e prioridade; erro do Orbit deixa o cartão em falha", async () => {
        const tarefa = {
            projetoId: "proj-1",
            projeto: "Lançamento",
            nome: "Ligar",
            descricao: null,
            prazo: "2026-12-10",
            prioridade: "alta",
            prioridadeNumero: 3,
        }
        mensagemCom("tool-draftOrbitTask", { status: "pending", tarefa })
        criarNoOrbitMock.mockResolvedValue({ ok: false, status: 409, erro: "O plano do Orbit atingiu o limite." })

        await decidePendingAction({ ...base, decision: "confirm" })

        expect(criarNoOrbitMock).toHaveBeenCalledWith("tasks", {
            project_id: "proj-1",
            name: "Ligar",
            due_date: "2026-12-10",
            priority: 3,
        })
        expect(outputGravado()).toMatchObject({ status: "failed", erroDaAcao: expect.stringContaining("Nada foi criado") })
        expect(auditMock).not.toHaveBeenCalled()
    })
})
