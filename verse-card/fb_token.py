"""Helper: turn a short-lived Facebook user token into long-lived Page tokens you can post with.

One-time setup. In the Graph API Explorer (for your Facebook app, with the app in Development mode),
grant pages_show_list, pages_read_engagement and pages_manage_posts and copy the short-lived User
token. Then:

  FB_APP_ID=... FB_APP_SECRET=... FB_USER_TOKEN=<short-lived user token> python fb_token.py

It prints each Page you admin with a long-lived Page access token. Page tokens made from a long-lived
user token do not expire unless you change your password or remove the app. Copy the Page's id and
token into .env as FB_PAGE_ID and FB_PAGE_ACCESS_TOKEN. Mirrors app/api/_facebook-core.js.
"""
from __future__ import annotations

import hashlib
import hmac
import os
import sys

import requests
from dotenv import load_dotenv

load_dotenv()

GRAPH_VERSION = os.environ.get("FB_GRAPH_VERSION") or "v26.0"
BASE = f"https://graph.facebook.com/{GRAPH_VERSION}"
APP_ID = os.environ.get("FB_APP_ID") or ""
APP_SECRET = os.environ.get("FB_APP_SECRET") or ""


def _proof(token: str) -> str:
    return hmac.new(APP_SECRET.encode(), token.encode(), hashlib.sha256).hexdigest()


def _get(path: str, params: dict) -> dict:
    r = requests.get(f"{BASE}{path}", params=params, timeout=60)
    if not r.ok:
        raise RuntimeError(f"Graph {path} failed ({r.status_code}): {r.text}")
    return r.json()


def main() -> int:
    short = (sys.argv[1] if len(sys.argv) > 1 else os.environ.get("FB_USER_TOKEN") or "").strip()
    if not APP_ID or not APP_SECRET or not short:
        print("Set FB_APP_ID, FB_APP_SECRET and FB_USER_TOKEN (or pass the token as an argument).", file=sys.stderr)
        return 2
    # Short-lived -> long-lived user token
    long = _get("/oauth/access_token", {
        "grant_type": "fb_exchange_token", "client_id": APP_ID,
        "client_secret": APP_SECRET, "fb_exchange_token": short,
    })
    user_token = long["access_token"]
    # Pages the user manages, each with its own (now long-lived) Page token
    pages = _get("/me/accounts", {
        "fields": "id,name,access_token,tasks", "limit": "100",
        "access_token": user_token, "appsecret_proof": _proof(user_token),
    }).get("data", [])
    if not pages:
        print("No Pages found for this user (are you an admin of the Page, and app in dev mode?).", file=sys.stderr)
        return 1
    print("Pages you can post to — copy one id + token into .env:\n")
    for p in pages:
        can = (not isinstance(p.get("tasks"), list)) or ("CREATE_CONTENT" in p["tasks"])
        print(f"  {p['name']}  (CREATE_CONTENT: {'yes' if can else 'NO'})")
        print(f"    FB_PAGE_ID={p['id']}")
        print(f"    FB_PAGE_ACCESS_TOKEN={p['access_token']}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
