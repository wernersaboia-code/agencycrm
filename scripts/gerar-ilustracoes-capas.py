"""Gera as ilustrações de cidade das capas v2 pelo OpenRouter.

Lê a cena de cada país na tabela de `docs/ilustracoes-capas-paises.md`, manda o
prompt base junto com ilustrações já aprovadas como referência de estilo, e
grava o PNG pronto para `padronizar-capas-estudos.py`: 1536×1024, fundo
transparente.

A transparência sai do branco: os modelos de imagem não devolvem canal alfa
(foi assim que o xadrez veio "desenhado" em Amsterdã). Então o pedido é de
fundo branco puro, e o branco vira alfa ("unmultiply"): cada pixel perde a
parte branca e guarda só a tinta. Sobre o branco da capa, o resultado é
idêntico ao original, e as aguadas suaves da aquarela não viram um recorte
duro.

Por padrão grava FORA do repositório (`../agencycrm-fora-do-git/ilustracoes/`)
para aprovação. `--salvar` grava direto em `assets/study-covers/`.

A chave vem de OPENROUTER_API_KEY (variável de ambiente ou .env.local). Ela
nunca é impressa.

uso:
  python -I scripts/gerar-ilustracoes-capas.py rome
  python -I scripts/gerar-ilustracoes-capas.py rome lisbon --modelo google/gemini-3-pro-image --variacoes 2
"""
from __future__ import annotations

import argparse
import base64
import io
import json
import os
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path

from PIL import Image

REPO = Path(__file__).resolve().parent.parent
DOC = REPO / "docs/ilustracoes-capas-paises.md"
ASSETS = REPO / "assets/study-covers"
FORA = REPO.parent / "agencycrm-fora-do-git/ilustracoes"
TAMANHO = (1536, 1024)
REFERENCIAS_PADRAO = ["vienna", "paris", "stockholm"]
MODELO_PADRAO = "google/gemini-3.1-flash-image"

PROMPT = """Create a new illustration for the same series as the reference images.
Match their drawing style exactly: detailed pencil and ink architectural drawing, soft blue and grey-blue watercolour washes, ivory-white buildings, trees in blue tones, the same line weight and level of detail. Do NOT copy the buildings of the references; they only show the style.

Subject: {cena}. The landmarks must be recognisable and architecturally accurate, drawn as one coherent, realistic view from a single viewpoint (not a collage or montage of separate monuments).

Composition: wide panoramic 3:2 landscape. The scene occupies only the LOWER HALF of the frame; the upper half is completely empty, plain white. The left, right and bottom edges fade softly into white (vignette), no frame, no hard edges.
Background: pure solid white (#FFFFFF) everywhere outside the drawing. No paper texture, no checkerboard, no shadow, no border.
Palette: cool blues and grey-blues close to navy #003048 only. No saturated colours, no warm tones.
Forbidden: any text, letters, readable signs, logos, flags, watermarks, people in focus."""


def chave() -> str:
    if os.environ.get("OPENROUTER_API_KEY"):
        return os.environ["OPENROUTER_API_KEY"].strip()
    for nome in (".env.local", ".env"):
        f = REPO / nome
        if f.exists():
            for linha in f.read_text(encoding="utf-8").splitlines():
                if linha.strip().startswith("OPENROUTER_API_KEY="):
                    return linha.split("=", 1)[1].strip().strip('"').strip("'")
    sys.exit("OPENROUTER_API_KEY não encontrada (nem no ambiente, nem no .env.local).")


def cenas() -> dict[str, tuple[str, str]]:
    """{'rome': ('Itália', 'Roma, Coliseu e cúpulas'), ...} a partir da tabela do doc."""
    saida = {}
    for linha in DOC.read_text(encoding="utf-8").splitlines():
        m = re.match(r"\|\s*\d+\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*`([a-z0-9-]+)-pencil\.png`\s*\|", linha)
        if m:
            saida[m.group(3)] = (m.group(1), m.group(2))
    return saida


def data_url(caminho: Path, lado: int = 768) -> str:
    """Referência reduzida e achatada sobre branco: o estilo basta, e poupa tokens."""
    im = Image.open(caminho).convert("RGBA")
    im.thumbnail((lado, lado))
    fundo = Image.new("RGBA", im.size, (255, 255, 255, 255))
    fundo.alpha_composite(im)
    buf = io.BytesIO()
    fundo.convert("RGB").save(buf, "JPEG", quality=88)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()


def pedir(modelo: str, prompt: str, refs: list[Path], key: str) -> tuple[Image.Image, dict]:
    conteudo = [{"type": "text", "text": prompt}]
    conteudo += [{"type": "image_url", "image_url": {"url": data_url(r)}} for r in refs]
    corpo = {
        "model": modelo,
        "messages": [{"role": "user", "content": conteudo}],
        "modalities": ["image", "text"],
        "image_config": {"aspect_ratio": "3:2"},
    }
    req = urllib.request.Request(
        "https://openrouter.ai/api/v1/chat/completions",
        data=json.dumps(corpo).encode(),
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json",
                 "X-Title": "capas-estudos"},
    )
    try:
        resp = json.load(urllib.request.urlopen(req, timeout=300))
    except urllib.error.HTTPError as err:
        raise RuntimeError(f"HTTP {err.code}: {err.read().decode(errors='replace')[:500]}") from None
    msg = resp["choices"][0]["message"]
    imagens = msg.get("images") or []
    if not imagens:
        raise RuntimeError(f"o modelo não devolveu imagem. Texto: {str(msg.get('content'))[:300]}")
    url = imagens[0]["image_url"]["url"]
    bruto = base64.b64decode(url.split(",", 1)[1])
    return Image.open(io.BytesIO(bruto)), resp.get("usage", {})


def branco_para_alfa(im: Image.Image) -> Image.Image:
    """Tira o branco do fundo: alfa = quanto o pixel se afasta do branco."""
    im = im.convert("RGB").resize(TAMANHO, Image.LANCZOS)
    px = im.load()
    out = Image.new("RGBA", im.size)
    po = out.load()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            # Quase branco (ruído de compressão) vira transparente de vez.
            a = 255 - min(r, g, b)
            if a < 8:
                po[x, y] = (255, 255, 255, 0)
                continue
            f = 255 / a
            po[x, y] = (round(255 - (255 - r) * f), round(255 - (255 - g) * f), round(255 - (255 - b) * f), a)
    return out


def previa(imagens: list[tuple[str, Image.Image]], destino: Path) -> None:
    """Folha para aprovação: cada imagem sobre o branco da capa (#FCFDFE)."""
    w, h = 768, 512
    folha = Image.new("RGB", (w, (h + 30) * len(imagens)), "#888888")
    for i, (_, im) in enumerate(imagens):
        fundo = Image.new("RGBA", TAMANHO, (252, 253, 254, 255))
        fundo.alpha_composite(im)
        folha.paste(fundo.convert("RGB").resize((w, h)), (0, i * (h + 30)))
    folha.save(destino, quality=88)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("cidades", nargs="+", help="nome do arquivo sem -pencil.png (ex.: rome)")
    ap.add_argument("--modelo", default=MODELO_PADRAO)
    ap.add_argument("--referencias", nargs="+", default=REFERENCIAS_PADRAO)
    ap.add_argument("--variacoes", type=int, default=1)
    ap.add_argument("--cena", help="substitui a cena da tabela (só com uma cidade)")
    ap.add_argument("--salvar", action="store_true", help="grava direto em assets/study-covers/")
    args = ap.parse_args()

    key = chave()
    tabela = cenas()
    refs = [ASSETS / f"{r}-pencil.png" for r in args.referencias]
    for r in refs:
        if not r.exists():
            sys.exit(f"referência não encontrada: {r}")
    pasta = ASSETS if args.salvar else FORA
    pasta.mkdir(parents=True, exist_ok=True)

    geradas = []
    for cidade in args.cidades:
        if args.cena:
            cena = args.cena
        elif cidade in tabela:
            cena = tabela[cidade][1]
        else:
            sys.exit(f"'{cidade}' não está na tabela do doc; passe --cena")
        for v in range(1, args.variacoes + 1):
            sufixo = "" if args.variacoes == 1 else f"-v{v}"
            try:
                im, uso = pedir(args.modelo, PROMPT.format(cena=cena), refs, key)
            except Exception as exc:  # segue com as outras e relata
                print(f"FALHOU {cidade}{sufixo}: {exc}")
                continue
            FORA.mkdir(parents=True, exist_ok=True)
            im.save(FORA / f"{cidade}-pencil{sufixo}.bruto.png")  # o que o modelo devolveu, sem tratamento
            final = branco_para_alfa(im)
            destino = pasta / f"{cidade}-pencil{sufixo}.png"
            final.save(destino)
            geradas.append((destino.stem, final))
            print(f"OK {destino}  (original {im.size[0]}×{im.size[1]}; tokens {uso.get('total_tokens', '?')}; custo {uso.get('cost', '?')})")

    if geradas:
        p = FORA / f"previa-{'-'.join(args.cidades)}.jpg"
        FORA.mkdir(parents=True, exist_ok=True)
        previa(geradas, p)
        print("prévia:", p)


if __name__ == "__main__":
    main()
