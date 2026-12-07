// Keeps the Pastor page's last loaded lists on this device, so the page opens at once and still shows
// something when the network is slow or off. One key holds every list; lib/accountData.ts sets it aside
// per account, so one person's copy is never shown to another.
const KEY = "pastorCache";
const MAX_CHARS = 400_000; // a few hundred prayer requests; beyond this the oldest lists are dropped

type Store = Record<string, { at: number; data: unknown }>;

function read(): Store {
  try { return JSON.parse(localStorage.getItem(KEY) || "{}") as Store; } catch { return {}; }
}

/** The saved copy for this scope (for example "prayers|<church>|<user>"), or undefined. */
export function cacheGet<T>(scope: string): T | undefined {
  return read()[scope]?.data as T | undefined;
}

/** Saves a copy for this scope. Storage that is full or blocked is ignored: the page still works without it. */
export function cacheSet(scope: string, data: unknown) {
  try {
    const store = read();
    store[scope] = { at: Date.now(), data };
    let json = JSON.stringify(store);
    // Drop the oldest scopes first if the store grows too large
    const oldest = Object.entries(store).sort((a, b) => a[1].at - b[1].at);
    for (const [k] of oldest) {
      if (json.length <= MAX_CHARS || k === scope) break;
      delete store[k];
      json = JSON.stringify(store);
    }
    localStorage.setItem(KEY, json);
  } catch { /* storage full or blocked */ }
}
