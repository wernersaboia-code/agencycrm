# Imagem de produção da Easy Prospect para a VPS (production-01).
#
# Por que existe: a Vercel pausou duas contas Hobby por cota (Fluid Active
# CPU / ISR writes) e o plano gratuito não permite uso comercial. Desde
# 30.11.2026 o site roda em contêiner na VPS, atrás do Caddy central.
#
# O build NÃO roda na VPS: ele pré-renderiza ~1.600 fichas e precisa de alguns
# GB de RAM, que a VPS divide com o storyverse. A imagem é gerada fora dela
# (scripts/deploy-vps.sh) e só carregada lá.
#
# As variáveis de produção entram no build como segredo do BuildKit, montado
# como `.env.production` só durante o `next build`: o Next lê o arquivo
# sozinho (NEXT_PUBLIC_* são embutidas no JS; DATABASE_URL serve ao
# generateStaticParams). Nada disso fica gravado em camada da imagem.

FROM node:24-bookworm-slim AS deps
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund

FROM deps AS build
WORKDIR /app
COPY . .
# Webpack, e não Turbopack, neste build: o Turbopack (Rust) não respeita o
# teto do NODE_OPTIONS e derrubava o Docker local (4 GB) na compilação quando
# a máquina tinha pouca memória livre. O webpack roda no Node e fica no teto.
ENV NEXT_TELEMETRY_DISABLED=1 \
    NEXT_OUTPUT_STANDALONE=1 \
    NODE_OPTIONS=--max-old-space-size=3072
RUN --mount=type=secret,id=env,target=/app/.env.production \
    npx prisma generate && npx next build --webpack

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates curl && rm -rf /var/lib/apt/lists/* \
    && groupadd --system --gid 1001 app && useradd --system --uid 1001 --gid app app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
COPY --from=build --chown=app:app /app/public ./public
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
    CMD curl -fsS http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "server.js"]
