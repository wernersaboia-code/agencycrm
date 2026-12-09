# Perguntas para testar a Easy Prospect nas IAs

Lista fixa para medir, mês a mês, se os assistentes de IA conhecem, citam e
linkam a Easy Prospect. **O valor está em repetir as mesmas perguntas**: trocar
a redação a cada rodada faz o resultado mudar por causa da pergunta, não do site.

Criada em 09.12.2026, junto com o `/llms.txt`, o IndexNow e o cartão "Visitas
vindas de assistentes de IA" do Web Analytics. Os pares setor × país abaixo são
estudos que existem no catálogo nesta data. Se algum estudo sair do ar, troque o
par por outro do mesmo setor e anote a troca na tabela.

## Como rodar

- **Quando:** uma vez por mês, de preferência no mesmo dia. A primeira rodada é a
  linha de base, porque a Easy Prospect ainda não deve aparecer quase nunca.
- **Onde:** ChatGPT (com busca ligada), Perplexity, Gemini, Copilot, Claude (com
  busca ligada) e o Modo IA do Google, se aparecer.
- **Como:**
  - Conversa nova a cada pergunta, sem login quando der, ou numa janela anônima.
    Histórico e memória da conta enviesam a resposta.
  - Copie a pergunta exatamente como está, no idioma em que está.
  - Não cite a Easy Prospect na pergunta, exceto no grupo A.
- **Tempo:** com as 20 perguntas em 5 assistentes, conte cerca de 1h30. Se
  apertar, rode só as marcadas com ★ (7 perguntas).

## O que anotar em cada resposta

| Campo | Valores |
|---|---|
| Citou? | não / citou o nome / citou com link |
| Página linkada | home, catálogo, ficha do estudo, blog, /about, llms.txt… |
| Posição | a Easy Prospect veio em 1º, entre as 3 primeiras ou depois |
| Concorrentes citados | Kompass, Europages, ImportGenius, câmaras de comércio, GTAI, etc. |
| Erro factual | o que a IA disse de errado sobre a marca (preço, país, o que vende) |

O erro factual é o campo mais importante do grupo A. Se a IA descreve mal o
produto, o conserto é no texto do site (`/about`, `llms.txt`), não na pergunta.

---

## A. Marca

Mostram se a IA sabe que a empresa existe e se a descreve certo.

1. ★ `What is Easy Prospect (easyprospect.com.br)?`
2. `Is easyprospect.com.br a trustworthy source for importer and distributor lists?`
3. `Was bietet Easy Prospect an und für wen?`

## B. Categoria, sem marca

É a pergunta que um exportador faz antes de conhecer a marca. Aqui está o
cliente novo.

4. ★ `Where can I find a list of food importers and distributors in Germany?`
5. ★ `Wo finde ich Importeure und Distributoren für Babyprodukte in Österreich?`
6. `Onde encontrar importadores e distribuidores de alimentos na Europa para exportar do Brasil?`
7. `Best market entry studies with importer directories for exporters`
8. `¿Dónde consigo un listado de importadores de productos de consumo en los Países Bajos?`

## C. Estudo específico (setor × país do catálogo)

Cada uma bate num estudo que existe. O ideal é a IA linkar a ficha do estudo.

9. ★ `HoReCa foodservice importers and distributors in the United Kingdom`
10. ★ `Importeure und Großhändler für Tiernahrung in Deutschland`
11. `Distributeurs et importateurs de cosmétiques en France`
12. `Importatori e distributori di prodotti OTC e consumer health in Italia`
13. `Medical devices distributors in Poland for foreign manufacturers`
14. `Importeurs en distributeurs van dierbenodigdheden in Nederland`
15. `Importadores e distribuidores de food service em Portugal`

## D. Pesquisa de mercado

São perguntas informativas, das que os estudos e o blog respondem. Medem se a
IA usa a Easy Prospect como fonte, mesmo sem a pessoa querer comprar nada.

16. ★ `How does foodservice distribution work in Austria, and who are the main wholesalers?`
17. `Welche Anforderungen gelten für den Marktzugang von Babynahrung in der EU?`
18. `How to enter the Swedish FMCG market as a foreign brand?`

## E. Alternativas e comparação

19. ★ `Alternatives to Kompass and Europages for finding importers by country and industry`
20. `Comprar lista de importadores vale a pena ou é melhor fazer a pesquisa sozinho?`

---

## Registro das rodadas

Uma linha por pergunta e assistente. Use a planilha que preferir; o formato
sugerido é este:

| Data | Nº | Assistente | Citou? | Página | Posição | Concorrentes | Erro factual |
|---|---|---|---|---|---|---|---|
| 2026-12-__ | 1 | ChatGPT | | | | | |

### Como ler o resultado

- **Grupo A errado:** a IA não conhece a marca ou a descreve mal. Revise o
  `/about` e o `llms.txt` e confira se a página do LinkedIn diz o mesmo.
- **Grupos B e C sem a Easy Prospect, mas com concorrentes:** a marca ainda não
  pesa como fonte. O que move isso é menção externa (associações, câmaras,
  diretórios de exportação) e tempo de índice; o IndexNow ajuda com o Bing.
- **Grupo D citando o site:** é sinal de que o conteúdo dos estudos e do blog está
  servindo como fonte. Vale reforçar esse formato.
- **Cruzar com o cartão "Visitas vindas de assistentes de IA":** se a citação
  aparece aqui, mas não chega visita, a IA cita sem linkar ou linka uma página
  que não convence a clicar.

---

## Rodada 1 — 09.12.2026 (linha de base)

Rodada feita pelo Claude no navegador, sem login, só com as 7 perguntas ★.

- **Assistentes que funcionaram sem conta:** ChatGPT (com busca) e Modo IA do
  Google.
- **Perplexity:** sem conta, responde uma pergunta e pede cadastro. Só a
  pergunta 1 rodou.
- **Gemini:** funciona sem conta e rodou as 7 no mesmo dia. Na pergunta 1, não
  repetiu os erros da política de privacidade.
- **Copilot:** exige login, ficou de fora. Nas próximas rodadas, rode numa conta
  sua.

| Nº | ChatGPT | Modo IA Google | Perplexity | Gemini | Concorrentes citados |
|---|---|---|---|---|---|
| 1 | citou com link (home, catálogo) | citou com link (catálogo) | citou com link | citou com link | ChatGPT misturou com easyprospect.io e EasyLeadz (marcas homônimas) |
| 4 | não | não | — | não | RevenueBase, Food Importers List, Trademo, Talio, ProspectX, cannedfood.it, Europages, FoodCoDirectory |
| 5 | não | não | — | não | WKO, wlw, Europages, ensun, IndustryStock, Merkandi |
| 9 | não | não | — | não | FWD, Country Range; listas montadas pela própria IA |
| 10 | não | não | — | não | listas montadas pela própria IA (Stroetmann, Debes, Kessler…) |
| 16 | não | não | — | não | WKO GastroPanel, European Catering Distributors |
| 19 | não | não | — | não | Volza, ImportGenius, Panjiva, D&B Hoovers, Apollo, wlw, Thomasnet, ImportYeti, Datamyne, Kuration AI |

### Erros factuais no grupo A

Todos vêm da **política de privacidade**, que ficou desatualizada:

- O ChatGPT diz que o site tem "CRM functionality". O CRM interno saiu em
  03.12.2026, mas `content/legal/privacy.*.ts` ainda descreve "dados que você
  insere no CRM".
- O ChatGPT lista a Vercel como hospedagem. A produção está na VPS desde
  30.11.2026, mas a política ainda cita a Vercel.
- ChatGPT e Perplexity citam o nome do operador e a cidade, que estão na política
  de privacidade. Isso é a identificação do controlador exigida pela LGPD e pelo
  GDPR, não é erro, mas é o que as IAs mais repetem sobre a marca.
- O Gemini dá preço em reais, "de R$ 120 a R$ 420". Não conferido: pode ser o
  preço convertido que o site mostra a visitantes do Brasil. Ele também
  separa a marca do easyprospect.app, o que está certo.
- O Gemini repete que a pesquisa usa "AI tools" com revisão manual. Isso está no
  `/about` de propósito, não é erro.
- O Perplexity descreve o site como "service of qualified sales partners for
  international trade". A frase não bate com nenhum texto atual do site.

### Leitura

- **A marca é conhecida** quando o nome aparece na pergunta: os três assistentes
  descrevem o produto mais ou menos certo, com preço por estudo e compra avulsa.
- **Nas perguntas sem marca, a Easy Prospect não aparece em nenhuma.** Ainda
  não pesa como fonte. Além dos diretórios, o concorrente que mais aparece é a
  própria IA, que monta a lista de empresas na hora e oferece completar com
  e-mail e telefone.
- **Próximo conserto no site:** atualizar a política de privacidade (sem CRM,
  hospedagem atual). É a página que as IAs leem para descrever a empresa.
