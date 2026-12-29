// Programs for the Live slate: the church's saved programs (the programs table, read-only here) and the verse and
// pastor of one of them. The passage text comes from the saved study the verse line is linked to.
import { supabase } from "../supabase";
import { saveChurchId } from "../church";
import type { Lines } from "../orderLines";
import { programService, type ServiceItem } from "./postFacts";
import { programVerse, passageTextOf } from "./programVerse";

export interface ProgramChoice { id: string; date: string; title: string }
export interface SlateSource { programId: string; reference: string; text: string; pastor: string; title: string; date: string }

// The church's programs, newest first. Null when they cannot be read (offline, signed out or an error).
export async function listProgramChoices(): Promise<ProgramChoice[] | null> {
  if (!supabase) return null;
  const churchId = saveChurchId();   // null when no church is open: the same rule as the Program page's list
  let q = supabase.from("programs").select("id, service_date, title").order("service_date", { ascending: false }).limit(60);
  q = churchId ? q.eq("church_id", churchId) : q.is("church_id", null);
  const { data, error } = await q;
  if (error || !data) return null;
  return data.map((r) => ({ id: r.id as string, date: r.service_date as string, title: (r.title as string) ?? "" }));
}

// The verse and pastor of the program for one day (YYYY-MM-DD), whichever program is picked on the page
export async function loadSourceForDay(day: string): Promise<SlateSource | null> {
  const mine = (await listProgramChoices())?.find((p) => p.date === day);
  return mine ? loadSlateSource(mine.id) : null;
}

// The songs, readings and sermon title of the day's program, also when it has no verse
export async function loadServiceForDay(day: string): Promise<ServiceItem[]> {
  if (!supabase) return [];
  const churchId = saveChurchId();
  let q = supabase.from("programs").select("data").eq("service_date", day).limit(1);
  q = churchId ? q.eq("church_id", churchId) : q.is("church_id", null);
  const { data } = await q;
  return programService((data?.[0]?.data as { lines?: Lines } | null | undefined)?.lines);
}

// The verse and pastor of one program. Null when the program cannot be read or has no Today's Verse.
export async function loadSlateSource(programId: string): Promise<SlateSource | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from("programs").select("id, data, title, service_date").eq("id", programId).single();
  if (error || !data) return null;
  const verse = programVerse((data.data as { lines?: never } | null)?.lines);
  if (!verse) return null;
  let text = "";
  if (verse.studyId) {
    const { data: study } = await supabase.from("scripture_studies").select("data").eq("id", verse.studyId).maybeSingle();
    text = study ? passageTextOf(study.data) : "";
  }
  return { programId, reference: verse.reference, text, pastor: verse.pastor, title: (data.title as string) ?? "", date: (data.service_date as string) ?? "" };
}
