// Talks to the church computer's relay (relay/server.mjs) to read and save the Facebook live settings.
// The stream key goes one way only: it is sent to the relay and never comes back.

export const RELAY_HTTP = "http://127.0.0.1:8787";
export const RELAY_WS = "ws://127.0.0.1:8787";

// Saved keys are shown by name only. "selected" is the key used when going live.
export interface SavedKey { id: string; name: string; selected: boolean }
export interface RelaySettings { keys: SavedKey[]; page: string }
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
  return { ok: true, value: { keys: Array.isArray(body.keys) ? body.keys : [], page: body.page ?? "" } };
}

export const relayGet = (token: string, church: string) => call("/settings", token, church);

// Each call changes one thing. Keys go one way only: they are sent to the relay and never come back.
export interface RelayPatch { key?: string; name?: string; select?: string; remove?: string; page?: string }
export const relaySave = (token: string, church: string, patch: RelayPatch) =>
  call("/settings", token, church, { method: "POST", body: JSON.stringify(patch) });
