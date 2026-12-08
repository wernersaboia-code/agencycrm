# Saída do Supabase: plano de execução

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** banco, login e arquivos da Easy Prospect rodando na VPS antes de 14.12.2026.

**Architecture:** Postgres 17, GoTrue e storage-api num compose próprio. O Caddy entrega `/auth/v1/*` e `/storage/v1/*` no domínio do site, que continua usando `@supabase/*`. GoTrue e storage-api criam os próprios schemas; importamos só `public`, as contas e os arquivos.

**Tech Stack:** Docker Compose, Postgres 17 (alpine), GoTrue, storage-api, Caddy, GitHub Actions, Node 24.

**Spec:** `docs/superpowers/specs/2026-12-07-saida-do-supabase-design.md`

## Global Constraints

- Instalar na VPS só com **≥ 700 MB** de memória disponível.
- Nenhum segredo no git nem em saída de comando. Postgres nunca exposto à internet.
- Imagens com tag fixa, a versão estável mais recente de GoTrue e storage-api em 08.12.
- Limites: `db` 256 MB, `auth` 96 MB, `storage` 256 MB.
- Caddy: `caddy reload`, nunca reiniciar o contêiner (derruba o Storyverse).
- Até a troca, nada escreve no Supabase de produção. Dado de cliente fica fora do repositório.
- Push no `main` publica: até 12.12, só commits com `[skip ci]` na ponta.

## Review Focus

1. Conta existente entra com a senha de sempre, e o `id` continua ligado às compras dela (Task 2).
2. PDF de estudo privado não abre sem link assinado (Task 2).
3. Cadastro chamado direto em `/auth/v1/signup` não gera conta já confirmada (Task 1).
4. Aviso de pagamento que chega durante a troca recebe 503 e é reenviado, não se perde (Task 6).
5. Queda do contêiner do banco: volta sozinho, com os dados (Task 1).

---

### Task 1: Peças no computador

**Files:** Create `deploy/vps/dados/docker-compose.yml`, `deploy/vps/dados/init.sql`, `deploy/vps/dados/gerar-env.mjs`, `deploy/vps/dados/Caddyfile.trecho`, `deploy/vps/dados/Caddyfile.local`

**Interfaces:** Produces serviços `db`, `auth` (9999) e `storage` (5000) na rede `easyprospect_dados`; `db` publicado só em `127.0.0.1:55432`; `gerar-env.mjs <destino>` grava `POSTGRES_PASSWORD`, `JWT_SECRET`, `ANON_KEY`, `SERVICE_ROLE_KEY` e as senhas dos papéis, e recusa sobrescrever.

- [ ] `init.sql`: papéis `anon`, `authenticated`, `service_role` (bypassrls), `authenticator`, `supabase_auth_admin` (search_path `auth`), `supabase_storage_admin`; schemas `auth`, `storage`, `extensions`.
- [ ] GoTrue: Site URL `https://www.easyprospect.com.br`, senha mínima 8 com letras e dígitos, `MAILER_OTP_EXP=86400`, autoconfirm desligado, redirect permitido para `/auth/callback` e `/reset-password`, SMTP das variáveis `SMTP_*`, limite por IP lido de `X-Real-IP`, que o Caddy sobrescreve.
- [ ] storage-api: backend `file` em volume próprio, limite de 50 MB, sem transformação de imagem.
- [ ] Subir tudo atrás do Caddy local. Esperado: `/auth/v1/health` e `/storage/v1/status` respondem 200.
- [ ] `POST /auth/v1/signup` direto: conta sem `email_confirmed_at`, e o login dela é recusado.
- [ ] `docker kill` no `db`, subir de novo: a conta do passo anterior continua lá.
- [ ] Medir memória com `docker stats`; registrar no spec. Commit.

### Task 2: Importação

**Files:** Create `deploy/vps/dados/importar.mjs`

**Interfaces:** Produces `node importar.mjs --backup <pasta> --env <arquivo> --url <base>`; recebe `banco.dump`, `buckets.json`, `manifesto.json` e `arquivos/`; sai com código 1 em qualquer divergência e recusa banco que já tenha linhas em `lead_lists`.

- [ ] Restaurar o schema `public` (sem dono nem privilégios), incluindo `_prisma_migrations`.
- [ ] Copiar `auth.users` e `auth.identities` pelas colunas comuns às duas versões, preservando `id` e `encrypted_password`. Colunas geradas ficam de fora; sessões não vão.
- [ ] Recriar os buckets com a mesma visibilidade e enviar os arquivos pela API.
- [ ] Conferir: linhas de cada tabela `public`, 4 contas, e SHA-256 de cada arquivo baixado de volta.
- [ ] Rodar com o backup de 07.12. Esperado: 217 estudos, 651 preços, 5.647 leads, 5 compras, 316 arquivos.
- [ ] Todo `purchases.userId` preenchido existe em `auth.users` na mesma medida que na origem.
- [ ] Baixar um PDF de `list-studies` sem assinatura: recusado. Com link assinado: 200. Commit.

### Task 3: Site apontando para as peças novas

**Files:** Modify `next.config.ts` (`images.remotePatterns`: host de `NEXT_PUBLIC_SUPABASE_URL`); Test `npm test`, `npx tsc --noEmit`

- [ ] Rodar o site local com as variáveis novas, pagamentos em modo de teste, `ORBIT_*` vazias e e-mail no Mailpit local, para nada sair para cliente.
- [ ] Testar com contas de teste: entrar, sair, cadastrar e confirmar, recuperação de senha, catálogo com filtro, download de compra, amostra grátis, e no admin enviar, trocar e voltar um PDF.
- [x] O Werner entra com a conta dele, digitando a própria senha. Esperado: admin abre. (Feito em 07.12: painel com estudos e vendas.)
- [ ] Comparar a recuperação de senha com o que já acontece hoje; defeito antigo é anotado, não corrigido aqui. Commit.

### Task 4: Build lendo o banco da VPS

**Files:** Modify `.github/workflows/deploy-vps.yml`, `scripts/deploy-vps.sh`, `deploy/vps/docker-compose.yml`

**Interfaces:** Consumes `127.0.0.1:55432` e a rede `easyprospect_dados`. Produces `BUILD_DATABASE_URL`: quando presente no env, o script abre o túnel SSH, usa esse endereço só no build (`--network host`) e o remove do arquivo enviado à VPS.

- [ ] Sem `BUILD_DATABASE_URL`, o deploy fica idêntico ao atual.
- [ ] Testar o build local por um túnel equivalente, conferindo que a imagem não contém o endereço. Commit.

### Task 5: Instalação na VPS (11.12)

**Files:** prontos e testados no computador em 08.12: `backup.sh`, `restaurar.sh`, `caddy.sh`, `Caddyfile.manutencao`, `volta.sh`, `env-do-site.mjs`. Comandos na ordem: `deploy/vps/dados/ROTEIRO.md`.

- [x] Antes do dia 11, com o ok do Werner (dado em 07.12): push no `main`. Sem isso a opção `ensaio` não aparece no GitHub.
- [ ] **Barreira:** `free -m` com ≥ 700 MB em `available` e ≥ 5 GB de disco. Senão, parar e rever com o Werner. Medido em 07.12: 2.056 MB disponíveis e 18 GB livres (passa); repetir no dia, porque 822 MB já estão em swap.
- [ ] Instalar em `/home/deploy/easyprospect-dados`, segredos gerados no computador (a importação roda daqui) e enviados por scp, chmod 600. Guardar cópia do Caddyfile, incluir o trecho, validar e recarregar.
- [ ] De fora: `verificar.mjs` sem falha e porta 55432 fechada. Storyverse, Foodie e Umami respondendo.
- [ ] De dentro do contêiner `easyprospect-web-1`: `https://www.easyprospect.com.br/auth/v1/health` responde 200 (o servidor do site chama o próprio domínio). O usuário `deploy` pode abrir túnel para 55432.
- [ ] Ensaio completo da importação com o backup de 07.12 (no computador levou 40 s); anotar o tempo e olhar a memória do `storage` (limite de 256 MB, 187 em uso leve). O túnel usa outra porta local (`--porta 55433`): a 55432 é do banco de teste do computador. Se falhar no meio: `docker compose down -v`, `up -d --wait` e importar de novo.
- [ ] Com os dados do ensaio no ar: Werner cria o segredo `ENV_PRODUCTION_NOVO` e roda o workflow "Deploy VPS" com `ensaio` marcado. Monta a imagem pelo túnel e não publica. Só depois zerar os dados (`docker compose down -v`).
- [ ] `backup.sh`: `pg_dump` a cada 6 h (14 dias guardados), arquivos 1x por dia, cópia no R2 existente. Restaurar um deles num banco descartável.

### Task 6: A troca (12.12, sábado, com o Werner presente)

**Files:** Create `deploy/vps/dados/Caddyfile.manutencao`

- [ ] **Barreira:** Tasks 1 a 5 concluídas e "pode trocar" do Werner no dia.
- [ ] Guardar a volta, com nomes que um segundo deploy não apaga: na VPS, cópias `.env.production.supabase` e `docker-compose.supabase.yml`, e a imagem atual com a tag `easyprospect-volta:supabase` (o deploy só limpa `easyprospect-web`). Ensaiar no dia 11 o comando de volta e anotá-lo aqui.
- [ ] Manutenção no Caddy, ensaiada no dia 11: `/auth/v1/*` e `/storage/v1/*` ficam livres (a importação, o build e o teste usam), e quem tiver o cookie secreto da manutenção passa por tudo. Para os demais, `GET` de páginas públicas continua; qualquer outro método, `/api/*` (menos `/api/health`), `/super-admin*`, `/my-purchases*` e telas de login recebem 503 com `Retry-After`. Pausar os crons. Conferir que um POST no webhook da Stripe devolve 503.
- [ ] Backup novo do Supabase (`exportar.mjs`), importação e conferência.
- [ ] Werner atualiza `.env.production.vps` e o segredo `ENV_PRODUCTION`; push no `main` com a ponta **sem** `[skip ci]`, senão nada publica.
- [ ] Antes de reabrir: entrar, abrir o catálogo e baixar um PDF. Falhou e não se resolve em 30 min: voltar com imagem e variáveis anteriores.
- [ ] Tirar a manutenção, religar os crons e conferir no painel da Stripe e do Mercado Pago os avisos reenviados.

### Task 7: Depois (13.12)

**Files:** Modify `docs/infraestrutura.md`, `docs/variaveis-de-ambiente.md`, `docs/configuracao-manual-supabase.md`

- [ ] Conferir memória, erros no Sentry e o backup da noite, inclusive a cópia fora da VPS.
- [ ] Documentar: onde está cada coisa, como restaurar, como o ambiente local acessa o banco e como aplicar migration.
- [ ] Deixar anotado como trocar a senha de um cliente com a service role: não há mais painel, e o site não tem `/reset-password`.
- [ ] Não apagar o projeto do Supabase antes de janeiro.
