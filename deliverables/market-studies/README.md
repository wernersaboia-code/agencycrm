# Modelo visual dos estudos Easy Prospect

## Direção

- Capa A4 clara, título azul-marinho, subtítulo azul, filete amarelo e ilustração arquitetônica em traço de lápis.
- Imagem do país usada como ilustração editorial, sem texto embutido.
- Cabeçalho de marca, filetes e margem lateral discretos nas páginas internas.
- O estudo original continua integralmente após a nova capa, inclusive números de página e links.

## Aplicar a outros estudos

O script [`scripts/padronizar-capas-estudos.py`](../../scripts/padronizar-capas-estudos.py) recebe um PDF existente e uma ilustração PNG com fundo transparente (uma por país, cerca de 1536 × 1024, cena na metade de baixo). Título, subtítulo e data são lidos da capa original; `--title`, `--subtitle` e `--date` servem para corrigir quando a leitura errar. Exemplo:

```powershell
& 'C:\Users\werne\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe' -I scripts/padronizar-capas-estudos.py `
  'origem.pdf' 'destino_premium.pdf' `
  --country 'Austria' --sector 'Baby & Toddler Products' --sector-key baby_toddler_products `
  --illustration 'assets\study-covers\vienna-pencil.png'
```

`--sector-key` escolhe a cor de destaque do setor (tabela `SECTOR_ACCENTS` no script); `--lang pt|es` traduz o rótulo da capa. Piloto da capa v2 (15/11): `Baby_Toddler_Products_Austria_capa_v2_piloto.pdf`.

O script verifica a quantidade de páginas e compara o texto extraído de cada página original com o resultado. A capa é desenhada em vetor (título pesquisável) e não altera o miolo. Para uma revisão completa da tipografia e das tabelas internas, será necessário reconstruir o arquivo a partir da fonte editável do estudo; o PDF final não fornece essa estrutura de edição com segurança.
