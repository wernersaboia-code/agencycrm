#!/usr/bin/env bash
# Muda o bloco de www.easyprospect.com.br no Caddy central da VPS, sem reiniciá-lo.
#   bash caddy.sh dados        login e arquivos próprios
#   bash caddy.sh manutencao   idem, com vendas, login e admin pausados
#   bash caddy.sh original     tira tudo o que este script pôs
# `--mostrar` no fim só imprime o resultado. O trecho fica entre marcas; rodar de
# novo substitui. Configuração inválida não entra: é validada antes.
set -euo pipefail
umask 077
AQUI="$(cd "$(dirname "$0")" && pwd)"
ARQ="${CADDYFILE:-/home/deploy/edge/Caddyfile}"
CADDY="${CADDY_CONTAINER:-edge-caddy-1}"
MODO="${1:-}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

: > "$TMP/trecho"
case "$MODO" in
    original) ;;
    dados) cat "$AQUI/Caddyfile.trecho" > "$TMP/trecho" ;;
    manutencao)
        [ -s "$AQUI/.manutencao" ] || od -An -N16 -tx1 /dev/urandom | tr -d ' \n' > "$AQUI/.manutencao"
        sed "s/__SEGREDO__/$(cat "$AQUI/.manutencao")/g" "$AQUI/Caddyfile.manutencao" > "$TMP/trecho"
        cat "$AQUI/Caddyfile.trecho" >> "$TMP/trecho" ;;
    *) echo "uso: $0 dados|manutencao|original [--mostrar]"; exit 1 ;;
esac

sed '/# >>> easyprospect-dados/,/# <<< easyprospect-dados/d' "$ARQ" > "$TMP/limpo"
[ "$(grep -cE '^www\.easyprospect\.com\.br[[:space:]]*\{' "$TMP/limpo")" = 1 ] \
    || { echo "ERRO: esperava um bloco 'www.easyprospect.com.br {' em $ARQ"; exit 1; }
awk -v trecho="$TMP/trecho" -v modo="$MODO" '
    { print }
    /^www\.easyprospect\.com\.br[[:space:]]*\{/ && modo != "original" {
        print "\t# >>> easyprospect-dados (caddy.sh " modo ")"
        while ((getline linha < trecho) > 0) print (linha == "" ? "" : "\t" linha)
        print "\t# <<< easyprospect-dados"
    }' "$TMP/limpo" > "$TMP/novo"
if [ "${2:-}" = "--mostrar" ]; then cat "$TMP/novo"; exit 0; fi

docker exec -i "$CADDY" sh -c 'cat > /tmp/ep.caddy; caddy validate --config /tmp/ep.caddy --adapter caddyfile; r=$?; rm -f /tmp/ep.caddy; exit $r' \
    < "$TMP/novo" > "$TMP/log" 2>&1 || { tail -n 5 "$TMP/log"; echo "ERRO: configuração inválida, nada mudou"; exit 1; }

COPIA="$ARQ.bak-$(date +%Y%m%d-%H%M%S)"
cp -p "$ARQ" "$COPIA"
# `cat >` e não `mv`: com o arquivo montado no contêiner, trocar o inode faria o
# Caddy continuar lendo o antigo.
cat "$TMP/novo" > "$ARQ"
if ! docker exec "$CADDY" caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile > "$TMP/log" 2>&1; then
    cat "$COPIA" > "$ARQ"
    tail -n 5 "$TMP/log"
    echo "ERRO: o Caddy recusou; arquivo anterior devolvido"
    exit 1
fi
echo "ok: $MODO (cópia anterior em $COPIA)"
if [ "$MODO" = manutencao ]; then echo "entrada da equipe: /manutencao-entrar/<conteúdo de $AQUI/.manutencao>"; fi
