// The week's birthdays for the service slides: the program's date and the 6 days before it, so with a service every
// week each person is shown once a year. Birthdays are read from Members each time and never saved in the program.
import { selectAll, supabase } from "./supabase";
import { friendly, MONTHS } from "./members";
import type { BirthdayBlock } from "./servicePresentation";

export interface BirthdayPerson { id: string; name: string; status: string; birthday: string | null }
export interface Birthday { id: string; name: string; words: string }   // words: "December 24 · turned 9"
// People left off one program's slide. For another date it counts for nothing (a copied program starts complete).
export interface BirthdaysSkip { date: string; ids: string[] }
interface BirthdayChoice { date: string; birthdays?: boolean; birthdaysSkip?: BirthdaysSkip }

const DAY = 86400000;
const leap = (y: number) => new Date(Date.UTC(y, 1, 29)).getUTCMonth() === 1;

// The 7 calendar days, oldest first. In UTC, so no time zone moves a day. Empty for a date that isn't one.
function weekDays(iso: string): { y: number; m: number; d: number }[] {
  const end = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? Date.parse(`${iso}T00:00:00Z`) : NaN;
  if (Number.isNaN(end)) return [];
  return [6, 5, 4, 3, 2, 1, 0].map((back) => {
    const t = new Date(end - back * DAY);
    return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
  });
}

// "December 21–27", or "December 28–January 3"
export function rangeWords(iso: string): string {
  const days = weekDays(iso);
  if (!days.length) return "";
  const [a, b] = [days[0], days[6]];
  return `${MONTHS[a.m - 1]} ${a.d}–${a.m === b.m ? "" : `${MONTHS[b.m - 1]} `}${b.d}`;
}

export function weekBirthdays(people: BirthdayPerson[], iso: string): Birthday[] {
  const born = people.flatMap((p) => {
    const m = p.birthday?.match(/^(\d{4}|-)-(\d{2})-(\d{2})$/);
    return m && p.status.trim().toLowerCase() !== "inactive" ? [{ p, year: Number(m[1]) || 0, month: Number(m[2]), day: Number(m[3]) }] : [];
  }).sort((a, b) => a.p.name.localeCompare(b.p.name));
  return weekDays(iso).flatMap((on, i) => born
    // February 29 is kept on the 28th in a year without one
    .filter((b) => b.month === on.m && (b.day === on.d || (b.month === 2 && b.day === 29 && on.d === 28 && !leap(on.y))))
    .map((b) => {
      const age = b.year ? on.y - b.year : 0;
      return { id: b.p.id, name: b.p.name, words: `${MONTHS[b.month - 1]} ${b.day}${age > 0 ? ` · ${i === 6 ? "turns" : "turned"} ${age}` : ""}` };
    }));
}

export const skippedIds = (p: BirthdayChoice): string[] => (p.birthdaysSkip?.date === p.date && Array.isArray(p.birthdaysSkip.ids) ? p.birthdaysSkip.ids : []);

// What the slides show for a program, or nothing when its birthday slide is off
export function birthdayBlock(p: BirthdayChoice, people: BirthdayPerson[]): BirthdayBlock | undefined {
  if (!p.birthdays) return undefined;
  const skip = skippedIds(p);
  return { range: rangeWords(p.date), people: weekBirthdays(people, p.date).filter((b) => !skip.includes(b.id)) };
}

// The database gives people without access an empty list, not an error: check useMembersAccess as well
export async function loadBirthdayPeople(churchId: string): Promise<{ data: BirthdayPerson[]; error: string | null }> {
  const { data, error } = await selectAll<BirthdayPerson>((from, to) => supabase!.from("member_profiles")
    .select("id, name, status, birthday").eq("church_id", churchId).not("birthday", "is", null).order("id").range(from, to));
  return { data: data ?? [], error: error && friendly(error.message) };
}
