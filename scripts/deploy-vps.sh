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

echo "== build easyprospect-web:$TAG (linux/amd64)"
# Teto de 40 min: em 30.11.2026 o motor do Docker caiu no meio do build e o
# comando ficou esperando por 1h30 sem dar erro.
# DOCKER_BUILD_ARGS: o GitHub Actions passa Turbopack e mais workers (ver o
# Dockerfile e .github/workflows/deploy-vps.yml). Vazio, valem os padrões locais.
# shellcheck disable=SC2086
DOCKER_BUILDKIT=1 timeout 40m docker build --platform linux/amd64 \
    --secret id=env,src="$ENV_FILE" ${DOCKER_BUILD_ARGS:-} \
    -t "easyprospect-web:$TAG" -t easyprospect-web:latest .

echo "== enviando imagem para $HOST"
docker save "easyprospect-web:$TAG" | gzip -1 | ssh "$HOST" 'gunzip | docker load'

echo "== arquivos de configuração"
ssh "$HOST" "mkdir -p $DIR"
scp -q deploy/vps/docker-compose.yml "$HOST:$DIR/docker-compose.yml"
scp -q "$ENV_FILE" "$HOST:$DIR/.env.production"
ssh "$HOST" "chmod 600 $DIR/.env.production"

echo "== subindo"
ssh "$HOST" "cd $DIR && TAG=$TAG docker compose up -d && echo $TAG > DEPLOYED_TAG"

echo "== aguardando o healthcheck"
for i in $(seq 1 30); do
    estado=$(ssh "$HOST" "docker inspect -f '{{.State.Health.Status}}' easyprospect-web-1" 2>/dev/null || echo "?")
    [ "$estado" = "healthy" ] && { echo "ok: easyprospect-web:$TAG saudável"; break; }
    sleep 5
done
[ "$estado" = "healthy" ] || { echo "contêiner não ficou saudável (estado: $estado)"; ssh "$HOST" "docker logs --tail 50 easyprospect-web-1"; exit 1; }

# Imagens antigas: guarda as 3 últimas para voltar rápido (TAG=<hash> docker compose up -d).
ssh "$HOST" "docker images easyprospect-web --format '{{.Tag}}' | grep -v latest | tail -n +4 | xargs -r -I{} docker rmi easyprospect-web:{} >/dev/null 2>&1 || true"
