"use client"

import { useState } from "react"
import { useChat } from "@ai-sdk/react"
import { DefaultChatTransport, type UIMessage } from "ai"
import { useTranslations } from "next-intl"
import { BookmarkCheck, Send, Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Textarea } from "@/components/ui/textarea"
import { ASSISTANT_MODELS, type AssistantModelId } from "@/lib/ai/models"
import { ActionCard, actionCardTool, type ActionPart } from "./action-card"

/** Ferramentas de memória que deixam um aviso discreto na conversa. */
const MEMORY_NOTICES = {
    "tool-remember": "memorySaved",
    "tool-completeReminder": "reminderDone",
    "tool-forget": "memoryForgotten",
} as const

function memoryNotice(part: UIMessage["parts"][number]) {
    if (!(part.type in MEMORY_NOTICES) || !("state" in part) || part.state !== "output-available") return null
    const output = (part as { output?: unknown }).output
    if (output && typeof output === "object" && "erro" in output) return null
    return MEMORY_NOTICES[part.type as keyof typeof MEMORY_NOTICES]
}

/** Aviso que o servidor grava quando a resposta não terminou (ver threads.ts). */
const INTERRUPTED_NOTICES = {
    length: "interruptedLength",
    aborted: "interruptedAborted",
    failed: "interruptedFailed",
} as const

function interruptedNotice(part: UIMessage["parts"][number]) {
    if (part.type !== "data-interrupted") return null
    const reason = (part as { data?: { reason?: unknown } }).data?.reason
    return INTERRUPTED_NOTICES[reason as keyof typeof INTERRUPTED_NOTICES] ?? INTERRUPTED_NOTICES.aborted
}

/** Ferramenta que ficou no meio (entrada cortada): nunca vai virar cartão. */
function isIncompleteTool(part: UIMessage["parts"][number]) {
    return (
        (part.type.startsWith("tool-") || part.type === "dynamic-tool") &&
        "state" in part &&
        (part.state === "input-streaming" || part.state === "input-available")
    )
}

/**
 * Chat do assistente do admin, portado do `EntityAssistant` do Orbit.
 * A conversa fica salva no banco: o navegador manda só a mensagem nova e o
 * id da conversa, e o servidor monta o histórico.
 */
export function AdminAssistant({
    enabled,
    threadId,
    initialMessages,
    defaultModel,
    onFirstSend,
    onReplyFinished,
}: {
    onFirstSend?: (text: string) => void
    onReplyFinished?: () => void
    enabled: boolean
    threadId: string
    initialMessages: UIMessage[]
    defaultModel: AssistantModelId
}) {
    const t = useTranslations("admin.assistant")
    const [input, setInput] = useState("")
    const [model, setModel] = useState<AssistantModelId>(defaultModel)
    // Transporte criado uma vez; o modelo escolhido vai no corpo de cada envio.
    const [transport] = useState(
        () =>
            new DefaultChatTransport({
                api: "/api/admin/assistente",
                prepareSendMessagesRequest: ({ id, messages, body }) => ({
                    body: { id, message: messages[messages.length - 1], model: body?.model },
                }),
            })
    )
    const { messages, setMessages, status, error, sendMessage, regenerate } = useChat({
        id: threadId,
        messages: initialMessages,
        transport,
        // Atualiza a lista de conversas depois de cada resposta, por uma server
        // action que só devolve dados. Nunca router.refresh: renderizar a página
        // de novo durante ou logo depois do stream desmontava o chat.
        onFinish: () => onReplyFinished?.(),
    })

    const busy = status === "submitted" || status === "streaming"

    // Resposta que chegou sem texto nem cartão, ou com uma ferramenta parada
    // no meio (conexão cortada): o servidor termina e salva mesmo assim, já com
    // o motivo, então recarregar mostra o que ficou.
    const last = messages.at(-1)
    const interrupted =
        !busy &&
        last?.role === "assistant" &&
        !last.parts.some(interruptedNotice) &&
        (last.parts.some(isIncompleteTool) ||
            !last.parts.some(
                (part) => (part.type === "text" && part.text.trim()) || actionCardTool(part) || memoryNotice(part)
            ))

    // O servidor gravou o resultado do cartão; aqui só espelha na tela.
    function resolveCard(messageId: string, toolCallId: string, output: Record<string, unknown>) {
        setMessages((atuais) =>
            atuais.map((message) =>
                message.id !== messageId
                    ? message
                    : {
                          ...message,
                          parts: message.parts.map((part) =>
                              "toolCallId" in part && part.toolCallId === toolCallId
                                  ? ({ ...part, output } as typeof part)
                                  : part
                          ),
                      }
            )
        )
    }

    function submit(event: React.FormEvent) {
        event.preventDefault()
        const text = input.trim()
        if (!text || busy) return
        if (messages.length === 0) onFirstSend?.(text)
        sendMessage({ text }, { body: { model } })
        setInput("")
    }

    return (
        <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-3">
                <CardTitle className="flex items-center gap-2 text-base">
                    <Sparkles className="size-4" />
                    {t("cardTitle")}
                </CardTitle>
                {enabled ? (
                    <label className="flex items-center gap-2 text-xs">
                        <span className="text-muted-foreground">{t("model")}</span>
                        <select
                            aria-label={t("model")}
                            value={model}
                            disabled={busy}
                            onChange={(event) => setModel(event.target.value as AssistantModelId)}
                            className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                        >
                            {ASSISTANT_MODELS.map((item) => (
                                <option key={item.id} value={item.id}>
                                    {item.label}
                                </option>
                            ))}
                        </select>
                    </label>
                ) : null}
            </CardHeader>
            <CardContent className="space-y-3">
                {!enabled ? (
                    <p className="text-sm text-muted-foreground">{t("unavailable")}</p>
                ) : (
                    <>
                        <div className="max-h-[32rem] space-y-3 overflow-y-auto" aria-live="polite">
                            {messages.length === 0 && (
                                <p className="text-sm text-muted-foreground">{t("intro")}</p>
                            )}
                            {messages.map((message) => (
                                <div
                                    key={message.id}
                                    className={
                                        message.role === "user"
                                            ? "ml-8 rounded-lg bg-muted px-3 py-2 text-sm"
                                            : "mr-8 space-y-2 text-sm"
                                    }
                                >
                                    {message.parts.map((part, index) => {
                                        if (part.type === "text") {
                                            return (
                                                <p key={`${message.id}-${index}`} className="whitespace-pre-wrap">
                                                    {part.text}
                                                </p>
                                            )
                                        }
                                        const cardTool = actionCardTool(part)
                                        if (cardTool) {
                                            const actionPart = part as unknown as ActionPart
                                            return (
                                                <ActionCard
                                                    key={`${message.id}-${actionPart.toolCallId}`}
                                                    tool={cardTool}
                                                    part={actionPart}
                                                    threadId={threadId}
                                                    messageId={message.id}
                                                    disabled={busy}
                                                    onResolved={(toolCallId, output) =>
                                                        resolveCard(message.id, toolCallId, output)
                                                    }
                                                />
                                            )
                                        }
                                        const cut = interruptedNotice(part)
                                        if (cut) {
                                            return (
                                                <p
                                                    key={`${message.id}-${index}`}
                                                    role="status"
                                                    className="rounded-md border border-dashed px-3 py-2 text-muted-foreground"
                                                >
                                                    {t(cut)}
                                                </p>
                                            )
                                        }
                                        const notice = memoryNotice(part)
                                        return notice ? (
                                            <p
                                                key={`${message.id}-${index}`}
                                                className="flex items-center gap-1 text-xs text-muted-foreground"
                                            >
                                                <BookmarkCheck className="size-3" />
                                                {t(notice)}
                                            </p>
                                        ) : null
                                    })}
                                </div>
                            ))}
                            {busy && <p className="text-sm text-muted-foreground">{t("thinking")}</p>}
                            {interrupted && (
                                <div className="mr-8 flex items-center justify-between gap-2 rounded-md border border-dashed px-3 py-2 text-sm">
                                    <p className="text-muted-foreground">{t("interrupted")}</p>
                                    <Button type="button" size="sm" variant="outline" onClick={() => window.location.reload()}>
                                        {t("reload")}
                                    </Button>
                                </div>
                            )}
                        </div>

                        {error && (
                            <div className="flex items-center justify-between gap-2 text-sm">
                                <p className="text-destructive">{error.message}</p>
                                <Button type="button" size="sm" variant="outline" onClick={() => regenerate({ body: { model } })}>
                                    {t("retry")}
                                </Button>
                            </div>
                        )}

                        <form onSubmit={submit} className="flex items-end gap-2">
                            <Textarea
                                value={input}
                                onChange={(event) => setInput(event.target.value)}
                                onKeyDown={(event) => {
                                    if (event.key === "Enter" && !event.shiftKey) submit(event)
                                }}
                                placeholder={t("placeholder")}
                                rows={2}
                                aria-label={t("inputLabel")}
                            />
                            <Button type="submit" size="icon" disabled={busy || !input.trim()} aria-label={t("send")}>
                                <Send />
                            </Button>
                        </form>
                    </>
                )}
            </CardContent>
        </Card>
    )
}
