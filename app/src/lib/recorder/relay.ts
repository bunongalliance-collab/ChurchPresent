// Talks to the church computer's relay (relay/server.mjs) to read and save the Facebook live settings.
// The stream key goes one way only: it is sent to the relay and never comes back.

export const RELAY_HTTP = "http://127.0.0.1:8787";
export const RELAY_WS = "ws://127.0.0.1:8787";

export interface RelaySettings { hasKey: boolean; page: string }
export type RelayResult<T> = { ok: true; value: T } | { ok: false; message: string };

const NOT_RUNNING = "The relay is not running on this computer. Start it, then try again.";

async function call(path: string, token: string, church: string, init?: RequestInit): Promise<RelayResult<RelaySettings>> {
  let res: Response;
  try {
    res = await fetch(`${RELAY_HTTP}${path}?church=${encodeURIComponent(church)}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, ...(init?.body ? { "Content-Type": "application/json" } : {}) },
    });
  } catch {
    return { ok: false, message: NOT_RUNNING };
  }
  const body = (await res.json().catch(() => ({}))) as Partial<RelaySettings> & { error?: string };
  if (!res.ok) return { ok: false, message: body.error || "The relay refused the request." };
  return { ok: true, value: { hasKey: !!body.hasKey, page: body.page ?? "" } };
}

export const relayGet = (token: string, church: string) => call("/settings", token, church);

// Saves the key and/or the Page name. Pass only what changed; an empty key leaves the saved key alone.
export const relaySave = (token: string, church: string, patch: { key?: string; page?: string }) =>
  call("/settings", token, church, { method: "POST", body: JSON.stringify(patch) });
