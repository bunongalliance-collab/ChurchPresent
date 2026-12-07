// Shared by the Vercel function (api/facebook.js), the Vite dev stand-in (vite.config.ts) and the unit tests.
// Facebook Pages for the church app: keeps each Page's access token on the server and posts verses to a Page.
// Files starting with "_" in api/ are not routes on Vercel.
//
// The app calls POST /api/facebook with the signed-in person's Supabase token (Authorization: Bearer …) and a JSON body:
//   { action: "connect", token }      token = the Facebook user token from a Facebook sign-in (session.provider_token)
//   { action: "pages" }                the Pages saved for this person, and the one they picked
//   { action: "select", page_id }      remember the Page to post to
//   { action: "post", message, link? } post to the picked Page now
//   { action: "disconnect" }           forget the Pages and tokens
// Answers { pages: [{ id, name, picture }], selected, connected } (connect adds missing: [permissions not granted]),
// { id, url, page } after a post, or { code, error } with a plain message.
// Tables: supabase/facebook-pages.sql (no browser access; only the service role key reads them).

export const GRAPH_VERSION = "v26.0";
export const POSTS_PER_DAY = 30;
const MAX_MESSAGE = 5000;

const header = (headers, name) => { const v = headers?.[name]; return Array.isArray(v) ? v[0] : (v || ""); };
const out = (status, body) => ({ status, body });
const fail = (status, code, error) => out(status, { code, error });

class FbError extends Error { constructor(fb) { super(fb?.message || "Facebook error"); this.fb = fb || {}; } }

// appsecret_proof: proves the call comes from this app's server (needed when "Require App Secret" is on)
export async function appSecretProof(token, secret) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(token));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Only Pages the person can make posts on (Facebook's task list for the Page)
export const canPost = (page) => !!page?.access_token && (!Array.isArray(page.tasks) || page.tasks.includes("CREATE_CONTENT"));

export async function handleFacebook({ headers, body, env, fetchImpl = fetch }) {
  const supabaseUrl = env.SUPABASE_URL;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  const appId = env.FB_APP_ID;
  const secret = env.FB_APP_SECRET;
  const graphBase = `https://graph.facebook.com/${env.FB_GRAPH_VERSION || GRAPH_VERSION}`;
  if (!supabaseUrl || !serviceKey) return fail(500, "not_set_up", "Posting to Facebook isn't switched on yet. Ask the person who runs the app to add the server settings.");
  if (!appId || !secret) return fail(500, "not_set_up", "Posting to Facebook isn't switched on yet. Ask the person who runs the app to add the Facebook app keys.");

  // ---------- Supabase (REST, with the service role key) ----------
  // A new-style secret key (sb_secret_…) isn't a JWT: Supabase wants it on the apikey header only. The older
  // service_role key (a JWT) also goes on Authorization.
  const serverAuth = serviceKey.startsWith("sb_") ? { apikey: serviceKey } : { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };
  const sb = async (path, init = {}) => {
    const r = await fetchImpl(`${supabaseUrl}/rest/v1/${path}`, {
      ...init,
      headers: { ...serverAuth, "Content-Type": "application/json", ...(init.headers || {}) },
    });
    if (!r.ok) throw new Error(`supabase ${r.status}: ${await r.text()}`);
    const text = await r.text();
    return text ? JSON.parse(text) : null;
  };
  const eq = (v) => `eq.${encodeURIComponent(v)}`;

  // ---------- Facebook Graph API ----------
  const graph = async (path, params, method = "GET") => {
    const qs = new URLSearchParams(params);
    const r = method === "GET"
      ? await fetchImpl(`${graphBase}${path}?${qs}`)
      : await fetchImpl(`${graphBase}${path}`, { method, body: qs.toString(), headers: { "Content-Type": "application/x-www-form-urlencoded" } });
    const json = await r.json().catch(() => ({}));
    if (!r.ok || json.error) throw new FbError(json.error || { message: `HTTP ${r.status}` });
    return json;
  };

  // ---------- Who is asking ----------
  const jwt = header(headers, "authorization").replace(/^Bearer\s+/i, "");
  if (!jwt) return fail(401, "signed_out", "Sign in first.");
  let uid = null;
  try {
    const r = await fetchImpl(`${supabaseUrl}/auth/v1/user`, { headers: { apikey: serviceKey, Authorization: `Bearer ${jwt}` } });
    if (r.ok) uid = (await r.json())?.id ?? null;
  } catch { return fail(502, "error", "That didn't go through. Check the connection and try again."); }
  if (!uid) return fail(401, "signed_out", "Sign in first.");

  const listFor = async () => {
    const [links, pages] = await Promise.all([
      sb(`facebook_links?select=page_id&user_id=${eq(uid)}`),
      sb(`facebook_pages?select=page_id,name,picture&user_id=${eq(uid)}&order=name`),
    ]);
    const link = links?.[0];
    return { connected: !!link, selected: link?.page_id ?? null, pages: (pages || []).map((p) => ({ id: p.page_id, name: p.name, picture: p.picture })) };
  };

  const connect = async (token) => {
    // The token must be a live user token made for this Facebook app, not one from somewhere else
    const debug = await graph("/debug_token", { input_token: token, access_token: `${appId}|${secret}` });
    if (!debug.data?.is_valid || String(debug.data.app_id) !== String(appId)) return fail(400, "bad_token", "That Facebook sign-in isn't for this app. Try again.");
    const scopes = debug.data.scopes || [];

    // A long-lived user token, so the Page tokens made from it don't expire
    const long = await graph("/oauth/access_token", { grant_type: "fb_exchange_token", client_id: appId, client_secret: secret, fb_exchange_token: token });
    const userToken = long.access_token;
    const proof = await appSecretProof(userToken, secret);
    const me = await graph("/me", { fields: "id", access_token: userToken, appsecret_proof: proof });

    const all = [];
    let after;
    for (let i = 0; i < 5; i++) {
      const page = await graph("/me/accounts", { fields: "id,name,access_token,tasks,picture{url}", limit: "100", access_token: userToken, appsecret_proof: proof, ...(after ? { after } : {}) });
      all.push(...(page.data || []));
      after = page.paging?.next ? page.paging?.cursors?.after : undefined;
      if (!after) break;
    }
    const usable = all.filter(canPost);

    const old = (await sb(`facebook_links?select=page_id&user_id=${eq(uid)}`))?.[0]?.page_id ?? null;
    const keep = usable.some((p) => p.id === old) ? old : usable.length === 1 ? usable[0].id : null;
    const now = new Date().toISOString();
    await sb(`facebook_pages?user_id=${eq(uid)}`, { method: "DELETE" });
    if (usable.length) {
      await sb("facebook_pages", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(usable.map((p) => ({
        user_id: uid, page_id: String(p.id), name: p.name, picture: p.picture?.data?.url ?? null, access_token: p.access_token, updated_at: now,
      }))) });
    }
    await sb("facebook_links?on_conflict=user_id", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({ user_id: uid, fb_user_id: String(me.id), page_id: keep, updated_at: now }) });
    return out(200, { ...(await listFor()), missing: ["pages_show_list", "pages_manage_posts"].filter((s) => !scopes.includes(s)) });
  };

  const post = async (messageIn, linkIn) => {
    const message = String(messageIn || "").trim();
    if (!message) return fail(400, "empty", "There's nothing to post.");
    if (message.length > MAX_MESSAGE) return fail(400, "too_long", "That's too long for one post.");
    const link = typeof linkIn === "string" && /^https:\/\/[^\s]+$/.test(linkIn) ? linkIn : undefined;

    const pageId = (await sb(`facebook_links?select=page_id&user_id=${eq(uid)}`))?.[0]?.page_id;
    if (!pageId) return fail(400, "no_page", "Pick a Facebook Page first.");
    const page = (await sb(`facebook_pages?select=page_id,name,access_token&user_id=${eq(uid)}&page_id=${eq(pageId)}`))?.[0];
    if (!page) return fail(400, "no_page", "Pick a Facebook Page first.");

    const since = new Date(Date.now() - 86400000).toISOString();
    const recent = await sb(`facebook_posts?select=id&user_id=${eq(uid)}&created_at=gte.${encodeURIComponent(since)}&limit=${POSTS_PER_DAY}`);
    if ((recent || []).length >= POSTS_PER_DAY) return fail(429, "limit", `You've posted ${POSTS_PER_DAY} times in the last day. Try again tomorrow.`);

    const res = await graph(`/${page.page_id}/feed`, { message, ...(link ? { link } : {}), access_token: page.access_token, appsecret_proof: await appSecretProof(page.access_token, secret) }, "POST");
    const id = String(res.id);
    await sb("facebook_posts", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ user_id: uid, page_id: page.page_id, post_id: id }) });
    return out(200, { id, url: `https://www.facebook.com/${id}`, page: page.name });
  };

  try {
    switch (body?.action) {
      case "connect":
        if (typeof body.token !== "string" || !body.token) return fail(400, "bad_request", "No Facebook sign-in to connect.");
        return await connect(body.token);
      case "pages":
        return out(200, await listFor());
      case "select": {
        const id = String(body.page_id || "");
        const page = (await sb(`facebook_pages?select=page_id&user_id=${eq(uid)}&page_id=${eq(id)}`))?.[0];
        if (!page) return fail(400, "no_page", "That Page isn't one you manage.");
        await sb(`facebook_links?user_id=${eq(uid)}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ page_id: id, updated_at: new Date().toISOString() }) });
        return out(200, await listFor());
      }
      case "post":
        return await post(body.message, body.link);
      case "disconnect":
        await sb(`facebook_pages?user_id=${eq(uid)}`, { method: "DELETE" });
        await sb(`facebook_links?user_id=${eq(uid)}`, { method: "DELETE" });
        return out(200, { connected: false, selected: null, pages: [] });
      default:
        return fail(400, "bad_request", "Unknown action.");
    }
  } catch (e) {
    if (e instanceof FbError) {
      const c = e.fb.code;
      // 190: token expired or taken back; 102: session not valid. Ask to connect again.
      if (c === 190 || c === 102) return fail(401, "reconnect", "Facebook needs you to sign in again.");
      // 10 and 200–299: a missing permission (before App Review, or the person's role on the Page changed)
      if (c === 10 || (c >= 200 && c < 300)) return fail(403, "permission", "Facebook didn't allow this post. You need to be an admin or editor of the Page, and the app needs the Page permissions.");
      if (c === 4 || c === 17 || c === 32 || c === 368) return fail(429, "rate", "Facebook says to slow down. Try again in a little while.");
      console.error("facebook graph error", e.fb);
      return fail(502, "facebook", `Facebook said: ${e.fb.message || "an error"}`);
    }
    if (/relation .*facebook_|facebook_\w+.*(does not exist|schema cache)/i.test(String(e?.message))) return fail(500, "no_tables", "Posting to Facebook isn't switched on yet. Ask the person who runs the app to run supabase/facebook-pages.sql.");
    console.error("facebook", e);
    return fail(500, "server", "Something went wrong on the server. Try again.");
  }
}
