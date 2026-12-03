"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useTranslations } from "next-intl"
import { CheckCircle2, CircleSlash, ListTodo, Loader2, Mail, PenLine, Receipt, TriangleAlert, UserPlus } from "lucide-react"
import { toast } from "sonner"
import type { UIMessage } from "ai"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { decideAssistantAction } from "@/actions/admin/assistant"

/** Ferramentas que viram cartão na conversa. */
const CARD_TOOLS = [
    "prepareReceiptResend",
    "draftCustomerEmail",
    "draftSupportReply",
    "draftSiteText",
    "draftBlogPost",
    "draftStudyChange",
    "draftOrbitLead",
    "draftOrbitTask",
] as const
type CardTool = (typeof CARD_TOOLS)[number]

type Output = Record<string, unknown> & { status?: string; erroDaAcao?: string; resultado?: Record<string, unknown> }
export type ActionPart = { type: string; toolCallId: string; state: string; output?: Output }

export function actionCardTool(part: UIMessage["parts"][number]): CardTool | null {
    if (!part.type.startsWith("tool-")) return null
    const name = part.type.slice(5)
    if (!(CARD_TOOLS as readonly string[]).includes(name)) return null
    const p = part as unknown as ActionPart
    if (p.state !== "output-available" || !p.output || "erro" in p.output) return null
    return name as CardTool
}

function str(value: unknown): string {
    return typeof value === "string" ? value : value == null ? "" : String(value)
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">{label}</p>
            {children}
        </div>
    )
}

function Comparison({ label, current, suggested }: { label: string; current: unknown; suggested: unknown }) {
    const t = useTranslations("admin.assistantActions")
    return (
        <Field label={label}>
            <div className="grid gap-2 text-xs sm:grid-cols-2">
                <p className="rounded border px-2 py-1">
                    <span className="text-muted-foreground">{t("current")}: </span>
                    {str(current) || "—"}
                </p>
                <p className="rounded border border-primary/40 bg-primary/5 px-2 py-1">
                    <span className="text-muted-foreground">{t("suggested")}: </span>
                    {str(suggested) || "—"}
                </p>
            </div>
        </Field>
    )
}

/**
 * Cartão de uma ação proposta pelo assistente. Confirmar chama a server
 * action, que executa a partir da prévia gravada no servidor; daqui só vão o
 * assunto e o texto, se o admin editar.
 */
export function ActionCard({
    tool,
    part,
    threadId,
    messageId,
    disabled,
    onResolved,
}: {
    tool: CardTool
    part: ActionPart
    threadId: string
    messageId: string
    disabled: boolean
    onResolved: (toolCallId: string, output: Output) => void
}) {
    const t = useTranslations("admin.assistantActions")
    const output = part.output ?? {}
    const status = output.status ?? "pending"
    const [pending, startTransition] = useTransition()

    const email = (output.email ?? {}) as Record<string, unknown>
    const texto = (output.texto ?? {}) as Record<string, unknown>
    const [subject, setSubject] = useState(str(email.assunto))
    const [body, setBody] = useState(tool === "draftSiteText" ? str(texto.novo) : str(email.texto))

    const open = status === "pending" || status === "failed"
    const editable = open && (tool === "draftCustomerEmail" || tool === "draftSupportReply" || tool === "draftSiteText")

    function decide(decision: "confirm" | "discard") {
        startTransition(async () => {
            const edits =
                decision === "confirm" && editable
                    ? tool === "draftSiteText"
                        ? { body }
                        : { subject, body }
                    : undefined
            const resultado = await decideAssistantAction({
                threadId,
                messageId,
                toolCallId: part.toolCallId,
                decision,
                edits,
            })
            if (!resultado.ok) {
                toast.error(resultado.error)
                return
            }
            onResolved(part.toolCallId, resultado.output)
            if (resultado.output.status === "done") toast.success(t("doneToast"))
            if (resultado.output.status === "failed") toast.error(str(resultado.output.erroDaAcao))
        })
    }

    const icon =
        tool === "prepareReceiptResend" ? (
            <Receipt className="size-4" />
        ) : tool === "draftCustomerEmail" || tool === "draftSupportReply" ? (
            <Mail className="size-4" />
        ) : tool === "draftOrbitLead" ? (
            <UserPlus className="size-4" />
        ) : tool === "draftOrbitTask" ? (
            <ListTodo className="size-4" />
        ) : (
            <PenLine className="size-4" />
        )

    return (
        <div className="space-y-3 rounded-lg border bg-card p-3">
            <p className="flex items-center gap-2 text-sm font-medium">
                {icon}
                {t(`titles.${tool}`)}
            </p>

            {tool === "prepareReceiptResend" && <ReceiptPreview compra={(output.compra ?? {}) as Record<string, unknown>} />}

            {(tool === "draftCustomerEmail" || tool === "draftSupportReply") && (
                <div className="space-y-2">
                    <Field label={t("to")}>
                        <p className="text-sm">
                            {str(email.nome) ? `${str(email.nome)} · ` : ""}
                            {str(email.para)}
                        </p>
                    </Field>
                    {tool === "draftSupportReply" && output.mensagemOriginal ? (
                        <Field label={t("originalMessage")}>
                            <p className="text-sm">{str((output.mensagemOriginal as Record<string, unknown>).assunto)}</p>
                        </Field>
                    ) : null}
                    <Field label={t("subject")}>
                        {editable ? (
                            <Input value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} aria-label={t("subject")} />
                        ) : (
                            <p className="text-sm">{subject}</p>
                        )}
                    </Field>
                    <Field label={t("body")}>
                        {editable ? (
                            <Textarea value={body} rows={8} maxLength={8000} onChange={(e) => setBody(e.target.value)} aria-label={t("body")} />
                        ) : (
                            <p className="whitespace-pre-wrap text-sm">{body}</p>
                        )}
                    </Field>
                </div>
            )}

            {tool === "draftSiteText" && (
                <div className="space-y-2">
                    <Field label={t("siteKey")}>
                        <p className="font-mono text-xs">
                            {str(texto.chave)} · {str(texto.idioma)}
                        </p>
                    </Field>
                    <Field label={t("currentPublished")}>
                        <p className="whitespace-pre-wrap text-xs text-muted-foreground">{str(texto.publicadoAtual) || "—"}</p>
                    </Field>
                    <Field label={t("newDraft")}>
                        {editable ? (
                            <Textarea value={body} rows={5} maxLength={12000} onChange={(e) => setBody(e.target.value)} aria-label={t("newDraft")} />
                        ) : (
                            <p className="whitespace-pre-wrap text-sm">{body}</p>
                        )}
                    </Field>
                    <p className="text-xs text-muted-foreground">{t("draftOnlySiteText")}</p>
                </div>
            )}

            {tool === "draftBlogPost" && <BlogPreview post={(output.post ?? {}) as Record<string, unknown>} />}

            {tool === "draftStudyChange" && <StudyChangePreview output={output} />}

            {tool === "draftOrbitLead" && <OrbitLeadPreview lead={(output.lead ?? {}) as Record<string, unknown>} />}

            {tool === "draftOrbitTask" && <OrbitTaskPreview tarefa={(output.tarefa ?? {}) as Record<string, unknown>} />}

            {tool !== "draftStudyChange" && (
                <CardFooter
                    status={status}
                    output={output}
                    busy={pending || disabled}
                    confirmLabel={
                        tool === "draftOrbitLead" || tool === "draftOrbitTask"
                            ? t("confirmCreate")
                            : tool === "draftSiteText" || tool === "draftBlogPost"
                              ? t("confirmSave")
                              : t("confirmSend")
                    }
                    onConfirm={() => decide("confirm")}
                    onDiscard={() => decide("discard")}
                    working={pending}
                />
            )}
        </div>
    )
}

function ReceiptPreview({ compra }: { compra: Record<string, unknown> }) {
    const t = useTranslations("admin.assistantActions")
    const estudos = Array.isArray(compra.estudos) ? compra.estudos.map(str) : []
    return (
        <div className="space-y-2 text-sm">
            <Field label={t("to")}>
                <p>
                    {str(compra.nome) ? `${str(compra.nome)} · ` : ""}
                    {str(compra.para)}
                </p>
            </Field>
            <Field label={t("purchase")}>
                <p>
                    {str(compra.total)} {str(compra.moeda)} · {str(compra.pagaEm)} · {estudos.join(", ")}
                </p>
            </Field>
            <p className="text-xs text-muted-foreground">{t("receiptNote")}</p>
        </div>
    )
}

function BlogPreview({ post }: { post: Record<string, unknown> }) {
    const t = useTranslations("admin.assistantActions")
    return (
        <div className="space-y-2 text-sm">
            <Field label={t("postTitle")}>
                <p>
                    {str(post.title)} <span className="text-xs text-muted-foreground">({str(post.locale)} · /{str(post.slug)})</span>
                </p>
            </Field>
            <Field label={t("excerpt")}>
                <p className="text-xs">{str(post.excerpt) || "—"}</p>
            </Field>
            <Field label={t("metaDescription")}>
                <p className="text-xs">
                    {str(post.metaDescription) || "—"}{" "}
                    <span className="text-muted-foreground">({str(post.metaDescription).length})</span>
                </p>
            </Field>
            <p className="text-xs text-muted-foreground">{t("draftOnlyBlog")}</p>
        </div>
    )
}

function OrbitLeadPreview({ lead }: { lead: Record<string, unknown> }) {
    const t = useTranslations("admin.assistantActions")
    return (
        <div className="space-y-2 text-sm">
            <Field label={t("leadName")}>
                <p>
                    {str(lead.name)}
                    {str(lead.company) ? ` · ${str(lead.company)}` : ""}
                </p>
            </Field>
            {(str(lead.email) || str(lead.phone)) && (
                <Field label={t("contact")}>
                    <p>{[str(lead.email), str(lead.phone)].filter(Boolean).join(" · ")}</p>
                </Field>
            )}
            {str(lead.description) && (
                <Field label={t("description")}>
                    <p className="whitespace-pre-wrap text-xs">{str(lead.description)}</p>
                </Field>
            )}
            <p className="text-xs text-muted-foreground">{t("orbitNote")}</p>
        </div>
    )
}

function OrbitTaskPreview({ tarefa }: { tarefa: Record<string, unknown> }) {
    const t = useTranslations("admin.assistantActions")
    return (
        <div className="space-y-2 text-sm">
            <Field label={t("project")}>
                <p>{str(tarefa.projeto)}</p>
            </Field>
            <Field label={t("taskName")}>
                <p>{str(tarefa.nome)}</p>
            </Field>
            <Field label={t("dueAndPriority")}>
                <p>
                    {str(tarefa.prazo) || "—"} · {t(`priorities.${str(tarefa.prioridade) || "media"}`)}
                </p>
            </Field>
            {str(tarefa.descricao) && (
                <Field label={t("description")}>
                    <p className="whitespace-pre-wrap text-xs">{str(tarefa.descricao)}</p>
                </Field>
            )}
            <p className="text-xs text-muted-foreground">{t("orbitNote")}</p>
        </div>
    )
}

function StudyChangePreview({ output }: { output: Output }) {
    const t = useTranslations("admin.assistantActions")
    const estudo = (output.estudo ?? {}) as Record<string, unknown>
    const preco = output.preco as Record<string, unknown> | undefined
    const publicacao = output.publicacao as Record<string, unknown> | undefined
    const seo = output.seo as Record<string, unknown> | undefined
    const pub = (v: unknown) => (v === true ? t("published") : v === false ? t("unpublished") : "—")
    return (
        <div className="space-y-2 text-sm">
            <p className="font-medium">{str(estudo.nome)}</p>
            {str(output.motivo) && <p className="text-xs text-muted-foreground">{str(output.motivo)}</p>}
            {preco && (
                <Comparison
                    label={`${t("price")} (${str(preco.moeda)})`}
                    current={preco.atual}
                    suggested={preco.sugerido}
                />
            )}
            {publicacao && (
                <>
                    <Comparison label={t("publication")} current={pub(publicacao.atual)} suggested={pub(publicacao.sugerido)} />
                    {str(publicacao.aviso) && (
                        <p className="flex items-center gap-1 text-xs text-amber-600">
                            <TriangleAlert className="size-3" />
                            {str(publicacao.aviso)}
                        </p>
                    )}
                </>
            )}
            {seo?.tituloSugerido ? <Comparison label={t("seoTitle")} current={seo.tituloAtual} suggested={seo.tituloSugerido} /> : null}
            {seo?.descricaoSugerida ? (
                <Comparison label={t("seoDescription")} current={seo.descricaoAtual} suggested={seo.descricaoSugerida} />
            ) : null}
            <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">{t("draftOnlyStudy")}</p>
                {str(estudo.link) && (
                    <Button asChild size="sm" variant="outline">
                        <Link href={str(estudo.link)}>{t("openStudy")}</Link>
                    </Button>
                )}
            </div>
        </div>
    )
}

function CardFooter({
    status,
    output,
    busy,
    working,
    confirmLabel,
    onConfirm,
    onDiscard,
}: {
    status: string
    output: Output
    busy: boolean
    working: boolean
    confirmLabel: string
    onConfirm: () => void
    onDiscard: () => void
}) {
    const t = useTranslations("admin.assistantActions")
    const link = str(output.resultado?.link)

    if (status === "done") {
        return (
            <div className="flex items-center justify-between gap-2 text-sm text-emerald-700 dark:text-emerald-400">
                <span className="flex items-center gap-1">
                    <CheckCircle2 className="size-4" />
                    {t("done")}
                </span>
                {link && (
                    <Button asChild size="sm" variant="outline">
                        <Link href={link}>{t("open")}</Link>
                    </Button>
                )}
            </div>
        )
    }
    if (status === "discarded") {
        return (
            <p className="flex items-center gap-1 text-sm text-muted-foreground">
                <CircleSlash className="size-4" />
                {t("discarded")}
            </p>
        )
    }
    if (status === "processing") {
        return (
            <p className="flex items-center gap-1 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                {t("processing")}
            </p>
        )
    }
    return (
        <div className="space-y-2">
            {status === "failed" && str(output.erroDaAcao) && (
                <p className="flex items-center gap-1 text-xs text-destructive">
                    <TriangleAlert className="size-3" />
                    {str(output.erroDaAcao)}
                </p>
            )}
            <div className="flex justify-end gap-2">
                <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={onDiscard}>
                    {t("discard")}
                </Button>
                <Button type="button" size="sm" disabled={busy} onClick={onConfirm}>
                    {working && <Loader2 className="size-4 animate-spin" />}
                    {status === "failed" ? t("retry") : confirmLabel}
                </Button>
            </div>
        </div>
    )
}
