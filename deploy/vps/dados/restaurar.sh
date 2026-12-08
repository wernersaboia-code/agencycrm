#!/usr/bin/env bash
# Recria banco, login e arquivos a partir do backup.sh, num ambiente VAZIO:
#   docker compose down -v      # apaga o que houver; só com certeza
#   bash restaurar.sh backups/banco-X.dump backups/arquivos-X.tar
# Do R2: baixe com rclone e abra com `age -d -i <chave privada>`. O .env vem do
# config-X.tar. No computador, defina COMPOSE_FILE e COMPOSE_ENV_FILES antes.
set -euo pipefail
DUMP="$(realpath "${1:?uso: restaurar.sh <banco.dump> <arquivos.tar>}")"
ARQUIVOS="$(realpath "${2:?uso: restaurar.sh <banco.dump> <arquivos.tar>}")"
cd "$(dirname "$0")"
DB=easyprospect-dados-db-1
VOLUME=easyprospect-dados_arquivos

docker compose up -d --wait db
TABELAS="$(docker exec "$DB" psql -U postgres -d easyprospect -Atc "select count(*) from pg_tables where schemaname in ('public','auth','storage')")"
[ "$TABELAS" = 0 ] || { echo "ERRO: o banco já tem $TABELAS tabelas; nada foi alterado"; exit 1; }

# Os papéis vêm do init.sql; schemas e tabelas, do dump, com donos e permissões.
# O `public` fica: o pg_dump não o recria.
docker exec "$DB" psql -U postgres -d easyprospect -qv ON_ERROR_STOP=1 \
    -c "set client_min_messages=warning; drop schema auth, storage, extensions cascade"
docker exec -i "$DB" pg_restore -U postgres -d easyprospect --exit-on-error --single-transaction < "$DUMP"

docker compose create storage >/dev/null 2>&1
docker run --rm -i --network none -v "$VOLUME:/dados" ubuntu:24.04 \
    tar --xattrs --xattrs-include='user.*' -C /dados -xf - < "$ARQUIVOS"
docker compose up -d --wait
docker exec "$DB" psql -U postgres -d easyprospect -Atc "select 'estudos '||(select count(*) from public.lead_lists)||', compras '||(select count(*) from public.purchases)||', contas '||(select count(*) from auth.users)||', arquivos '||(select count(*) from storage.objects)"
