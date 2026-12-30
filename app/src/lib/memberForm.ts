// The member form's QR code and what people sent (supabase/member-form.sql), for the church's admins on the Members page.
// The form itself is src/member/, with its own calls in memberSend.ts. The database decides who may do what.
import type { Profile } from "./members";
import { makeCode } from "./remote";
import { selectAll, supabase } from "./supabase";

export interface Submission {
  id: string; church_id: string; name: string; phone: string; email: string; birthday: string | null; address: string;
  status: "Member" | "Visitor"; family: string | null; relative_id: string | null; created_at: string;
}

export const formLink = (code: string) => `${window.location.origin}/member/#${code}`;

const friendly = (m: string) =>
  /member_forms|member_submissions/.test(m) && /exist|schema cache/i.test(m) ? "The QR code is not set up yet. Run supabase/member-form.sql in the Supabase SQL editor."
  : /row-level|policy|permission/i.test(m) ? "Only this church's admins can do that."
  : /fetch|network|load failed/i.test(m) ? "Couldn't reach the database. Check your connection and try again." : m;

// The church's code, or null when the form is off
export async function loadFormCode(churchId: string): Promise<{ code: string | null; error: string | null }> {
  const { data, error } = await supabase!.from("member_forms").select("code").eq("church_id", churchId).maybeSingle();
  return { code: data?.code ?? null, error: error && friendly(error.message) };
}

// Turns the form on, or replaces the code: the old one stops working
export async function newFormCode(churchId: string): Promise<{ code: string | null; error: string | null }> {
  const code = makeCode();
  const { error } = await supabase!.from("member_forms").upsert({ church_id: churchId, code });
  return { code: error ? null : code, error: error && friendly(error.message) };
}

export async function turnFormOff(churchId: string): Promise<string | null> {
  const { error } = await supabase!.from("member_forms").delete().eq("church_id", churchId);
  return error && friendly(error.message);
}

// Everyone waiting, oldest first. Null when it can't be read (or the SQL isn't run yet): the page then shows no line.
export async function loadWaiting(churchId: string): Promise<Submission[] | null> {
  const { data } = await selectAll<Submission>((from, to) => supabase!.from("member_submissions")
    .select("id, church_id, name, phone, email, birthday, address, status, family, relative_id, created_at")
    .eq("church_id", churchId).order("created_at").order("id").range(from, to));
  return data;
}

// How many are waiting: the count on the navbar's Members tab
export const WAITING_EVENT = "member-waiting";
export async function countWaiting(churchId: string): Promise<number> {
  if (!supabase) return 0;
  const { count, error } = await supabase.from("member_submissions").select("id", { count: "exact", head: true }).eq("church_id", churchId);
  return error ? 0 : count ?? 0;
}

// Another admin may have checked this person a moment ago
export async function stillWaiting(id: string): Promise<{ yes: boolean; error: string | null }> {
  const { data, error } = await supabase!.from("member_submissions").select("id").eq("id", id);
  return { yes: !!data?.length, error: error && friendly(error.message) };
}

export async function removeSubmission(id: string): Promise<string | null> {
  const { error } = await supabase!.from("member_submissions").delete().eq("id", id);
  if (!error) window.dispatchEvent(new Event(WAITING_EVENT));
  return error && friendly(error.message);
}

// The rest of the family is offered this person's household
export async function linkFamily(s: Submission, personId: string): Promise<void> {
  if (s.family) await supabase!.from("member_submissions").update({ relative_id: personId }).eq("church_id", s.church_id).eq("family", s.family).neq("id", s.id);
}

const digits = (s: string) => s.replace(/\D/g, "").slice(-10);
const words = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ").normalize("NFC");

// The person as the review form starts. For someone already in the list, what they sent replaces what is there, but an
// empty field never erases anything, the same value keeps the list's way of writing it, and the name, status, groups and
// notes stay. `was` holds the list's value for each field that changes ("" when it had none).
export type Changed = "phone" | "email" | "birthday" | "address";
export function mergeSent(s: Submission, person: Profile | null): { values: Pick<Profile, "name" | "status" | Changed>; was: Partial<Record<Changed, string>> } {
  if (!person) return { values: { name: s.name, status: s.status, phone: s.phone, email: s.email, birthday: s.birthday, address: s.address }, was: {} };
  const same: Record<Changed, boolean> = {
    phone: !s.phone || (digits(s.phone) === digits(person.phone) && !!digits(s.phone)),
    email: !s.email || words(s.email) === words(person.email),
    birthday: !s.birthday || s.birthday === person.birthday || (s.birthday.startsWith("--") && person.birthday?.slice(-5) === s.birthday.slice(-5)),
    address: !s.address || words(s.address) === words(person.address),
  };
  const values = { name: person.name, status: person.status, phone: person.phone, email: person.email, birthday: person.birthday, address: person.address };
  const was: Partial<Record<Changed, string>> = {};
  for (const k of ["phone", "email", "birthday", "address"] as const) if (!same[k]) { was[k] = person[k] ?? ""; (values as Record<Changed, string | null>)[k] = s[k]; }
  return { values, was };
}
