"""Step 4: post the rendered card to a Facebook Page, with the verse as the caption.

Uploads the image to the Page via the Graph API (same version as the church app, v26.0). Needs a
long-lived Page access token for a Page you admin — generate one with fb_token.py and put it in .env.
Posting is independent of the app's in-app Facebook flow (which is gated on business verification);
a Page token for a Page you administer, with the app in development mode, can post without it.
"""
from __future__ import annotations

import hashlib
import hmac
import os

import requests

GRAPH_VERSION = os.environ.get("FB_GRAPH_VERSION") or "v26.0"
PAGE_ID = os.environ.get("FB_PAGE_ID") or ""
PAGE_TOKEN = os.environ.get("FB_PAGE_ACCESS_TOKEN") or ""
APP_SECRET = os.environ.get("FB_APP_SECRET") or ""


def _appsecret_proof(token: str) -> str | None:
    if not APP_SECRET:
        return None
    return hmac.new(APP_SECRET.encode(), token.encode(), hashlib.sha256).hexdigest()


def post_photo(image_path: str, caption: str) -> dict:
    """Upload image_path to the Page with caption. Returns the Graph response (has the post/photo id)."""
    if not PAGE_ID or not PAGE_TOKEN:
        raise RuntimeError("Set FB_PAGE_ID and FB_PAGE_ACCESS_TOKEN in .env (see fb_token.py).")
    url = f"https://graph.facebook.com/{GRAPH_VERSION}/{PAGE_ID}/photos"
    data = {"message": caption, "access_token": PAGE_TOKEN}
    proof = _appsecret_proof(PAGE_TOKEN)
    if proof:
        data["appsecret_proof"] = proof
    with open(image_path, "rb") as f:
        r = requests.post(url, data=data, files={"source": f}, timeout=120)
    if not r.ok:
        raise RuntimeError(f"Facebook post failed ({r.status_code}): {r.text}")
    return r.json()
