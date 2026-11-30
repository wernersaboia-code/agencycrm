"use client"

import { useState } from "react"
import { useFormatter, useLocale, useTranslations } from "next-intl"
import { formatCurrency } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Calendar, CheckCircle, ChevronDown, Database, Download, FileText } from "lucide-react"
import { toast } from "sonner"

/**
 * Opções de data, não formato nomeado.
 *
 * Este componente pedia `format.dateTime(data, "short")`, e `short` nunca foi
 * declarado em lugar nenhum — o next-intl não tem fallback para formato
 * ausente: lança MISSING_FORMAT e derruba "Minhas compras" inteira.
 *
 * Declarar em `getRequestConfig` não resolveria: os `NextIntlClientProvider`
 * deste projeto são montados só com `locale` e `messages`, e este componente é
 * de cliente. Formato nomeado exigiria plumbing em todo provider, presente e
 * futuro, sem o TypeScript avisar quando alguém esquecesse.
 *
 * Mesma forma usada na página de lista: mês abreviado no idioma ativo, porque
 * "fev. de 2026" para um leitor alemão é ruído.
 */
const DATA_CURTA = { day: "2-digit", month: "short", year: "numeric" } as const

interface PurchaseItem {
    id: string
    list: {
        id?: string
        name: string
        slug: string
        }
    price: number
}

interface PublicPurchaseCardProps {
    purchase: {
        id: string
        status: string
        total: number
        currency: string
        createdAt: string
        items: PurchaseItem[]
    }
    /**
     * Se o comprovante de compra está disponível. Decidido no servidor
     * (`vendedorEstaConfigurado`): sem vendedor identificável não há botão, e
     * a rota `/api/purchases/[id]/receipt` também nega.
     */
    mostrarComprovante?: boolean
}

export function PublicPurchaseCard({ purchase, mostrarComprovante = false }: PublicPurchaseCardProps) {
    const [expanded, setExpanded] = useState(false)
    const [downloading, setDownloading] = useState<string | null>(null)
    const format = useFormatter()
    const locale = useLocale()
    const t = useTranslations("purchases")
    // Download e "baixar tudo" só em pedido pago: num pendente a rota de
    // download nega, e o botão prometia um arquivo que não vinha.
    const pago = purchase.status === "paid"

    const statusColors: Record<string, string> = {
        paid: "bg-indigo-100 text-indigo-700",
        pending: "bg-yellow-100 text-yellow-700",
        failed: "bg-red-100 text-red-700",
        refunded: "bg-muted text-foreground",
    }

    // Antes era um mapa fixo em português ("Pendente", "Pedido #…",
    // "lista(s)"), que aparecia assim em todos os idiomas.
    const statusLabels: Record<string, string> = {
        paid: t("statusPaid"),
        pending: t("statusPending"),
        failed: t("statusFailed"),
        refunded: t("statusRefunded"),
    }

    const downloadPdf = (itemId: string) => {
        window.open(`/api/purchases/${itemId}/download-pdf`, "_blank")
    }

    const handleDownload = (itemId: string) => {
        setDownloading(itemId)
        try {
            downloadPdf(itemId)
            toast.success(t("downloadStarted"))
        } catch (error) {
            toast.error(t("downloadError"))
            console.error(error)
        } finally {
            setDownloading(null)
        }
    }

    const handleDownloadAll = async () => {
        setDownloading("all")
        try {
            for (const item of purchase.items) {
                downloadPdf(item.id)
                await new Promise((resolve) => setTimeout(resolve, 500))
            }
            toast.success(t("downloadsStarted"))
        } catch (error) {
            toast.error(t("downloadError"))
            console.error(error)
        } finally {
            setDownloading(null)
        }
    }

    return (
        <div className="overflow-hidden rounded-lg border border-border bg-card shadow-sm transition-shadow hover:shadow-md">
            <button
                type="button"
                className="w-full cursor-pointer p-5 text-left transition-colors hover:bg-muted/40"
                onClick={() => setExpanded(!expanded)}
            >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-4">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-indigo-500 to-blue-600">
                            <Database className="h-6 w-6 text-white" />
                        </div>
                        <div className="min-w-0">
                            <div className="mb-1 flex flex-wrap items-center gap-2">
                                <h3 className="font-semibold text-foreground">
                                    {t("orderNumber", { id: purchase.id.slice(0, 8) })}
                                </h3>
                                <span className={`rounded-md px-2 py-1 text-xs font-medium ${statusColors[purchase.status] || "bg-muted text-foreground"}`}>
                                    {statusLabels[purchase.status] || purchase.status}
                                </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                                <span className="flex items-center gap-1">
                                    <Calendar className="h-3 w-3" />
                                    {format.dateTime(new Date(purchase.createdAt), DATA_CURTA)}
                                </span>
                                <span>{t("studiesCount", { count: purchase.items.length })}</span>
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center justify-between gap-4 sm:justify-end">
                        <div className="text-left sm:text-right">
                            <div className="text-xl font-bold text-brand">
                                {formatCurrency(purchase.total, purchase.currency, locale)}
                            </div>
                        </div>
                        <ChevronDown className={`h-5 w-5 text-muted-foreground transition-transform ${expanded ? "rotate-180" : ""}`} />
                    </div>
                </div>
            </button>

            {expanded && (
                <div className="border-t border-border px-5 pb-5">
                    <div className="mt-4 space-y-3">
                        {purchase.items.map((item) => (
                            <div
                                key={item.id}
                                className="flex flex-col gap-4 rounded-lg bg-muted/40 p-4 lg:flex-row lg:items-center lg:justify-between"
                            >
                                <div className="flex flex-1 items-center gap-3">
                                    <CheckCircle className="h-5 w-5 shrink-0 text-brand-accent-strong" />
                                    <div className="min-w-0 flex-1">
                                        <div className="font-medium text-foreground">
                                            {item.list.name}
                                        </div>
                                    </div>
                                </div>

                                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                                    <span className="font-medium text-foreground sm:text-right">
                                        {formatCurrency(item.price, purchase.currency, locale)}
                                    </span>
                                    {pago && (
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={(e) => {
                                                e.stopPropagation()
                                                handleDownload(item.id)
                                            }}
                                            disabled={downloading !== null}
                                        >
                                            <Download className={`h-4 w-4 ${downloading === item.id ? "animate-spin" : ""}`} />
                                            {t("downloadPdf")}
                                        </Button>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>

                    <div className="mt-4 flex flex-wrap gap-3">
                        {pago && purchase.items.length > 1 && (
                            <Button
                                className="bg-brand hover:bg-brand-hover"
                                onClick={() => handleDownloadAll()}
                                disabled={downloading !== null}
                            >
                                <Download className={`h-4 w-4 ${downloading === "all" ? "animate-spin" : ""}`} />
                                {t("downloadAll")}
                            </Button>
                        )}

                        {/* Só para compra paga: comprovante de pedido pendente
                            seria documento de um pagamento que não aconteceu.
                            É link, e não fetch como os outros downloads, porque
                            a rota já devolve o PDF com Content-Disposition —
                            não há blob para montar no cliente. */}
                        {purchase.status === "paid" && mostrarComprovante && (
                            <Button asChild variant="outline">
                                <a href={`/api/purchases/${purchase.id}/receipt`}>
                                    <FileText className="h-4 w-4" />
                                    {t("receiptButton")}
                                </a>
                            </Button>
                        )}
                    </div>
                </div>
            )}
        </div>
    )
}
