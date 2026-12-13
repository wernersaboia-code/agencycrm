"use client"

// eslint-disable-next-line no-restricted-imports -- usos restantes são /dashboard, /super-admin, /sign-in, fora do segmento de locale
import Link from "next/link"
import Image from "next/image"
import { toast } from "sonner"
import { LogOut, Menu, ShieldCheck, ShoppingBag, User } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import { Link as LocaleLink, useRouter } from "@/lib/i18n/navigation"
import { Button } from "@/components/ui/button"
import { CartBadge } from "@/components/marketplace/cart-badge"
import { CurrencySwitcher } from "@/components/marketplace/currency-switcher"
import { LocaleSwitcher } from "@/components/marketplace/locale-switcher"
import { ThemeToggle } from "@/components/marketplace/theme-toggle"
import { useAuth } from "@/hooks/useAuth"
import { useHrefComUtm } from "@/components/analytics/utm-da-visita"
import { useState } from "react"
import {
    Sheet,
    SheetClose,
    SheetContent,
    SheetTrigger,
} from "@/components/ui/sheet"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

export function MarketplaceHeader() {
    const { isAuthenticated, isLoading, isAdmin } = useAuth()
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
    const router = useRouter()
    const t = useTranslations("nav")
    const locale = useLocale()
    // Leva a utm da visita ate o login, e dali ao cadastro (ver utm-da-visita).
    const loginHref = useHrefComUtm(`/sign-in?lang=${locale}`)

    // O id da âncora ainda não tem tradução para todos os locales; a rota em
    // si (que carrega o prefixo de idioma) vem do wrapper de navegação.
    const howItWorksAnchor = locale === "de" ? "ablauf" : "como-funciona"
    const howItWorksHref = `/#${howItWorksAnchor}`

    const handleSignOut = async () => {
        // Import sob demanda: sair da conta é clique raro, e o cliente do
        // Supabase pesa ~210 KB. Carregar no clique tira esse peso do
        // carregamento inicial de toda página do funil.
        const { createClient } = await import("@/lib/supabase/client")
        const supabase = createClient()

        await supabase.auth.signOut()
        toast.success(t("signOutSuccess"))
        router.push("/")
        router.refresh()
    }

    return (
        // Mais transparente que antes (60%) para a faixa da marca, no topo da
        // home, aparecer por trás; nas demais páginas o que está atrás é o
        // próprio fundo, e nada muda.
        <header className="sticky top-0 z-50 w-full border-b border-border/60 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/35">
            <div className="container mx-auto flex h-16 items-center justify-between px-4">
                <LocaleLink href="/" className="flex shrink-0 items-center gap-2">
                    <Image src="/logo-mark.png" alt="Easy Prospect" width={38} height={36} className="h-9 w-auto" priority />
                    <span className="hidden text-xl font-bold sm:block">Easy Prospect</span>
                </LocaleLink>

                <nav className="hidden items-center gap-6 md:flex">
                    <LocaleLink
                        href="/catalog"
                        className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                    >
                        {t("catalog")}
                    </LocaleLink>
                    <LocaleLink
                        href={howItWorksHref}
                        className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                    >
                        {t("howItWorks")}
                    </LocaleLink>
                    <LocaleLink
                        href="/blog"
                        className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                    >
                        {t("blog")}
                    </LocaleLink>
                    <LocaleLink
                        href="/about"
                        className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                    >
                        {t("about")}
                    </LocaleLink>
                    <LocaleLink
                        href="/faq"
                        className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                    >
                        {t("faq")}
                    </LocaleLink>
                </nav>

                <div className="flex items-center gap-2">
                    {/* Tema e moeda saem da barra no celular e vão para dentro
                        do menu: com os seis controles em fila, o logo ficava
                        espremido. Idioma e carrinho continuam à mão. */}
                    <div className="hidden md:block">
                        <ThemeToggle />
                    </div>
                    <LocaleSwitcher />
                    <div className="hidden md:block">
                        <CurrencySwitcher />
                    </div>
                    <CartBadge />

                    {!isLoading && (
                        <>
                            {isAuthenticated ? (
                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                        {/* No celular sobra só o ícone: com o rótulo, a fila de
                                            botões espremia o logo até largura zero. */}
                                        <Button variant="outline" size="sm" aria-label={t("myAccount")}>
                                            <User className="h-4 w-4" />
                                            <span className="hidden sm:inline">{t("myAccount")}</span>
                                        </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end" className="w-56">
                                        <DropdownMenuItem asChild>
                                            <LocaleLink href="/my-purchases" className="cursor-pointer">
                                                <ShoppingBag className="h-4 w-4 mr-2" />
                                                {t("myPurchases")}
                                            </LocaleLink>
                                        </DropdownMenuItem>
                                        {/* O CRM é interno: a entrada fica na Área
                                            Administrativa, não no menu do cliente. */}
                                        {isAdmin && (
                                            <DropdownMenuItem asChild>
                                                <Link href="/super-admin" className="cursor-pointer">
                                                    <ShieldCheck className="h-4 w-4 mr-2" />
                                                    {t("adminArea")}
                                                </Link>
                                            </DropdownMenuItem>
                                        )}
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem
                                            onClick={handleSignOut}
                                            className="cursor-pointer text-red-600"
                                        >
                                            <LogOut className="h-4 w-4 mr-2" />
                                            {t("signOut")}
                                        </DropdownMenuItem>
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            ) : (
                                <Button variant="outline" size="sm" asChild>
                                    <Link href={loginHref} aria-label={t("login")}>
                                        <User className="h-4 w-4" />
                                        <span className="hidden sm:inline">{t("login")}</span>
                                    </Link>
                                </Button>
                            )}
                        </>
                    )}

                    <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
                        <SheetTrigger asChild>
                            <Button variant="ghost" size="icon" className="md:hidden" aria-label={t("openMenu")}>
                                <Menu className="h-5 w-5" />
                            </Button>
                        </SheetTrigger>
                        <SheetContent side="right">
                            <nav className="mt-8 flex flex-col gap-4">
                                <SheetClose asChild>
                                    <LocaleLink href="/catalog" className="text-lg font-medium">
                                        {t("catalog")}
                                    </LocaleLink>
                                </SheetClose>
                                <SheetClose asChild>
                                    <LocaleLink href={howItWorksHref} className="text-lg font-medium">
                                        {t("howItWorks")}
                                    </LocaleLink>
                                </SheetClose>
                                <SheetClose asChild>
                                    <LocaleLink href="/blog" className="text-lg font-medium">
                                        {t("blog")}
                                    </LocaleLink>
                                </SheetClose>
                                <SheetClose asChild>
                                    <LocaleLink href="/about" className="text-lg font-medium">
                                        {t("about")}
                                    </LocaleLink>
                                </SheetClose>
                                <SheetClose asChild>
                                    <LocaleLink href="/faq" className="text-lg font-medium">
                                        {t("faq")}
                                    </LocaleLink>
                                </SheetClose>
                                {isAuthenticated && (
                                    <>
                                        <hr />
                                        <SheetClose asChild>
                                            <LocaleLink href="/my-purchases" className="text-lg font-medium">
                                                {t("myPurchases")}
                                            </LocaleLink>
                                        </SheetClose>
                                        {isAdmin && (
                                            <SheetClose asChild>
                                                <Link href="/super-admin" className="text-lg font-medium">
                                                    {t("adminArea")}
                                                </Link>
                                            </SheetClose>
                                        )}
                                        <hr />
                                        <button
                                            onClick={handleSignOut}
                                            className="text-left text-lg font-medium text-red-600"
                                        >
                                            {t("signOut")}
                                        </button>
                                    </>
                                )}
                                {!isAuthenticated && (
                                    <>
                                        <hr />
                                        <SheetClose asChild>
                                            <Link href={loginHref} className="text-lg font-medium">
                                                {t("login")}
                                            </Link>
                                        </SheetClose>
                                    </>
                                )}
                                <hr />
                                <div className="flex items-center justify-between text-lg font-medium">
                                    {t("theme")}
                                    <ThemeToggle />
                                </div>
                                <div className="flex items-center justify-between text-lg font-medium">
                                    {t("currency")}
                                    <CurrencySwitcher />
                                </div>
                            </nav>
                        </SheetContent>
                    </Sheet>
                </div>
            </div>
        </header>
    )
}
