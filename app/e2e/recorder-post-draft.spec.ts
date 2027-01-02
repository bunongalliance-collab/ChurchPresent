import { expect, test, type Page } from "@playwright/test";
import { pickSlate } from "./pick-slate";
import { stubPrograms } from "./program-stub";

// The draft of a Facebook post, with a stand-in for the sign-in and for the helper program with its AI.
// Needs any VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY; every request is answered here.
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});
const CHURCH = "00000000-0000-0000-0000-00000000000a";
const PAGE = { name: "Test Church Page", expires: null };
type Writer = { state: string; model: string; models: string[] };
interface Helper { writer?: Writer; posts: object[]; sent: URL[]; asked: Record<string, unknown>[]; answers: { status: number; json: object }[]; hold: boolean; refuse: string; picks: string[] }
const READY: Writer = { state: "ready", model: "qwen3.5:4b", models: ["qwen3.5:4b", "gemma4:e2b"] };
const DRAFT = { status: 200, json: { title: "Faith in the Storm | John 3:16", invitation: "Join us for Faith in the Storm." } };
const newHelper = (over: Partial<Helper> = {}): Helper => ({ writer: READY, posts: [], sent: [], asked: [], answers: [DRAFT], hold: false, refuse: "", picks: [], ...over });
const DECK = {
  font: "Arial", size: 70, bg: "#000", fg: "#fff", showLabels: true,
  slides: [{ label: "V1", rows: ["Amazing grace! How sweet the sound"] }, { label: "C", rows: ["My chains are gone"] }],
  outline: [{ title: "Hymn: 45. Amazing Grace", item: "Hymn", detail: "45. Amazing Grace", first: 0, count: 2 }],
};

async function helperRoutes(page: Page, h: Helper) {
  await page.route(/127\.0\.0\.1:8787\/posts/, async (r) => {
    const q = r.request(), url = new URL(q.url());
    if (url.pathname === "/posts/write") {
      h.asked.push(q.postDataJSON());
      while (h.hold) await new Promise((d) => setTimeout(d, 50));
      const a = h.answers.length > 1 ? h.answers.shift()! : h.answers[0];
      return r.fulfill(a).catch(() => { /* the page stopped waiting */ });
    }
    if (url.pathname === "/posts/check" && h.refuse) return r.fulfill({ status: 400, json: { error: h.refuse } });
    if (url.pathname === "/posts/writer") { const m = q.postDataJSON().model as string; h.picks.push(m); h.writer = m ? { ...READY, model: m } : { ...READY, state: "off", model: "" }; }
    if (q.method() === "POST" && url.pathname === "/posts") { h.sent.push(url); h.posts = [{ id: "p1", title: url.searchParams.get("title"), page: PAGE.name, state: "waiting", note: "", done: 0, total: 0, canCancel: true, canRetry: false }]; }
    return r.fulfill({ json: { page: PAGE, posts: h.posts, ...(h.writer ? { writer: h.writer } : {}) } });
  });
}
async function open(page: Page, h: Helper, theme = "light", more?: () => Promise<void>) {
  const user = { id: "00000000-0000-0000-0000-000000000001", email: "me@example.com", aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
  await page.addInitScript(({ u, t, deck }) => {
    delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker;
    localStorage.setItem("theme", t); localStorage.setItem("recorderTitle", "Faith in the Storm"); localStorage.setItem("lyricsDeck", JSON.stringify(deck));
    const session = JSON.stringify({ access_token: "x.eyJzdWIiOiJ4In0.x", refresh_token: "r", token_type: "bearer", expires_in: 1e6, expires_at: Math.floor(Date.now() / 1000) + 1e6, user: u });
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (k: string) { return /^sb-.*-auth-token$/.test(k) ? session : get.call(this, k); };
  }, { u: user, t: theme, deck: DECK });
  await page.route("**/auth/v1/**", (r) => r.fulfill({ json: user }));
  await page.route("**/rest/v1/**", (r) => r.fulfill({ json: r.request().url().includes("rpc/my_churches") ? [{ id: CHURCH, name: "Test Church", status: "active", role: "admin", join_code: null }] : [] }));
  await page.route("**/settings?**", (r) => r.fulfill({ json: { keys: [], page: "" } }));
  await helperRoutes(page, h);
  await more?.();
  await page.goto("/#live");
  await page.waitForResponse(/8787\/posts/);
}
async function record(page: Page, ms = 2000) {
  await page.waitForTimeout(450);   // a tap right after Stop does not count
  await page.getByRole("button", { name: "Start recording" }).first().click();
  await pickSlate(page, "No slate");
  await page.waitForTimeout(ms);
  await page.getByRole("button", { name: "Stop recording" }).first().click();
  await expect(page.getByRole("status").filter({ hasText: /^Saved/ }).last()).toBeVisible();
}
const dialog = (page: Page) => page.getByRole("dialog", { name: "Post to Facebook" });
const openBox = async (page: Page) => { await page.getByRole("button", { name: "Post to Facebook" }).click(); await expect(dialog(page)).toBeVisible(); };
const inView = (page: Page) => dialog(page).evaluate((box) => [...box.querySelectorAll("input, textarea, button")].every((e) => {
  const r = e.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && e.contains(hit) && r.height >= 32;
}) && document.documentElement.scrollWidth <= innerWidth);

test.skip(({ isMobile }) => isMobile, "phones don't run the helper program");

for (const theme of ["light", "dark"]) test(`the draft can be changed, and only Post sends it (${theme})`, async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const h = newHelper();
  await open(page, h, theme);
  await record(page);
  await openBox(page);
  await expect(page.getByLabel("Title on Facebook")).toHaveValue("Faith in the Storm | John 3:16");
  await expect(page.getByLabel("Text with the video")).toHaveValue("Join us for Faith in the Storm.");
  expect(h.asked).toHaveLength(1);
  expect(h.asked[0]).toMatchObject({ sermon: "Faith in the Storm", church: "Test Church" });
  expect(await inView(page)).toBe(true);
  await page.screenshot({ path: test.info().outputPath("draft.png") });
  await page.getByLabel("Text with the video").fill("Dòng một\nCầu Chúa ban phước");
  expect(h.sent).toHaveLength(0);
  await dialog(page).getByRole("button", { name: "Post", exact: true }).click();
  await expect(page.getByText("Waiting its turn.")).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
  expect(h.sent).toHaveLength(1);
  expect(h.sent[0].searchParams.get("title")).toBe("Faith in the Storm | John 3:16");
  expect(h.sent[0].searchParams.get("text")).toBe("Dòng một\nCầu Chúa ban phước");
  expect(errors).toEqual([]);
});

test("the list with times comes from the service order, not from the words on the slide", async ({ page }) => {
  test.setTimeout(60_000);
  const h = newHelper();
  await open(page, h);
  await page.getByRole("radio", { name: "This computer" }).or(page.getByRole("button", { name: "This computer" })).first().click();
  // A stand-in for the screen window, on the chorus
  await page.evaluate(() => {
    const ch = new BroadcastChannel("church-projector");
    setInterval(() => ch.postMessage({ type: "state", index: 1, sid: "s", visible: true, changedAt: 1 }), 500);
  });
  await page.waitForTimeout(1500);
  await record(page, 17_000);
  await openBox(page);
  await expect(page.getByLabel("Text with the video")).toHaveValue("Join us for Faith in the Storm.\n\nIn this video:\n0:00 Hymn: 45. Amazing Grace");
  expect(h.asked[0].items).toEqual(["Hymn: 45. Amazing Grace"]);
  // The words are background, in their own field
  expect(h.asked[0].service).toEqual([{ name: "Hymn: 45. Amazing Grace", words: "Amazing grace! How sweet the sound My chains are gone" }]);
  expect(JSON.stringify({ ...h.asked[0], service: [] })).not.toContain("chains");
});

for (const picked of ["p-today", "p-old"]) test(`Today's Verse comes from the day's program, with ${picked} picked on the page`, async ({ page }) => {
  const h = newHelper();
  await open(page, h, "light", () => stubPrograms(page));
  await page.locator("#rc-program").selectOption(picked);
  await page.waitForTimeout(500);
  await record(page);
  await expect.poll(() => h.asked.length).toBe(1);
  expect(h.asked[0]).toMatchObject({ passage: "John 3:16", verse: "For God so loved the world, that he gave his only Son.", pastor: "Jordan Lee, Mary Tan" });
});

test("the draft gets the whole service of the day, also what the video did not show, without people or prayers", async ({ page }) => {
  const line = (level: number, text: string) => ({ id: text, level, text });
  const h = newHelper();
  await open(page, h, "light", async () => {
    await page.addInitScript(() => localStorage.setItem("recorderTitle", ""));
    await stubPrograms(page, { service: { 0: [line(0, "Opening Prayer"), line(1, "Mary Tan")], 1: [line(0, "Opening Song"), line(1, "12. Holy, Holy"), line(0, "Message"), line(1, "Peace on the Sea"), line(2, "Jordan Lee")] } });
  });
  await record(page);
  await expect.poll(() => h.asked.length).toBe(1);
  // The saved presentation is not running, so it is not part of the service
  expect(h.asked[0].service).toEqual([{ name: "Opening Song: 12. Holy, Holy", words: "" }, { name: "Message: Peace on the Sea", words: "" }]);
  expect(h.asked[0]).toMatchObject({ sermon: "Peace on the Sea", items: [] });
});

test("typed words are kept; Write another replaces them, and Undo brings them back", async ({ page }) => {
  const h = newHelper({ hold: true });
  await open(page, h);
  await record(page);
  await openBox(page);
  await expect(dialog(page).getByText("is writing the invitation")).toBeVisible();
  await expect(page.getByLabel("Title on Facebook")).toHaveValue("Faith in the Storm");
  await page.getByLabel("Text with the video").fill("My own words");
  h.hold = false;
  await expect(dialog(page).getByText("Your words were kept")).toBeVisible();
  await expect(page.getByLabel("Text with the video")).toHaveValue("My own words");
  await dialog(page).getByRole("button", { name: "Write another" }).click();
  await expect(page.getByLabel("Text with the video")).toHaveValue("Join us for Faith in the Storm.");
  await dialog(page).getByRole("button", { name: "Undo" }).click();
  await expect(page.getByLabel("Text with the video")).toHaveValue("My own words");
});

test("Ollama closed: the box says so, and Try again works", async ({ page }) => {
  const h = newHelper({ writer: { state: "closed", model: "", models: [] }, answers: [{ status: 409, json: { error: "Ollama is not running on this computer. Type your own, or open Ollama and try again." } }, DRAFT] });
  await open(page, h);
  await record(page);
  await openBox(page);
  await expect(dialog(page).getByRole("status")).toContainText("Ollama is not running");
  await page.screenshot({ path: test.info().outputPath("closed.png") });
  await dialog(page).getByRole("button", { name: "Try again" }).click();
  await expect(page.getByLabel("Text with the video")).toHaveValue("Join us for Faith in the Storm.");
});

test("Post while it writes sends what is in the box; a refusal can be sent again with the same words", async ({ page }) => {
  const h = newHelper({ hold: true, refuse: "Not enough space on this computer to prepare the video." });
  await open(page, h);
  await record(page);
  await openBox(page);
  await page.getByLabel("Text with the video").fill("Typed");
  await dialog(page).getByRole("button", { name: "Post", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Not enough space" })).toBeVisible();
  h.refuse = ""; h.hold = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect.poll(() => h.sent.length).toBe(1);
  expect(h.sent[0].searchParams.get("text")).toBe("Typed");
});

test("keyboard: focus stays in the box, Escape closes it without losing the words, and Not now keeps the offer", async ({ page }) => {
  const h = newHelper();
  await open(page, h);
  await record(page);
  await openBox(page);
  for (let i = 0; i < 12; i++) await page.keyboard.press("Tab");
  expect(await dialog(page).evaluate((b) => b.contains(document.activeElement))).toBe(true);
  await page.getByLabel("Text with the video").fill("Mine h l");
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await openBox(page);
  await expect(page.getByLabel("Text with the video")).toHaveValue("Mine h l");
  await dialog(page).getByRole("button", { name: "Not now" }).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(h.sent).toHaveLength(0);
  await openBox(page);
  await expect(page.getByLabel("Text with the video")).toHaveValue("Mine h l");
});

test("Off in Settings, or an older helper, posts with one tap as before", async ({ page }) => {
  const h = newHelper();
  await open(page, h);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const box = page.getByRole("region", { name: "Post recordings" });
  const pick = box.getByLabel("AI that writes the draft");
  await expect(pick).toHaveValue("qwen3.5:4b");
  await pick.selectOption("gemma4:e2b");
  await expect(pick).toHaveValue("gemma4:e2b");
  await box.screenshot({ path: test.info().outputPath("settings.png") });
  await pick.selectOption("Off");
  await expect(box.getByText("one tap posts the recording there")).toBeVisible();
  expect(h.picks).toEqual(["gemma4:e2b", ""]);
  await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close" }).click();
  await record(page);
  await page.getByRole("button", { name: "Post to Facebook" }).click();
  await expect.poll(() => h.sent.length).toBe(1);
  expect(h.sent[0].searchParams.has("text")).toBe(false);
  expect(h.asked).toHaveLength(0);
});

test("each recording keeps its own words", async ({ page }) => {
  const h = newHelper();
  await open(page, h);
  await record(page);
  await openBox(page);
  await page.getByLabel("Text with the video").fill("Words for the first one");
  await page.keyboard.press("Escape");
  await record(page);
  await expect.poll(() => h.asked.length).toBe(2);
  const offers = page.getByRole("button", { name: "Post to Facebook" });
  await expect(offers).toHaveCount(2);
  await offers.last().click();
  await expect(page.getByLabel("Text with the video")).toHaveValue("Join us for Faith in the Storm.");
  await page.keyboard.press("Escape");
  await offers.first().click();
  await expect(page.getByLabel("Text with the video")).toHaveValue("Words for the first one");
  await dialog(page).getByRole("button", { name: "Post", exact: true }).click();
  await expect.poll(() => h.sent.length).toBe(1);
  expect(h.sent[0].searchParams.get("text")).toBe("Words for the first one");
  await expect(offers).toHaveCount(1);   // the other one can still be posted
});

test("the helper goes away while the person types: the box and the words stay, and go with the video later", async ({ page }) => {
  test.setTimeout(60_000);
  const h = newHelper();
  await open(page, h);
  await record(page);
  await openBox(page);
  await page.getByLabel("Text with the video").fill("My words");
  await page.route(/127\.0\.0\.1:8787\/posts/, (r) => r.abort());
  await dialog(page).getByRole("button", { name: "Post", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "helper program" }).first()).toBeVisible();
  await page.unroute(/127\.0\.0\.1:8787\/posts/);
  await helperRoutes(page, h);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect.poll(() => h.sent.length).toBe(1);
  expect(h.sent[0].searchParams.get("text")).toBe("My words");
});

test("a narrow window still fits the whole box", async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 700 });
  const h = newHelper();
  await open(page, h);
  await record(page);
  await openBox(page);
  await page.screenshot({ path: test.info().outputPath("narrow.png") });
  expect(await inView(page)).toBe(true);
});
