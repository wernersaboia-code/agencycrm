#!/usr/bin/env bash
# Backup do banco, dos arquivos e dos segredos. Roda NA VPS, pelo crontab do `deploy`:
#   15 1,7,13,19 * * * bash /home/deploy/easyprospect-dados/backup.sh banco    >> /home/deploy/easyprospect-dados/backup.log 2>&1
#   45 5 * * *         bash /home/deploy/easyprospect-dados/backup.sh completo >> /home/deploy/easyprospect-dados/backup.log 2>&1
#
# Fica em ./backups (14 dias de banco, 2 cópias dos arquivos) e, cifrado com age,
# no R2 por 30 dias (RETENCAO_R2 no backup-r2.env muda o prazo). A configuração
# do R2 vem de backup-r2.env, no formato do Foodie:
#   RCLONE_CONFIG, RCLONE_REMOTE, R2_BUCKET, AGE_PUBLIC_KEY_FILE e, opcional, HEALTHCHECK_URL
# Sem ela, a cópia local é feita e o script sai com erro. Volta: restaurar.sh.
set -euo pipefail
umask 077
cd "$(dirname "$0")"

MODO="${1:-}"
case "$MODO" in banco|completo) ;; *) echo "uso: $0 banco|completo"; exit 1 ;; esac
DB=easyprospect-dados-db-1
VOLUME=easyprospect-dados_arquivos

exec 9>.backup.lock
flock -w 900 9 || { echo "ERRO: outro backup em andamento"; exit 1; }

HEALTHCHECK_URL=""
if [ -f backup-r2.env ]; then set -a; . ./backup-r2.env; set +a; fi
TMP="$(mktemp -d)"
fim() {
    local codigo=$?
    rm -rf "$TMP"
    rm -f backups/*.parcial
    if [ -n "$HEALTHCHECK_URL" ]; then
        curl -fsS -m 10 --retry 3 "${HEALTHCHECK_URL%/}/$codigo" >/dev/null 2>&1 || true
    fi
    [ "$codigo" = 0 ] || echo "ERRO: backup $MODO falhou ($codigo)"
}
trap fim EXIT

HORA="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p backups
ENVIAR=("banco-$HORA.dump")

# grep sem -q: ele fecharia o cano no meio, e o pipefail reprovaria um dump bom.
# Banco antes dos arquivos: um PDF enviado no meio sobra, em vez de faltar.
docker exec "$DB" pg_dump -U postgres -d easyprospect -Fc > "backups/banco-$HORA.dump.parcial"
docker exec -i "$DB" pg_restore -l < "backups/banco-$HORA.dump.parcial" | grep 'TABLE DATA public lead_lists' >/dev/null \
    || { echo "ERRO: o dump não tem os estudos"; exit 1; }
mv "backups/banco-$HORA.dump.parcial" "backups/banco-$HORA.dump"

if [ "$MODO" = completo ]; then
    # GNU tar com xattrs: o storage-api guarda ali o tipo de cada arquivo, e o
    # tar do Alpine descarta isso sem avisar.
    docker run --rm --network none -v "$VOLUME:/dados:ro" ubuntu:24.04 \
        tar --xattrs --xattrs-include='user.*' -C /dados -cf - . > "backups/arquivos-$HORA.tar.parcial"
    mv "backups/arquivos-$HORA.tar.parcial" "backups/arquivos-$HORA.tar"
    # Os segredos só saem daqui cifrados.
    tar -cf "$TMP/config-$HORA.tar" .env docker-compose.yml init.sql
    ENVIAR+=("arquivos-$HORA.tar" "config-$HORA.tar")
fi

find backups -name 'banco-*.dump' -mtime +14 -delete
{ ls -1t backups/arquivos-*.tar 2>/dev/null || true; } | tail -n +3 | xargs -r rm -f
echo "$HORA $MODO: cópia local ok ($(du -sh backups | cut -f1) no total)"

[ -f backup-r2.env ] || { echo "ERRO: falta backup-r2.env, nada saiu da VPS"; exit 1; }
CHAVE="$(grep -m1 -E '^age1[0-9a-z]+$' "$AGE_PUBLIC_KEY_FILE")"
mkdir "$TMP/r2"
for f in "${ENVIAR[@]}"; do
    origem="backups/$f"
    [ -f "$origem" ] || origem="$TMP/$f"
    age -r "$CHAVE" -o "$TMP/r2/$f.age" "$origem"
done
DESTINO="$RCLONE_REMOTE:$R2_BUCKET/$(date -u +%Y/%m/%d)/$HORA"
rclone --config "$RCLONE_CONFIG" copy "$TMP/r2" "$DESTINO"
rclone --config "$RCLONE_CONFIG" check --one-way --size-only "$TMP/r2" "$DESTINO" 2>/dev/null
echo "$HORA $MODO: ${#ENVIAR[@]} arquivo(s) cifrado(s) no R2"

# Retenção no R2: sem ela, o tar diário dos arquivos (~133 MB) passa dos 10 GB
# gratuitos em uns 2 meses. Só roda depois de esta cópia chegar e ser conferida
# (o set -e já saiu acima se não chegou), só mexe nas pastas datadas
# (AAAA/MM/DD) e não derruba o backup se falhar: o que importa já está lá.
RETENCAO_R2="${RETENCAO_R2:-30d}"
if rclone --config "$RCLONE_CONFIG" delete --min-age "$RETENCAO_R2" \
        --include '/20[0-9][0-9]/**' "$RCLONE_REMOTE:$R2_BUCKET" 2>"$TMP/retencao.err"; then
    echo "$HORA $MODO: R2 sem cópias com mais de $RETENCAO_R2"
else
    echo "AVISO: retenção do R2 falhou: $(tail -n 1 "$TMP/retencao.err")"
fi
