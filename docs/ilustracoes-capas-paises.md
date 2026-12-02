# Ilustrações das capas dos estudos (uma por país)

Lista tirada do banco em 02.12.2026: países com pelo menos um estudo com PDF. São **74 países**. **Áustria** (`vienna-pencil.png`) e **Alemanha** (`berlin-pencil.png`) já têm ilustração, então faltam **72**.

## Especificações da imagem

| Item | Valor |
|---|---|
| Formato | **PNG com fundo transparente** (canal alfa) |
| Tamanho | **1536 × 1024 px** (igual às duas que já existem) |
| Proporção | **3:2, paisagem** |
| Composição | Cena na **metade de baixo**. A metade de cima fica vazia, porque é ali que entram o título e o subtítulo. |
| Bordas | Esquerda, direita e base esmaecendo suavemente para o transparente (vinheta), sem moldura nem corte reto |
| Estilo | Desenho a lápis/nanquim detalhado com aquarela em **azul e cinza-azulado**, prédios em branco-gelo. Mesmo traço da ilustração de Viena. |
| Cores | Paleta fria e próxima do azul-marinho da marca (#003048). Nada de cores saturadas: a cor do setor entra depois, pelo script, nunca pela imagem. |
| Proibido na imagem | Texto, letreiro legível, logotipo, bandeira, pessoa em destaque, marca d'água |
| Nome do arquivo | `cidade-pencil.png`, em minúsculas, sem acento (ex.: `lisbon-pencil.png`) |
| Onde salvar | `assets/study-covers/` |

**Por que essas medidas:**
- Na capa A4, a ilustração ocupa a largura toda e no máximo 426 pt de altura, logo acima da faixa azul do rodapé. O 3:2 cabe certinho nesse espaço.
- O script recorta sozinho as bordas transparentes e achata a imagem sobre o branco da capa (#FCFDFE). Por isso o fundo **precisa** ser transparente: fundo branco ou cinza "pintado" vira um retângulo visível na capa.

**Prompt base (troque o que está entre colchetes):**

> Detailed pencil and ink architectural illustration of [CIDADE, MARCOS], with soft blue and grey-blue watercolour washes, ivory-white buildings, trees in blue tones. Wide panoramic skyline occupying only the lower half of the frame; the upper half is completely empty. Edges fade softly into transparency (vignette), no frame. Transparent background, PNG, 1536×1024, 3:2 landscape. No text, no signs, no logos, no flags, no people in focus.

Se a outra IA não gerar transparência de verdade, peça a cena sobre **fundo branco puro**. Eu removo o fundo antes de usar.

## Países e cena sugerida

A sugestão é a cidade e os marcos mais reconhecíveis. Pode trocar à vontade: o único requisito é ser identificável sem texto.

| # | País | Cena sugerida | Arquivo |
|---|---|---|---|
| — | Alemanha | ✅ já existe (Berlim) | `berlin-pencil.png` |
| — | Áustria | ✅ já existe (Viena) | `vienna-pencil.png` |
| 1 | África do Sul | Cidade do Cabo com a Table Mountain | `cape-town-pencil.png` |
| 2 | Emirados Árabes Unidos | Dubai, Burj Khalifa e orla | `dubai-pencil.png` |
| 3 | Argélia | Argel, casario branco e baía | `algiers-pencil.png` |
| 4 | Argentina | Buenos Aires, Obelisco e Casa Rosada | `buenos-aires-pencil.png` |
| 5 | Austrália | Sydney, Opera House e Harbour Bridge | `sydney-pencil.png` |
| 6 | Bahrein | Manama, Bahrain World Trade Center | `manama-pencil.png` |
| 7 | Bélgica | Bruxelas, Grand-Place | `brussels-pencil.png` |
| 8 | Bolívia | La Paz com o Illimani ao fundo | `la-paz-pencil.png` |
| 9 | Brasil | Rio de Janeiro, Pão de Açúcar e baía | `rio-pencil.png` |
| 10 | Bulgária | Sófia, Catedral Alexandre Nevsky | `sofia-pencil.png` |
| 11 | Canadá | Toronto, CN Tower e lago | `toronto-pencil.png` |
| 12 | Catar | Doha, skyline da Corniche | `doha-pencil.png` |
| 13 | Chile | Santiago com os Andes ao fundo | `santiago-pencil.png` |
| 14 | China | Xangai, Bund e Pudong | `shanghai-pencil.png` |
| 15 | Cingapura | Marina Bay | `singapore-pencil.png` |
| 16 | Colômbia | Bogotá com Monserrate | `bogota-pencil.png` |
| 17 | Coreia do Sul | Seul, Namsan Tower e palácio | `seoul-pencil.png` |
| 18 | Costa Rica | San José, Teatro Nacional e montanhas | `san-jose-cr-pencil.png` |
| 19 | Croácia | Dubrovnik, muralhas e mar | `dubrovnik-pencil.png` |
| 20 | Dinamarca | Copenhague, Nyhavn | `copenhagen-pencil.png` |
| 21 | Egito | Cairo com as pirâmides de Gizé | `cairo-pencil.png` |
| 22 | El Salvador | San Salvador, catedral e vulcão | `san-salvador-pencil.png` |
| 23 | Equador | Quito, Basílica e centro histórico | `quito-pencil.png` |
| 24 | Eslováquia | Bratislava, castelo e Danúbio | `bratislava-pencil.png` |
| 25 | Eslovênia | Liubliana, Ponte Tríplice e castelo | `ljubljana-pencil.png` |
| 26 | Espanha | Madri, Gran Vía e Metrópolis | `madrid-pencil.png` |
| 27 | Estônia | Tallinn, cidade velha | `tallinn-pencil.png` |
| 28 | Filipinas | Manila, Intramuros e baía | `manila-pencil.png` |
| 29 | Finlândia | Helsinque, Catedral e porto | `helsinki-pencil.png` |
| 30 | França | Paris, Torre Eiffel e Sena | `paris-pencil.png` |
| 31 | Grécia | Atenas com a Acrópole | `athens-pencil.png` |
| 32 | Guatemala | Antigua com o vulcão Agua | `antigua-pencil.png` |
| 33 | Honduras | Tegucigalpa, catedral e colinas | `tegucigalpa-pencil.png` |
| 34 | Hungria | Budapeste, Parlamento e Danúbio | `budapest-pencil.png` |
| 35 | Índia | Mumbai, Gateway of India | `mumbai-pencil.png` |
| 36 | Indonésia | Jacarta, Monumento Nacional (Monas) | `jakarta-pencil.png` |
| 37 | Irlanda | Dublin, Ha'penny Bridge e Liffey | `dublin-pencil.png` |
| 38 | Islândia | Reykjavík, Hallgrímskirkja | `reykjavik-pencil.png` |
| 39 | Itália | ✅ feita (Roma: São Pedro e Castel Sant'Angelo vistos do Tibre) | `rome-pencil.png` |
| 40 | Japão | Tóquio com o Monte Fuji ao fundo | `tokyo-pencil.png` |
| 41 | Kuwait | Cidade do Kuwait, Kuwait Towers | `kuwait-city-pencil.png` |
| 42 | Letônia | Riga, cidade velha e rio Daugava | `riga-pencil.png` |
| 43 | Liechtenstein | Vaduz, castelo e Alpes | `vaduz-pencil.png` |
| 44 | Lituânia | Vilnius, cidade velha e catedral | `vilnius-pencil.png` |
| 45 | Luxemburgo | Luxemburgo, Grund e muralhas | `luxembourg-pencil.png` |
| 46 | Malásia | Kuala Lumpur, Torres Petronas | `kuala-lumpur-pencil.png` |
| 47 | Malta | Valeta, porto e cúpula | `valletta-pencil.png` |
| 48 | Marrocos | Casablanca, Mesquita Hassan II | `casablanca-pencil.png` |
| 49 | Maurício | Port Louis com montanhas e porto | `port-louis-pencil.png` |
| 50 | México | Cidade do México, Bellas Artes | `mexico-city-pencil.png` |
| 51 | Nigéria | Lagos, skyline e lagoa | `lagos-pencil.png` |
| 52 | Noruega | Oslo, Ópera e fiorde | `oslo-pencil.png` |
| 53 | Nova Zelândia | Auckland, Sky Tower e baía | `auckland-pencil.png` |
| 54 | Omã | Mascate, Grande Mesquita e montanhas | `muscat-pencil.png` |
| 55 | Países Baixos | Amsterdã, canais e casas estreitas | `amsterdam-pencil.png` |
| 56 | Panamá | Cidade do Panamá, skyline e Casco Viejo | `panama-city-pencil.png` |
| 57 | Paraguai | Assunção, Palácio de López | `asuncion-pencil.png` |
| 58 | Peru | Lima, Plaza Mayor (ou Machu Picchu) | `lima-pencil.png` |
| 59 | Polônia | Varsóvia, cidade velha | `warsaw-pencil.png` |
| 60 | Portugal | Lisboa, Alfama e Tejo | `lisbon-pencil.png` |
| 61 | Reino Unido | Londres, Tower Bridge e Tâmisa | `london-pencil.png` |
| 62 | República Tcheca | Praga, Ponte Carlos e castelo | `prague-pencil.png` |
| 63 | Romênia | Bucareste, Palácio do Parlamento | `bucharest-pencil.png` |
| 64 | Sérvia | Belgrado, fortaleza e confluência dos rios | `belgrade-pencil.png` |
| 65 | Suécia | Estocolmo, Gamla Stan e água | `stockholm-pencil.png` |
| 66 | Suíça | Zurique, Grossmünster, lago e Alpes | `zurich-pencil.png` |
| 67 | Tailândia | Bangkok, Wat Arun e rio | `bangkok-pencil.png` |
| 68 | Tunísia | Túnis / Sidi Bou Said, casario branco e azul | `tunis-pencil.png` |
| 69 | Turquia | Istambul, Hagia Sophia e Bósforo | `istanbul-pencil.png` |
| 70 | Uruguai | Montevidéu, Palacio Salvo e rambla | `montevideo-pencil.png` |
| 71 | Venezuela | Caracas com o Ávila ao fundo | `caracas-pencil.png` |
| 72 | Vietnã | Hanói, lago Hoan Kiem e pagode | `hanoi-pencil.png` |

## Por onde começar

Como a capa nova vai a todos os estudos, convém começar pelos países com mais estudos. Cada ilustração serve a todos os estudos daquele país:

França (13) · Países Baixos (12) · Itália (9) · Brasil (9) · Dinamarca, Noruega e Suécia (8 cada) · Finlândia (7) · Reino Unido e Polônia (6 cada) · Bélgica, Espanha e Suíça (5 cada).

## Gerar pelo OpenRouter

`scripts/gerar-ilustracoes-capas.py` gera a ilustração direto da tabela acima, com a chave `OPENROUTER_API_KEY` do `.env.local`. Ele manda Viena, Paris e Estocolmo como referência de estilo, pede fundo branco e converte o branco em transparência. O resultado sai em `../agencycrm-fora-do-git/ilustracoes/` com uma prévia, para aprovar antes de ir para `assets/study-covers/`.

```
python -I scripts/gerar-ilustracoes-capas.py lisbon --variacoes 2
```

Peça sempre **uma vista única e real** (de um ponto de onde a cena existe). Cena com vários monumentos soltos, como "Coliseu e cúpulas", sai como montagem. Use `--cena "..."` para trocar a cena da tabela. Roma (02.12.2026) custou US$ 0,07 por imagem com `google/gemini-3.1-flash-image`.
