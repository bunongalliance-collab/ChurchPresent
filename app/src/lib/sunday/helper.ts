// The helper program's part (relay/sunday.mjs): opening this page on the chosen days, and one or two plain sentences from the AI
// on this computer about the checks. Only the checks' plain words are sent, never titles or names.
import { RELAY_HTTP } from "../recorder/relay";
import type { Check } from "./checks";

export interface HelperPlan { on: boolean; time: string; days?: number[] }   // days: 0 is Sunday. A helper from before the day picker gives none.
async function call<T>(path: string, token: string, church: string, body?: unknown, signal?: AbortSignal): Promise<{ status: number; value: T | null }> {
  try {
    const r = await fetch(`${RELAY_HTTP}${path}?church=${encodeURIComponent(church)}`, {
      method: body === undefined ? "GET" : "POST", signal,
      headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: r.status, value: r.ok ? ((await r.json()) as T) : null };
  } catch { return { status: 0, value: null }; }
}
const why = (status: number) => (status === 0 ? "The helper program is not running on this computer, so the page can't open by itself. Everything else works."
  : status === 404 ? "The helper program on this computer is too old. Download the Windows setup again (Live stream setup)."
  : "The helper program refused the change.");
type Result = { plan: HelperPlan | null; problem: string };
const read = (r: { status: number; value: HelperPlan | null }): Result => ({ plan: r.value, problem: r.value ? "" : why(r.status) });
export const helperPlan = async (token: string, church: string) => read(await call<HelperPlan>("/sunday", token, church));
export const saveHelperPlan = async (token: string, church: string, plan: HelperPlan) => read(await call<HelperPlan>("/sunday", token, church, plan));
export async function askSummary(token: string, church: string, checks: Check[], signal: AbortSignal): Promise<string> {
  const r = await call<{ text: string }>("/sunday/summary", token, church, { checks: checks.map((c) => ({ label: c.label, mark: c.mark, say: c.say })) }, signal);
  return typeof r.value?.text === "string" ? r.value.text : "";
}
