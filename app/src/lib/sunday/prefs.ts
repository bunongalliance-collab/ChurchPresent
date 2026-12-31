// The Sunday agent's settings for this computer. They belong to the computer, not to an account, so the key is not in
// KEYS (lib/accountData.ts).
const KEY = "sundayAgent";
export interface SundayPrefs {
  on: boolean;       // this computer gets itself ready, and Record asks nothing
  monitor: string;   // the projector's monitor (screenKey), "" = the only other one
  built: { id: string; updated: string } | null;   // the program version the running slides were made from
  day: string;       // the last day the agent started a service
  last: { church: string; title: string; day: string } | null;   // the last recording made here
  stand: string;     // the date of the program it used that day because none was dated that day, else ""
}
const NONE: SundayPrefs = { on: false, monitor: "", built: null, day: "", stand: "", last: null };
export function readSunday(): SundayPrefs {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "{}") as Partial<SundayPrefs> | null;
    const b = v?.built, l = v?.last;
    return { on: v?.on === true, monitor: typeof v?.monitor === "string" ? v.monitor : "", day: typeof v?.day === "string" ? v.day : "", stand: typeof v?.stand === "string" ? v.stand : "",
      built: b && typeof b.id === "string" && typeof b.updated === "string" ? { id: b.id, updated: b.updated } : null,
      last: l && typeof l.church === "string" && typeof l.title === "string" && typeof l.day === "string" ? { church: l.church, title: l.title, day: l.day } : null };
  } catch { return NONE; }
}
export function writeSunday(patch: Partial<SundayPrefs>): SundayPrefs {
  const next = { ...readSunday(), ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage blocked */ }
  return next;
}
export const today = () => new Date().toLocaleDateString("en-CA");
