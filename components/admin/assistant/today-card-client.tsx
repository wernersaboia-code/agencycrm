"use client"

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import Link from "next/link"
import { useTranslations } from "next-intl"
import { ArrowRight, RefreshCw, Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { loadAssistantToday } from "@/actions/admin/assistant"
import type { TodayBriefingResponse } from "@/lib/ai/assistant/today-briefing"

/**
 * Parte interativa do cartão "Hoje". Sem cache do dia, ou com a versão sem IA,
 * pede o resumo uma vez ao montar; "Atualizar" refaz. Nada aqui renderiza o
 * painel de novo: a server action só devolve dados.
 */
export function TodayCardClient({
    enabled,
    initial,
    hasReminders,
    children,
}: {
    enabled: boolean
    initial: TodayBriefingResponse | null
    hasReminders: boolean
    children: ReactNode
}) {
    const t = useTranslations("admin.assistantToday")
    // Sem cache do dia, ou com a versão sem IA, o cartão já nasce carregando.
    const autoLoad = enabled && initial?.source !== "ai"
    const [briefing, setBriefing] = useState(initial)
    const [loading, setLoading] = useState(autoLoad)
    const [error, setError] = useState(false)
    const pediu = useRef(false)

    const fetchBriefing = useCallback(async (regenerate: boolean) => {
        try {
            const result = await loadAssistantToday({ regenerate })
            if (result.ok) setBriefing(result.briefing)
            else setError(true)
        } catch {
            setError(true)
        } finally {
            setLoading(false)
        }
    }, [])

    function load(regenerate: boolean) {
        setLoading(true)
        setError(false)
        void fetchBriefing(regenerate)
    }

    useEffect(() => {
        if (!autoLoad || pediu.current) return
        pediu.current = true
        void fetchBriefing(false)
    }, [autoLoad, fetchBriefing])

    const items = briefing?.items ?? []
    // Assistente desligado: o cartão mostra só os lembretes.
    if (!enabled) {
        return (
            <Card className="border-admin-soft">
                <CardContent className="pt-6">{children}</CardContent>
            </Card>
        )
    }

    return (
        <Card className="border-admin-soft">
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                    <Sparkles className="size-4" />
                    {t("title")}
                </CardTitle>
                <Button type="button" variant="ghost" size="sm" onClick={() => load(true)} disabled={loading}>
                    <RefreshCw className={cn(loading && "animate-spin")} />
                    {loading ? t("refreshing") : t("refresh")}
                </Button>
            </CardHeader>
            <CardContent className="space-y-3">
                {error && (
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                        <p className="text-destructive">{t("loadError")}</p>
                        <Button type="button" variant="outline" size="sm" onClick={() => load(false)} disabled={loading}>
                            {t("retry")}
                        </Button>
                    </div>
                )}

                {!briefing && loading && (
                    <div className="space-y-2" aria-busy="true">
                        <span className="sr-only">{t("loading")}</span>
                        <Skeleton className="h-4 w-2/3" />
                        <Skeleton className="h-14 w-full" />
                    </div>
                )}

                {briefing && (
                    <>
                        <p className="text-sm">
                            {briefing.summary ??
                                (items.length > 0 ? t("summaryCount", { count: items.length }) : t("summaryEmpty"))}
                        </p>
                        {briefing.source === "fallback" && items.length > 0 && (
                            <p className="text-xs text-muted-foreground">{t("fallbackNote")}</p>
                        )}
                        {items.length > 0 && (
                            <ul className="space-y-3">
                                {items.map((item) => (
                                    <li key={item.signalId} className="space-y-1 rounded-md border p-3 text-sm">
                                        <Link
                                            href={item.url}
                                            className="flex items-center gap-1 font-medium underline-offset-2 hover:underline"
                                        >
                                            {item.title}
                                            <ArrowRight className="size-3.5" />
                                        </Link>
                                        {item.facts.length > 0 && (
                                            <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
                                                {item.facts.map((fact, index) => (
                                                    <li key={index}>{fact}</li>
                                                ))}
                                            </ul>
                                        )}
                                        <p>{item.why ?? t("genericWhy")}</p>
                                        <p className="text-muted-foreground">
                                            <span className="font-medium text-foreground">{t("nextStep")}:</span>{" "}
                                            {item.nextStep ?? t("genericNextStep")}
                                        </p>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </>
                )}

                {hasReminders && children}
            </CardContent>
        </Card>
    )
}
