#!/usr/bin/env bash
# Caminho de volta para o Supabase. Roda NA VPS.
#   bash volta.sh guardar   antes da troca: guarda imagem, variáveis e compose no ar
#   bash volta.sh voltar    põe os três de volta, pelo trocar.sh do site
# Nomes próprios: os deploys seguintes não os sobrescrevem nem apagam.
set -euo pipefail
umask 077
cd "${SITE_DIR:-/home/deploy/easyprospect}"
case "${1:-}" in
    guardar)
        [ ! -e .env.production.supabase ] || { echo "já guardado; para refazer, apague .env.production.supabase"; exit 1; }
        grep -qE '^NEXT_PUBLIC_SUPABASE_URL=.*supabase\.co' .env.production || { echo "ERRO: o site no ar já não usa o Supabase"; exit 1; }
        docker tag "easyprospect-web:$(cat DEPLOYED_TAG)" easyprospect-volta:supabase
        cp -p docker-compose.yml docker-compose.supabase.yml
        cp -p .env.production .env.production.supabase
        echo "ok: guardada a versão $(cat DEPLOYED_TAG)" ;;
    voltar)
        docker tag easyprospect-volta:supabase easyprospect-web:supabase
        cp -p docker-compose.supabase.yml docker-compose.yml.novo
        cp -p .env.production.supabase .env.production.novo
        bash trocar.sh supabase
        echo "ATENÇÃO: devolva também o segredo ENV_PRODUCTION no GitHub, ou o próximo push desfaz a volta" ;;
    *) echo "uso: $0 guardar|voltar"; exit 1 ;;
esac
