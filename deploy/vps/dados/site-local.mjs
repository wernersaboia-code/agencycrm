// Sobe o site em desenvolvimento usando as peças locais (docker-compose.local.yml).
//
//   node deploy/vps/dados/site-local.mjs <.env das peças>     → http://localhost:8400
//
// Nada sai para fora: toda variável dos .env do projeto é esvaziada (pagamentos,
// Orbit, Sentry, IA, e-mail) e só voltam as listadas aqui. E-mails caem no
// Mailpit, em http://localhost:8425.
import { spawn } from "node:child_process"
import { randomBytes } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import { parseEnv } from "node:util"

const dados = parseEnv(readFileSync(process.argv[2], "utf8"))
const env = { ...process.env }
for (const arquivo of [".env", ".env.local", ".env.development", ".env.development.local"]) {
    if (!existsSync(arquivo)) continue
    // Variável definida no processo, mesmo vazia, vence a do arquivo.
    for (const nome of Object.keys(parseEnv(readFileSync(arquivo, "utf8")))) env[nome] = ""
}
const banco = `postgres://easyprospect:${dados.APP_DB_PASSWORD}@127.0.0.1:55432/easyprospect`
Object.assign(env, {
    DATABASE_URL: banco,
    DIRECT_URL: banco,
    NEXT_PUBLIC_APP_URL: dados.SITE_URL,
    NEXT_PUBLIC_SUPABASE_URL: dados.SITE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: dados.ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: dados.SERVICE_ROLE_KEY,
    SECRETS_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
    SMTP_HOST: "127.0.0.1",
    SMTP_PORT: "8426",
    SMTP_USER: "teste",
    SMTP_PASS: "teste",
    SMTP_SECURE: "false",
    SMTP_FROM_EMAIL: "teste@example.com",
    FAQ_CONTACT_EMAIL: "teste@example.com",
})

spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "--turbopack", "-p", "3000"], {
    env,
    stdio: "inherit",
}).on("exit", (codigo) => process.exit(codigo ?? 1))
