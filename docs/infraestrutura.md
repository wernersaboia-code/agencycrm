# Infraestrutura: onde cada coisa roda

Atualizado em 2026-12-07. Este arquivo não contém segredos.

**Em uma frase:** a aplicação roda na VPS; banco, login e arquivos continuam no Supabase.

| Parte | Onde está |
|---|---|
| Site, admin e APIs (Next.js em contêiner) | VPS `production-01`, na Finlândia, desde 30.11.2026 |
| Proxy e TLS (Caddy central), crons | VPS |
| Estatísticas de audiência (Umami, com banco próprio) | VPS |
| Banco principal (usuários, pedidos, estudos, leads) | Supabase, São Paulo (`sa-east-1`) |
| Login e cadastro (Supabase Auth) | Supabase |
| PDFs dos estudos, amostra grátis, imagens do blog, logos | Supabase Storage |
| E-mail `contato@` | Zoho |
| DNS | Registro.br |

A Vercel não hospeda mais o site. O `vercel.json` ficou no repositório, mas não vale
para o deploy atual.

## O que isso implica

- **Se o Supabase cair ou for pausado**, login, compra e download param, mesmo com a
  VPS no ar.
- **Só existe um banco.** O `.env` local aponta para o mesmo Supabase da produção:
  teste local que grava, grava em produção.
- **Cada consulta leva uns 200 ms**, pela distância entre a Finlândia e São Paulo. O
  cache esconde isso no catálogo; admin e checkout sentem mais.

## Deploy

Push no `main` publica, pelo GitHub Actions do repositório espelho
(`.github/workflows/deploy-vps.yml`): tipos e testes primeiro, depois build e troca do
contêiner. Se a versão nova não ficar saudável, `deploy/vps/trocar.sh` volta para a
anterior.

**O deploy não aplica migrations.** Migration nova é aplicada à mão, antes do push:

1. `prisma db execute --file prisma/migrations/<nome>/migration.sql --schema prisma/schema.prisma`
2. `prisma migrate resolve --applied <nome>`

## Variáveis de produção

Ficam em `.env.production.vps` (fora do git). Mudou alguma: edite o arquivo **e**
recadastre o segredo `ENV_PRODUCTION` no espelho; vale a partir do deploy seguinte.
A lista do que cada uma faz está em [`variaveis-de-ambiente.md`](variaveis-de-ambiente.md).

## Decisão sobre o banco (07.12.2026)

Fica no Supabase por enquanto. Mover só o Postgres não eliminaria a dependência, porque
login e arquivos também estão lá, e backup e restauração passariam a ser nossos. Se a
lentidão incomodar, a primeira opção é levar o projeto do Supabase para uma região na
Europa, perto da VPS.
