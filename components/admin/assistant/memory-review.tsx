"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
    changeAssistantMemory,
    createAssistantMemory,
    updateAssistantMemory,
    type AssistantActionResult,
} from "@/actions/admin/assistant"

export interface MemoryRow {
    id: string
    kind: "fact" | "preference" | "done" | "reminder"
    status: "proposed" | "active" | "done" | "archived"
    source: "user" | "assistant" | "system"
    content: string
    dueDate: string | null
    updatedAt: string
    thread: { id: string; title: string } | null
}

const MAX_CHARS = 500

type ChangeAction = Parameters<typeof changeAssistantMemory>[1]

/**
 * Aba de revisão da memória do assistente: aprovar propostas, editar,
 * concluir lembretes, arquivar, restaurar e apagar de vez.
 */
export function MemoryReview({ memories, today }: { memories: MemoryRow[]; today: string }) {
    const t = useTranslations("admin.assistantMemory")

    const proposed = memories.filter((m) => m.status === "proposed")
    const reminders = memories
        .filter((m) => m.kind === "reminder" && m.status === "active")
        .sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? ""))
    const company = memories.filter((m) => (m.kind === "fact" || m.kind === "preference") && m.status === "active")
    const done = memories.filter((m) => m.kind === "done" && m.status === "active")
    const history = memories.filter((m) => m.status === "done" || m.status === "archived")

    const sections = [
        { key: "proposed", title: t("proposedTitle"), hint: t("proposedHint"), rows: proposed },
        { key: "reminders", title: t("remindersTitle"), hint: t("remindersHint"), rows: reminders },
        { key: "company", title: t("companyTitle"), hint: t("companyHint"), rows: company },
        { key: "done", title: t("doneTitle"), hint: t("doneHint"), rows: done },
        { key: "history", title: t("historyTitle"), hint: t("historyHint"), rows: history },
    ]

    return (
        <div className="space-y-6">
            <NewMemoryForm today={today} />
            {sections.map((section) =>
                section.key === "proposed" && section.rows.length === 0 ? null : (
                    <Card key={section.key}>
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base">
                                {section.title} <span className="text-muted-foreground">({section.rows.length})</span>
                            </CardTitle>
                            <p className="text-sm text-muted-foreground">{section.hint}</p>
                        </CardHeader>
                        <CardContent>
                            {section.rows.length === 0 ? (
                                <p className="text-sm text-muted-foreground">{t("empty")}</p>
                            ) : (
                                <ul className="divide-y">
                                    {section.rows.map((memory) => (
                                        <MemoryItem key={memory.id} memory={memory} today={today} />
                                    ))}
                                </ul>
                            )}
                        </CardContent>
                    </Card>
                )
            )}
        </div>
    )
}

function useMemoryAction() {
    const t = useTranslations("admin.assistantMemory")
    const router = useRouter()
    const [pending, startTransition] = useTransition()

    function run(work: () => Promise<AssistantActionResult>, onDone?: () => void) {
        startTransition(async () => {
            try {
                const result = await work()
                if (!result.ok) {
                    toast.error(result.error)
                    return
                }
                onDone?.()
                router.refresh()
            } catch {
                toast.error(t("genericError"))
            }
        })
    }

    return { pending, run }
}

function MemoryItem({ memory, today }: { memory: MemoryRow; today: string }) {
    const t = useTranslations("admin.assistantMemory")
    const { pending, run } = useMemoryAction()
    const [editing, setEditing] = useState(false)
    const [content, setContent] = useState(memory.content)
    const [dueDate, setDueDate] = useState(memory.dueDate ?? "")

    const overdue = memory.kind === "reminder" && memory.status === "active" && memory.dueDate !== null && memory.dueDate < today
    const isActive = memory.status === "active"

    function change(action: ChangeAction) {
        if (action === "delete" && !window.confirm(t("deleteConfirm"))) return
        run(() => changeAssistantMemory(memory.id, action))
    }

    function save() {
        run(
            () =>
                updateAssistantMemory(memory.id, {
                    content,
                    ...(memory.kind === "reminder" ? { dueDate: dueDate || null } : {}),
                }),
            () => setEditing(false)
        )
    }

    return (
        <li className="space-y-2 py-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="outline">{t(`kind.${memory.kind}`)}</Badge>
                {memory.dueDate && (
                    <Badge variant={overdue ? "destructive" : "secondary"}>
                        {overdue ? t("overdue", { date: memory.dueDate }) : memory.dueDate}
                    </Badge>
                )}
                {memory.status !== "active" && <Badge variant="secondary">{t(`status.${memory.status}`)}</Badge>}
                <span className="text-muted-foreground">
                    {t(`source.${memory.source}`)} · {memory.updatedAt.slice(0, 10)}
                </span>
                {memory.thread && (
                    <Link
                        href={`/super-admin/assistente?c=${memory.thread.id}`}
                        className="truncate text-muted-foreground underline underline-offset-2"
                    >
                        {memory.thread.title}
                    </Link>
                )}
            </div>

            {editing ? (
                <div className="space-y-2">
                    <Textarea
                        value={content}
                        maxLength={MAX_CHARS}
                        onChange={(event) => setContent(event.target.value)}
                        rows={3}
                        aria-label={t("contentLabel")}
                    />
                    {memory.kind === "reminder" && (
                        <Input
                            type="date"
                            value={dueDate}
                            onChange={(event) => setDueDate(event.target.value)}
                            className="w-44"
                            aria-label={t("dateLabel")}
                        />
                    )}
                    <div className="flex gap-2">
                        <Button size="sm" disabled={pending || !content.trim()} onClick={save}>
                            {t("save")}
                        </Button>
                        <Button
                            size="sm"
                            variant="ghost"
                            disabled={pending}
                            onClick={() => {
                                setEditing(false)
                                setContent(memory.content)
                                setDueDate(memory.dueDate ?? "")
                            }}
                        >
                            {t("cancel")}
                        </Button>
                    </div>
                </div>
            ) : (
                <p className="whitespace-pre-wrap text-sm">{memory.content}</p>
            )}

            {!editing && (
                <div className="flex flex-wrap gap-2">
                    {memory.status === "proposed" && (
                        <>
                            <Button size="sm" disabled={pending} onClick={() => change("approve")}>
                                {t("approve")}
                            </Button>
                            <Button size="sm" variant="outline" disabled={pending} onClick={() => change("delete")}>
                                {t("discard")}
                            </Button>
                        </>
                    )}
                    {isActive && memory.kind === "reminder" && (
                        <Button size="sm" disabled={pending} onClick={() => change("complete")}>
                            {t("complete")}
                        </Button>
                    )}
                    {(isActive || memory.status === "proposed") && (
                        <Button size="sm" variant="outline" disabled={pending} onClick={() => setEditing(true)}>
                            {t("edit")}
                        </Button>
                    )}
                    {isActive && (
                        <Button size="sm" variant="outline" disabled={pending} onClick={() => change("archive")}>
                            {t("archive")}
                        </Button>
                    )}
                    {(memory.status === "done" || memory.status === "archived") && (
                        <Button size="sm" variant="outline" disabled={pending} onClick={() => change("restore")}>
                            {t("restore")}
                        </Button>
                    )}
                    {memory.status !== "proposed" && (
                        <Button size="sm" variant="ghost" disabled={pending} onClick={() => change("delete")}>
                            {t("delete")}
                        </Button>
                    )}
                </div>
            )}
        </li>
    )
}

function NewMemoryForm({ today }: { today: string }) {
    const t = useTranslations("admin.assistantMemory")
    const { pending, run } = useMemoryAction()
    const [kind, setKind] = useState<"reminder" | "fact" | "preference">("reminder")
    const [content, setContent] = useState("")
    const [dueDate, setDueDate] = useState(today)

    function submit(event: React.FormEvent) {
        event.preventDefault()
        if (!content.trim()) return
        run(
            () =>
                createAssistantMemory({
                    kind,
                    content,
                    dueDate: kind === "reminder" ? dueDate || null : null,
                }),
            () => setContent("")
        )
    }

    return (
        <Card>
            <CardHeader className="pb-3">
                <CardTitle className="text-base">{t("newTitle")}</CardTitle>
            </CardHeader>
            <CardContent>
                <form onSubmit={submit} className="space-y-3">
                    <div className="flex flex-wrap gap-2">
                        <select
                            aria-label={t("kindLabel")}
                            value={kind}
                            onChange={(event) => setKind(event.target.value as typeof kind)}
                            className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                        >
                            <option value="reminder">{t("kind.reminder")}</option>
                            <option value="fact">{t("kind.fact")}</option>
                            <option value="preference">{t("kind.preference")}</option>
                        </select>
                        {kind === "reminder" && (
                            <Input
                                type="date"
                                value={dueDate}
                                onChange={(event) => setDueDate(event.target.value)}
                                className="w-44"
                                aria-label={t("dateLabel")}
                            />
                        )}
                    </div>
                    <Textarea
                        value={content}
                        maxLength={MAX_CHARS}
                        onChange={(event) => setContent(event.target.value)}
                        placeholder={kind === "reminder" ? t("reminderPlaceholder") : t("factPlaceholder")}
                        rows={2}
                        aria-label={t("contentLabel")}
                    />
                    <p className="text-xs text-muted-foreground">
                        {kind === "reminder" ? t("reminderScope") : t("companyScope")}
                    </p>
                    <Button type="submit" size="sm" disabled={pending || !content.trim()}>
                        {t("add")}
                    </Button>
                </form>
            </CardContent>
        </Card>
    )
}
