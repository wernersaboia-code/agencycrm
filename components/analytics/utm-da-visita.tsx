"use client"

// A utm com que a pessoa chegou, guardada so na memoria da pagina.
//
// A politica de privacidade promete nada gravado no navegador alem do
// essencial, entao nada de cookie nem storage: o provedor le a utm da URL e a
// segura enquanto a pessoa navega pelo funil sem recarregar. Os links para
// /sign-in e /sign-up a levam adiante pela URL (ver comUtm). Recarregou ou
// abriu outra aba, perdeu: e o preco de nao gravar nada.

import { createContext, useContext, useState, useSyncExternalStore, type ComponentProps } from "react"
import { usePathname } from "next/navigation"
import NextLink from "next/link"
import { comUtm, utmDaUrl, type UtmDoCadastro } from "@/lib/auth/origem-cadastro"

const UtmContext = createContext<UtmDoCadastro | null>(null)

const semAssinatura = () => () => {}

/** A query da pagina atual; vazia no servidor, que pre-renderiza sem ela. */
export function useBuscaDaPagina(): string {
    return useSyncExternalStore(semAssinatura, () => window.location.search, () => "")
}

export function UtmDaVisitaProvider({ children }: { children: React.ReactNode }) {
    // usePathname faz o provedor renderizar de novo a cada navegacao, e com
    // isso a query e relida.
    usePathname()
    const busca = useBuscaDaPagina()
    const [utm, setUtm] = useState<UtmDoCadastro | null>(null)
    const [buscaVista, setBuscaVista] = useState("")

    // Pagina nova com utm: ela passa a valer (o clique mais recente numa
    // campanha e o que trouxe a pessoa). Pagina sem utm mantem a anterior.
    if (busca !== buscaVista) {
        setBuscaVista(busca)
        const daUrl = utmDaUrl(busca)
        if (daUrl) setUtm(daUrl)
    }

    return <UtmContext.Provider value={utm}>{children}</UtmContext.Provider>
}

/** O endereco com a utm da visita, quando houver. Fora do provedor, igual. */
export function useHrefComUtm(href: string): string {
    return comUtm(href, useContext(UtmContext))
}

/** Link para /sign-in ou /sign-up que leva a utm da visita. */
export function LinkComUtm({ href, ...props }: Omit<ComponentProps<typeof NextLink>, "href"> & { href: string }) {
    return <NextLink href={useHrefComUtm(href)} {...props} />
}
