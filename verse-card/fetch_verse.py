"""Step 1 of the weekly verse-card pipeline: fetch *this Sunday's* scripture from Supabase.

It mirrors the church app exactly (see app/src/pages/Program.tsx and app/src/lib/orderLines.ts):
  - The program is one row per (church_id, service_date) in `programs`; the whole program is in `data` (jsonb).
  - The Order of Worship is `data.lines`: {"0": [...], "1": [...], ...}, each line {level, text, studyId?}.
  - The scripture item is the level-0 line whose name matches /scripture|today's verse/i
    (renamed from "Scripture Reading" to "Today's Verse"; both still match).
  - Its first level-1 line is the *reference* (e.g. "Psalm 23") and usually carries a `studyId`.
  - The verse *text* is NOT in the program. It lives in `scripture_studies.data.slides`
    (slides with kind == "passage"), joined and stripped of formatting markers — see study_text().
  - Old programs (no `lines`) keep the text inline in `data.rows` (kind == "scripture", with `text`);
    the program's own `scriptureRef`/`scriptureText` fields are the last fallback.

Reads with the service-role key, which bypasses RLS (programs and scripture_studies are team-only).

.env (never commit it):
  SUPABASE_URL=https://xxxx.supabase.co
  SUPABASE_SERVICE_ROLE_KEY=...        # service_role, not anon
  CHURCH_ID=<uuid of the church>       # optional; if omitted and there is one program for the date, it is used

Run:  python fetch_verse.py                # the coming Sunday
      python fetch_verse.py 2026-12-13    # a specific service date
Exits 0 and prints JSON {reference,text,reader,source,date} when a verse is available; exits 1 otherwise.
"""
from __future__ import annotations

import json
import os
import re
import sys
from datetime import date, timedelta

import requests
from dotenv import load_dotenv

load_dotenv()

SUPABASE_URL = (os.environ.get("SUPABASE_URL") or "").rstrip("/")
SERVICE_KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or ""
CHURCH_ID = os.environ.get("CHURCH_ID") or ""

# Same test the app uses to decide which item is the scripture item (orderLines.ts subKind),
# tolerant of a straight ' or a curly ’ apostrophe (phones autocorrect one to the other).
SCRIPTURE_ITEM = re.compile(r"scripture|today[’']?s verse", re.IGNORECASE)
# Formatting markers studyText() strips out of passage slides.
_MARKERS = re.compile(r"\*\*|~~|__|\{#?[^}]*\}|\{/\}|[\u0001-\u0003]")


def _headers() -> dict[str, str]:
    return {"apikey": SERVICE_KEY, "Authorization": f"Bearer {SERVICE_KEY}"}


def _rest(path: str, params: dict[str, str]) -> list[dict]:
    r = requests.get(f"{SUPABASE_URL}/rest/v1/{path}", params=params, headers=_headers(), timeout=30)
    r.raise_for_status()
    return r.json()


def coming_sunday(today: date | None = None) -> date:
    """The next Sunday, or today if today is Sunday (Python weekday(): Mon=0 .. Sun=6)."""
    today = today or date.today()
    return today + timedelta(days=(6 - today.weekday()) % 7)


def study_text(data: dict | None) -> str:
    """The plain verse text of a scripture study — mirrors studyText() in Program.tsx."""
    slides = (data or {}).get("slides") or []
    parts = [_MARKERS.sub("", (s.get("text") or "")).strip()
             for s in slides if s.get("kind") == "passage" and s.get("text")]
    return " ".join(p for p in parts if p)


def _scripture_from_lines(lines: dict) -> tuple[str, str | None, str] | None:
    """Return (reference, study_id, reader) from data.lines, or None if there is no scripture item."""
    for _stage, rows in sorted(lines.items(), key=lambda kv: str(kv[0])):
        for i, ln in enumerate(rows):
            if ln.get("level") == 0 and SCRIPTURE_ITEM.search(ln.get("text") or ""):
                ref, study_id, reader = "", None, ""
                for sub in rows[i + 1:]:
                    lvl = sub.get("level", 0)
                    if lvl == 0:
                        break
                    if lvl == 1 and not ref:
                        ref = (sub.get("text") or "").strip()
                        study_id = sub.get("studyId")
                    elif lvl == 2 and not reader:
                        reader = (sub.get("text") or "").strip()
                if ref:
                    return ref, study_id, reader
                return None
    return None


def _scripture_from_rows(rows: list[dict]) -> tuple[str, str, str] | None:
    """Old-format fallback: text is stored inline on the scripture row."""
    for r in rows or []:
        if r.get("kind") == "scripture":
            ref = (r.get("ref") or r.get("detail") or "").strip()
            text = (r.get("text") or "").strip()
            if ref or text:
                return ref, text, (r.get("led") or "").strip()
    return None


def _resolve_text(reference: str, study_id: str | None) -> str:
    """Get the verse text from scripture_studies, by study id first, then by matching reference."""
    for params in filter(None, [
        {"id": f"eq.{study_id}", "select": "data", "limit": "1"} if study_id else None,
        {"reference": f"eq.{reference}", "select": "data", "limit": "1",
         **({"church_id": f"eq.{CHURCH_ID}"} if CHURCH_ID else {})} if reference else None,
    ]):
        rows = _rest("scripture_studies", params)
        if rows:
            text = study_text(rows[0].get("data"))
            if text:
                return text
    return ""


def fetch_today_verse(service_date: date) -> dict | None:
    """The verse for one service date, or None when none is available."""
    params = {"service_date": f"eq.{service_date.isoformat()}", "select": "data", "limit": "1"}
    if CHURCH_ID:
        params["church_id"] = f"eq.{CHURCH_ID}"
    programs = _rest("programs", params)
    if not programs:
        return None
    data = programs[0].get("data") or {}

    reference, text, reader, source = "", "", "", ""
    found = _scripture_from_lines(data["lines"]) if isinstance(data.get("lines"), dict) else None
    if found:
        reference, study_id, reader = found
        text = _resolve_text(reference, study_id)
        source = "program.lines + scripture_studies"
    else:
        old = _scripture_from_rows(data.get("rows"))
        if old:
            reference, text, reader = old
            source = "program.rows"

    # Last resort: the program's own fallback fields.
    if not text:
        text = (data.get("scriptureText") or "").strip()
        reference = reference or (data.get("scriptureRef") or "").strip()
        if text and not source:
            source = "program.scriptureText"

    if not text and not reference:
        return None
    return {"reference": reference, "text": text, "reader": reader,
            "source": source, "date": service_date.isoformat()}


def main() -> int:
    if not SUPABASE_URL or not SERVICE_KEY:
        print("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env", file=sys.stderr)
        return 2
    target = date.fromisoformat(sys.argv[1]) if len(sys.argv) > 1 else coming_sunday()
    verse = fetch_today_verse(target)
    if not verse or not verse["text"]:
        print(f"No scripture available for {target.isoformat()}", file=sys.stderr)
        return 1
    print(json.dumps(verse, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
