import { describe, expect, it } from "vitest";
import { appSecretProof, canPost, handleFacebook, POSTS_PER_DAY } from "../../api/_facebook-core.js";
import { isAuthReturn, verseMessage } from "./facebook";

const env = { SUPABASE_URL: "https://db.test", SUPABASE_SERVICE_ROLE_KEY: "service", FB_APP_ID: "123", FB_APP_SECRET: "secret" };
const headers = { authorization: "Bearer user-jwt" };

type Call = { url: string; method: string; body?: string };
// A pretend Supabase and Facebook. tables: what the REST reads answer, by table name.
function fake(opts: { graph?: Record<string, unknown>; tables?: Record<string, unknown[]>; user?: string | null; graphError?: { code: number; message: string } } = {}) {
  const calls: Call[] = [];
  const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "Content-Type": "application/json" } });
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push({ url, method, body: typeof init?.body === "string" ? init.body : undefined });
    if (url.endsWith("/auth/v1/user")) return opts.user === null ? json({ msg: "bad jwt" }, 401) : json({ id: opts.user ?? "u1" });
    if (url.startsWith("https://graph.facebook.com/")) {
      if (opts.graphError) return json({ error: opts.graphError }, 400);
      const path = new URL(url).pathname.replace(/^\/v[\d.]+/, "");
      const key = `${method} ${path}`;
      const hit = opts.graph?.[key];
      return hit === undefined ? json({ error: { code: 100, message: `no fake for ${key}` } }, 400) : json(hit);
    }
    if (url.startsWith("https://db.test/rest/v1/")) {
      const table = url.slice("https://db.test/rest/v1/".length).split("?")[0];
      if (method !== "GET") return new Response("", { status: 201 });
      return json(opts.tables?.[table] ?? []);
    }
    return json({}, 404);
  }) as typeof fetch;
  return { calls, fetchImpl };
}

describe("Facebook server (api/_facebook-core.js)", () => {
  it("needs the server settings", async () => {
    const r = await handleFacebook({ headers, body: { action: "pages" }, env: { ...env, FB_APP_SECRET: "" }, fetchImpl: fake().fetchImpl });
    expect(r.status).toBe(500);
    expect(r.body.code).toBe("not_set_up");
  });

  it("needs a signed-in person", async () => {
    const r1 = await handleFacebook({ headers: {}, body: { action: "pages" }, env, fetchImpl: fake().fetchImpl });
    expect(r1.status).toBe(401);
    const r2 = await handleFacebook({ headers, body: { action: "pages" }, env, fetchImpl: fake({ user: null }).fetchImpl });
    expect(r2.status).toBe(401);
  });

  it("lists the saved Pages without their tokens", async () => {
    const f = fake({ tables: { facebook_links: [{ page_id: "p2" }], facebook_pages: [{ page_id: "p1", name: "A", picture: null }, { page_id: "p2", name: "B", picture: "x" }] } });
    const r = await handleFacebook({ headers, body: { action: "pages" }, env, fetchImpl: f.fetchImpl });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ connected: true, selected: "p2", pages: [{ id: "p1", name: "A", picture: null }, { id: "p2", name: "B", picture: "x" }] });
    expect(JSON.stringify(r.body)).not.toContain("access_token");
    // Only this person's rows are read
    expect(f.calls.filter((c) => c.url.includes("/rest/v1/")).every((c) => c.url.includes("user_id=eq.u1"))).toBe(true);
  });

  it("works with a new-style secret key (sb_secret_…): sent on apikey only", async () => {
    const f = fake();
    const seen: Record<string, string>[] = [];
    const spy = (async (u: RequestInfo | URL, init?: RequestInit) => { if (String(u).includes("/rest/v1/")) seen.push(init?.headers as Record<string, string>); return f.fetchImpl(u, init); }) as typeof fetch;
    const r = await handleFacebook({ headers, body: { action: "pages" }, env: { ...env, SUPABASE_SERVICE_ROLE_KEY: "sb_secret_abc" }, fetchImpl: spy });
    expect(r.status).toBe(200);
    expect(seen.length).toBeGreaterThan(0);
    for (const h of seen) { expect(h.apikey).toBe("sb_secret_abc"); expect(h.Authorization).toBeUndefined(); }
  });

  it("connect: refuses a token made for another Facebook app", async () => {
    const f = fake({ graph: { "GET /debug_token": { data: { is_valid: true, app_id: "999", scopes: [] } } } });
    const r = await handleFacebook({ headers, body: { action: "connect", token: "t" }, env, fetchImpl: f.fetchImpl });
    expect(r.status).toBe(400);
    expect(r.body.code).toBe("bad_token");
  });

  it("connect: saves only Pages the person can post to, and picks the only one", async () => {
    const f = fake({
      graph: {
        "GET /debug_token": { data: { is_valid: true, app_id: "123", scopes: ["pages_show_list", "pages_manage_posts"] } },
        "GET /oauth/access_token": { access_token: "long" },
        "GET /me": { id: "fb1" },
        "GET /me/accounts": { data: [
          { id: "p1", name: "Church", access_token: "pt1", tasks: ["CREATE_CONTENT", "MANAGE"] },
          { id: "p2", name: "Watch only", access_token: "pt2", tasks: ["ANALYZE"] },
        ] },
      },
    });
    const r = await handleFacebook({ headers, body: { action: "connect", token: "short" }, env, fetchImpl: f.fetchImpl });
    expect(r.status).toBe(200);
    expect(r.body.missing).toEqual([]);
    const saved = f.calls.find((c) => c.method === "POST" && c.url.includes("/rest/v1/facebook_pages"));
    expect(JSON.parse(saved!.body!)).toEqual([expect.objectContaining({ user_id: "u1", page_id: "p1", access_token: "pt1" })]);
    const link = f.calls.find((c) => c.method === "POST" && c.url.includes("/rest/v1/facebook_links"));
    expect(JSON.parse(link!.body!)).toEqual(expect.objectContaining({ user_id: "u1", fb_user_id: "fb1", page_id: "p1" }));
    // Every call with a user token carries the app secret proof
    expect(f.calls.filter((c) => c.url.includes("access_token=long")).every((c) => c.url.includes("appsecret_proof="))).toBe(true);
  });

  it("post: posts the message to the picked Page with its token", async () => {
    const f = fake({
      tables: { facebook_links: [{ page_id: "p1" }], facebook_pages: [{ page_id: "p1", name: "Church", access_token: "pt1" }], facebook_posts: [] },
      graph: { "POST /p1/feed": { id: "p1_55" } },
    });
    const r = await handleFacebook({ headers, body: { action: "post", message: "“In the beginning”\n— Genesis 1:1", link: "https://x.test/v/GEN.1.1" }, env, fetchImpl: f.fetchImpl });
    expect(r).toEqual({ status: 200, body: { id: "p1_55", url: "https://www.facebook.com/p1_55", page: "Church" } });
    const sent = new URLSearchParams(f.calls.find((c) => c.url.endsWith("/p1/feed"))!.body);
    expect(sent.get("message")).toBe("“In the beginning”\n— Genesis 1:1");
    expect(sent.get("link")).toBe("https://x.test/v/GEN.1.1");
    expect(sent.get("access_token")).toBe("pt1");
    expect(sent.get("appsecret_proof")).toBe(await appSecretProof("pt1", "secret"));
  });

  it("post: needs a picked Page, and stops at the daily limit", async () => {
    const none = await handleFacebook({ headers, body: { action: "post", message: "hi" }, env, fetchImpl: fake().fetchImpl });
    expect(none.body.code).toBe("no_page");
    const full = fake({ tables: { facebook_links: [{ page_id: "p1" }], facebook_pages: [{ page_id: "p1", name: "C", access_token: "t" }], facebook_posts: Array.from({ length: POSTS_PER_DAY }, (_, i) => ({ id: i })) } });
    const r = await handleFacebook({ headers, body: { action: "post", message: "hi" }, env, fetchImpl: full.fetchImpl });
    expect(r.status).toBe(429);
    expect(full.calls.some((c) => c.url.includes("/feed"))).toBe(false);
  });

  it("explains Facebook's errors in plain words", async () => {
    const tables = { facebook_links: [{ page_id: "p1" }], facebook_pages: [{ page_id: "p1", name: "C", access_token: "t" }] };
    const expired = await handleFacebook({ headers, body: { action: "post", message: "hi" }, env, fetchImpl: fake({ tables, graphError: { code: 190, message: "expired" } }).fetchImpl });
    expect(expired.body.code).toBe("reconnect");
    const denied = await handleFacebook({ headers, body: { action: "post", message: "hi" }, env, fetchImpl: fake({ tables, graphError: { code: 200, message: "no" } }).fetchImpl });
    expect(denied.body.code).toBe("permission");
  });

  it("select: only a Page the person manages", async () => {
    const r = await handleFacebook({ headers, body: { action: "select", page_id: "someone-else" }, env, fetchImpl: fake().fetchImpl });
    expect(r.body.code).toBe("no_page");
  });

  it("canPost", () => {
    expect(canPost({ access_token: "t", tasks: ["CREATE_CONTENT"] })).toBe(true);
    expect(canPost({ access_token: "t" })).toBe(true);
    expect(canPost({ access_token: "t", tasks: ["ANALYZE"] })).toBe(false);
    expect(canPost({ tasks: ["CREATE_CONTENT"] })).toBe(false);
  });
});

describe("lib/facebook", () => {
  it("verseMessage: the verse in quotes, then the reference", () => {
    expect(verseMessage("“Đức Chúa Trời yêu thương”", "Giăng 3:16")).toBe("“Đức Chúa Trời yêu thương”\n— Giăng 3:16");
    expect(verseMessage("Text", "Ref", "Sunday")).toBe("Sunday\n\n“Text”\n— Ref");
    expect(verseMessage("Text", "")).toBe("“Text”");
  });
  it("isAuthReturn: Facebook's answer in the address, not a page route", () => {
    expect(isAuthReturn("#access_token=abc&refresh_token=x")).toBe(true);
    expect(isAuthReturn("#error=access_denied&error_description=x")).toBe(true);
    expect(isAuthReturn("#scripture")).toBe(false);
    expect(isAuthReturn("")).toBe(false);
  });
});
