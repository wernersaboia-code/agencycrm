// Carrega um backup do Supabase nas peças novas e confere o resultado.
//
//   node deploy/vps/dados/importar.mjs --backup <pasta> --env <.env das peças> --url <base> [--porta 55432]
//
// Roda no computador (Docker Desktop aberto), não na VPS: o banco é alcançado em
// 127.0.0.1:<porta>, direto ou por túnel SSH, e os arquivos vão por <base>.
// Não lê nem escreve no Supabase; só a pasta do backup.
//
// Importa o schema `public`, as contas (mesmo id, mesma senha) e os arquivos. As
// tabelas de login e de arquivos são as criadas pelos próprios serviços; sessões
// não vêm, e todo mundo entra de novo. Qualquer divergência sai com código 1.
import { spawn } from "node:child_process"
import { createHash } from "node:crypto"
import { createReadStream, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { parseArgs, parseEnv } from "node:util"
import pg from "pg"

const IMAGEM = "postgres:17.12-alpine"
const { values: op } = parseArgs({
    options: {
        backup: { type: "string" },
        env: { type: "string" },
        url: { type: "string" },
        porta: { type: "string", default: "55432" },
    },
})
if (!op.backup || !op.env || !op.url) {
    console.error("uso: --backup <pasta> --env <arquivo> --url <base> [--porta 55432]")
    process.exit(1)
}

const env = parseEnv(readFileSync(op.env, "utf8"))
const base = op.url.replace(/\/$/, "")
const dump = join(op.backup, "banco.dump")
const manifesto = JSON.parse(readFileSync(join(op.backup, "manifesto.json"), "utf8"))
const buckets = JSON.parse(readFileSync(join(op.backup, "buckets.json"), "utf8"))
const id = (nome) => pg.escapeIdentifier(nome)

/** Roda um programa do Postgres em contêiner. A senha vai só pelo ambiente. */
function noContainer(args, entrada) {
    return new Promise((resolve, reject) => {
        const p = spawn("docker", ["run", "--rm", "-i", "-e", "PGPASSWORD", IMAGEM, ...args], {
            env: { ...process.env, PGPASSWORD: env.POSTGRES_PASSWORD },
            stdio: ["pipe", "pipe", "pipe"],
        })
        const saida = []
        let erro = ""
        p.stdout.on("data", (d) => saida.push(d))
        p.stderr.on("data", (d) => (erro += d))
        p.on("error", reject)
        p.on("close", (codigo) =>
            codigo === 0
                ? resolve(Buffer.concat(saida).toString("utf8"))
                : reject(new Error(`${args[0]} saiu com ${codigo}: ${erro.slice(0, 2000)}`))
        )
        p.stdin.on("error", () => {}) // o motivo real vem no código de saída
        if (typeof entrada === "string") p.stdin.end(entrada)
        else createReadStream(dump).pipe(p.stdin)
    })
}
const destino = ["-h", "host.docker.internal", "-p", op.porta, "-U", "postgres", "-d", "easyprospect"]

/** Separa o texto do pg_restore em blocos COPY: tabela, colunas e linhas. */
function lerCopias(sql) {
    const copias = new Map()
    let atual = null
    for (const linha of sql.split("\n")) {
        if (atual) {
            if (linha === "\\.") atual = null
            else atual.linhas.push(linha)
            continue
        }
        const m = /^COPY (.+?) \((.*)\) FROM stdin;$/.exec(linha)
        if (m) {
            atual = { colunas: m[2].split(", ").map((c) => c.replace(/^"|"$/g, "")), linhas: [] }
            copias.set(m[1].replaceAll('"', ""), atual)
        }
    }
    return copias
}

const db = new pg.Client({
    host: "127.0.0.1",
    port: Number(op.porta),
    user: "postgres",
    database: "easyprospect",
    password: env.POSTGRES_PASSWORD,
})

const divergencias = []
const conferir = (nome, veio, esperado) => {
    const ok = veio === esperado
    if (!ok) divergencias.push(nome)
    console.log(`${ok ? "ok    " : "FALHOU"} ${nome}: ${veio}${ok ? "" : ` (esperado ${esperado})`}`)
}
const um = async (sql, params) => Object.values((await db.query(sql, params)).rows[0])[0]

const caminhoUrl = (bucket, caminho) => [bucket, ...caminho.split("/")].map(encodeURIComponent).join("/")
const autorizado = { apikey: env.SERVICE_ROLE_KEY, authorization: `Bearer ${env.SERVICE_ROLE_KEY}` }
async function arquivos(metodo, caminho, opcoes = {}) {
    const r = await fetch(`${base}/storage/v1${caminho}`, {
        method: metodo,
        ...opcoes,
        headers: { ...autorizado, ...opcoes.headers },
    })
    if (!r.ok) throw new Error(`${metodo} ${caminho}: ${r.status} ${(await r.text()).slice(0, 300)}`)
    return r
}

async function principal() {
    await db.connect()

    const ocupado =
        (await um("select to_regclass('public.lead_lists') is not null")) ||
        (await um("select exists (select 1 from auth.users)")) ||
        (await um("select exists (select 1 from storage.buckets)"))
    if (ocupado) throw new Error("o destino já tem dados; não importo por cima")

    console.log("== lendo o backup")
    const noPublic = lerCopias(await noContainer(["pg_restore", "-f", "-", "--data-only", "--schema=public"]))
    const noAuth = lerCopias(
        await noContainer(["pg_restore", "-f", "-", "--data-only", "--schema=auth", "-t", "users", "-t", "identities"])
    )
    const noStorage = lerCopias(
        await noContainer(["pg_restore", "-f", "-", "--data-only", "--schema=storage", "-t", "objects"])
    )
    if (!noPublic.get("public.lead_lists")?.linhas.length) throw new Error("backup sem estudos")

    console.log("== banco do site")
    await noContainer([
        "pg_restore", ...destino, "--schema=public", "--no-owner", "--no-privileges",
        "--role=easyprospect", "--single-transaction", "--exit-on-error",
    ])

    console.log("== contas")
    // Passa por uma tabela de texto: assim só entram as colunas que existem nas
    // duas versões do serviço de login, e nenhuma gerada.
    await db.query("drop schema if exists importacao cascade; create schema importacao")
    const preparar = [
        ["users", noAuth.get("auth.users")],
        ["identities", noAuth.get("auth.identities")],
        ["objects", noStorage.get("storage.objects")],
    ]
    for (const [tabela, copia] of preparar) {
        if (!copia) throw new Error(`backup sem a tabela ${tabela}`)
        const colunas = copia.colunas.map(id)
        await noContainer(
            ["psql", ...destino, "-q", "-v", "ON_ERROR_STOP=1"],
            `create table importacao.${tabela} (${colunas.map((c) => `${c} text`).join(", ")});\n` +
                `copy importacao.${tabela} (${colunas.join(", ")}) from stdin;\n` +
                copia.linhas.map((l) => l + "\n").join("") + "\\.\n"
        )
    }
    await db.query("begin")
    for (const tabela of ["users", "identities"]) {
        const { rows } = await db.query(
            `select a.attname nome, format_type(a.atttypid, a.atttypmod) tipo
             from pg_attribute a
             join pg_attribute o on o.attrelid = $2::regclass and o.attname = a.attname and o.attnum > 0
             where a.attrelid = $1::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''`,
            [`auth.${tabela}`, `importacao.${tabela}`]
        )
        await db.query(
            `insert into auth.${tabela} (${rows.map((c) => id(c.nome)).join(", ")})
             select ${rows.map((c) => `${id(c.nome)}::${c.tipo}`).join(", ")} from importacao.${tabela}`
        )
    }
    await db.query("commit")

    console.log("== arquivos")
    for (const b of buckets) {
        await arquivos("POST", "/bucket", {
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
                id: b.id,
                name: b.name,
                public: b.public,
                file_size_limit: b.file_size_limit,
                allowed_mime_types: b.allowed_mime_types,
            }),
        })
    }
    const { rows: objetos } = await db.query(
        "select bucket_id, name, metadata::json ->> 'mimetype' tipo, metadata::json ->> 'cacheControl' cache from importacao.objects"
    )
    const meta = new Map(objetos.map((o) => [`${o.bucket_id}/${o.name}`, o]))
    conferir("arquivos no backup e no banco de origem", manifesto.filter((a) => meta.has(`${a.bucket}/${a.caminho}`)).length, meta.size)
    let iguais = 0
    for (const a of manifesto) {
        const m = meta.get(`${a.bucket}/${a.caminho}`)
        const url = caminhoUrl(a.bucket, a.caminho)
        await arquivos("POST", `/object/${url}`, {
            headers: {
                "content-type": m?.tipo ?? "application/octet-stream",
                "cache-control": m?.cache ?? "max-age=3600",
            },
            body: readFileSync(join(op.backup, "arquivos", a.bucket, ...a.caminho.split("/"))),
        })
        const volta = Buffer.from(await (await arquivos("GET", `/object/authenticated/${url}`)).arrayBuffer())
        if (createHash("sha256").update(volta).digest("hex") === a.sha256) iguais++
        else console.log(`  diferente: ${a.bucket}/${a.caminho}`)
    }

    const aqui = dirname(fileURLToPath(import.meta.url))
    await db.query(readFileSync(join(aqui, "politicas.sql"), "utf8"))

    console.log("== conferência")
    conferir("arquivos idênticos", iguais, manifesto.length)
    for (const [tabela, copia] of noPublic) {
        const [schema, nome] = tabela.split(".")
        conferir(tabela, Number(await um(`select count(*) from ${id(schema)}.${id(nome)}`)), copia.linhas.length)
    }
    conferir("tabelas do site", Number(await um("select count(*) from pg_tables where schemaname = 'public'")), noPublic.size)
    conferir(
        "contas com o mesmo id e a mesma senha",
        Number(await um("select count(*) from auth.users u join importacao.users o on o.id = u.id::text and o.encrypted_password = u.encrypted_password and o.email = u.email")),
        noAuth.get("auth.users").linhas.length
    )
    conferir("identidades", Number(await um("select count(*) from auth.identities")), noAuth.get("auth.identities").linhas.length)
    const ligadas = (tabela) => um(`select count(*) from public.purchases p join ${tabela} u on u.id::text = p."userId"`)
    conferir("compras ligadas a uma conta", Number(await ligadas("auth.users")), Number(await ligadas("importacao.users")))

    const privado = manifesto.find((a) => a.bucket === "list-studies")
    const url = caminhoUrl(privado.bucket, privado.caminho)
    for (const tipo of ["", "public/", "authenticated/"]) {
        const r = await fetch(`${base}/storage/v1/object/${tipo}${url}`)
        conferir(`PDF privado sem link (/${tipo}) é recusado`, !r.ok, true)
    }
    const assinado = await (
        await arquivos("POST", `/object/sign/${url}`, {
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ expiresIn: 60 }),
        })
    ).json()
    conferir("PDF privado com link assinado", (await fetch(`${base}/storage/v1${assinado.signedURL}`)).status, 200)

    await db.query("drop schema importacao cascade")
    if (divergencias.length) throw new Error(`${divergencias.length} divergência(s): ${divergencias.join(", ")}`)
    console.log("importação conferida")
}

const inicio = Date.now()
try {
    await principal()
} catch (e) {
    console.error(`ERRO: ${e.message}`)
    process.exitCode = 1
} finally {
    await db.end().catch(() => {})
    console.log(`tempo: ${Math.round((Date.now() - inicio) / 1000)} s`)
}
