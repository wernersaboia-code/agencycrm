// lib/auth.ts

import { createClient } from '@/lib/supabase/server'
import { prisma } from '@/lib/prisma'
import type { UserRole, UserStatus } from '@prisma/client'
import { localeFromUserLanguage } from '@/lib/i18n/user-locale'
import { notificarOrbit } from '@/lib/orbit/events'
import { origemDoMetadata } from '@/lib/auth/origem-cadastro'

/**
 * O usuário local nasce no primeiro acesso, e "ler depois criar" tem uma
 * janela de corrida: o link de confirmação do e-mail abre a aplicação e
 * várias requisições chegam juntas. A primeira insere; as demais batem no
 * índice único e recebem P2002.
 *
 * Isso derrubava a página com "Erro crítico" no PRIMEIRO acesso de cada
 * cliente novo — quem recarregava passava, porque aí a linha já existia.
 * Tratar o P2002 como "outro alguém acabou de criar" e reler é o conserto.
 */
function isUniqueViolation(error: unknown): boolean {
    return (
        typeof error === "object" &&
        error !== null &&
        (error as { code?: string }).code === "P2002"
    )
}

/**
 * Cadastro vira lead no Orbit. Só quem criou a linha avisa: quem perdeu a
 * corrida do P2002 cai no catch e não gera um segundo evento. Nunca lança.
 */
async function notificarCadastro(
    user: { id: string; email: string; name: string | null },
    metadata: Record<string, unknown> | undefined
): Promise<void> {
    const locale = metadata?.locale
    const { origem, utm } = origemDoMetadata(metadata)
    await notificarOrbit("signup", {
        userId: user.id,
        email: user.email,
        name: user.name,
        locale: typeof locale === "string" ? locale.slice(0, 10) : null,
        // Como a pessoa chegou: resposta do cadastro e utm da URL. O Orbit
        // anota no lead; versao antiga do Orbit ignora os campos.
        origin: origem,
        utm,
    })
}

// ============================================================
// TIPOS
// ============================================================

export interface AuthenticatedUser {
    id: string
    email: string
    name: string | null
}

export interface AuthenticatedDbUser extends AuthenticatedUser {
    role: UserRole
    status: UserStatus
    language: string | null
}

// ============================================================
// FUNÇÕES DE AUTENTICAÇÃO
// ============================================================

/**
 * Obtém o usuário autenticado a partir da sessão do Supabase.
 * Cria o usuário no banco de dados se não existir (primeiro login).
 *
 * @returns O usuário autenticado ou null se não estiver logado
 */
export async function getAuthenticatedUser(): Promise<AuthenticatedUser | null> {
    try {
        const supabase = await createClient()

        const { data: { user: supabaseUser }, error } = await supabase.auth.getUser()

        if (error || !supabaseUser || !supabaseUser.email) {
            return null
        }

        // Busca o usuário no banco
        let user = await prisma.user.findUnique({
            where: { id: supabaseUser.id },
            select: {
                id: true,
                email: true,
                name: true,
                status: true,
            }
        })

        // Se não existe, cria (primeiro login)
        if (!user) {
            const select = { id: true, email: true, name: true, status: true }
            const data = {
                id: supabaseUser.id,
                email: supabaseUser.email,
                name: supabaseUser.user_metadata?.name ??
                    supabaseUser.user_metadata?.full_name ??
                    supabaseUser.email.split('@')[0],
            }

            try {
                user = await prisma.user.create({ data, select })
                await notificarCadastro(user, supabaseUser.user_metadata)
            } catch (error) {
                if (!isUniqueViolation(error)) throw error
                user = await prisma.user.findUnique({ where: { id: supabaseUser.id }, select })
            }
        }

        if (!user) {
            return null
        }

        if (user.status !== 'ACTIVE') {
            return null
        }

        return user
    } catch (error) {
        console.error('[Auth] Erro ao obter usuário autenticado:', error)
        return null
    }
}

export async function getAuthenticatedDbUser(): Promise<AuthenticatedDbUser | null> {
    const supabase = await createClient()

    const { data: { user: supabaseUser }, error } = await supabase.auth.getUser()

    if (error || !supabaseUser || !supabaseUser.email) {
        return null
    }

    const select = {
        id: true,
        email: true,
        name: true,
        role: true,
        status: true,
        language: true,
    }

    let user = await prisma.user.findUnique({ where: { id: supabaseUser.id }, select })

    if (!user) {
        const data = {
            id: supabaseUser.id,
            email: supabaseUser.email,
            name: supabaseUser.user_metadata?.name ??
                supabaseUser.user_metadata?.full_name ??
                supabaseUser.email.split('@')[0],
            // O idioma escolhido no cadastro viaja no metadata do Supabase e
            // e copiado aqui, no primeiro acesso confirmado. Criar a linha
            // antes disso seria criar usuario para e-mail nao confirmado.
            language: localeFromUserLanguage(supabaseUser.user_metadata?.locale),
        }

        try {
            user = await prisma.user.create({ data, select })
            await notificarCadastro(user, supabaseUser.user_metadata)
        } catch (error) {
            // Era esta a linha sem proteção: o P2002 subia até derrubar o
            // render com "Erro crítico" no primeiro acesso do cliente novo.
            if (!isUniqueViolation(error)) throw error
            user = await prisma.user.findUnique({ where: { id: supabaseUser.id }, select })
        }
    }

    return user
}

export async function getAuthenticatedActiveDbUser(): Promise<AuthenticatedDbUser | null> {
    const user = await getAuthenticatedDbUser()

    if (!user || user.status !== 'ACTIVE') {
        return null
    }

    return user
}

/**
 * Verifica se existe um usuário autenticado (mais leve, sem buscar no banco)
 *
 * @returns true se autenticado, false caso contrário
 */
export async function isAuthenticated(): Promise<boolean> {
    return (await getAuthenticatedUser()) !== null
}

/**
 * Obtém apenas o ID do usuário autenticado (mais leve)
 *
 * @returns O ID do usuário ou null
 */
export async function getAuthenticatedUserId(): Promise<string | null> {
    try {
        const user = await getAuthenticatedUser()
        return user?.id ?? null
    } catch {
        return null
    }
}

/**
 * Obtém o usuário autenticado ou lança erro (para uso em Server Actions)
 *
 * @throws Error se não estiver autenticado
 * @returns O usuário autenticado
 */
export async function requireAuth(): Promise<AuthenticatedUser> {
    const user = await getAuthenticatedUser()

    if (!user) {
        throw new Error('Não autenticado')
    }

    return user
}

export function isAuthenticationError(error: unknown): boolean {
    return error instanceof Error && error.message.toLowerCase().includes('autentic')
}

export async function requireAdmin(): Promise<AuthenticatedDbUser> {
    const user = await getAuthenticatedActiveDbUser()

    if (!user) {
        throw new Error('Nao autenticado')
    }

    if (user.role !== 'ADMIN') {
        throw new Error('Acesso negado')
    }

    return user
}

