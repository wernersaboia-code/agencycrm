import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import type { EtapaMontada } from "@/lib/analytics/funil"

/**
 * Funil de compra do Web Analytics: uma barra por etapa, com a largura em
 * relação à primeira e o percentual em relação à anterior (onde se vê em que
 * passo as pessoas desistem). Os textos chegam prontos da página, no idioma do
 * admin.
 */
export function FunilDeCompra({
    titulo,
    etapas,
    rotulos,
    daAnterior,
    notas,
    bcp47,
}: {
    titulo: string
    etapas: EtapaMontada[]
    rotulos: Record<EtapaMontada["etapa"], string>
    daAnterior: (percentual: number) => string
    notas: string[]
    bcp47: string
}) {
    return (
        <Card>
            <CardHeader>
                <CardTitle>{titulo}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
                <ol className="space-y-3">
                    {etapas.map((etapa) => (
                        <li key={etapa.etapa} className="space-y-1">
                            <div className="flex items-baseline justify-between gap-4 text-sm">
                                <span className="font-medium">{rotulos[etapa.etapa]}</span>
                                <span className="tabular-nums">
                                    <span className="text-base font-semibold">{etapa.total.toLocaleString(bcp47)}</span>
                                    {etapa.daAnterior !== null && (
                                        <span className="ml-2 text-muted-foreground">{daAnterior(etapa.daAnterior)}</span>
                                    )}
                                </span>
                            </div>
                            <div className="h-2 rounded-full bg-muted" aria-hidden="true">
                                <div className="h-2 rounded-full bg-admin" style={{ width: `${etapa.largura}%` }} />
                            </div>
                        </li>
                    ))}
                </ol>
                {notas.map((nota) => (
                    <p key={nota} className="text-sm text-muted-foreground">
                        {nota}
                    </p>
                ))}
            </CardContent>
        </Card>
    )
}
