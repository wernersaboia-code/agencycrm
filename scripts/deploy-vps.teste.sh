#!/usr/bin/env bash
# Testa scripts/deploy-vps.sh sem tocar em nada: docker, ssh e scp são falsos e
# só anotam o que receberiam. Uso: bash scripts/deploy-vps.teste.sh
set -uo pipefail
cd "$(dirname "$0")/.."
T="$(mktemp -d)"
trap 'rm -rf "$T"' EXIT
mkdir "$T/bin"

cat > "$T/bin/docker" <<'S'
#!/usr/bin/env bash
echo "docker $*" >> "$T/chamadas"
for a in "$@"; do case "$a" in id=env,src=*) cp "${a#id=env,src=}" "$T/env-do-build" ;; esac; done
S
cat > "$T/bin/ssh" <<'S'
#!/usr/bin/env bash
echo "ssh $*" >> "$T/chamadas"
[ -t 0 ] || case "$*" in *"docker load"*) cat > /dev/null ;; esac
S
cat > "$T/bin/scp" <<'S'
#!/usr/bin/env bash
echo "scp $*" >> "$T/chamadas"
case "$*" in
    *docker-compose.yml.novo) cp "$2" "$T/compose-enviado" ;;
    *.env.production.novo) cp "$2" "$T/env-enviado" ;;
esac
S
chmod +x "$T/bin/"*
export T PATH="$T/bin:$PATH" ENV_FILE="$T/producao.env"

falhas=0
conferir() { if eval "$2"; then echo "ok     $1"; else echo "FALHOU $1"; falhas=1; fi; }
rodar() { rm -f "$T/chamadas" "$T"/*-enviado "$T/env-do-build"; "$@" bash scripts/deploy-vps.sh > "$T/saida" 2>&1; }

printf 'A=1\nDATABASE_URL=postgres://interno\nDIRECT_URL=postgres://interno\n' > "$ENV_FILE"
rodar env
conferir "sem a variável: termina bem" '[ $? = 0 ]'
conferir "sem a variável: build e VPS recebem o arquivo como está" 'cmp -s "$ENV_FILE" "$T/env-do-build" && cmp -s "$ENV_FILE" "$T/env-enviado"'
conferir "sem a variável: compose igual ao do repositório" 'cmp -s deploy/vps/docker-compose.yml "$T/compose-enviado"'
conferir "sem a variável: sem túnel nem rede do host" '! grep -qE "55432|network host" "$T/chamadas"'

printf 'A=1\nDATABASE_URL=postgres://interno\nBUILD_DATABASE_URL=postgres://tunel\nDIRECT_URL=postgres://interno\n' > "$ENV_FILE"
rodar env
conferir "com a variável: abre e fecha o túnel" 'grep -q "ssh .*-L 127.0.0.1:55432:127.0.0.1:55432" "$T/chamadas" && grep -q "ssh .*-O exit" "$T/chamadas"'
conferir "com a variável: build na rede do host" 'grep -q "docker build .*--network host" "$T/chamadas"'
conferir "com a variável: build lê pelo túnel" '[ "$(sort "$T/env-do-build" | tr "\n" " ")" = "A=1 DATABASE_URL=postgres://tunel DIRECT_URL=postgres://tunel " ]'
conferir "com a variável: VPS não recebe o endereço do túnel" '! grep -q tunel "$T/env-enviado" && grep -q "^DATABASE_URL=postgres://interno" "$T/env-enviado"'
conferir "com a variável: site entra na rede do banco" 'grep -q "^      - dados$" "$T/compose-enviado" && grep -q "name: easyprospect_dados" "$T/compose-enviado" && ! grep -q "#dados#" "$T/compose-enviado"'
conferir "nenhum segredo na saída" '! grep -q "postgres://" "$T/saida" "$T/chamadas"'

rodar env SO_BUILD=1
conferir "ensaio: monta a imagem e não envia nada" 'grep -q "docker build" "$T/chamadas" && ! grep -qE "scp|docker save|trocar.sh" "$T/chamadas"'
exit $falhas
