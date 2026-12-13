# Weekly verse card

A small **local, offline** Python pipeline (separate from the Church Tools app). Once a week it:

1. **fetch** this Sunday's scripture from Church Tools (Supabase) — `fetch_verse.py`
2. **design** a random card recipe with a local **Ollama** model — `design.py`
3. **render** the card with Pillow, fitting the verse — `render.py`
4. **post** it to a Facebook Page with the verse as the caption — `post.py`
5. **record** the Sunday locally so a re-run never double-posts — `record.py`

`main.py` runs all five. Church Tools is only the data source (step 1); nothing in the app changes.

## Setup

```bash
cd verse-card
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env     # then fill it in
```

- **Supabase:** `SUPABASE_URL` and a **service-role** key (bypasses RLS; keep it secret). Optional `CHURCH_ID`.
- **Ollama:** install from ollama.com, `ollama pull llama3.2` (or set `OLLAMA_MODEL`), make sure `ollama serve` is running. If Ollama is down, a curated random design is used instead.
- **Fonts:** defaults to the app's fonts in `../app/public/fonts` (DejaVu / NotoSerif, which cover Bunong/Vietnamese diacritics). Override with `FONT_DIR`.
- **Facebook Page token:** see below.

## Facebook Page token (one-time)

Posting here is independent of the app's in-app Facebook flow (which is off pending Meta business
verification). For a Page **you administer**, with your Facebook app in **Development** mode, a Page
token can post without business verification.

1. In the Graph API Explorer (your app), grant `pages_show_list`, `pages_read_engagement`,
   `pages_manage_posts`; copy the short-lived **User** token.
2. Put `FB_APP_ID` and `FB_APP_SECRET` in `.env`, then:
   ```bash
   FB_USER_TOKEN=<short-lived user token> python fb_token.py
   ```
3. Copy the printed `FB_PAGE_ID` and `FB_PAGE_ACCESS_TOKEN` into `.env`. (Page tokens made this way
   don't expire unless you change your password or remove the app.)

## Run

```bash
python main.py            # the coming Sunday
python main.py 2026-12-13 # a specific service date
python main.py --dry-run  # fetch + design + render only (writes out/<date>.png, no posting)
python main.py --force    # post even if already recorded
```

Weekly via cron (e.g. Saturday 09:00), using the venv's Python:

```cron
0 9 * * 6 cd /path/to/churchApp/verse-card && .venv/bin/python main.py >> cron.log 2>&1
```

## Files & data

- `out/<date>.png` — rendered cards. `posted.json` — the local "already posted" record.
- `.env`, `posted.json`, `out/`, `__pycache__/` are git-ignored. **Never commit `.env`.**

## What was and wasn't tested

- Offline-tested: verse parsing/resolution (`fetch_verse.py`), the design recipe validation/fallback,
  and card rendering (`render.py` produces a valid PNG with the fallback recipe).
- Needs your credentials to test live: the Supabase read, the Ollama call, and the Facebook post.
