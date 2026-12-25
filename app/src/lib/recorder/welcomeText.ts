// The words on the Welcome cards: the chosen Program's title and date, or the operator's own text when one is typed.
// With no Program, the church name and today's date are used.
export interface WelcomeProgram { title: string; date: string }   // date as YYYY-MM-DD
export interface WelcomeLines { heading: string; date: string; kicker: string }

const CHURCH = "Montagnard Bunong Alliance Church";

function dateLine(iso: string): string {
  const d = new Date(`${iso}T12:00`);
  return d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).replace(",", "");
}

export function welcomeLines(program: WelcomeProgram | null, custom: string, today: Date): WelcomeLines {
  const typed = custom.trim();
  const title = program?.title.trim() ?? "";
  const iso = program?.date || today.toISOString().slice(0, 10);
  return {
    heading: typed || title || "Welcome",
    date: dateLine(iso),
    kicker: "WELCOME",
  };
}

export const WELCOME_CHURCH = CHURCH;
