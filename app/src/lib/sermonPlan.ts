// Sermon planner (Pastor page, Plan tab): one row per church per Sunday in sermon_plans (supabase/sermon-plans.sql).
import { supabase } from "./supabase";

export interface SermonPlan { service_date: string; title: string; passage: string; series: string; notes: string }

// ISO dates (yyyy-mm-dd) of the next `count` Sundays, starting today if it is a Sunday
export function upcomingSundays(count: number, from = new Date()): string[] {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate(), 12);
  d.setDate(d.getDate() + ((7 - d.getDay()) % 7));
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
    d.setDate(d.getDate() + 7);
  }
  return out;
}

// Plans for the given Sundays. `error` is set when the table is missing (run sermon-plans.sql first).
export async function loadSermonPlans(churchId: string, dates: string[]): Promise<{ rows: SermonPlan[]; error: string }> {
  if (!supabase || !churchId || !dates.length) return { rows: [], error: "" };
  const { data, error } = await supabase.from("sermon_plans")
    .select("service_date, title, passage, series, notes")
    .eq("church_id", churchId).in("service_date", dates);
  if (error) return { rows: [], error: error.message };
  return { rows: (data ?? []) as SermonPlan[], error: "" };
}

// Saves one Sunday's plan (insert or update on church and date). Returns an error message, or "" when saved.
export async function saveSermonPlan(churchId: string, plan: SermonPlan, ownerId: string): Promise<string> {
  if (!supabase) return "Not connected.";
  const { error } = await supabase.from("sermon_plans").upsert(
    { church_id: churchId, owner_id: ownerId, ...plan, updated_at: new Date().toISOString() },
    { onConflict: "church_id,service_date" },
  );
  return error ? error.message : "";
}
