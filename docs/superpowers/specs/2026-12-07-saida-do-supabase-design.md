# Saída do Supabase: banco, login e arquivos na VPS

Data: 2026-12-07. **Status: aprovado pelo Werner em 07.12.2026.**

## Por que

O Supabase gratuito passou dos 5 GB de egress (5,5 GB no ciclo 21.11–21.12.2026). A
restrição está marcada para 14.12 e o suporte respondeu em 07.12 que não estende o prazo
nem antecipa a virada do ciclo. O plano Pro (US$ 25/mês) não cabe no orçamento. A causa
foi corrigida (dd9288e), mas o uso acumulado só zera em 21.12.

## Objetivos

- Login, compra, download, catálogo e admin no ar de 14 a 21.12 e depois.
- Nenhuma mensalidade nova.
- Mesmas contas e senhas. Todo mundo só precisa entrar de novo.

## Fora do escopo

- Reescrever o login ou trocar de biblioteca.
- Mudar telas, preços ou textos.
- Apagar o projeto no Supabase.

## O que seria um fracasso, mesmo funcionando

- Derrubar ou deixar lentos o Storyverse, o Foodie ou o Umami.
- Perder pedido ou cadastro feito durante a troca.
- Ficar sem backup fora da VPS.

## Limites

- VPS com 2 vCPU e 3,7 GB de RAM, dividida. Estimativa: 350 MB a mais. **Se não houver
  ao menos 700 MB disponíveis, a instalação não começa** e este desenho é revisto.
  Medido no computador em 07.12, com uso leve: banco 26 MB, login 37 MB, arquivos 187 MB.
- A imagem do site é montada no GitHub Actions, e o build lê o banco.
- `NEXT_PUBLIC_*` fica gravado no build: trocar de endereço exige deploy.

## Caminhos considerados

1. **Tudo na VPS (escolhido pelo Werner em 07.12).** Sem limite de tráfego por fornecedor
   e banco ao lado do site. Em troca, backup e atualização passam a ser nossos.
2. **Banco no Neon gratuito, login e arquivos na VPS.** 100 CU-h por mês dão ~400 h de
   banco ligado; com o tráfego atual ele quase não dorme e pararia perto do dia 17. Mesmo
   limite de 5 GB.
3. **Esperar 21.12.** Até uma semana sem login, compra e download.

## Como fica (proposta técnica)

```
www.easyprospect.com.br → Caddy
    /auth/v1/*     → login    (GoTrue, o mesmo programa do Supabase)
    /storage/v1/*  → arquivos (storage-api, gravando no disco da VPS)
    resto          → site (como hoje)
                        └── Postgres 17, só na rede interna
```

- **Código do site:** continua com `@supabase/*`. `NEXT_PUBLIC_SUPABASE_URL` passa a ser
  o próprio domínio, então não há DNS novo e a CSP já permite (`'self'`).
- **Chaves:** segredo JWT, anon e service role novos, gerados na VPS. As antigas não valem.
- **Sem Kong, PostgREST, Realtime nem Studio:** o site não usa. O Caddy entrega o prefixo
  que cada serviço espera. Rotas administrativas (`/auth/v1/admin/*`) seguem exigindo a
  service role.
- **Configuração do login:** a de `docs/configuracao-manual-supabase.md` (senha mínima de
  8 com letras e dígitos, link de 24 h, Site URL com www). Cadastro direto pela API
  mantém a confirmação por e-mail. SMTP da Zoho, para a recuperação de senha.
- **Banco:** porta nunca publicada na internet. Compose separado do site, com limite de
  memória por serviço, para um deploy do site não reiniciar o banco.
- **Build:** o GitHub Actions lê o banco por túnel SSH, com a chave de deploy que já usa.
- **Backup:** banco a cada 6 h e arquivos 1x por dia, com cópia fora da VPS (o R2 que já
  recebe os outros backups, se couber na faixa gratuita). Uma restauração é testada antes
  da troca.
- **Dados no banco:** conferido em 07.12 que nenhum estudo ou post guarda endereço
  `supabase.co`; não há gatilhos próprios a migrar.

## Etapas

1. **08 a 10.12, só no computador local.** Subir as peças com o backup e testar: entrar
   com senha, cadastrar e confirmar, recuperar senha, catálogo, download de compra,
   amostra grátis, upload e troca de PDF no admin. Conferir se as versões do GoTrue e do
   storage-api aceitam o banco exportado.
2. **11.12.** Conferir memória e disco e instalar na VPS, sem ligar ao site.
3. **12.12 (sábado), a troca.** Pausar vendas e admin por até 1 h, exportar o banco e os
   arquivos, restaurar, comparar contagens, publicar com as variáveis novas e testar.
4. **13.12.** Folga para corrigir.

A troca é **antes** do dia 14, e não só se a restrição vier: depois dela talvez não dê
para exportar os últimos pedidos, e até lá existe caminho de volta.

## Caminho de volta

Até 14.12, se algo falhar na troca: voltar imagem e variáveis anteriores (o `trocar.sh` já
guarda as duas) e reabrir as vendas no Supabase. Pedido feito depois da reabertura na VPS
precisaria ser copiado à mão. O projeto no Supabase fica intacto pelo menos até janeiro.

## Fica para quem constrói

Versões exatas das imagens, limites de memória, forma de pausar as vendas e scripts.
