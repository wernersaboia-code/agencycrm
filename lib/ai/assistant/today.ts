/** Data de hoje no fuso da empresa, AAAA-MM-DD. */
export function hojeEmSaoPaulo(agora: Date = new Date()): string {
    return new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Sao_Paulo",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(agora)
}
