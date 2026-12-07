// Confere se login e arquivos respondem e se estão fechados onde devem estar.
//
//   node deploy/vps/dados/verificar.mjs --env <.env das peças> --url <base> [--cadastro]
//
// --cadastro cria uma conta de teste pela API pública e a apaga no fim. Dispara
// um e-mail de confirmação: usar só com SMTP de teste (Mailpit).
import { readFileSync } from "node:fs"
import { parseArgs, parseEnv } from "node:util"

const { values: op } = parseArgs({
    options: { env: { type: "string" }, url: { type: "string" }, cadastro: { type: "boolean" } },
})
if (!op.env || !op.url) throw new Error("uso: --env <arquivo> --url <base> [--cadastro]")
const env = parseEnv(readFileSync(op.env, "utf8"))
const base = op.url.replace(/\/$/, "")

const chamar = (caminho, { chave = env.ANON_KEY, corpo, ...resto } = {}) =>
    fetch(base + caminho, {
        redirect: "manual",
        ...resto,
        headers: {
            ...(chave ? { apikey: chave, authorization: `Bearer ${chave}` } : {}),
            ...(corpo ? { "content-type": "application/json" } : {}),
        },
        body: corpo ? JSON.stringify(corpo) : undefined,
    })

let falhas = 0
const conferir = (nome, ok, detalhe = "") => {
    if (!ok) falhas++
    console.log(`${ok ? "ok    " : "FALHOU"} ${nome}${ok ? "" : ` ${detalhe}`}`)
}
const status = async (nome, esperado, caminho, opcoes) => {
    const r = await chamar(caminho, opcoes).catch((e) => ({ status: e.cause?.code ?? e.message }))
    conferir(nome, [esperado].flat().includes(r.status), `(veio ${r.status})`)
}

await status("login responde", 200, "/auth/v1/health")
await status("arquivos respondem", 200, "/storage/v1/status")
await status("admin do login recusa a chave pública", [401, 403], "/auth/v1/admin/users")
await status("admin do login aceita a service role", 200, "/auth/v1/admin/users", { chave: env.SERVICE_ROLE_KEY })
await status("arquivos aceitam a service role", 200, "/storage/v1/bucket", { chave: env.SERVICE_ROLE_KEY })
await status("API S3 fechada", 404, "/storage/v1/s3/")
await status("upload retomável fechado", 404, "/storage/v1/upload/resumable", { method: "POST" })

if (op.cadastro && !falhas) {
    const email = `teste-${Date.now()}@example.com`
    const fraca = await chamar("/auth/v1/signup", { method: "POST", corpo: { email, password: "somenteletras" } })
    conferir("senha sem número é recusada", fraca.status === 422, `(veio ${fraca.status})`)

    const password = `Teste${Date.now()}`
    const r = await chamar("/auth/v1/signup", { method: "POST", corpo: { email, password } })
    const conta = await r.json()
    conferir(
        "cadastro direto não nasce confirmado",
        r.status === 200 && conta.id && !conta.email_confirmed_at && !conta.access_token,
        `(veio ${r.status} ${conta.error_code ?? ""})`
    )
    const entrar = await chamar("/auth/v1/token?grant_type=password", { method: "POST", corpo: { email, password } })
    const motivo = (await entrar.json()).error_code
    conferir("login sem confirmar é recusado", entrar.status === 400 && motivo === "email_not_confirmed", `(veio ${entrar.status} ${motivo})`)

    if (conta.id) {
        await status("conta de teste apagada", 200, `/auth/v1/admin/users/${conta.id}`, { method: "DELETE", chave: env.SERVICE_ROLE_KEY })
    }
}

process.exit(falhas ? 1 : 0)
