import { expect, test, type BrowserContext, type Page } from "@playwright/test";

// The Sunday agent on the Live page, with stand-ins for the sign-in, the program, the helper and a second monitor.
// Needs any VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY; every request is answered here.
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});
test.skip(({ isMobile }) => isMobile, "phones don't get the agent (see recorder-sunday-phone.spec.ts)");

const CHURCH = "00000000-0000-0000-0000-00000000000a";
const TODAY = new Date().toLocaleDateString("en-CA");
const line = (level: number, text: string) => ({ id: text, level, text });
const LINES = { 0: [line(0, "Prelude")], 1: [line(0, "Welcome")], 2: [line(0, "Message"), line(1, "Peace")] };
interface World { on: boolean; monitors: number; program: { updated: string; lines: object } | null; elsewhere: boolean; old: boolean; selected: string; fullscreen: boolean; started: object[]; plans: object[]; summaries: object[]; theme: string }
const world = (o: Partial<World> = {}): World => ({ on: true, monitors: 2, program: { updated: "v1", lines: LINES }, elsewhere: false, old: false, selected: "", fullscreen: true, started: [], plans: [], summaries: [], theme: "light", ...o });

async function set(context: BrowserContext, w: World) {
  const user = { id: "00000000-0000-0000-0000-000000000001", email: "me@example.com", aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
  await context.addInitScript(({ user, w }) => {
    if (!localStorage.getItem("test.set")) {
      localStorage.setItem("test.set", "1"); localStorage.setItem("theme", w.theme); localStorage.setItem("test.monitors", String(w.monitors));
      localStorage.setItem("sundayAgent", JSON.stringify({ on: w.on })); if (w.selected) { localStorage.setItem("serviceProgramDraft5", JSON.stringify({ date: w.selected, coverKind: "Selected" })); localStorage.setItem("programDraftOwner", `${user.id}/00000000-0000-0000-0000-00000000000a`); }
      localStorage.setItem("recorderIntro", JSON.stringify({ on: false, type: "simple" }));
    }
    const session = JSON.stringify({ access_token: "x.eyJzdWIiOiJ4In0.x", refresh_token: "r", token_type: "bearer", expires_in: 1e6, expires_at: Math.floor(Date.now() / 1000) + 1e6, user });
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (k: string) { return /^sb-.*-auth-token$/.test(k) ? session : get.call(this, k); };
    // Monitors: the laptop, and as many others as the test says
    const all = [0, 1, 2].map((i) => ({ label: ["Laptop", "HDMI", "TV"][i], availLeft: i * 1920, availTop: 0, availWidth: 1920, availHeight: 1080, isPrimary: i === 0 }));
    const n = () => Number(localStorage.getItem("test.monitors"));
    Object.defineProperty(window.screen, "isExtended", { get: () => n() > 1, configurable: true });
    const list = Object.assign(new EventTarget(), { currentScreen: all[0] });
    Object.defineProperty(list, "screens", { get: () => all.slice(0, n()) });
    (window as unknown as { getScreenDetails: unknown }).getScreenDetails = async () => list;
    window.addEventListener("storage", (e) => { if (e.key === "test.monitors") list.dispatchEvent(new Event("screenschange")); });
    // Full screen without a click: allowed on the church PC, refused elsewhere
    let full: Element | null = null;
    Object.defineProperty(document, "fullscreenElement", { get: () => full });
    Element.prototype.requestFullscreen = async function (o?: { screen?: { label: string } }) {
      if (!w.fullscreen && !navigator.userActivation.isActive) throw new TypeError("needs a click");
      full = this; document.title = `full on ${o?.screen?.label}`; document.dispatchEvent(new Event("fullscreenchange"));
    } as Element["requestFullscreen"];
    document.exitFullscreen = async () => { full = null; document.title = "window"; document.dispatchEvent(new Event("fullscreenchange")); };
    // The recordings folder: files in the browser's own storage
    delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker;
    (window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("Recordings", { create: true });
    // Chrome without its pop-up permission: one new window for each click
    if (localStorage.getItem("test.popups") === "one") {
      const real = window.open.bind(window); let clicks = 0;
      window.addEventListener("click", () => { clicks = 1; }, true);
      window.open = (...a) => (clicks-- > 0 ? real(...a) : ((clicks = 0), null));
    }
  }, { user, w });
  await context.route("**/auth/v1/**", (r) => r.fulfill({ json: user }));
  await context.route("**/rest/v1/**", (r) => {
    const q = r.request(), url = q.url(), single = /vnd\.pgrst\.object/.test(q.headers()["accept"] ?? "");
    if (url.includes("rpc/my_churches")) return r.fulfill({ json: [{ id: CHURCH, name: "Test Church", status: "active", role: "admin", join_code: null }] });
    if (url.includes("/live_sessions")) {
      if (q.method() !== "GET") { w.started.push(q.postDataJSON()); return r.fulfill({ status: 201, json: [] }); }
      const row = { church_id: CHURCH, title: "Sunday", service_date: TODAY, started_at: "", active: true };
      return r.fulfill({ json: w.elsewhere ? (single ? row : [row]) : single ? null : [] });
    }
    if (url.includes("/programs") && url.includes(`service_date=eq.${TODAY}`)) return r.fulfill({ json: w.program ? [{ id: "p1", updated_at: w.program.updated, data: { coverKind: "SUNDAY SERVICE", lines: w.program.lines } }] : [] });
    if (w.selected && url.includes("/programs") && url.includes(`service_date=eq.${w.selected}`)) return r.fulfill({ json: [{ id: "p-sel", updated_at: "v1", data: { coverKind: "SELECTED", lines: LINES } }] });
    return r.fulfill({ json: [] });
  });
  await context.route(/127\.0\.0\.1:8787/, (r) => {
    const q = r.request(), p = new URL(q.url()).pathname;
    if (p === "/sunday/summary") { w.summaries.push(q.postDataJSON()); return r.fulfill({ json: { text: "Everything is ready but the projector." } }); }
    if (p === "/sunday") { if (q.method() === "POST") { w.plans.push(q.postDataJSON()); return r.fulfill({ json: q.postDataJSON() }); } return r.fulfill({ json: { on: w.on, time: "07:30", ...(w.old ? {} : { days: [0] }) } }); }
    if (p === "/settings") return r.fulfill({ json: { keys: [], page: "" } });
    return r.fulfill({ json: { page: null, posts: [], writer: { state: "ready", model: "m", models: ["m"] } } });
  });
}
const screens = (c: BrowserContext) => c.pages().filter((p) => p.url().includes("#projector:fill"));
const presenters = (c: BrowserContext) => c.pages().filter((p) => p.url().includes("#projector:presenter"));
const row = (page: Page, id: string) => page.getByRole("list", { name: "Checks" }).getByRole("listitem").filter({ has: page.locator("strong", { hasText: new RegExp(`^${id}`) }) });
const openPanel = (page: Page) => page.locator("details.sun").evaluate((d: HTMLDetailsElement) => { d.open = true; });

for (const theme of ["light", "dark"]) test(`opened by the helper, it starts today's service and fills the projector (${theme})`, async ({ page, context }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const w = world({ theme });
  await set(context, w);
  await page.goto("/live/?ready=1");
  await expect(row(page, "Projector")).toContainText("Full screen on the projector", { timeout: 20_000 });
  expect(screens(context)).toHaveLength(1);
  await expect.poll(() => screens(context)[0].title()).toBe("full on HDMI");
  expect(context.pages().filter((p) => p.url().includes("#projector:presenter"))).toHaveLength(1);
  expect(w.started).toHaveLength(1);
  expect(w.started[0]).toMatchObject({ church_id: CHURCH, service_date: TODAY, title: "SUNDAY SERVICE", active: true });
  await openPanel(page);
  for (const id of ["Program", "Service", "Projector", "Lower third"]) await expect(row(page, id)).toHaveClass("sun-ok");
  await expect(row(page, "Camera")).toContainText("picture", { ignoreCase: true });   // the test camera is slower than 30 fps
  // The list is on screen and nothing scrolls sideways
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath("panel.png") });
  expect(errors).toEqual([]);
});

test("nothing starts with the switch off, or without the helper's address", async ({ page, context }) => {
  const w = world({ on: false });
  await set(context, w);
  await page.goto("/live/?ready=1");
  await expect(page.getByRole("button", { name: "Get ready" })).toBeVisible();
  await page.waitForTimeout(3500);
  expect(w.started).toHaveLength(0);
  await page.evaluate(() => localStorage.setItem("sundayAgent", JSON.stringify({ on: true })));
  await page.goto("/#live");
  await page.waitForTimeout(3500);
  expect(w.started).toHaveLength(0);
  expect(context.pages()).toHaveLength(1);
  await page.getByRole("button", { name: "Get ready" }).click();
  await expect.poll(() => screens(context).length).toBe(1);
});

test("without permission, the first click fills the projector and does not move the slides", async ({ page, context }) => {
  await set(context, world({ fullscreen: false }));
  await page.goto("/live/?ready=1");
  await expect(row(page, "Projector")).toContainText("Click the projector screen once", { timeout: 20_000 });
  const screen = screens(context)[0];
  await screen.locator(".stage").click();
  await expect(row(page, "Projector")).toContainText("Full screen");
  await expect(screen.locator(".counter")).toHaveText(/^1 \//);
  await screen.locator(".stage").click();
  await expect(screen.locator(".counter")).toHaveText(/^2 \//);
});

test("with one screen the slides run in a window, and fill the projector when it comes, and again when it comes back", async ({ page, context }) => {
  const w = world({ monitors: 1 });
  await set(context, w);
  await page.goto("/live/?ready=1");
  await expect(row(page, "Projector")).toContainText("No second screen", { timeout: 20_000 });
  expect(screens(context)).toHaveLength(1);
  expect(await screens(context)[0].evaluate(() => !!document.fullscreenElement)).toBe(false);
  await expect(row(page, "Lower third")).toContainText("Following");
  const monitors = (n: number) => page.evaluate((v) => localStorage.setItem("test.monitors", String(v)), n);
  await monitors(2);
  await expect(row(page, "Projector")).toContainText("Full screen", { timeout: 10_000 });
  await monitors(1);
  await expect(row(page, "Projector")).toContainText("No second screen");
  await monitors(2);
  await expect(row(page, "Projector")).toContainText("Full screen");
  expect(screens(context)).toHaveLength(1);
  expect(w.started).toHaveLength(1);
});

test("one screen, opened by the helper: the service starts and both windows open", async ({ page, context }) => {
  const w = world({ monitors: 1 });
  await set(context, w);
  await page.goto("/live/?ready=1");
  await expect(row(page, "Service")).toContainText("Started", { timeout: 20_000 });
  await expect.poll(() => context.pages().filter((p) => p.url().includes("#projector:")).length).toBe(2);
  await expect(page.getByText("Service started").or(row(page, "Slides").getByText("4 slides."))).toBeVisible();
  const presenter = context.pages().find((p) => p.url().includes("#projector:presenter"))!;
  await expect(presenter.getByText("Next", { exact: false }).first()).toBeVisible();
  expect(w.started).toHaveLength(1);
});

test("a service already running with its Presenter closed: the Presenter opens again, once", async ({ page, context }) => {
  const w = world();
  await set(context, w);
  await page.goto("/live/?ready=1");
  await expect(row(page, "Presenter")).toContainText("Open on this computer", { timeout: 20_000 });
  await presenters(context)[0].close();
  await expect(row(page, "Presenter")).toContainText("closed", { timeout: 12_000 });
  expect(presenters(context)).toHaveLength(0);   // closing it is the person's choice
  await row(page, "Presenter").getByRole("button", { name: "Open the Presenter" }).click();
  await expect(row(page, "Presenter")).toContainText("Open on this computer");
  await presenters(context)[0].close();
  await page.reload();
  await expect.poll(() => presenters(context).length, { timeout: 20_000 }).toBe(1);
  await expect(row(page, "Presenter")).toContainText("Open on this computer");
  await page.reload();   // both windows are there: nothing more opens
  await expect(row(page, "Presenter")).toContainText("Open on this computer", { timeout: 15_000 });
  await page.waitForTimeout(6000);
  expect(presenters(context)).toHaveLength(1);
  expect(screens(context)).toHaveLength(1);
  expect(w.started).toHaveLength(1);
});

for (const monitors of [1, 2]) test(`without the pop-up permission each window opens with a click (${monitors} screens)`, async ({ page, context }) => {
  await set(context, world({ monitors }));
  await page.goto("/live/");
  await page.evaluate(() => localStorage.setItem("test.popups", "one"));
  await page.reload();
  await page.getByRole("button", { name: "Get ready" }).click();
  const blocked = page.getByText("Chrome stopped");
  await expect(blocked).toHaveCount(1, { timeout: 20_000 });
  expect(context.pages()).toHaveLength(2);
  await page.getByRole("button", { name: /^Open the (Presenter|screen window)$/ }).click();
  await expect.poll(() => [presenters(context).length, screens(context).length]).toEqual([1, 1]);
  await expect(blocked).toHaveCount(0);
  await expect(row(page, "Presenter")).toContainText("Open on this computer");
});

test("no program today starts nothing; making one carries on", async ({ page, context }) => {
  const w = world({ program: null });
  await set(context, w);
  await page.clock.install();
  await page.goto("/live/?ready=1");
  await expect(row(page, "Program")).toContainText("No program for today");
  expect(w.started).toHaveLength(0);
  w.program = { updated: "v1", lines: LINES };
  await page.clock.runFor(34_000);
  await expect.poll(() => w.started.length).toBe(1);
});

test("with none for today it uses the selected program, and today's once there is one", async ({ page, context }) => {
  const w = world({ program: null, selected: "2026-11-01" });
  await set(context, w);
  await page.goto("/live/?ready=1");
  await expect(row(page, "Program")).toContainText("SELECTED · Sun 1 Nov", { timeout: 15_000 });
  await expect(row(page, "Projector")).toContainText("Full screen", { timeout: 15_000 });
  expect(w.started).toHaveLength(1);
  expect(w.started[0]).toMatchObject({ service_date: "2026-11-01", title: "SELECTED" });
  await page.reload();   // the same service goes on
  await expect(row(page, "Program")).toContainText("Sun 1 Nov", { timeout: 15_000 });
  await page.waitForTimeout(3500);
  expect(w.started).toHaveLength(1);
  w.program = { updated: "v1", lines: LINES };
  await page.reload();
  await expect.poll(() => w.started.length, { timeout: 15_000 }).toBe(2);
  expect(w.started[1]).toMatchObject({ service_date: TODAY });
  await expect(row(page, "Program")).toContainText("Today's program is here");
  expect(screens(context)).toHaveLength(1);
});

test("a selected program already under way is not replaced by today's", async ({ page, context }) => {
  const w = world({ program: null, selected: "2026-11-01" });
  await set(context, w);
  await page.goto("/live/?ready=1");
  await expect(row(page, "Projector")).toContainText("Full screen", { timeout: 20_000 });
  const screen = screens(context)[0];
  await screen.locator(".stage").click();
  await expect(screen.locator(".counter")).toHaveText(/^2 \//);
  w.program = { updated: "v1", lines: LINES };
  await page.reload();
  await expect(row(page, "Program")).toContainText("left as they are", { timeout: 15_000 });
  await expect(screen.locator(".counter")).toHaveText(/^2 \//);
  expect(w.started).toHaveLength(1);
});

test("a service on another computer is left alone until the person says so", async ({ page, context }) => {
  const w = world({ elsewhere: true });
  await set(context, w);
  await page.goto("/live/?ready=1");
  await expect(row(page, "Service")).toContainText("another computer", { timeout: 15_000 });
  expect(w.started).toHaveLength(0);
  await row(page, "Service").getByRole("button", { name: "Start here instead" }).click();
  await expect.poll(() => w.started.length).toBe(1);
});

test("a reload in the middle of the service keeps the slide, also when the program changed", async ({ page, context }) => {
  const w = world();
  await set(context, w);
  await page.goto("/live/?ready=1");
  await expect(row(page, "Projector")).toContainText("Full screen", { timeout: 20_000 });
  const screen = screens(context)[0];
  await screen.locator(".stage").click();
  await expect(screen.locator(".counter")).toHaveText(/^2 \//);
  w.program = { updated: "v2", lines: { ...LINES, 3: [line(0, "Closing Prayer")] } };
  await page.reload();
  await expect(row(page, "Program")).toContainText("left as they are", { timeout: 15_000 });
  await expect(screen.locator(".counter")).toHaveText(/^2 \//);
  expect(w.started).toHaveLength(1);
  expect(screens(context)).toHaveLength(1);
});

test("a change before the service begins gives the new slides", async ({ page, context }) => {
  const w = world();
  await set(context, w);
  await page.goto("/live/?ready=1");
  await expect(row(page, "Projector")).toContainText("Full screen", { timeout: 20_000 });
  const screen = screens(context)[0], before = await screen.locator(".counter").innerText();
  w.program = { updated: "v2", lines: { ...LINES, 3: [line(0, "Closing Prayer")] } };
  await page.reload();
  await expect(screen.locator(".counter")).not.toHaveText(before, { timeout: 15_000 });
  await expect(screen.locator(".counter")).toHaveText(/^1 \//);
  expect(w.started).toHaveLength(1);
});

test("Record starts at once and saves in the chosen folder, never over another file", async ({ page, context }) => {
  test.setTimeout(60_000);
  await set(context, world());
  await page.goto("/#live");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const card = page.getByRole("region", { name: "Sunday agent" });
  await card.getByRole("button", { name: "Choose a folder" }).click();
  await expect(card.getByText("Record saves here by itself.")).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("settings.png") });
  await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close" }).click();
  for (let i = 0; i < 2; i++) {
    await page.waitForTimeout(450);   // a tap right after Stop does not count
    await page.getByRole("button", { name: "Start recording" }).click();
    await expect(page.getByRole("button", { name: "Stop recording" })).toBeVisible();
    await expect(page.getByRole("dialog", { name: "Start with a slate?" })).toHaveCount(0);
    await page.waitForTimeout(1500);
    await page.getByRole("button", { name: "Stop recording" }).click();
    await expect(page.getByRole("status").filter({ hasText: /^Saved/ })).toBeVisible();
  }
  const files = await page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("Recordings"), out: { name: string; size: number }[] = [];
    for await (const f of (dir as unknown as { values(): AsyncIterable<FileSystemFileHandle> }).values()) out.push({ name: f.name, size: (await f.getFile()).size });
    return out;
  });
  expect(files).toHaveLength(2);
  expect(files.every((f) => f.size > 1000)).toBe(true);
});

test("the switch, time and slate are kept, and the helper is told", async ({ page, context }) => {
  const w = world({ on: false });
  await set(context, w);
  await page.goto("/#live");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const card = page.getByRole("region", { name: "Sunday agent" });
  await card.getByRole("switch").click();
  await expect.poll(() => w.plans.at(-1)).toEqual({ on: true, time: "07:30", days: [0] });
  const day = (name: string) => card.getByRole("button", { name, exact: true });
  await expect(day("Sunday")).toHaveAttribute("aria-pressed", "true");
  await day("Sunday").click();   // the last day stays
  await expect(day("Sunday")).toHaveAttribute("aria-pressed", "true");
  await expect(card.getByText("Opens next:")).toBeVisible();
  await day("Wednesday").click();
  await expect.poll(() => w.plans.at(-1)).toEqual({ on: true, time: "07:30", days: [0, 3] });
  await expect(day("Wednesday")).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: test.info().outputPath("days.png") });
  await day("Sunday").click();
  await expect.poll(() => w.plans.at(-1)).toMatchObject({ days: [3] });
  await card.getByLabel("From this time").fill("08:15");
  await expect.poll(() => w.plans.at(-1)).toEqual({ on: true, time: "08:15", days: [3] });
  await card.getByLabel("Slate at the start").selectOption("full");
  expect(await page.evaluate(() => [JSON.parse(localStorage.getItem("sundayAgent")!).on, JSON.parse(localStorage.getItem("recorderIntro")!).type])).toEqual([true, "full"]);
  await card.getByRole("switch").click();
  await expect.poll(() => w.plans.at(-1)).toMatchObject({ on: false });
});

test("an older helper has no days to pick, and says how to get them", async ({ page, context }) => {
  await set(context, world({ old: true }));
  await page.goto("/#live");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const card = page.getByRole("region", { name: "Sunday agent" });
  await expect(card.getByText("To choose other days")).toBeVisible();
  await expect(card.getByRole("button", { name: "Monday" })).toHaveCount(0);
});

test("after the service was ended, a reload starts nothing and opening the page afresh does", async ({ page, context }) => {
  const w = world();
  await set(context, w);
  await page.goto("/live/?ready=1");
  await expect(row(page, "Projector")).toContainText("Full screen", { timeout: 20_000 });
  await page.evaluate(() => localStorage.removeItem("liveService"));
  await page.reload();
  await page.waitForTimeout(3500);
  expect(w.started).toHaveLength(1);
  await page.goto("about:blank");
  await page.goto("/live/?ready=1");
  await expect.poll(() => w.started.length, { timeout: 15_000 }).toBe(2);
});

test("the AI's words sit above the list, and only plain checks are sent", async ({ page, context }) => {
  const w = world({ monitors: 1 });
  await set(context, w);
  await page.goto("/live/?ready=1");
  await expect(page.getByText("Everything is ready but the projector.")).toBeVisible({ timeout: 25_000 });
  const sent = JSON.stringify(w.summaries[0]);
  expect(sent).toContain("No second screen");
  expect(sent).not.toContain("SUNDAY SERVICE");
});

for (const theme of ["light", "dark"]) test(`the slate, the church name and last week's title are checked, and put right with one tap (${theme})`, async ({ page, context }) => {
  const w = world({ theme, program: { updated: "v1", lines: { ...LINES, 1: [line(0, "Today's Verse"), line(1, "John 3:16"), line(2, "Jordan Lee")] } } });
  await set(context, w);
  const at = (id: string, date: string) => ({ id, service_date: date, title: "SUNDAY SERVICE", data: { lines: w.program!.lines } });
  await context.route(/rest\/v1\/programs\?select=id%2C\+?(%20)?(service_date|data)/, (r) => {
    const id = new URL(r.request().url()).searchParams.get("id")?.replace("eq.", ""), list = [at("p1", TODAY), at("p0", "2026-01-04")];
    return r.fulfill({ json: id ? list.find((p) => p.id === id) : list });
  });
  await context.addInitScript(([church]) => {
    if (localStorage.getItem("test.slate")) return;
    localStorage.setItem("test.slate", "1");
    localStorage.setItem("recorderTitle", "Faith in the Storm");
    localStorage.setItem("recorderIntro", JSON.stringify({ on: false, type: "full", program: "p0" }));
    localStorage.setItem("sundayAgent", JSON.stringify({ on: true, last: { church, title: "Faith in the Storm", day: "2026-01-04" } }));
  }, ["another-church"]);
  await page.goto("/live/?ready=1");
  await expect(row(page, "Slate")).toContainText("No slate is chosen", { timeout: 20_000 });
  await expect(row(page, "Church name")).toContainText("not the church of the last recording");
  await expect(row(page, "Church name")).toContainText("Test Church");
  await expect(page.locator("details.sun summary")).toContainText("Church name, Slate, Title");
  await row(page, "Slate").getByRole("button", { name: "Use the Pastor slate" }).click();
  await expect(row(page, "Slate")).toContainText("John 3:16 · Jordan Lee");
  await expect(row(page, "Slate")).toHaveClass("sun-ok");
  await page.locator("details.sun").evaluate((d: HTMLElement) => d.scrollIntoView());
  await page.screenshot({ path: test.info().outputPath("checks.png"), fullPage: true });
  await row(page, "Title").getByRole("button", { name: "Clear the title" }).click();
  await expect(row(page, "Title")).toHaveCount(0);
  expect(JSON.stringify(w.summaries)).not.toMatch(/Test Church|Jordan|Faith/);
});
