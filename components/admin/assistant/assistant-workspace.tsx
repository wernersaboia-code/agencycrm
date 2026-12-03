"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { generateId, type UIMessage } from "ai"
import { useLocale, useTranslations } from "next-intl"
import { Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { listMyAssistantThreads } from "@/actions/admin/assistant"
import type { ThreadSummary } from "@/lib/ai/assistant/threads"
import type { AssistantModelId } from "@/lib/ai/models"
import { AdminAssistant } from "./admin-assistant"
import { DeleteThreadButton } from "./delete-thread-button"

const PAGE = "/super-admin/assistente"
const TITLE_CHARS = 80

/** Grava o id da conversa na URL sem navegar: o App Router acompanha a History API. */
function setUrlThread(threadId: string) {
    const url = new URL(window.location.href)
    if (url.searchParams.get("c") === threadId) return
    url.searchParams.set("c", threadId)
    window.history.replaceState(window.history.state, "", url)
}

/**
 * Lista de conversas e chat, juntos no cliente.
 *
 * Nada aqui pede ao servidor para renderizar a página de novo (router.refresh,
 * revalidatePath, navegação) enquanto uma resposta chega. Era isso que cortava
 * a primeira resposta de uma conversa nova: a página era renderizada de novo
 * sem o id da conversa, ganhava um id novo, e a troca de `key` desmontava o
 * chat no meio do stream. Agora:
 * - "Nova conversa" troca a conversa aqui, com id gerado no navegador;
 * - a lista é atualizada por uma server action que só devolve dados;
 * - apagar conversa atualiza a lista localmente.
 * Abrir outra conversa da lista continua sendo navegação (o servidor carrega
 * as mensagens dela), mas isso só acontece no clique do admin.
 *
 * E mesmo que algo ainda renderize a página de novo (uma server action com
 * revalidatePath, por exemplo), a conversa aberta não troca: só uma conversa
 * vinda da URL (`fromUrl`) e diferente da atual muda o chat.
 */
export function AssistantWorkspace({
    initialThreadId,
    initialMessages,
    initialThreads,
    defaultModel,
    fromUrl,
}: {
    fromUrl: boolean
    initialThreadId: string
    initialMessages: UIMessage[]
    initialThreads: ThreadSummary[]
    defaultModel: AssistantModelId
}) {
    const t = useTranslations("admin.assistant")
    const locale = useLocale()
    const [threadId, setThreadId] = useState(initialThreadId)
    const [seed, setSeed] = useState(initialMessages)
    const [threads, setThreads] = useState(initialThreads)

    // Conversa nova chega sem ?c= na URL: grava o id assim que a tela monta.
    useEffect(() => {
        setUrlThread(threadId)
    }, [threadId])

    // A página foi renderizada de novo (props novas). Só troca de conversa se o
    // admin abriu outra pela URL; um id novo gerado pelo servidor (sem ?c=) é
    // ignorado. Ajuste durante a renderização, como a doc do React recomenda
    // para estado que acompanha props, em vez de um efeito.
    const [props, setProps] = useState({ fromUrl, initialThreadId, initialMessages, initialThreads })
    if (
        props.fromUrl !== fromUrl ||
        props.initialThreadId !== initialThreadId ||
        props.initialMessages !== initialMessages ||
        props.initialThreads !== initialThreads
    ) {
        setProps({ fromUrl, initialThreadId, initialMessages, initialThreads })
        setThreads(initialThreads)
        if (fromUrl && initialThreadId !== threadId) {
            setThreadId(initialThreadId)
            setSeed(initialMessages)
        }
    }

    const refreshThreads = useCallback(async () => {
        const result = await listMyAssistantThreads()
        if (result.ok) setThreads(result.threads)
    }, [])

    // Mostra a conversa na lista assim que a primeira pergunta sai.
    const onFirstSend = useCallback(
        (text: string) => {
            setThreads((atuais) =>
                atuais.some((thread) => thread.id === threadId)
                    ? atuais
                    : [
                          {
                              id: threadId,
                              title: text.length > TITLE_CHARS ? `${text.slice(0, TITLE_CHARS - 1)}…` : text,
                              updatedAt: new Date().toISOString(),
                          },
                          ...atuais,
                      ]
            )
        },
        [threadId]
    )

    function newThread() {
        const id = generateId()
        setThreadId(id)
        setSeed([])
        setUrlThread(id)
    }

    function onDeleted(id: string) {
        setThreads((atuais) => atuais.filter((thread) => thread.id !== id))
        if (id === threadId) newThread()
    }

    return (
        <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
            <nav aria-label={t("threads")} className="space-y-2">
                <Button type="button" variant="outline" size="sm" className="w-full justify-start" onClick={newThread}>
                    <Plus />
                    {t("newThread")}
                </Button>
                {threads.length === 0 ? (
                    <p className="px-1 text-sm text-muted-foreground">{t("noThreads")}</p>
                ) : (
                    <ul className="space-y-1">
                        {threads.map((thread) => (
                            <li
                                key={thread.id}
                                className={cn(
                                    "group flex items-center gap-1 rounded-md pr-1 text-sm hover:bg-muted",
                                    thread.id === threadId && "bg-muted"
                                )}
                            >
                                <Link
                                    href={`${PAGE}?c=${thread.id}`}
                                    prefetch={false}
                                    className="min-w-0 flex-1 px-2 py-1.5"
                                    aria-current={thread.id === threadId ? "page" : undefined}
                                >
                                    <span className="block truncate">{thread.title}</span>
                                    <span className="block text-xs text-muted-foreground">
                                        {new Date(thread.updatedAt).toLocaleDateString(locale)}
                                    </span>
                                </Link>
                                <DeleteThreadButton threadId={thread.id} title={thread.title} onDeleted={onDeleted} />
                            </li>
                        ))}
                    </ul>
                )}
            </nav>
            <AdminAssistant
                key={threadId}
                enabled
                threadId={threadId}
                initialMessages={seed}
                defaultModel={defaultModel}
                onFirstSend={onFirstSend}
                onReplyFinished={refreshThreads}
            />
        </div>
    )
}
