"use client"

import { useTransition } from "react"
import { useTranslations } from "next-intl"
import { Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { deleteAssistantThread } from "@/actions/admin/assistant"

/** Apaga a conversa e avisa a lista, que se atualiza sozinha (sem refresh da página). */
export function DeleteThreadButton({
    threadId,
    title,
    onDeleted,
}: {
    threadId: string
    title: string
    onDeleted: (threadId: string) => void
}) {
    const t = useTranslations("admin.assistant")
    const [pending, startTransition] = useTransition()

    function remove() {
        if (!window.confirm(t("deleteThreadConfirm", { title }))) return
        startTransition(async () => {
            const result = await deleteAssistantThread(threadId)
            if (!result.ok) {
                toast.error(result.error)
                return
            }
            onDeleted(threadId)
        })
    }

    return (
        <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-7 shrink-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
            disabled={pending}
            onClick={remove}
            aria-label={t("deleteThread")}
        >
            <Trash2 className="size-3.5" />
        </Button>
    )
}
