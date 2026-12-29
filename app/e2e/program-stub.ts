import type { Page } from "@playwright/test";

// Stands in for the church's saved programs and studies, so the Live page's program dropdown can be tested without data.
// Today's program has John 3:16 with Jordan Lee and Mary Tan as the Who names. An older program has no verse.
export const TODAY = new Date().toLocaleDateString("en-CA");
export const PROGRAMS = [
  { id: "p-today", service_date: TODAY, title: "Sunday Service", updated_at: "2026-12-20T09:00:00Z", updated_by: null, updated_by_email: "", owner_id: "u1", church_id: null },
  { id: "p-old", service_date: "2026-12-06", title: "Last week", updated_at: "2026-12-06T09:00:00Z", updated_by: null, updated_by_email: "", owner_id: "u1", church_id: null },
];
const LINES = {
  0: [{ id: "a", level: 0, text: "Prelude" }],
  2: [
    { id: "v", level: 0, text: "Today's Verse" },
    { id: "v1", level: 1, text: "John 3:16", studyId: "s1" },
    { id: "w1", level: 2, text: "Jordan Lee" },
    { id: "w2", level: 2, text: "Mary Tan" },
  ],
};

// Answers the programs and scripture_studies requests. failList makes the program list fail.
export async function stubPrograms(page: Page, opts: { failList?: boolean; noPrograms?: boolean; service?: object } = {}) {
  await page.route("**/rest/v1/programs*", async (route) => {
    const url = new URL(route.request().url());
    const single = /vnd\.pgrst\.object/.test(route.request().headers()["accept"] ?? "");
    if (url.searchParams.get("id")) {
      const id = (url.searchParams.get("id") ?? "").replace(/^eq\./, "");
      const row = PROGRAMS.find((p) => p.id === id);
      const body = { id, title: row?.title, service_date: row?.service_date, data: { lines: id === "p-today" ? LINES : { 0: [{ id: "a", level: 0, text: "Prelude" }] } } };
      return route.fulfill({ json: single ? body : [body], status: row ? 200 : 406 });
    }
    // The day's order of worship, asked for by its date
    if (url.searchParams.get("service_date")) return route.fulfill({ json: opts.service ? [{ data: { lines: opts.service } }] : [] });
    if (opts.failList) return route.fulfill({ status: 500, json: { message: "down" } });
    const list = opts.noPrograms ? [] : PROGRAMS.map(({ id, service_date, title }) => ({ id, service_date, title }));
    return route.fulfill({ json: list });
  });
  await page.route("**/rest/v1/scripture_studies*", async (route) => {
    const single = /vnd\.pgrst\.object/.test(route.request().headers()["accept"] ?? "");
    const body = { data: { slides: [{ kind: "passage", title: "John 3:16", text: "For God so loved the world, that he gave his only Son." }] } };
    return route.fulfill({ json: single ? body : [body] });
  });
}
