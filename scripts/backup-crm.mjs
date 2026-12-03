/**
 * Backup das tabelas do CRM interno antes da migração que as remove
 * (prisma/migrations/20261203160000_remove_crm_interno).
 *
 * Grava tudo num único JSON em docs/backup-crm-<data>.json, que o .gitignore
 * já mantém fora do Git (/docs/backup-*.json). Lê com SQL cru porque os
 * modelos saíram do schema.prisma: o client gerado não os conhece mais.
 *
 * Uso: node scripts/backup-crm.mjs
 * O DATABASE_URL vem do .env, que aponta para o banco de produção.
 */
import "dotenv/config"
import { writeFileSync } from "node:fs"
import { PrismaClient } from "@prisma/client"

const TABELAS = [
    "workspaces",
    "workspace_members",
    "leads",
    "tags",
    "tags_on_leads",
    "email_templates",
    "campaigns",
    "campaign_steps",
    "campaign_enrollments",
    "email_sends",
    "suppressions",
    "calls",
]

const prisma = new PrismaClient()

try {
    const existentes = new Set(
        (await prisma.$queryRawUnsafe(
            "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'"
        )).map((linha) => linha.table_name)
    )

    const backup = {
        geradoEm: new Date().toISOString(),
        usuariosActiveWorkspaceId: [],
        tabelas: {},
    }

    for (const tabela of TABELAS) {
        if (!existentes.has(tabela)) {
            console.log(`- ${tabela}: não existe (já removida?)`)
            continue
        }
        const linhas = await prisma.$queryRawUnsafe(`SELECT * FROM "${tabela}"`)
        backup.tabelas[tabela] = linhas
        console.log(`- ${tabela}: ${linhas.length} linha(s)`)
    }

    const colunaExiste = await prisma.$queryRawUnsafe(
        "SELECT 1 FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'activeWorkspaceId'"
    )
    if (colunaExiste.length > 0) {
        backup.usuariosActiveWorkspaceId = await prisma.$queryRawUnsafe(
            `SELECT id, "activeWorkspaceId" FROM "users" WHERE "activeWorkspaceId" IS NOT NULL`
        )
    }

    const data = new Date().toISOString().slice(0, 10)
    const arquivo = `docs/backup-crm-${data}.json`
    writeFileSync(
        arquivo,
        JSON.stringify(backup, (_, valor) => (typeof valor === "bigint" ? valor.toString() : valor), 2)
    )
    console.log(`\nBackup gravado em ${arquivo}`)
} finally {
    await prisma.$disconnect()
}
