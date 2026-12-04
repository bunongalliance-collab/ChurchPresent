// The name a signed-in person goes by in the app. It is the name typed at sign-up, saved to the account as
// display_name (and full_name, which the Bible reader already reads). Accounts made before that fall back to the email.
type Account = { email?: string | null; user_metadata?: Record<string, unknown> | null };

export function displayNameOf(user: Account): string {
  const m = user.user_metadata ?? {};
  for (const v of [m.display_name, m.full_name, m.name]) {
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return user.email ?? "";
}

// The name saved with a new account, for Supabase's auth record
export function signUpNameData(name: string) {
  const n = name.trim();
  return { display_name: n, full_name: n };
}
