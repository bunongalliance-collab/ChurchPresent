"""Step 5: record which Sundays have been posted, in a local file, so a re-run never double-posts.

Kept local (posted.json next to the script), not in Supabase, so the pipeline stays separate from
Church Tools.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

_FILE = Path(__file__).resolve().parent / "posted.json"


def _load() -> dict:
    try:
        return json.loads(_FILE.read_text())
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


def has_posted(service_date: str) -> bool:
    return service_date in _load()


def mark_posted(service_date: str, info: dict) -> None:
    data = _load()
    data[service_date] = {"posted_at": datetime.now(timezone.utc).isoformat(), **info}
    _FILE.write_text(json.dumps(data, ensure_ascii=False, indent=2))
