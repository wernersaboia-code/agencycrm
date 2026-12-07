// Confere se login e arquivos respondem e se estão fechados onde devem estar.
//
//   node deploy/vps/dados/verificar.mjs --env <.env das peças> --url <base>
//
// Cria uma conta de teste e a apaga no fim. Não manda e-mail.
import { readFileSync } from "node:fs"
import { parseArgs, parseEnv } from "node:util"

const { values: op } = parseArgs({
    options: { env: { type: "string" }, url: { type: "string" } },
})
if (!op.env || !op.url) throw new Error("uso: --env <arquivo> --url <base>")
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

// O site cadastra pelo servidor (generateLink). Aberto ao público, isto deixaria
// qualquer um gastar a cota de e-mail que também manda os comprovantes.
for (const rota of ["signup", "otp", "magiclink", "resend", "invite"]) {
    await status(`${rota} direto na API fechado`, 404, `/auth/v1/${rota}`, { method: "POST", corpo: {} })
}
const publico = await chamar("/storage/v1/object/public/blog/nao-existe.png").catch(() => null)
conferir(
    "arquivo público não vira página do site",
    publico?.headers.get("x-content-type-options") === "nosniff" &&
        publico?.headers.get("content-security-policy")?.includes("sandbox")
)

// Conta de teste pelo mesmo caminho do site; não dispara e-mail.
if (!falhas) {
    const email = `teste-${Date.now()}@example.com`
    const criar = (password) =>
        chamar("/auth/v1/admin/generate_link", {
            method: "POST",
            chave: env.SERVICE_ROLE_KEY,
            corpo: { type: "signup", email, password },
        })
    const fraca = await criar("somenteletras")
    conferir("senha sem número é recusada", fraca.status === 422, `(veio ${fraca.status})`)

    const password = `Teste${Date.now()}`
    const r = await criar(password)
    const conta = await r.json()
    conferir("conta nova não nasce confirmada", r.status === 200 && conta.id && !conta.email_confirmed_at, `(veio ${r.status})`)
    // Vale 24 h: com os 6 dígitos padrão daria para adivinhar por tentativa.
    conferir("código do e-mail tem 10 dígitos", conta.email_otp?.length === 10, `(veio ${conta.email_otp?.length})`)
    const entrar = await chamar("/auth/v1/token?grant_type=password", { method: "POST", corpo: { email, password } })
    const motivo = (await entrar.json()).error_code
    conferir("login sem confirmar é recusado", entrar.status === 400 && motivo === "email_not_confirmed", `(veio ${entrar.status} ${motivo})`)
    if (conta.id) {
        await status("conta de teste apagada", 200, `/auth/v1/admin/users/${conta.id}`, { method: "DELETE", chave: env.SERVICE_ROLE_KEY })
    }
}

process.exit(falhas ? 1 : 0)
