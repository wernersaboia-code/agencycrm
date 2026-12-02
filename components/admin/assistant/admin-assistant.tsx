"use client"

import { useState } from "react"
import { useChat } from "@ai-sdk/react"
import { DefaultChatTransport } from "ai"
import { useTranslations } from "next-intl"
import { Send, Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Textarea } from "@/components/ui/textarea"
import { ASSISTANT_MODELS, type AssistantModelId } from "@/lib/ai/models"

/**
 * Chat do assistente do admin, portado do `EntityAssistant` do Orbit.
 * Passo 1: só leitura, sem cartões de ação e sem memória salva — a conversa
 * vive no navegador e as últimas mensagens vão a cada pedido.
 */
export function AdminAssistant({
    enabled,
    defaultModel,
}: {
    enabled: boolean
    defaultModel: AssistantModelId
}) {
    const t = useTranslations("admin.assistant")
    const [input, setInput] = useState("")
    const [model, setModel] = useState<AssistantModelId>(defaultModel)
    // Transporte criado uma vez; o modelo escolhido vai no corpo de cada envio.
    const [transport] = useState(() => new DefaultChatTransport({ api: "/api/admin/assistente" }))
    const { messages, status, error, sendMessage, regenerate } = useChat({ transport })

    const busy = status === "submitted" || status === "streaming"

    function submit(event: React.FormEvent) {
        event.preventDefault()
        const text = input.trim()
        if (!text || busy) return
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
                                    {message.parts.map((part, index) =>
                                        part.type === "text" ? (
                                            <p key={`${message.id}-${index}`} className="whitespace-pre-wrap">
                                                {part.text}
                                            </p>
                                        ) : null
                                    )}
                                </div>
                            ))}
                            {busy && <p className="text-sm text-muted-foreground">{t("thinking")}</p>}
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
