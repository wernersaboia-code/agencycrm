"""Apply the Easy Prospect study cover and page frame to an existing PDF.

The cover is drawn as vector text over a country illustration, so the title is
sharp at any zoom, searchable and light. All source pages remain searchable and
their extracted wording is preserved exactly: the interior frame is purely
graphical and does not rewrite any study content.

Title, subtitle and date are read from the source cover unless given on the
command line. What changes from study to study is the illustration (one per
country), the sector label and the sector accent colour.
"""

from __future__ import annotations

import argparse
import html
import importlib.util
import sys
from io import BytesIO
from pathlib import Path

import pdfplumber
from PIL import Image, ImageDraw, ImageFont
from pypdf import PdfReader, PdfWriter
from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.platypus import Paragraph


NAVY = "#003048"
BLUE = "#184890"
PAPER = "#FCFDFE"
HAIRLINE = "#CBD9E9"
GOLD = "#F0C018"
FONTS = Path("C:/Windows/Fonts")
ROOT = Path(__file__).resolve().parent.parent
SITE = "www.easyprospect.com.br"

# One accent per sector (keys are the catalogue's industry slugs). The accent is
# only ever a rule or a block, never text, so contrast with the paper is free.
SECTOR_ACCENTS = {
    "baby_toddler_products": "#F0C018",
    "horeca": "#C8553D",
    "fmcg": "#2F8F6B",
    "toys": "#E8872B",
    "fashion": "#8E5BA8",
    "otc_consumer_health_products": "#2A9DB5",
}

A4_W, A4_H = A4
MARGIN = 48
BAND = 54          # navy footer band
SCENE_TOP = 480    # the illustration never rises above this height


def editorial():
    """The editorial script, which already knows how to read a source cover."""
    spec = importlib.util.spec_from_file_location(
        "redesign_market_study", Path(__file__).with_name("redesign-market-study.py"))
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module  # dataclasses look the module up by name
    spec.loader.exec_module(module)
    return module


def register_fonts() -> None:
    for alias, filename in [("Segoe", "segoeui.ttf"), ("SegoeBold", "segoeuib.ttf"),
                            ("SegoeSemi", "seguisb.ttf")]:
        pdfmetrics.registerFont(TTFont(alias, str(FONTS / filename)))


def font(name: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(FONTS / name), size)


def brand_mark(size: int) -> Image.Image:
    """Extract the colored emblem from its original light-grey square."""
    logo = Image.open(ROOT / "public/logo-icon.png").convert("RGBA")
    pixels = logo.load()
    for y in range(logo.height):
        for x in range(logo.width):
            red, green, blue, _ = pixels[x, y]
            if min(red, green, blue) > 168 and max(red, green, blue) - min(red, green, blue) < 38:
                pixels[x, y] = (red, green, blue, 0)
    logo.thumbnail((size, size), Image.Resampling.LANCZOS)
    return logo


def tracked(canv, x: float, y: float, value: str, face: str, size: float, fill,
            spacing: float, align: str = "left") -> None:
    """Letter-spaced line; `align="right"` ends it at x."""
    width = pdfmetrics.stringWidth(value, face, size) + spacing * (len(value) - 1)
    text = canv.beginText(x - width if align == "right" else x, y)
    text.setFont(face, size)
    text.setFillColor(fill)
    text.setCharSpace(spacing)
    text.textOut(value)
    text.setCharSpace(0)  # otherwise the spacing leaks into the paragraphs drawn next
    canv.drawText(text)


def scene(illustration: Path) -> tuple[ImageReader, float]:
    """The illustration flattened on the paper colour, and its height / width.

    Flattening lets it go in as JPEG: the transparent PNG alone weighed 2.4 MB
    in every study.
    """
    art = Image.open(illustration).convert("RGBA")
    art = art.crop(art.getchannel("A").getbbox())
    flat = Image.new("RGBA", art.size, PAPER)
    flat.alpha_composite(art)
    data = BytesIO()
    flat.convert("RGB").save(data, format="JPEG", quality=90, optimize=True)
    data.seek(0)
    return ImageReader(data), art.height / art.width


def draw_cover(canv, width: float, height: float, *, title: str, subtitle: str, date: str,
               country: str, sector: str, accent: str, kicker: str, illustration: Path) -> None:
    # Laid out on A4 and scaled to the page size of the study.
    canv.saveState()
    canv.scale(width / A4_W, height / A4_H)
    w, h = A4_W, A4_H
    canv.setFillColor(HexColor(PAPER))
    canv.rect(0, 0, w, h, fill=1, stroke=0)

    # Illustration: full bleed left and right, standing on the footer band.
    image, ratio = scene(illustration)
    scene_w = w + 44
    scene_h = scene_w * ratio
    if scene_h > SCENE_TOP - BAND:
        scene_h = SCENE_TOP - BAND
        scene_w = scene_h / ratio
    canv.drawImage(image, (w - scene_w) / 2, BAND + 4, width=scene_w, height=scene_h)

    # Brand line.
    canv.drawImage(ImageReader(brand_mark(160)), MARGIN, h - 74, width=26, height=26, mask="auto")
    canv.setFont("SegoeBold", 15)
    canv.setFillColor(HexColor(NAVY))
    canv.drawString(MARGIN + 34, h - 66, "easy prospect")
    tracked(canv, w - MARGIN, h - 64, kicker, "SegoeBold", 6.8, HexColor(BLUE), 1.3, "right")
    canv.setFillColor(HexColor(HAIRLINE))
    canv.rect(MARGIN, h - 90, w - 2 * MARGIN, 0.9, fill=1, stroke=0)

    # Sector and country, then the title block.
    top = h - 148
    canv.setFillColor(HexColor(accent))
    canv.rect(MARGIN, top, 7, 7, fill=1, stroke=0)
    tracked(canv, MARGIN + 15, top + 0.5, f"{sector}  ·  {country}".upper(),
            "SegoeBold", 8.4, HexColor(BLUE), 1.5)

    text_w = w - 2 * MARGIN
    for size in (37, 33, 29, 26):
        heading = Paragraph(html.escape(title, quote=False), ParagraphStyle(
            "Cover title", fontName="SegoeBold", fontSize=size, leading=size * 1.14,
            textColor=HexColor(NAVY)))
        _, title_h = heading.wrap(text_w, 400)
        lead = Paragraph(html.escape(subtitle, quote=False), ParagraphStyle(
            "Cover subtitle", fontName="Segoe", fontSize=12.6, leading=18.6,
            textColor=HexColor(BLUE)))
        _, lead_h = lead.wrap(text_w * 0.92, 300)
        bottom = top - 18 - title_h - 40 - lead_h
        # Keep the text clear of the skyline; a long title steps down in size.
        if bottom >= SCENE_TOP - 34 or size == 26:
            break
    heading.drawOn(canv, MARGIN, top - 18 - title_h)
    canv.setFillColor(HexColor(accent))
    canv.rect(MARGIN, top - 18 - title_h - 19, 118, 3.4, fill=1, stroke=0)
    lead.drawOn(canv, MARGIN, bottom)

    # Footer band: edition on the left, site on the right.
    canv.setFillColor(HexColor(NAVY))
    canv.rect(0, 0, w, BAND, fill=1, stroke=0)
    canv.setFillColor(HexColor(accent))
    canv.rect(0, BAND, MARGIN + 118, 3.4, fill=1, stroke=0)
    canv.setFillColor(white)
    canv.setFont("SegoeSemi", 9.4)
    canv.drawString(MARGIN, 22, date)
    canv.setFont("Segoe", 9)
    canv.setFillColor(HexColor("#C9D8E6"))
    canv.drawRightString(w - MARGIN, 22, SITE)
    canv.restoreState()


def interior_frame(width: float, height: float) -> BytesIO:
    buffer = BytesIO()
    layer = canvas.Canvas(buffer, pagesize=(width, height), pageCompression=1)
    layer.setFillColor(HexColor(NAVY))
    layer.rect(0, 0, 3, height, fill=1, stroke=0)
    layer.setFillColor(HexColor(GOLD))
    layer.rect(0, height - 7, 48, 7, fill=1, stroke=0)
    layer.setFillColor(HexColor(BLUE))
    layer.rect(width - 48, height - 7, 48, 7, fill=1, stroke=0)
    layer.rect(31, height - 50, width - 62, 0.6, fill=1, stroke=0)
    layer.rect(31, 16, width - 62, 0.6, fill=1, stroke=0)
    header = Image.new("RGBA", (490, 80), (255, 255, 255, 0))
    header.alpha_composite(brand_mark(64), (0, 5))
    ImageDraw.Draw(header).text((79, 18), "easy prospect", font=font("segoeuib.ttf", 36), fill=NAVY)
    layer.drawImage(ImageReader(header), 31, height - 43, width=120, height=20, mask="auto")
    layer.showPage()
    layer.save()
    buffer.seek(0)
    return buffer


def add_cover(source: Path, destination: Path, *, country: str, sector: str, illustration: Path,
              accent: str = GOLD, lang: str = "en", title: str | None = None,
              subtitle: str | None = None, date: str | None = None) -> None:
    register_fonts()
    reader = editorial()
    with pdfplumber.open(source) as pdf:
        found = reader.read_cover(pdf.pages[reader.find_cover(pdf)])
    title = title or found["title"]
    subtitle = subtitle or found["subtitle"]
    date = date or found["date_label"]

    original = PdfReader(str(source))
    first = original.pages[0].mediabox
    width, height = float(first.width), float(first.height)
    pdf = BytesIO()
    page = canvas.Canvas(pdf, pagesize=(width, height), pageCompression=1)
    draw_cover(page, width, height, title=title, subtitle=subtitle, date=date, country=country,
               sector=sector, accent=accent, kicker=reader.LABELS[lang]["kicker"],
               illustration=illustration)
    page.showPage()
    page.save()
    pdf.seek(0)

    writer = PdfWriter()
    writer.add_page(PdfReader(pdf).pages[0])
    for source_page in original.pages:
        copied = writer.add_page(source_page)
        frame = PdfReader(interior_frame(float(source_page.mediabox.width),
                                         float(source_page.mediabox.height))).pages[0]
        copied.merge_page(frame)
    writer.add_metadata({"/Title": title, "/Author": "Easy Prospect"})
    writer.add_outline_item(title, 0)
    destination.parent.mkdir(parents=True, exist_ok=True)
    writer.compress_identical_objects()  # the page frame is the same on every page
    with destination.open("wb") as output:
        writer.write(output)

    result = PdfReader(str(destination))
    assert len(result.pages) == len(original.pages) + 1
    for before, after in zip(original.pages, result.pages[1:]):
        # pypdf appends one trailing newline when it merges a graphics-only page.
        assert (before.extract_text() or "").rstrip("\n") == (after.extract_text() or "").rstrip("\n"), \
            "Source wording changed"
    print(f"Created {destination}: {len(result.pages)} pages, "
          f"{destination.stat().st_size / 1024:.0f} KB | title: {title!r} | date: {date!r}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--country", required=True, help="country name as shown on the cover")
    parser.add_argument("--sector", required=True, help="sector name as shown on the cover")
    parser.add_argument("--sector-key", default="", help=f"one of: {', '.join(SECTOR_ACCENTS)}")
    parser.add_argument("--illustration", required=True, type=Path)
    parser.add_argument("--lang", choices=["en", "pt", "es", "fr", "it", "nl", "de"], default="en")
    parser.add_argument("--title", help="default: read from the source cover")
    parser.add_argument("--subtitle", help="default: read from the source cover")
    parser.add_argument("--date", help="default: read from the source cover")
    args = parser.parse_args()
    add_cover(args.source, args.destination, country=args.country, sector=args.sector,
              illustration=args.illustration, accent=SECTOR_ACCENTS.get(args.sector_key, GOLD),
              lang=args.lang, title=args.title, subtitle=args.subtitle, date=args.date)


if __name__ == "__main__":
    main()
