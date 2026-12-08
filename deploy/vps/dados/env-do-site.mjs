// Monta as variáveis do site para depois da troca, a partir das que estão no ar.
//
//   node deploy/vps/dados/env-do-site.mjs <env atual> <.env das peças> <destino novo>
//
// Só mudam banco, login e arquivos. Não imprime valores e recusa sobrescrever.
import { readFileSync, writeFileSync } from "node:fs"
import { parseEnv } from "node:util"

const [atual, pecas, destino] = process.argv.slice(2)
if (!destino) {
    console.error("uso: env-do-site.mjs <env atual> <.env das peças> <destino novo>")
    process.exit(1)
}
const p = parseEnv(readFileSync(pecas, "utf8"))
const banco = (servidor) => `postgres://easyprospect:${p.APP_DB_PASSWORD}@${servidor}/easyprospect`
const novas = {
    DATABASE_URL: banco("easyprospect-dados-db-1:5432"),
    DIRECT_URL: banco("easyprospect-dados-db-1:5432"),
    // Só o build usa, pelo túnel; o deploy-vps.sh não a envia à VPS.
    BUILD_DATABASE_URL: banco("127.0.0.1:55432"),
    NEXT_PUBLIC_SUPABASE_URL: p.SITE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: p.ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: p.SERVICE_ROLE_KEY,
}
for (const [nome, valor] of Object.entries(novas)) {
    if (!valor || valor.includes("undefined")) throw new Error(`${nome} ficaria vazia: confira ${pecas}`)
}
const linhas = readFileSync(atual, "utf8").split(/\r?\n/)
const mantidas = linhas.filter((linha) => !(linha.split("=")[0] in novas))
while (mantidas.at(-1) === "") mantidas.pop()
// Sem aspas: o `--env-file` do Docker não as tira.
writeFileSync(destino, [...mantidas, ...Object.entries(novas).map(([n, v]) => `${n}=${v}`), ""].join("\n"), { flag: "wx", mode: 0o600 })
console.log(`ok: ${Object.keys(novas).length} variáveis novas em ${destino}`)
