// Copia do Supabase o banco e todos os arquivos, no formato do importar.mjs.
//
//   node deploy/vps/dados/exportar.mjs --env <env com as variáveis do Supabase> --destino <pasta nova>
//
// Só lê do Supabase. A pasta leva dados de clientes: fica fora do repositório.
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { parseArgs, parseEnv } from "node:util"
import { createClient } from "@supabase/supabase-js"

const { values: op } = parseArgs({ options: { env: { type: "string" }, destino: { type: "string" } } })
if (!op.env || !op.destino) {
    console.error("uso: --env <arquivo> --destino <pasta nova>")
    process.exit(1)
}
const env = parseEnv(readFileSync(op.env, "utf8"))
const destino = path.resolve(op.destino)
mkdirSync(path.dirname(destino), { recursive: true })
mkdirSync(destino) // falha se já existir: não mistura dois backups

const u = new URL(env.DIRECT_URL)
const pg = {
    PGHOST: u.hostname,
    PGPORT: u.port || "5432",
    PGUSER: decodeURIComponent(u.username),
    PGPASSWORD: decodeURIComponent(u.password),
    PGDATABASE: u.pathname.slice(1),
    PGSSLMODE: u.searchParams.get("sslmode") ?? "require",
}
const r = spawnSync(
    "docker",
    [
        "run", "--rm", ...Object.keys(pg).flatMap((nome) => ["-e", nome]), "-v", `${destino}:/b`,
        "postgres:17.12-alpine", "pg_dump", "-Fc", "-n", "public", "-n", "auth", "-n", "storage", "-f", "/b/banco.dump",
    ],
    { env: { ...process.env, ...pg }, encoding: "utf8" }
)
if (r.status !== 0) {
    console.error(`pg_dump falhou (${r.status}): ${(r.stderr ?? "").slice(0, 1500)}`)
    process.exit(1)
}
console.log("banco copiado")

const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
})
const manifesto = []
async function copiar(bucket, pasta) {
    for (let offset = 0; ; offset += 100) {
        const { data, error } = await supabase.storage
            .from(bucket)
            .list(pasta, { limit: 100, offset, sortBy: { column: "name", order: "asc" } })
        if (error) throw error
        for (const item of data) {
            const caminho = pasta ? `${pasta}/${item.name}` : item.name
            if (!item.id) {
                await copiar(bucket, caminho)
                continue
            }
            const { data: blob, error: falha } = await supabase.storage.from(bucket).download(caminho)
            if (falha) throw new Error(`${bucket}/${caminho}: ${falha.message}`)
            const bytes = Buffer.from(await blob.arrayBuffer())
            if (bytes.length !== item.metadata.size) throw new Error(`${bucket}/${caminho}: tamanho diferente`)
            const arquivo = path.join(destino, "arquivos", bucket, caminho)
            mkdirSync(path.dirname(arquivo), { recursive: true })
            writeFileSync(arquivo, bytes)
            manifesto.push({ bucket, caminho, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") })
        }
        if (data.length < 100) break
    }
}
const { data: buckets, error } = await supabase.storage.listBuckets()
if (error) throw error
for (const b of buckets) await copiar(b.id, "")
writeFileSync(path.join(destino, "buckets.json"), JSON.stringify(buckets, null, 1))
// Por último: sem manifesto o importar.mjs não aceita a pasta.
writeFileSync(path.join(destino, "manifesto.json"), JSON.stringify(manifesto, null, 1))
console.log(`${manifesto.length} arquivos copiados`)
