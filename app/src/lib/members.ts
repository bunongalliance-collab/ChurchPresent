// Members (supabase/members.sql): the people of a church, on the Members page (#members). Admins change them; members
// of the team marked Pastor can look. The database decides. Nothing here is kept in the browser.
// Not the team's sign-ins: those are church_members (lib/church.ts).
import { selectAll, supabase } from "./supabase";
import { useChurch } from "./church";
import { usePastor } from "./pastor";

export interface Profile {
  id: string; church_id: string; name: string; status: string; phone: string; email: string;
  birthday: string | null;       // "1990-03-14", or "--03-14" when the year isn't known
  joined: string | null; address: string; groups: string[]; household_id: string | null; has_photo: boolean; notes: string;
}

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// "1990-03-14" -> "March 14, 1990"; "--03-14" -> "March 14"
export function dateWords(d: string | null): string {
  const m = d?.match(/^(\d{4}|-)-(\d{2})-(\d{2})$/);
  return m ? `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}${m[1] === "-" ? "" : `, ${m[1]}`}` : "";
}

// A month, day and optional year as the text the database keeps, or null when there is no such day
export function toDate(y: number | null, m: number, d: number): string | null {
  if (!Number.isInteger(m) || !Number.isInteger(d) || m < 1 || m > 12 || d < 1) return null;
  if (y !== null && (!Number.isInteger(y) || y < 1000 || y > 9999)) return null;
  if (d > new Date(Date.UTC(y ?? 2000, m, 0)).getUTCDate()) return null;   // 2000 has a February 29
  return `${y ?? "-"}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export const splitGroups = (s: string) => [...new Set(s.split(/[,;]/).map((g) => g.trim()).filter(Boolean))];
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => [...w][0].toUpperCase()).join("") || "?";

export function useMembersAccess(): { ready: boolean; view: boolean; edit: boolean } {
  const { ready, session, current } = useChurch();
  const pastor = usePastor();
  const active = !!session && current?.status === "active";
  const edit = active && current?.role === "admin";
  return { ready: ready && (!active || edit || pastor.ready), view: edit || (active && pastor.isPastor), edit };
}

export const friendly = (m: string) =>
  /member_profiles|member-photos|bucket/i.test(m) && /exist|schema cache|not found/i.test(m) ? "Members are not set up yet. Run supabase/members.sql in the Supabase SQL editor."
  : /row-level|policy|permission/i.test(m) ? "Only this church's admins can change members."
  : /fetch|network|load failed/i.test(m) ? "Couldn't reach the database. Check your connection and try again." : m;

export async function loadMembers(churchId: string): Promise<{ data: Profile[]; error: string | null }> {
  const { data, error } = await selectAll<Profile>((from, to) => supabase!.from("member_profiles")
    .select("id, church_id, name, status, phone, email, birthday, joined, address, groups, household_id, has_photo, notes")
    .eq("church_id", churchId).order("id").range(from, to));
  return { data: (data ?? []).sort((a, b) => a.name.localeCompare(b.name)), error: error && friendly(error.message) };
}

// Names only, for the Live page's suggestions. Empty when they can't be read.
export async function loadMemberNames(churchId: string): Promise<string[]> {
  const { data } = await selectAll<{ name: string }>((from, to) => supabase!.from("member_profiles")
    .select("name").eq("church_id", churchId).order("id").range(from, to));
  return [...new Set((data ?? []).map((m) => m.name))].sort((a, b) => a.localeCompare(b));
}

const photoPath = (p: Pick<Profile, "id" | "church_id">) => `${p.church_id}/${p.id}.jpg`;
const photos = () => supabase!.storage.from("member-photos");

export async function photoUrl(p: Profile): Promise<string | null> {
  const { data } = await photos().createSignedUrl(photoPath(p), 3600);
  return data?.signedUrl ?? null;
}

// Phone photos are several megabytes: keep a small JPG
async function smallPhoto(file: File): Promise<Blob | null> {
  try {
    const img = await createImageBitmap(file);
    const k = Math.min(1, 480 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "white"; ctx.fillRect(0, 0, c.width, c.height);   // a clear PNG background would turn black
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((done) => c.toBlob(done, "image/jpeg", 0.85));
  } catch { return null; }
}

// Adds or changes one person. `relative` is someone in the same household (null = no one).
export async function saveMember(p: Profile, isNew: boolean, relative: Profile | null, photo: File | null): Promise<string | null> {
  const table = () => supabase!.from("member_profiles");
  const row = { ...p, household_id: relative ? relative.household_id ?? crypto.randomUUID() : null };
  if (photo) {
    const small = await smallPhoto(photo);
    if (!small) return "That photo can't be opened here. Use a JPG or PNG.";
    const { error } = await photos().upload(photoPath(p), small, { contentType: "image/jpeg", upsert: true });
    if (error) return friendly(error.message);
    row.has_photo = true;
  }
  if (relative && !relative.household_id) {
    const { error } = await table().update({ household_id: row.household_id }).eq("id", relative.id);
    if (error) return friendly(error.message);
  }
  if (isNew) {
    const { error } = await table().insert(row);
    return error && friendly(error.message);
  }
  const { data, error } = await table().update(row).eq("id", p.id).select("id");
  if (error) return friendly(error.message);
  return data.length ? null : "This person was deleted by someone else, so the changes weren't saved.";
}

export async function deleteMember(p: Profile): Promise<string | null> {
  const { error } = await supabase!.from("member_profiles").delete().eq("id", p.id);
  if (error) return friendly(error.message);
  if (!p.has_photo) return null;
  const gone = await photos().remove([photoPath(p)]);
  return gone.error ? `${p.name} was deleted, but the photo wasn't. Remove it in Supabase, under Storage, member-photos.` : null;
}

// One request, so either everyone is added or no one is
export async function addMembers(rows: Omit<Profile, "id" | "has_photo">[]): Promise<string | null> {
  const { error } = await supabase!.from("member_profiles").insert(rows);
  return error && friendly(error.message);
}
