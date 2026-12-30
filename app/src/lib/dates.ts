// On its own, so the small member form page (/member/) can use it without the team app's code
// A month, day and optional year as the text the database keeps, or null when there is no such day
export function toDate(y: number | null, m: number, d: number): string | null {
  if (!Number.isInteger(m) || !Number.isInteger(d) || m < 1 || m > 12 || d < 1) return null;
  if (y !== null && (!Number.isInteger(y) || y < 1000 || y > 9999)) return null;
  if (d > new Date(Date.UTC(y ?? 2000, m, 0)).getUTCDate()) return null;   // 2000 has a February 29
  return `${y ?? "-"}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
