#!/usr/bin/env bash
# Monta a imagem da Easy Prospect NESTA máquina e sobe na VPS production-01.
#
# Uso (Git Bash, na raiz do repositório, com o Docker Desktop aberto):
#   scripts/deploy-vps.sh
#
# Precisa de:
#   - `.env.production.vps` na raiz (gitignored): as variáveis de produção,
#     as mesmas cadastradas na Vercel. Vai para o build como segredo e para a
#     VPS como /home/deploy/easyprospect/.env.production.
#   - acesso SSH ao host `storyverse` (~/.ssh/config).
#
# Por que o build é aqui e não na VPS: ver o cabeçalho do Dockerfile.
set -euo pipefail

HOST="${DEPLOY_HOST:-storyverse}"
DIR="/home/deploy/easyprospect"
ENV_FILE=".env.production.vps"
TAG="$(git rev-parse --short HEAD)"

[ -f "$ENV_FILE" ] || { echo "falta $ENV_FILE na raiz do repositório"; exit 1; }
if ! git diff --quiet HEAD -- . ':!deliverables' ':!scripts/padronizar-capas-estudos.py'; then
    echo "aviso: há mudanças não commitadas; a imagem leva a árvore atual, não só $TAG"
fi

# Identificador do deploy para o Next (deploymentId). Cada deploy troca o
# contêiner e apaga o JS do build anterior; uma aba aberta antes do deploy
# misturava os dois builds e quebrava (Sentry, 04.12.2026: "useCart deve ser
# usado dentro de CartProvider" com chunks que já davam 404). Com o
# identificador, o Next percebe a troca e recarrega a página inteira. Árvore
# suja ganha sufixo, para dois builds do mesmo commit não se passarem por um só.
DEPLOYMENT_ID="$TAG"
if ! git diff --quiet HEAD; then
    DEPLOYMENT_ID="$TAG-$(date +%s)"
fi

echo "== build easyprospect-web:$TAG (linux/amd64)"
# Teto de 40 min: em 30.11.2026 o motor do Docker caiu no meio do build e o
# comando ficou esperando por 1h30 sem dar erro.
# DOCKER_BUILD_ARGS: o GitHub Actions passa Turbopack e mais workers (ver o
# Dockerfile e .github/workflows/deploy-vps.yml). Vazio, valem os padrões locais.
# shellcheck disable=SC2086
DOCKER_BUILDKIT=1 timeout 40m docker build --platform linux/amd64 \
    --secret id=env,src="$ENV_FILE" --build-arg NEXT_DEPLOYMENT_ID="$DEPLOYMENT_ID" ${DOCKER_BUILD_ARGS:-} \
    -t "easyprospect-web:$TAG" -t easyprospect-web:latest .

echo "== enviando imagem para $HOST"
docker save "easyprospect-web:$TAG" | gzip -1 | ssh "$HOST" 'gunzip | docker load'

echo "== arquivos de configuração"
# Vão com sufixo .novo: o trocar.sh guarda os que estão no ar para poder voltar.
ssh "$HOST" "mkdir -p $DIR && umask 077 && : > $DIR/.env.production.novo"
scp -q deploy/vps/docker-compose.yml "$HOST:$DIR/docker-compose.yml.novo"
scp -q "$ENV_FILE" "$HOST:$DIR/.env.production.novo"
scp -q deploy/vps/trocar.sh "$HOST:$DIR/trocar.sh"

# Sobe a nova; se não ficar saudável, o trocar.sh volta a anterior sozinho e
# sai com erro, o que reprova o deploy (e o run do Actions).
echo "== trocando a versão no ar"
ssh "$HOST" "bash $DIR/trocar.sh $TAG"

# Imagens antigas: guarda as 3 últimas para voltar rápido (TAG=<hash> docker compose up -d).
ssh "$HOST" "docker images easyprospect-web --format '{{.Tag}}' | grep -v latest | tail -n +4 | xargs -r -I{} docker rmi easyprospect-web:{} >/dev/null 2>&1 || true"
