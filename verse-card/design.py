"""Step 2: ask a local Ollama model for a random card design, as a validated JSON recipe.

Ollama output is untrusted and varies, so the recipe is strictly validated: every colour must be
a hex string, every position/size is clamped to the canvas (0..1), shapes are capped, and the text
colour is forced to meet a minimum contrast against the background so the verse stays readable.
If Ollama is unreachable or returns junk, a locally-curated random recipe is used instead, so the
pipeline always produces a card.
"""
from __future__ import annotations

import json
import os
import random
import re

import requests

OLLAMA_URL = (os.environ.get("OLLAMA_URL") or "http://localhost:11434").rstrip("/")
OLLAMA_MODEL = os.environ.get("OLLAMA_MODEL") or "llama3.2"

_HEX = re.compile(r"^#(?:[0-9a-fA-F]{6})$")
MAX_SHAPES = 6

# Curated palettes (bg, text, accent) used as the fallback and to sanity-check Ollama's output.
_PALETTES = [
    ("#1D503A", "#FAF5EE", "#C7A24A"),  # emerald / eggshell / gold (church colours)
    ("#0E1726", "#F3F6FB", "#6EA8FE"),  # deep navy
    ("#4A1D2F", "#F7EFE9", "#E0A458"),  # burgundy
    ("#F4ECD8", "#2A2118", "#9C5B2E"),  # warm cream
    ("#13343B", "#EAF4F4", "#E8A33D"),  # teal
    ("#2B2D42", "#EDF2F4", "#EF8354"),  # slate / coral
]


def _clamp(v: float, lo: float = 0.0, hi: float = 1.0) -> float:
    try:
        return max(lo, min(hi, float(v)))
    except (TypeError, ValueError):
        return lo


def _hex_or(default: str, value) -> str:
    return value if isinstance(value, str) and _HEX.match(value) else default


def _luminance(hex_color: str) -> float:
    r, g, b = (int(hex_color[i:i + 2], 16) / 255 for i in (1, 3, 5))
    f = lambda c: c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)


def _contrast(a: str, b: str) -> float:
    la, lb = _luminance(a), _luminance(b)
    hi, lo = max(la, lb), min(la, lb)
    return (hi + 0.05) / (lo + 0.05)


def _readable_text(bg: str, wanted: str) -> str:
    """Keep the wanted text colour if it reads well on bg; otherwise pick black or white."""
    if _contrast(bg, wanted) >= 4.5:
        return wanted
    return "#FFFFFF" if _luminance(bg) < 0.4 else "#111111"


def _default_recipe() -> dict:
    bg, text, accent = random.choice(_PALETTES)
    shapes = []
    for _ in range(random.randint(1, 4)):
        shapes.append({
            "kind": random.choice(["circle", "circle", "rect", "line"]),
            "color": accent,
            "x": round(random.uniform(0, 1), 3), "y": round(random.uniform(0, 1), 3),
            "w": round(random.uniform(0.1, 0.5), 3), "h": round(random.uniform(0.1, 0.5), 3),
            "opacity": round(random.uniform(0.08, 0.28), 3),
        })
    return {
        "background": {"type": random.choice(["solid", "gradient"]), "colors": [bg, text if random.random() < 0.3 else accent], "angle": random.randint(0, 360)},
        "text_color": text, "accent_color": accent,
        "font": random.choice(["serif", "sans"]),
        "align": random.choice(["left", "center"]),
        "verse_position": random.choice(["top", "center"]),
        "shapes": shapes,
    }


def _sanitize(recipe: dict) -> dict:
    """Coerce any recipe (from Ollama) into a safe, renderable shape."""
    base = _default_recipe()
    if not isinstance(recipe, dict):
        return base
    bg_in = recipe.get("background") if isinstance(recipe.get("background"), dict) else {}
    colors = [c for c in (bg_in.get("colors") or []) if isinstance(c, str) and _HEX.match(c)]
    if not colors:
        colors = base["background"]["colors"]
    bg_main = colors[0]
    text_color = _readable_text(bg_main, _hex_or(base["text_color"], recipe.get("text_color")))
    accent = _hex_or(base["accent_color"], recipe.get("accent_color"))

    shapes = []
    for s in (recipe.get("shapes") or [])[:MAX_SHAPES]:
        if not isinstance(s, dict):
            continue
        shapes.append({
            "kind": s.get("kind") if s.get("kind") in ("circle", "rect", "line") else "circle",
            "color": _hex_or(accent, s.get("color")),
            "x": _clamp(s.get("x", 0.5)), "y": _clamp(s.get("y", 0.5)),
            "w": _clamp(s.get("w", 0.3), 0.02, 1.0), "h": _clamp(s.get("h", 0.3), 0.02, 1.0),
            "opacity": _clamp(s.get("opacity", 0.2), 0.03, 0.5),
        })
    return {
        "background": {
            "type": "gradient" if bg_in.get("type") == "gradient" else "solid",
            "colors": colors[:2] if len(colors) >= 2 else [bg_main, accent],
            "angle": int(_clamp(bg_in.get("angle", 0), 0, 360)),
        },
        "text_color": text_color,
        "accent_color": accent,
        "font": recipe.get("font") if recipe.get("font") in ("serif", "sans") else base["font"],
        "align": recipe.get("align") if recipe.get("align") in ("left", "center") else base["align"],
        "verse_position": recipe.get("verse_position") if recipe.get("verse_position") in ("top", "center") else base["verse_position"],
        "shapes": shapes or base["shapes"],
    }


def _ask_ollama(reference: str, text: str) -> dict | None:
    prompt = (
        "You design a square social-media card for a Bible verse. Reply with ONLY a JSON object, "
        "no prose. Pick a tasteful, varied colour scheme and a few subtle background shapes. Shape "
        "x,y,w,h and opacity are fractions from 0 to 1. Keep the text highly readable against the "
        "background. Schema: {\"background\":{\"type\":\"solid|gradient\",\"colors\":[\"#RRGGBB\"],"
        "\"angle\":0-360},\"text_color\":\"#RRGGBB\",\"accent_color\":\"#RRGGBB\",\"font\":\"serif|sans\","
        "\"align\":\"left|center\",\"verse_position\":\"top|center\",\"shapes\":[{\"kind\":\"circle|rect|line\","
        "\"color\":\"#RRGGBB\",\"x\":0.0,\"y\":0.0,\"w\":0.0,\"h\":0.0,\"opacity\":0.0}]}\n"
        f"Verse reference: {reference}\nVerse (first 120 chars): {text[:120]}"
    )
    try:
        r = requests.post(
            f"{OLLAMA_URL}/api/generate",
            json={"model": OLLAMA_MODEL, "prompt": prompt, "format": "json", "stream": False,
                  "options": {"temperature": 1.0}},
            timeout=120,
        )
        r.raise_for_status()
        return json.loads(r.json().get("response") or "{}")
    except (requests.RequestException, json.JSONDecodeError, ValueError):
        return None


def make_recipe(reference: str = "", text: str = "") -> dict:
    """A validated, renderable design recipe. Uses Ollama when available, else a curated random one."""
    raw = _ask_ollama(reference, text)
    return _sanitize(raw) if raw is not None else _default_recipe()


if __name__ == "__main__":
    print(json.dumps(make_recipe("Psalm 23", "The Lord is my shepherd."), indent=2))
