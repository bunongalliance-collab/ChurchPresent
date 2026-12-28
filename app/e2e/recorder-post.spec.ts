import { expect, test, type Page } from "@playwright/test";
import { pickSlate } from "./pick-slate";

// Posting a recording to Facebook, with a stand-in for the sign-in and for the helper program on the computer.
// Needs any VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY; every request is answered here.
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});
const CHURCH = "00000000-0000-0000-0000-00000000000a";
const PAGE = { name: "Test Church Page", expires: null };
const post = (over: object) => ({ id: "p1", title: "Faith in the storm", page: PAGE.name, state: "waiting", note: "", done: 0, total: 0, canCancel: true, canRetry: false, ...over });

interface Helper { page: typeof PAGE | null; posts: object[]; files: { url: URL; bytes: number }[]; calls: string[]; refuse: string; down: boolean }

async function open(page: Page, helper: Helper, theme = "light", role = "admin") {
  const user = { id: "00000000-0000-0000-0000-000000000001", email: "me@example.com", aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
  await page.addInitScript(({ u, t }) => {
    delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker;
    localStorage.setItem("theme", t); localStorage.setItem("recorderTitle", "Faith in the storm");
    const session = JSON.stringify({ access_token: "x.eyJzdWIiOiJ4In0.x", refresh_token: "r", token_type: "bearer", expires_in: 1e6, expires_at: Math.floor(Date.now() / 1000) + 1e6, user: u });
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (k: string) { return /^sb-.*-auth-token$/.test(k) ? session : get.call(this, k); };
  }, { u: user, t: theme });
  await page.route("**/auth/v1/**", (r) => r.fulfill({ json: user }));
  await page.route("**/rest/v1/**", (r) => r.fulfill({ json: r.request().url().includes("rpc/my_churches") ? [{ id: CHURCH, name: "Test Church", status: "active", role, join_code: null }] : [] }));
  await page.route("**/settings?**", (r) => r.fulfill({ json: { keys: [], page: "" } }));
  await page.route(/127\.0\.0\.1:8787\/posts/, async (r) => {
    if (helper.down) return r.abort();
    const q = r.request(), url = new URL(q.url());
    if (q.method() === "POST") helper.calls.push(url.pathname);
    if (q.method() === "POST" && url.pathname === "/posts") { helper.files.push({ url, bytes: q.postDataBuffer()?.length ?? 0 }); helper.posts = [post({})]; }
    if (url.pathname === "/posts/check" && helper.refuse) return r.fulfill({ status: 400, json: { error: helper.refuse } });
    if (url.pathname === "/posts/cancel" || url.pathname === "/posts/dismiss") helper.posts = [];
    if (url.pathname === "/posts/page") helper.page = q.postDataJSON().remove ? null : PAGE;
    return r.fulfill({ json: { page: helper.page, posts: helper.posts } });
  });
  await page.goto("/#live");
}
const newHelper = (over: Partial<Helper> = {}): Helper => ({ page: PAGE, posts: [], files: [], calls: [], refuse: "", down: false, ...over });
async function record(page: Page) {
  await page.getByRole("button", { name: "Start recording" }).first().click();
  await pickSlate(page, "No slate");
  await page.waitForTimeout(2500);
  await page.getByRole("button", { name: "Stop recording" }).first().click();
  await expect(page.getByText("Recording saved")).toBeVisible();
}
const inView = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).first().evaluate((e) => {
  const r = e.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && e.contains(hit) && r.height >= 32;
});

test.describe("on the church computer", () => {
  test.skip(({ isMobile }) => isMobile, "phones don't run the helper program");

  test("one tap hands over the saved recording, and its progress shows until it is posted", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const h = newHelper();
    await open(page, h);
    await page.waitForResponse(/8787\/posts/);
    await record(page);
    await page.waitForTimeout(5500);                       // the message waits for an answer
    expect(await inView(page, "Post to Facebook")).toBe(true);
    expect(await inView(page, "Not now")).toBe(true);
    await expect(page.getByText("One tap makes it public on Test Church Page.")).toBeVisible();
    expect(h.files).toHaveLength(0);                       // nothing leaves before the tap
    await page.screenshot({ path: test.info().outputPath("saved.png") });
    await page.getByRole("button", { name: "Post to Facebook" }).click();
    await expect(page.getByText("Waiting its turn.")).toBeVisible();
    expect(h.files).toHaveLength(1);
    expect(h.files[0].url.searchParams.get("title")).toBe("Faith in the storm");
    expect(Number(h.files[0].url.searchParams.get("seconds"))).toBeGreaterThan(0);

    h.posts = [post({ state: "uploading", done: 1.2e9, total: 4e9 })];
    await expect(page.getByText("Step 2 of 3: Uploading, 30% (1.2 GB of 4.0 GB)")).toBeVisible();
    await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "30");
    expect(await inView(page, "Cancel")).toBe(true);
    await expect(page.getByRole("button", { name: "Start recording" }).first()).toBeEnabled();   // the next recording can start
    await page.screenshot({ path: test.info().outputPath("uploading.png") });

    h.posts = [post({ state: "posted", canCancel: false, url: "https://www.facebook.com/77/videos/999/" })];
    await expect(page.getByRole("link", { name: "See it on Facebook" })).toHaveAttribute("href", "https://www.facebook.com/77/videos/999/");
    await page.screenshot({ path: test.info().outputPath("posted.png") });
    await page.getByRole("button", { name: "Close message" }).click();
    await expect(page.getByRole("link", { name: "See it on Facebook" })).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("Not now keeps a button in the message row, and a new recording can run while one uploads", async ({ page }) => {
    const h = newHelper({ posts: [post({ state: "uploading", done: 1e9, total: 4e9 })] });
    await open(page, h);
    await expect(page.getByText(/Step 2 of 3/)).toBeVisible();
    await record(page);
    await page.getByRole("button", { name: "Not now" }).click();
    await expect(page.getByText("Recording saved")).toHaveCount(0);
    expect(h.files).toHaveLength(0);
    await page.getByRole("button", { name: "Post to Facebook" }).click();
    await expect.poll(() => h.files.length).toBe(1);
  });

  test("a refusal is shown and can be tried again; cancel asks first", async ({ page }) => {
    const h = newHelper({ refuse: "Not enough space on this computer to prepare the video." });
    await open(page, h, "dark");
    await page.waitForResponse(/8787\/posts/);
    await record(page);
    await page.getByRole("button", { name: "Post to Facebook" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Not enough space" })).toBeVisible();
    expect(h.files).toHaveLength(0);
    h.refuse = "";
    await page.getByRole("button", { name: "Try again" }).click();
    await expect.poll(() => h.files.length).toBe(1);
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    expect(h.calls).not.toContain("/posts/cancel");
    await page.screenshot({ path: test.info().outputPath("cancel-dark.png") });
    await page.getByRole("button", { name: "Stop posting" }).click();
    await expect(page.getByText("Waiting its turn.")).toHaveCount(0);
    expect(h.calls).toContain("/posts/cancel");
  });

  test("Settings connects and disconnects the Page; without one, Stop says where to connect", async ({ page }) => {
    const h = newHelper({ page: null });
    await open(page, h);
    await page.waitForResponse(/8787\/posts/);
    await record(page);
    await expect(page.getByText("connect your Page in Settings")).toBeVisible();
    await expect(page.getByRole("button", { name: "Post to Facebook" })).toHaveCount(0);
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const box = page.getByRole("region", { name: "Post recordings" });
    await box.getByLabel("Page access key").fill("EAAB-some-long-key-0123456789");
    await box.getByRole("button", { name: "Connect Page" }).click();
    await expect(box.getByText("Connected to Test Church Page")).toBeVisible();
    await expect(box.getByLabel("New Page access key")).toHaveValue("");
    await box.screenshot({ path: test.info().outputPath("settings.png") });
    await box.getByRole("button", { name: "Disconnect Page" }).click();
    await expect(box.getByRole("button", { name: "Connect Page" })).toBeVisible();
  });

  for (const theme of ["light", "dark"]) test(`a recording saved earlier is posted from Settings (${theme})`, async ({ page }) => {
    // A real recording from this page, taken from the download, as it would be on the computer
    const h = newHelper();
    await open(page, h, theme);
    await page.waitForResponse(/8787\/posts/);
    const saved = page.waitForEvent("download");
    await record(page);
    const path = test.info().outputPath("John 3-16 - Pastor.mp4");
    await (await saved).saveAs(path);
    await page.getByRole("button", { name: "Not now" }).click();
    await page.reload();                                   // the offer after Stop is gone now
    await expect(page.getByRole("button", { name: "Post to Facebook" })).toHaveCount(0);

    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const box = page.getByRole("region", { name: "Post recordings" });
    await expect(box.getByRole("button", { name: "Post a saved recording" })).toBeVisible();
    await box.getByLabel("Saved recording").setInputFiles({ name: "notes.mp4", mimeType: "video/mp4", buffer: Buffer.from("not a video") });
    await box.getByRole("button", { name: "Post to Facebook" }).click();
    await expect(box.getByRole("alert")).toContainText("could not be read as a video");
    expect(h.files).toHaveLength(0);

    await box.getByLabel("Saved recording").setInputFiles(path);
    await expect(box.getByLabel("Title on Facebook")).toHaveValue("John 3-16 - Pastor");
    await box.getByLabel("Title on Facebook").fill("John 3:16");
    await box.screenshot({ path: test.info().outputPath("saved-recording.png") });
    expect(h.files).toHaveLength(0);                       // picking a file posts nothing
    await box.getByRole("button", { name: "Post to Facebook" }).click();
    await expect(box.getByText("On its way.")).toBeVisible();
    expect(h.files).toHaveLength(1);
    expect(h.files[0].url.searchParams.get("title")).toBe("John 3:16");
    const seconds = Number(h.files[0].url.searchParams.get("seconds"));
    expect(seconds).toBeGreaterThanOrEqual(1); expect(seconds).toBeLessThan(15);
    await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close" }).click();
    await expect(page.getByText("Waiting its turn.")).toBeVisible();
  });

  test("a saved recording is posted while another one records, and the recording runs on", async ({ page }) => {
    const h = newHelper();
    await open(page, h);
    await page.waitForResponse(/8787\/posts/);
    const saved = page.waitForEvent("download");
    await record(page);
    const path = test.info().outputPath("earlier.mp4");
    await (await saved).saveAs(path);
    await page.getByRole("button", { name: "Not now" }).click();

    await page.getByRole("button", { name: "Start recording" }).first().click();
    await pickSlate(page, "No slate");
    await expect(page.getByRole("button", { name: "Stop recording" }).first()).toBeVisible();
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const box = page.getByRole("region", { name: "Post recordings" });
    await expect(box.getByRole("button", { name: "Post a saved recording" })).toBeEnabled();
    await box.getByLabel("Saved recording").setInputFiles(path);
    await box.getByRole("button", { name: "Post to Facebook" }).click();
    await expect.poll(() => h.files.length).toBe(1);
    h.posts = [post({ state: "preparing", done: 30, total: 120 })];
    await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close" }).click();
    await expect(page.getByText("Step 1 of 3: Getting the video ready, 25%")).toBeVisible();   // both at once
    await page.screenshot({ path: test.info().outputPath("both.png") });
    const second = page.waitForEvent("download");
    await page.getByRole("button", { name: "Stop recording" }).first().click();
    expect((await second).suggestedFilename()).toMatch(/\.(mp4|webm)$/);
    await expect(page.getByText("Recording saved")).toBeVisible();
  });

  test("a refused saved recording also says why on the Live page", async ({ page }) => {
    const h = newHelper({ refuse: "Not enough space on this computer to prepare the video." });
    await open(page, h);
    await page.waitForResponse(/8787\/posts/);
    const saved = page.waitForEvent("download");
    await record(page);
    const path = test.info().outputPath("a.mp4");
    await (await saved).saveAs(path);
    await page.getByRole("button", { name: "Not now" }).click();
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const box = page.getByRole("region", { name: "Post recordings" });
    await box.getByLabel("Saved recording").setInputFiles(path);
    await box.getByRole("button", { name: "Post to Facebook" }).click();
    await expect(box.getByRole("alert")).toContainText("Not enough space");
    await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close" }).click();
    await expect(page.locator(".st-msgs").getByText("Not enough space")).toBeVisible();
  });

  test("without the helper program, or for an editor, recording works as before", async ({ page }) => {
    await open(page, newHelper({ down: true }));
    await record(page);
    await expect(page.getByText("start the helper program on this computer")).toBeVisible();
    await expect(page.getByText("Recording saved")).toHaveCount(0, { timeout: 8000 });
  });

  test("an editor is not offered posting", async ({ page }) => {
    const h = newHelper();
    await open(page, h, "light", "editor");
    await record(page);
    await expect(page.getByRole("button", { name: "Post to Facebook" })).toHaveCount(0);
    expect(h.calls).toEqual([]);
  });
});

test("a phone is not offered posting", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phone only");
  const h = newHelper();
  await open(page, h);
  await record(page);
  await expect(page.getByRole("button", { name: "Post to Facebook" })).toHaveCount(0);
  await expect(page.getByText("helper program")).toHaveCount(0);
  await expect(page.getByText("Recording saved")).toHaveCount(0, { timeout: 8000 });
});
