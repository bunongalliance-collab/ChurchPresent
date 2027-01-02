import { expect, test, type Page } from "@playwright/test";
import { pickSlate } from "./pick-slate";

// What must never be lost silently on a Sunday: the recording when the page is left, the sound, the drive's last space,
// the projector's picture, and a service that another computer has taken over.
// Needs any VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY; every request is answered here.
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});
const CHURCH = "00000000-0000-0000-0000-00000000000a";
type W = { __file: { bytes: number; closed: boolean; full?: boolean }; __mic?: MediaStreamTrack; __opened: number; __awake: number; showSaveFilePicker: unknown };

async function open(page: Page, o: { theme?: string; free?: number; hash?: string; ends?: string[] } = {}) {
  const user = { id: "00000000-0000-0000-0000-000000000001", email: "me@example.com", aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
  await page.addInitScript(({ user, theme }) => {
    localStorage.setItem("theme", theme);
    const session = JSON.stringify({ access_token: "x.eyJzdWIiOiJ4In0.x", refresh_token: "r", token_type: "bearer", expires_in: 1e6, expires_at: Math.floor(Date.now() / 1000) + 1e6, user });
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (k: string) { return /^sb-.*-auth-token$/.test(k) ? session : get.call(this, k); };
    const w = window as unknown as W;
    w.__file = { bytes: 0, closed: false }; w.__opened = 0; w.__awake = 0;
    w.showSaveFilePicker = async () => ({ name: "Sunday.mp4", getFile: async () => new File([], "Sunday.mp4"),
      createWritable: async () => ({ write: async (b: Blob) => { w.__file.bytes += b.size; }, close: async () => { if (w.__file.full) throw new Error("full"); w.__file.closed = true; } }) });
    const media = navigator.mediaDevices, real = media.getUserMedia.bind(media);
    media.getUserMedia = async (c) => { const s = await real(c); if (s.getAudioTracks()[0]) { w.__mic = s.getAudioTracks()[0]; w.__opened++; } return s; };
    Object.defineProperty(navigator, "wakeLock", { value: { request: async () => { w.__awake++; return { release: async () => { w.__awake--; } }; } } });
  }, { user, theme: o.theme ?? "light" });
  await page.route("**/auth/v1/**", (r) => r.fulfill({ json: user }));
  await page.route("**/rest/v1/**", (r) => {
    const q = r.request(), one = /vnd\.pgrst\.object/.test(q.headers()["accept"] ?? "");
    if (q.url().includes("rpc/my_churches")) return r.fulfill({ json: [{ id: CHURCH, name: "Test Church", status: "active", role: "admin", join_code: null }] });
    if (q.url().includes("/live_sessions") && q.method() === "PATCH") o.ends?.push(decodeURIComponent(q.url()));
    return r.fulfill({ json: one ? null : [] });
  });
  await page.route(/127\.0\.0\.1:8787/, (r) => (r.request().url().includes("/posts") && o.free !== undefined
    ? r.fulfill({ json: { page: null, posts: [], drive: { name: "C", free: o.free } } }) : r.abort()));
  await page.goto(`/${o.hash ?? "#live"}`);
}
const file = (page: Page) => page.evaluate(() => (window as unknown as W).__file);
const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`) });
async function record(page: Page) {
  await page.getByRole("button", { name: "Start recording" }).click();
  await page.waitForTimeout(450);
  await pickSlate(page, "No slate");
  await expect.poll(async () => (await file(page)).bytes, { timeout: 20_000 }).toBeGreaterThan(0);
}
async function toProgram(page: Page) {
  if (test.info().project.name === "phone") await page.getByRole("button", { name: "Open pages menu" }).click();
  await page.getByRole("link", { name: "Program", exact: true }).first().click();
}
const inside = (page: Page, name: string) => page.getByRole("button", { name }).evaluate((el) => {
  const q = el.getBoundingClientRect(), hit = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2);
  return q.top >= 0 && q.left >= 0 && q.bottom <= innerHeight && q.right <= innerWidth && q.height >= 32 && el.contains(hit);
});
const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

for (const theme of ["light", "dark"]) test(`leaving while recording asks first, and the video is saved (${theme})`, async ({ page }) => {
  await open(page, { theme });
  await record(page);
  await toProgram(page);
  const ask = page.getByRole("alertdialog", { name: "You are recording" });
  await expect(ask).toContainText("The video up to now is saved.");
  expect(await inside(page, "Stay on this page")).toBe(true);
  expect(await inside(page, "Stop recording and leave")).toBe(true);
  expect(await noSideScroll(page)).toBe(true);
  await shot(page, "leave");
  await expect(page.getByRole("button", { name: "Stay on this page" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Stop recording and leave" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Stay on this page" })).toBeFocused();   // not the page behind
  await page.getByRole("button", { name: "Stay on this page" }).click();
  await expect(ask).toBeHidden();
  const before = (await file(page)).bytes;
  await expect.poll(async () => (await file(page)).bytes, { timeout: 15_000 }).toBeGreaterThan(before);   // still recording
  await page.keyboard.press("Escape");
  await toProgram(page);
  await page.getByRole("button", { name: "Stop recording and leave" }).click();
  await expect(page).toHaveURL(/#program$/);
  await expect.poll(async () => (await file(page)).closed).toBe(true);
  await expect(page.getByText("Video saved: Sunday.mp4")).toBeVisible();
});

test("leaving another way, as with Back, still saves the recording", async ({ page }) => {
  await open(page);
  await record(page);
  await page.evaluate(() => { window.location.hash = "#notes"; });
  await expect.poll(async () => (await file(page)).closed).toBe(true);
  await expect(page.getByText("Video saved: Sunday.mp4")).toBeVisible();
});

test("a video that could not be saved after leaving is said until it is closed", async ({ page }) => {
  await open(page);
  await record(page);
  await page.evaluate(() => { (window as unknown as W).__file.full = true; window.location.hash = "#notes"; });
  const note = page.getByText("Sunday.mp4 could not be saved and may be lost.");
  await expect(note).toBeVisible();
  await page.waitForTimeout(8500);   // other errors close after 8 seconds
  await expect(note).toBeVisible();
});

for (const theme of ["light", "dark"]) test(`a sound input lost while recording is said at once, and opened again after Stop (${theme})`, async ({ page }) => {
  await open(page, { theme });
  await record(page);
  const opened = await page.evaluate(() => (window as unknown as W).__opened);
  await page.evaluate(() => { const t = (window as unknown as W).__mic!; t.stop(); t.dispatchEvent(new Event("ended")); });
  const note = page.getByText("The recording has no sound from here on.");
  await expect(note).toBeVisible();
  expect(await inside(page, "Stop recording")).toBe(true);
  expect(await noSideScroll(page)).toBe(true);
  await shot(page, "sound");
  expect(await page.evaluate(() => (window as unknown as W).__opened)).toBe(opened);   // a new one would look fine but not be recorded
  await page.getByRole("button", { name: "Stop recording" }).click();
  await expect(note).toBeHidden();
  await expect.poll(() => page.evaluate(() => (window as unknown as W).__opened)).toBeGreaterThan(opened);
  await expect(page.getByRole("button", { name: "Mic on. Mute the mic" })).toBeEnabled();
});

test.describe("on a computer", () => {
  test.skip(({ isMobile }) => isMobile, "the helper, the projector and Start service are for computers");

  for (const theme of ["light", "dark"]) test(`a nearly full drive is said before recording and while it runs (${theme})`, async ({ page }) => {
    await open(page, { theme, free: 2.5e9 });
    await expect(page.getByText("Drive C has 2.5 GB free, room for about 13 minutes of video at this quality.")).toBeVisible();
    await shot(page, "drive-before");
    await expect(page.getByRole("button", { name: "Start recording" })).toBeEnabled();   // a warning never blocks Record
    await record(page);
    await expect(page.getByText("Drive C is almost full: 2.5 GB left.")).toBeVisible();
    await shot(page, "drive-recording");
  });
  test("with room, or an older helper, nothing is said", async ({ page }) => {
    await open(page, { free: 500e9 });
    await expect(page.getByRole("button", { name: "Start recording" })).toBeEnabled();
    await page.waitForTimeout(500);
    await expect(page.getByText(/Drive C/)).toHaveCount(0);
  });

  test("the slides keep the computer awake", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("lyricsDeck", JSON.stringify({ font: "Arial", size: 7, bg: "#000", fg: "#fff", showLabels: false, slides: [{ rows: ["Holy"] }] })));
    for (const hash of ["#projector", "#projector:presenter"]) {
      await open(page, { hash });
      await page.reload();
      await expect.poll(() => page.evaluate(() => (window as unknown as W).__awake)).toBe(1);
    }
  });

  test("End service ends only the service that this computer started", async ({ page }) => {
    const startedAt = Date.now() - 60_000, ends: string[] = [];
    await page.addInitScript(({ church, at }) => { if (!sessionStorage.getItem("set")) { sessionStorage.setItem("set", "1"); localStorage.setItem("liveService", JSON.stringify({ churchId: church, title: "Sunday", serviceDate: new Date().toLocaleDateString("en-CA"), startedAt: at })); } }, { church: CHURCH, at: startedAt });
    await open(page, { ends });
    await page.getByRole("button", { name: "End service", exact: true }).click();
    await expect(page.getByText("Service ended.")).toBeVisible();
    await expect.poll(() => ends.length).toBe(1);
    expect(ends[0]).toContain(`started_at=eq.${new Date(startedAt).toISOString()}`);
  });
});
