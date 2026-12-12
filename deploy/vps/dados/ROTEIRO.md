# Roteiro da instalação e da troca (12.12)

Plano e motivos: `docs/superpowers/plans/2026-12-07-saida-do-supabase.md`.
Segredos já gerados, fora do git, em `C:\Users\werne\Backups\easyprospect-vps`:
`dados.env` (banco, login, arquivos) e `site.env` (variáveis do site depois da troca).
Foram gerados no computador, e não na VPS, porque a importação roda daqui e precisa deles.

`[PC]` = Git Bash na raiz do repositório. `[VPS]` = `ssh storyverse`.

## Instalar e ensaiar (o site continua no Supabase)

**Feito em 08.12:** passos 1 a 6 e 9. Verificação 18/18, importação em 8 min, backup local em 17 s e restauração
conferida na VPS, com 1,6 a 1,7 GB de memória ainda disponíveis. **Ensaio do build (8)** passou em 08.12 e de novo em 10.12 sobre 38c476b (run 48607359242).
**Feito em 10.12:** 7 (R2: `backup.sh completo` em 20 s, 3 arquivos cifrados no bucket, banco baixado e decifrado no PC com sha256 igual ao da VPS) e 10 (banco zerado, `backups/` vazia, verificação 18/18). **Instalação concluída; falta só a troca.** No R2 fica a cópia cifrada do ensaio em `2026/12/10/`.

1. [VPS] `free -m; df -h /`. Parar se `available` < 700 MB ou disco livre < 5 GB.
2. [PC] Enviar:
   ```bash
   N=/c/Users/werne/Backups/easyprospect-vps
   ssh storyverse 'umask 077; mkdir -p easyprospect-dados'
   scp deploy/vps/dados/{docker-compose.yml,init.sql,Caddyfile.trecho,Caddyfile.manutencao,backup.sh,restaurar.sh,caddy.sh,volta.sh} storyverse:easyprospect-dados/
   scp $N/dados.env storyverse:easyprospect-dados/.env
   ssh storyverse 'cd easyprospect-dados && chmod 600 .env && chmod 644 init.sql && docker compose up -d --wait && free -m'
   ```
3. [VPS] `bash caddy.sh dados --mostrar` e ler; depois `bash caddy.sh dados`.
4. [PC] `node deploy/vps/dados/verificar.mjs --env $N/dados.env --url https://www.easyprospect.com.br`.
   Porta 55432 fechada por fora. Storyverse, Foodie e Umami respondendo.
5. [VPS] De dentro do site:
   `docker exec easyprospect-web-1 node -e "fetch('https://www.easyprospect.com.br/auth/v1/health').then(r=>console.log(r.status))"` → 200.
6. [PC] Túnel noutro terminal: `ssh -N -L 127.0.0.1:55433:127.0.0.1:55432 storyverse`. Importar e anotar o tempo:
   `time node deploy/vps/dados/importar.mjs --backup C:/Users/werne/Backups/easyprospect-2026-12-07 --env $N/dados.env --url https://www.easyprospect.com.br --porta 55433`
7. Backup: criar `backup-r2.env` (ver `backup.sh`). [VPS] `bash backup.sh completo`.
8. Werner cadastra `ENV_PRODUCTION_NOVO` com o conteúdo de `site.env` e roda "Deploy VPS" com `ensaio`.
9. [VPS] Ensaio de restauração: `docker compose down -v`, `bash restaurar.sh backups/banco-X.dump backups/arquivos-X.tar`.
10. [VPS] Zerar para a troca: `docker compose down -v && docker compose up -d --wait`; apagar `backups/*`.

## 12.12: a troca (só com o "pode trocar" do Werner)

**12.12, 17h25 UTC:** "pode trocar" dado. Passos 1 a 4 feitos: volta guardada (d0bbf5d), manutenção ligada,
exportação em 6 min (325 arquivos), importação em 8 min conferida, `ENV_PRODUCTION` recadastrado.
**TROCA CONCLUÍDA às 18h57 UTC** (1h32 de manutenção): deploy 04c9477 (run 49005699155); conferidos login do Werner,
"Minhas compras", download de PDF e comprovante pelo `/storage` novo, admin e checkout até a tela da Stripe live.
Hash dos 222 metaTitle/metaDescription igual nos dois bancos. Crons religados, os do `backup.sh` instalados, backup
completo no R2 em 18 s. Nenhum evento da Stripe na janela; nenhum pedido do Mercado Pago.
Volta guardada na VPS (`easyprospect-volta:supabase`, `*.supabase`) e no PC (`$N/site-supabase.env`).

1. [VPS] `bash volta.sh guardar`. Comentar os crons do site no `crontab -e`.
2. [VPS] `bash caddy.sh manutencao`. POST em `/api/checkout/stripe/webhook` → 503.
3. [PC] `node deploy/vps/dados/exportar.mjs --env .env.production.vps --destino C:/Users/werne/Backups/easyprospect-2026-12-12`
   e importar como no passo 6, com essa pasta. Falhou no meio: `down -v`, `up -d --wait`, de novo.
4. Guardar o `.env.production.vps` atual em `$N/site-supabase.env`, copiar `site.env` por cima e Werner recadastra
   `ENV_PRODUCTION`. Mudou alguma variável desde 08.12: refazer `site.env` com `env-do-site.mjs`.
5. [PC] Push no `main` com a ponta **sem** `[skip ci]`.
6. Abrir `/manutencao-entrar/<segredo>` (em `.manutencao`, na VPS). Entrar, catálogo, baixar um PDF, admin.
7. [VPS] `bash caddy.sh dados`. Religar os crons, instalar os do `backup.sh`, rodar `backup.sh completo`.
8. Conferir na Stripe e no Mercado Pago os avisos reenviados.

## Voltar para o Supabase

Antes de reabrir as vendas não se perde nada; depois, pedido novo precisa ser copiado à mão.

1. [VPS] `bash volta.sh voltar && bash caddy.sh original`. Religar os crons.
2. Werner recadastra `ENV_PRODUCTION` com `site-supabase.env`, e esse arquivo volta a ser o `.env.production.vps`.
