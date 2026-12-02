#!/usr/bin/env bash
# Troca a versão no ar e, se a nova não ficar saudável, volta sozinho para a anterior.
#
# Roda NA VPS, chamado por scripts/deploy-vps.sh depois de enviar a imagem:
#   bash /home/deploy/easyprospect/trocar.sh <tag>
#
# Espera, nesta pasta, a configuração nova com sufixo `.novo`
# (docker-compose.yml.novo e .env.production.novo). A que está no ar é guardada
# como `.anterior` e volta junto com a imagem: um deploy que quebra por variável
# de ambiente também é desfeito, não só um que quebra por código.
#
# Saída: 0 = nova no ar; 1 = nova falhou (com ou sem volta, ver o log);
#        2 = nova falhou E a anterior também não subiu (site provavelmente fora).
#
# Teste sem tocar na produção: copie esta pasta para outra e rode com
# COMPOSE_PROJECT_NAME=easyprospect-teste (feito em 01.12.2026, ver o commit).
set -euo pipefail
cd "$(dirname "$0")"

NOVA="${1:?uso: trocar.sh <tag>}"
ANTERIOR="$(cat DEPLOYED_TAG 2>/dev/null || true)"

# Espera o contêiner do serviço `web` ficar healthy. O Dockerfile dá 40 s de
# start-period e declara unhealthy após 3 falhas de 30 s: 3 min cobrem os dois.
saude() {
    local id estado
    for _ in $(seq 1 36); do
        id="$(docker compose ps -q web 2>/dev/null || true)"
        estado="$(docker inspect -f '{{.State.Health.Status}}' "$id" 2>/dev/null || echo '?')"
        case "$estado" in
            healthy) return 0 ;;
            unhealthy) return 1 ;;
        esac
        sleep 5
    done
    return 1
}

for f in docker-compose.yml .env.production; do
    if [ -f "$f" ]; then cp -p "$f" "$f.anterior"; fi
done
mv -f docker-compose.yml.novo docker-compose.yml
mv -f .env.production.novo .env.production
chmod 600 .env.production .env.production.anterior 2>/dev/null || true

echo "== subindo easyprospect-web:$NOVA (no ar: ${ANTERIOR:-nada})"
TAG="$NOVA" docker compose up -d || true
if saude; then
    echo "$NOVA" > DEPLOYED_TAG
    echo "ok: easyprospect-web:$NOVA saudável"
    exit 0
fi

echo "ERRO: easyprospect-web:$NOVA não ficou saudável"
docker compose logs --tail 50 web || true

if [ -z "$ANTERIOR" ] || ! docker image inspect "easyprospect-web:$ANTERIOR" >/dev/null 2>&1; then
    echo "sem versão anterior para voltar (DEPLOYED_TAG: ${ANTERIOR:-vazio})"
    exit 1
fi

echo "== voltando para easyprospect-web:$ANTERIOR"
for f in docker-compose.yml .env.production; do
    if [ -f "$f.anterior" ]; then cp -p "$f.anterior" "$f"; fi
done
TAG="$ANTERIOR" docker compose up -d || true
if saude; then
    echo "rollback ok: $ANTERIOR de volta no ar. O deploy de $NOVA FALHOU."
    exit 1
fi
echo "ERRO GRAVE: nem a versão anterior ($ANTERIOR) ficou saudável. Site provavelmente fora do ar."
exit 2
