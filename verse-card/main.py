"""The weekly pipeline, end to end:

  fetch this Sunday's verse (from Church Tools / Supabase)
    -> design a random card recipe (Ollama)
    -> render the card (Pillow)
    -> post it to the Facebook Page (verse as caption)
    -> record the Sunday locally so a re-run does not post twice.

Run weekly (e.g. from cron):  python main.py
  python main.py 2026-12-13   post the card for a specific service date
  python main.py --dry-run    fetch + design + render only (no posting, no record)
  python main.py --force      post even if this Sunday is already recorded
"""
from __future__ import annotations

import argparse
from datetime import date

import design
import post
import record
from fetch_verse import coming_sunday, fetch_today_verse


def caption(verse: dict) -> str:
    text, ref = verse.get("text", "").strip(), verse.get("reference", "").strip()
    return f"{text}\n\n— {ref}" if ref else text


def run(service_date: date, dry_run: bool = False, force: bool = False) -> int:
    iso = service_date.isoformat()

    if not dry_run and not force and record.has_posted(iso):
        print(f"Already posted for {iso}; nothing to do (use --force to repost).")
        return 0

    verse = fetch_today_verse(service_date)
    if not verse or not verse.get("text"):
        print(f"No scripture available for {iso}; skipping.")
        return 1
    print(f"Verse: {verse['reference']} ({verse['source']})")

    recipe = design.make_recipe(verse["reference"], verse["text"])
    from render import render_card  # imported here so --help works without Pillow installed
    image_path = render_card(verse, recipe, f"out/{iso}.png")
    print(f"Rendered {image_path}")

    if dry_run:
        print("Dry run: not posting.")
        return 0

    result = post.post_photo(image_path, caption(verse))
    post_id = result.get("post_id") or result.get("id", "")
    print(f"Posted to Facebook: {post_id}")

    record.mark_posted(iso, {"reference": verse["reference"], "post_id": post_id, "image": image_path})
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description="Weekly verse-card pipeline.")
    ap.add_argument("date", nargs="?", help="service date YYYY-MM-DD (default: the coming Sunday)")
    ap.add_argument("--dry-run", action="store_true", help="fetch, design and render only; do not post or record")
    ap.add_argument("--force", action="store_true", help="post even if this date is already recorded")
    args = ap.parse_args()
    target = date.fromisoformat(args.date) if args.date else coming_sunday()
    return run(target, dry_run=args.dry_run, force=args.force)


if __name__ == "__main__":
    raise SystemExit(main())
