import { expect, test, type Page } from "@playwright/test";
import { pickSlate } from "./pick-slate";
import { stubPrograms } from "./program-stub";

// After Stop the next recording can start at once, while the browser still finishes the file of the last one.
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

type File = { bytes: number; closing: boolean; finish: () => void; fail: () => void };
type W = { __files: File[]; showSaveFilePicker: unknown };

// A save window that is answered at once, and files that finish only when the test says so (like long videos)
async function open(page: Page, theme = "light") {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript((t) => {
    localStorage.setItem("theme", t);
    const w = window as unknown as W;
    w.__files = [];
    w.showSaveFilePicker = async () => {
      const f: File = { bytes: 0, closing: false, finish: () => {}, fail: () => {} };
      w.__files.push(f);
      return {
        name: `Video ${w.__files.length}.mp4`,
        createWritable: async () => ({
          write: async (b: Blob) => { if (f.closing) throw new Error("closed"); f.bytes += b.size; },
          close: () => new Promise<void>((ok, no) => { f.closing = true; f.finish = ok; f.fail = () => no(new Error("full")); }),
        }),
      };
    };
  }, theme);
  await stubPrograms(page);
  await page.goto("/#live");
  await expect(record(page)).toBeEnabled({ timeout: 15000 });
  return errors;
}
const record = (page: Page) => page.getByRole("button", { name: "Start recording" });
const stop = (page: Page) => page.getByRole("button", { name: "Stop recording" });
const row = (page: Page, n: number) => page.getByRole("group", { name: `Recording: Video ${n}.mp4` });
const files = (page: Page) => page.evaluate(() => (window as unknown as W).__files.map((f) => ({ bytes: f.bytes, closing: f.closing })));
const end = (page: Page, n: number, how: "finish" | "fail") => page.evaluate(([i, h]) => (window as unknown as W).__files[i as number][h as "finish" | "fail"](), [n - 1, how] as const);
const warns = (page: Page) => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
async function start(page: Page) {
  await page.waitForTimeout(450);   // a tap right after Stop does not count
  await record(page).click();
  await pickSlate(page, "No slate");
  await expect(page.getByLabel("Recording time")).toHaveText(/^0:00:0[1-9]/);
}
// On the screen, not covered, and big enough to tap
const reachable = (page: Page, name: string) => page.getByRole("button", { name }).evaluate((el) => {
  const q = el.getBoundingClientRect(), hit = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2);
  return q.top >= 0 && q.left >= 0 && q.bottom <= innerHeight && q.right <= innerWidth && q.height >= 32 && el.contains(hit);
});

for (const theme of ["light", "dark"]) test(`a second video records while the first is saved (${theme})`, async ({ page }) => {
  const errors = await open(page, theme);
  await start(page);
  await stop(page).click();
  await expect(row(page, 1)).toContainText("Saving");
  await expect(row(page, 1)).toContainText("You can record again now. Keep this page open.");
  await expect(record(page)).toBeEnabled();
  expect(await reachable(page, "Start recording")).toBe(true);
  const box = (await row(page, 1).boundingBox())!, picture = (await page.locator(".st-view").boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(picture.y + 1);   // the picture stays clear
  await page.screenshot({ path: test.info().outputPath("saving.png") });

  await start(page);
  await expect(row(page, 1)).toContainText("Saving");
  expect(await reachable(page, "Stop recording")).toBe(true);
  const [one, two] = await files(page);
  expect(one.closing).toBe(true);
  expect(two.closing).toBe(false);
  await expect.poll(async () => (await files(page))[1].bytes, { timeout: 15000 }).toBeGreaterThan(two.bytes);   // goes on being written
  expect((await files(page))[0].bytes).toBe(one.bytes);                                     // and nothing of it lands in the first
  await page.screenshot({ path: test.info().outputPath("recording-again.png") });

  // The first one is done while the second still records
  await end(page, 1, "finish");
  await expect(row(page, 1).getByRole("status")).toHaveText(/^Saved/);
  await expect(stop(page)).toBeVisible();
  await stop(page).click();
  await expect(row(page, 2)).toContainText("Saving");
  expect(await warns(page)).toBe(true);
  await end(page, 2, "finish");
  await expect(row(page, 2).getByRole("status")).toHaveText(/^Saved/);
  await expect.poll(() => warns(page)).toBe(false);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await row(page, 1).getByRole("button", { name: "Close message" }).click();
  await expect(row(page, 1)).toHaveCount(0);
  await expect(row(page, 2)).toBeVisible();
  expect(errors).toEqual([]);
});

test("two files can be finishing at once; a failed one says so on its own row", async ({ page }) => {
  const errors = await open(page, "dark");
  for (const n of [1, 2]) { await start(page); await stop(page).click(); await expect(row(page, n)).toContainText("Saving"); }
  expect(await reachable(page, "Start recording")).toBe(true);
  await end(page, 1, "fail");
  await expect(row(page, 1).getByRole("alert")).toContainText("could not be saved");
  await expect(row(page, 2)).toContainText("Saving");
  expect(await warns(page)).toBe(true);
  await page.screenshot({ path: test.info().outputPath("failed.png") });
  await end(page, 2, "finish");
  await expect(row(page, 2).getByRole("status")).toHaveText(/^Saved/);
  await start(page);                                       // a failure stays until it is closed, a plain Saved row goes
  await expect(row(page, 1)).toBeVisible();
  await expect(row(page, 2)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("a double tap on Stop does not start the next recording", async ({ page }) => {
  await open(page);
  await start(page);
  await stop(page).dblclick();
  await expect(row(page, 1)).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page.getByRole("dialog", { name: "Start with a slate?" })).toHaveCount(0);
  expect(await files(page)).toHaveLength(1);
});

test("the markers of each video go with that video", async ({ page }) => {
  await open(page);
  const texts: { file: string; count: number }[] = [];
  page.on("download", async (d) => {
    if (!d.suggestedFilename().endsWith(".markers.json")) return;
    const parts: Buffer[] = [];
    for await (const c of await d.createReadStream()) parts.push(c as Buffer);
    const j = JSON.parse(Buffer.concat(parts).toString());
    texts.push({ file: j.file, count: j.markers.length });
  });
  await start(page);
  await page.getByRole("button", { name: /^Add marker/ }).click();
  await stop(page).click();
  await start(page);
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: /^Add marker/ }).click();
  await stop(page).click();
  await expect.poll(() => texts.length).toBe(2);
  expect(texts).toEqual([{ file: "Video 1.mp4", count: 1 }, { file: "Video 2.mp4", count: 2 }]);
});
