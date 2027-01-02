// The service running now, for the Live page. Three parts:
// - the database row (live_sessions): the title and date of the church's running service, for anyone to read;
//   only the church's admins start, change or end it (supabase/live-session.sql)
// - this browser's "liveService" key: set while this computer is running the service, so the screen window knows
//   to send its slides to the church's live channel
// - the church's live channel: the screen window sends each slide change on it, and the Live page follows it
import { useCallback, useEffect, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "./supabase";

export const LIVE_KEY = "liveService";

export interface LocalService { churchId: string; title: string; serviceDate: string; startedAt: number }
export interface LiveRow { churchId: string; title: string; serviceDate: string; startedAt: string; active: boolean }

// Which service a title and date name. The date must match exactly; the title ignores spacing and capitals.
export interface ServiceRef { title: string; serviceDate: string }
export function sameService(a: ServiceRef, b: ServiceRef): boolean {
  const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
  return a.serviceDate === b.serviceDate && norm(a.title) === norm(b.title);
}

// The program open in this browser's Program page (its saved draft), as a service: the cover label and the date
export function programRefOf(raw: string | null): ServiceRef | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { coverKind?: unknown; date?: unknown } | null;
    if (!v || typeof v.date !== "string" || !v.date) return null;
    return { title: typeof v.coverKind === "string" ? v.coverKind : "", serviceDate: v.date };
  } catch {
    return null;
  }
}

// "2026-12-13" → "Sun 13 Dec" (empty when the date is missing or not a date). Noon avoids time-zone day shifts.
export function serviceDateLabel(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return "";
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${days[d.getDay()]} ${d.getDate()} ${months[d.getMonth()]}`;
}

// The channel the screen window and the Live page share for one church (the church id is public, as it is in the Nau Mpro App)
export const liveChannel = (churchId: string) => `church-live-${churchId}`;

// Did the database refuse the private channel (its rules are missing or say no)? Any other failure, such as a dropped
// connection, is tried again by Supabase itself.
export const refused = (message: string | undefined) => /unauthori[sz]ed|permission/i.test(message ?? "");

// Joins the church's live channel. It is private: only the church's signed-in team can send or listen
// (supabase/live-channel-private.sql). Until that file is run the database refuses private channels, so both sides use
// the open channel, as before. Returns the function that leaves the channel.
export function joinLiveChannel(churchId: string, wire: (ch: RealtimeChannel) => void, onJoined: (ch: RealtimeChannel) => void): () => void {
  const sb = supabase;
  if (!sb) return () => {};
  let left = false;
  let current: RealtimeChannel | null = null;
  const join = (isPrivate: boolean) => {
    const ch = sb.channel(liveChannel(churchId), { config: { private: isPrivate, broadcast: { self: false } } });
    current = ch;
    wire(ch);
    ch.subscribe((status, err) => {
      if (left || current !== ch) return;
      if (status === "SUBSCRIBED") onJoined(ch);
      else if (status === "CHANNEL_ERROR" && isPrivate && refused(err?.message)) {
        current = null;
        void sb.removeChannel(ch).then(() => { if (!left) join(false); });
      }
    });
  };
  join(true);
  return () => { left = true; if (current) void sb.removeChannel(current); };
}

// Reads what was saved for this computer; anything damaged or incomplete counts as "no service"
export function parseLocalService(raw: string | null): LocalService | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<LocalService> | null;
    if (!v || typeof v.churchId !== "string" || !v.churchId) return null;
    return {
      churchId: v.churchId,
      title: typeof v.title === "string" ? v.title : "",
      serviceDate: typeof v.serviceDate === "string" ? v.serviceDate : "",
      startedAt: typeof v.startedAt === "number" ? v.startedAt : 0,
    };
  } catch {
    return null;
  }
}

// A service of this day: dated that day, or started on it with another day's program (day: "2026-12-29", local time)
export function runsOn(v: { serviceDate: string; startedAt: number | string } | null, day: string): boolean {
  return !!v && (v.serviceDate === day || (!!v.startedAt && new Date(v.startedAt).toLocaleDateString("en-CA") === day));
}

export function readLocalService(): LocalService | null {
  try { return parseLocalService(localStorage.getItem(LIVE_KEY)); } catch { return null; }
}

export function writeLocalService(v: LocalService | null) {
  try {
    if (v) localStorage.setItem(LIVE_KEY, JSON.stringify(v));
    else localStorage.removeItem(LIVE_KEY);
  } catch { /* storage blocked */ }
}

// Ties the running service to the database row. Returns an error message, or "" when it worked.
export async function startLiveRow(churchId: string, title: string, serviceDate: string, userId: string, startedAt: number): Promise<string> {
  if (!supabase) return "";
  const { error } = await supabase.from("live_sessions").upsert(
    { church_id: churchId, title, service_date: serviceDate || null, started_at: new Date(startedAt).toISOString(), started_by: userId, active: true },
    { onConflict: "church_id" },
  );
  return error ? error.message : "";
}

// Only the service that this computer started (known by its start time): when another computer has taken over since, the
// church's row is that computer's, and stays.
export async function endLiveRow(churchId: string, startedAt: number): Promise<string> {
  if (!supabase) return "";
  const { error } = await supabase.from("live_sessions").update({ active: false }).eq("church_id", churchId).eq("started_at", new Date(startedAt).toISOString());
  return error ? error.message : "";
}

export async function fetchLiveRow(churchId: string): Promise<LiveRow | null> {
  if (!supabase || !churchId) return null;
  const { data, error } = await supabase.from("live_sessions").select("church_id, title, service_date, started_at, active").eq("church_id", churchId).maybeSingle();
  if (error || !data) return null;
  return { churchId: data.church_id, title: data.title ?? "", serviceDate: data.service_date ?? "", startedAt: data.started_at ?? "", active: !!data.active };
}

// The church's running service, read again every 15 seconds and when the tab comes back
export function useLiveRow(churchId: string): { row: LiveRow | null; loaded: boolean; reload: () => void } {
  const [row, setRow] = useState<LiveRow | null>(null);
  const [loaded, setLoaded] = useState(false);
  const reload = useCallback(() => {
    if (!churchId) { setRow(null); setLoaded(true); return; }
    void fetchLiveRow(churchId).then((r) => { setRow(r); setLoaded(true); });
  }, [churchId]);
  useEffect(() => {
    reload();
    const t = window.setInterval(reload, 15000);
    window.addEventListener("focus", reload);
    return () => { window.clearInterval(t); window.removeEventListener("focus", reload); };
  }, [reload]);
  return { row, loaded, reload };
}
