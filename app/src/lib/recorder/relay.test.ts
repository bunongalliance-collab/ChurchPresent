import { describe, it, expect, vi, afterEach } from "vitest";
import { relayGet, relaySave, RELAY_HTTP } from "./relay";

afterEach(() => { vi.unstubAllGlobals(); });

describe("relay settings helper", () => {
  it("sends the sign-in token and church, and reads back key names only", async () => {
    const keys = [{ id: "a1", name: "Sunday main", selected: true }];
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ keys, page: "Church Page" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const r = await relayGet("tok123", "church-1");
    expect(fetchMock).toHaveBeenCalledWith(
      `${RELAY_HTTP}/settings?church=church-1`,
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: "Bearer tok123" }) }),
    );
    expect(r).toEqual({ ok: true, value: { keys, page: "Church Page" } });
  });

  it("never returns the key it was given", async () => {
    const reply = { keys: [{ id: "a1", name: "Main", selected: true }], page: "P" };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(reply), { status: 200 })));
    const r = await relaySave("tok", "church-1", { key: "SECRET-KEY-VALUE-123", name: "Main", page: "P" });
    expect(JSON.stringify(r)).not.toContain("SECRET-KEY-VALUE-123");
  });

  it("sends a choice of key by its id, without any key value", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ keys: [], page: "" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await relaySave("tok", "church-1", { select: "a1" });
    const sent = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string;
    expect(JSON.parse(sent)).toEqual({ select: "a1" });
  });

  it("shows the relay's refusal message", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "Sign in as an admin" }), { status: 403 })));
    expect(await relayGet("bad", "church-1")).toEqual({ ok: false, message: "Sign in as an admin" });
  });

  it("explains when the relay is not running", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    const r = await relayGet("tok", "church-1");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/not running/);
  });
});
