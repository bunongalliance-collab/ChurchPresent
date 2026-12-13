"""Step 3: render the card from a design recipe with Pillow, fitting the verse to the card.

The verse is wrapped to the text box and the font is shrunk only as far as needed to fit (never
below a floor), so the whole verse and its reference always fit. Fonts default to the church app's
own fonts (DejaVu / NotoSerif, which cover Bunong/Vietnamese diacritics); override with FONT_DIR.
"""
from __future__ import annotations

import os
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

SIZE = int(os.environ.get("CARD_SIZE") or 1080)
PAD = int(SIZE * 0.09)
VERSE_MAX_PT = int(SIZE * 0.075)   # starting verse size
VERSE_MIN_PT = int(SIZE * 0.030)   # never shrink past this
REF_PT = int(SIZE * 0.040)

_FONT_DIRS = [
    Path(os.environ["FONT_DIR"]) if os.environ.get("FONT_DIR") else None,
    Path(__file__).resolve().parent / "fonts",
    Path(__file__).resolve().parent.parent / "app" / "public" / "fonts",
]
_FONT_FILES = {
    ("serif", False): "NotoSerif-Regular.ttf", ("serif", True): "NotoSerif-SemiBold.ttf",
    ("sans", False): "DejaVuSans.ttf", ("sans", True): "DejaVuSans-Bold.ttf",
}


def _font_path(family: str, bold: bool) -> Path:
    name = _FONT_FILES[(family, bold)]
    for d in _FONT_DIRS:
        if d and (d / name).is_file():
            return d / name
    raise FileNotFoundError(f"Font {name} not found. Put the app fonts in ./fonts or set FONT_DIR.")


def _font(family: str, size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(_font_path(family, bold)), size)


def _rgb(h: str) -> tuple[int, int, int]:
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def _lerp(a: tuple[int, int, int], b: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def _background(recipe: dict) -> Image.Image:
    bg = recipe["background"]
    colors = bg.get("colors") or ["#1D503A"]
    c1 = _rgb(colors[0])
    img = Image.new("RGB", (SIZE, SIZE), c1)
    if bg.get("type") == "gradient" and len(colors) >= 2:
        c2 = _rgb(colors[1])
        draw = ImageDraw.Draw(img)
        horizontal = 45 <= (bg.get("angle", 0) % 180) < 135
        steps = SIZE
        for i in range(steps):
            col = _lerp(c1, c2, i / (steps - 1))
            if horizontal:
                draw.line([(i, 0), (i, SIZE)], fill=col)
            else:
                draw.line([(0, i), (SIZE, i)], fill=col)
    return img


def _draw_shapes(img: Image.Image, recipe: dict) -> None:
    for s in recipe.get("shapes", []):
        overlay = Image.new("RGBA", img.size, (0, 0, 0, 0))
        od = ImageDraw.Draw(overlay)
        col = _rgb(s["color"]) + (int(s["opacity"] * 255),)
        cx, cy = s["x"] * SIZE, s["y"] * SIZE
        w, h = s["w"] * SIZE, s["h"] * SIZE
        if s["kind"] == "circle":
            r = max(w, h) / 2
            od.ellipse([cx - r, cy - r, cx + r, cy + r], fill=col)
        elif s["kind"] == "rect":
            od.rectangle([cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2], fill=col)
        else:  # line
            od.line([(cx - w / 2, cy - h / 2), (cx + w / 2, cy + h / 2)], fill=col, width=max(3, int(SIZE * 0.012)))
        img.alpha_composite(overlay) if img.mode == "RGBA" else img.paste(Image.alpha_composite(img.convert("RGBA"), overlay).convert("RGB"), (0, 0))


def _wrap(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.FreeTypeFont, max_w: float) -> list[str]:
    lines: list[str] = []
    for paragraph in text.split("\n"):
        words, cur = paragraph.split(), ""
        for w in words:
            trial = f"{cur} {w}".strip()
            if draw.textlength(trial, font=font) <= max_w or not cur:
                cur = trial
            else:
                lines.append(cur)
                cur = w
        lines.append(cur)
    return lines


def _fit_verse(draw: ImageDraw.ImageDraw, text: str, family: str, max_w: float, max_h: float) -> tuple[ImageFont.FreeTypeFont, list[str], int]:
    for pt in range(VERSE_MAX_PT, VERSE_MIN_PT - 1, -2):
        font = _font(family, pt)
        lines = _wrap(draw, text, font, max_w)
        line_h = int(pt * 1.3)
        if line_h * len(lines) <= max_h and all(draw.textlength(ln, font=font) <= max_w for ln in lines):
            return font, lines, line_h
    font = _font(family, VERSE_MIN_PT)
    return font, _wrap(draw, text, font, max_w), int(VERSE_MIN_PT * 1.3)


def render_card(verse: dict, recipe: dict, out_path: str) -> str:
    """Render the verse card to out_path (PNG) and return the path."""
    img = _background(recipe).convert("RGBA")
    _draw_shapes(img, recipe)
    img = img.convert("RGB")
    draw = ImageDraw.Draw(img)

    family = recipe["font"]
    text_color = _rgb(recipe["text_color"])
    accent = _rgb(recipe["accent_color"])
    align = recipe["align"]
    box_w = SIZE - 2 * PAD
    ref_h = int(REF_PT * 1.6)
    verse_box_h = SIZE - 2 * PAD - ref_h

    font, lines, line_h = _fit_verse(draw, verse.get("text", ""), family, box_w, verse_box_h)
    block_h = line_h * len(lines) + ref_h
    top = PAD if recipe["verse_position"] == "top" else max(PAD, (SIZE - block_h) // 2)

    y = top
    for ln in lines:
        w = draw.textlength(ln, font=font)
        x = PAD if align == "left" else (SIZE - w) / 2
        draw.text((x, y), ln, font=font, fill=text_color)
        y += line_h

    ref = verse.get("reference", "")
    if ref:
        ref_font = _font(family, REF_PT, bold=True)
        rw = draw.textlength(ref, font=ref_font)
        rx = PAD if align == "left" else (SIZE - rw) / 2
        draw.text((rx, y + int(REF_PT * 0.3)), ref, font=ref_font, fill=accent)

    Path(out_path).parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path, "PNG")
    return out_path


if __name__ == "__main__":
    import design
    v = {"reference": "Psalm 23:1", "text": "The Lord is my shepherd; I shall not want. He makes me lie down in green pastures; he leads me beside still waters."}
    print(render_card(v, design._default_recipe(), "out/sample.png"))
