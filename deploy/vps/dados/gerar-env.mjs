// Gera os segredos do banco, do login e dos arquivos.
//
//   node gerar-env.mjs <destino> --site-url <url> --smtp-de <env com SMTP_*>
//
// Não imprime nenhum valor e recusa sobrescrever: gerar de novo derrubaria
// todas as sessões e trancaria o banco já criado.
import { createHmac, randomBytes } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { parseArgs, parseEnv } from "node:util"

const { values: op, positionals } = parseArgs({
    allowPositionals: true,
    options: { "site-url": { type: "string" }, "smtp-de": { type: "string" } },
})
const destino = positionals[0]
if (!destino || !op["site-url"] || !op["smtp-de"]) {
    console.error("uso: gerar-env.mjs <destino> --site-url <url> --smtp-de <arquivo>")
    process.exit(1)
}

const segredo = () => randomBytes(32).toString("hex")
const jwtSecret = segredo()
const b64 = (objeto) => Buffer.from(JSON.stringify(objeto)).toString("base64url")
const chave = (role) => {
    const agora = Math.floor(Date.now() / 1000)
    const corpo = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({
        role,
        iss: "supabase",
        iat: agora,
        exp: agora + 10 * 365 * 24 * 3600,
    })}`
    return `${corpo}.${createHmac("sha256", jwtSecret).update(corpo).digest("base64url")}`
}

const origem = parseEnv(readFileSync(op["smtp-de"], "utf8"))
const smtp = ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "SMTP_FROM_EMAIL", "SMTP_FROM_NAME"]

const valores = {
    SITE_URL: op["site-url"].replace(/\/$/, ""),
    POSTGRES_PASSWORD: segredo(),
    APP_DB_PASSWORD: segredo(),
    AUTH_DB_PASSWORD: segredo(),
    STORAGE_DB_PASSWORD: segredo(),
    JWT_SECRET: jwtSecret,
    ANON_KEY: chave("anon"),
    SERVICE_ROLE_KEY: chave("service_role"),
    ...Object.fromEntries(smtp.map((nome) => [nome, origem[nome] ?? ""])),
}
for (const nome of ["SMTP_HOST", "SMTP_PORT", "SMTP_FROM_EMAIL"]) {
    if (!valores[nome]) throw new Error(`${nome} ausente em ${op["smtp-de"]}`)
}

// Aspas simples: o Docker Compose não interpreta `$` nem `#` dentro delas.
const linhas = Object.entries(valores).map(([nome, valor]) => {
    if (/['\n]/.test(valor)) throw new Error(`${nome} tem aspas simples ou quebra de linha`)
    return `${nome}='${valor}'`
})
try {
    writeFileSync(destino, linhas.join("\n") + "\n", { flag: "wx", mode: 0o600 })
} catch (e) {
    console.error(e.code === "EEXIST" ? `${destino} já existe; não sobrescrevo` : e.message)
    process.exit(1)
}
console.log(`gravado: ${destino}`)
