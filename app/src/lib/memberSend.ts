// The member form's side of supabase/member-form.sql: the church behind a code, and sending. No sign-in, and nothing
// typed is kept on the phone. Kept apart from memberForm.ts (the admins' side) so the form page stays small.
import { translate as tr } from "./i18n";
import { publicDb, withTimeout } from "./supabase";

export interface MemberInfoEntry { id: string; name: string; phone: string; email: string; birthday: string | null; address: string; visitor: boolean; family: string }

type Answer = { data: unknown; error: { message: string } | null };
const LATE: Answer = { data: null, error: { message: "timeout" } };

// The church's name; null when the code is wrong, replaced or off; undefined when the database can't be reached
export async function formChurch(code: string): Promise<string | null | undefined> {
  if (!/^[A-Z2-9]{8}$/.test(code)) return null;
  if (!publicDb) return undefined;
  const { data, error } = await withTimeout<Answer>(publicDb.rpc("member_form", { form_code: code }), 15000, LATE);
  if (error) return /schema cache|does not exist/i.test(error.message) ? null : undefined;
  return typeof data === "string" && data ? data : null;
}

// A random id for the hourly limit. Its own, never the prayer form's: sharing it would tie an anonymous prayer to a name.
const DEVICE_KEY = "memberFormDevice";
function deviceId(): string {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) { id = crypto.randomUUID(); localStorage.setItem(DEVICE_KEY, id); }
    return id;
  } catch { return ""; }
}

// Returns a message for the person, or null when sent. Sending the same id again never makes a second entry.
export async function sendMemberInfo(code: string, e: MemberInfoEntry): Promise<string | null> {
  if (!publicDb) return tr("Sending needs a connection to the church's database.");
  if (!navigator.onLine) return tr("You're offline. Connect to the internet and send again. Your words are still here.");
  const { error } = await withTimeout<Answer>(publicDb.rpc("send_member_info", {
    form_code: code, sub_id: e.id, p_name: e.name, p_phone: e.phone, p_email: e.email, p_birthday: e.birthday, p_address: e.address,
    p_visitor: e.visitor, p_family: e.family, device_id: deviceId(),
  }), 20000, LATE);
  if (!error) return null;
  const m = error.message;
  if (m === "timeout") return tr("The connection is very slow. Send it again. It won't arrive twice.");
  if (/form_closed/.test(m)) return tr("This form isn't open. Ask the church for the new code.");
  if (/send_limit|church_limit/.test(m)) return tr("Please try again later, or tell an admin in person.");
  if (/empty_name/.test(m)) return tr("Type the name first.");
  if (/bad_birthday/.test(m)) return tr("Choose a month and a day that exist. The year needs four digits, or leave it empty.");
  return tr("It didn't send. Check your connection and try again.");
}
