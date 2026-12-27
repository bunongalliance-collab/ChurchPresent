import { expect, test, type Page } from "@playwright/test";
import { pickSlate } from "./pick-slate";
import { stubPrograms } from "./program-stub";

// Record asks which slate to use, and Stop shows that the recording is being saved until the file is finished.
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

type W = { __opens: number; __closes: number; __finish: () => void; __fail: () => void; showSaveFilePicker: unknown };

// A save window that is answered at once, and a file that finishes only when the test says so (like a long video)
async function open(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    const w = window as unknown as W;
    w.__opens = 0; w.__closes = 0;
    w.showSaveFilePicker = async () => {
      w.__opens += 1;
      return {
        name: "Sunday.mp4",
        createWritable: async () => ({
          write: async () => {},
          close: () => new Promise<void>((ok, no) => { w.__closes += 1; w.__finish = ok; w.__fail = () => no(new Error("full")); }),
        }),
      };
    };
  });
  await stubPrograms(page);
  await page.goto("/#live");
  await expect(record(page)).toBeEnabled({ timeout: 15000 });
  return errors;
}
const record = (page: Page) => page.getByRole("button", { name: "Start recording" });
const stop = (page: Page) => page.getByRole("button", { name: "Stop recording" });
const ask = (page: Page) => page.getByRole("dialog", { name: "Start with a slate?" });
const opens = (page: Page) => page.evaluate(() => (window as unknown as W).__opens);
const saved = (page: Page) => page.evaluate(() => { const s = JSON.parse(localStorage.getItem("recorderIntro") || "{}"); return s.on ? s.type : "off"; });

test("Record asks first; Cancel, Escape and a tap outside record nothing", async ({ page }) => {
  const errors = await open(page);
  await expect(page.locator(".rc-slate-chip")).toHaveCount(0);   // the old button is gone
  const ways = [
    () => ask(page).getByRole("button", { name: "Cancel" }).click(),
    () => page.keyboard.press("Escape"),
    () => page.mouse.click(5, 300),
  ];
  for (const close of ways) {
    await record(page).click();
    await expect(ask(page)).toBeVisible();
    // Every choice is on the screen and big enough to tap
    for (const b of await ask(page).getByRole("button").all()) {
      const r = await b.evaluate((el) => { const q = el.getBoundingClientRect(); return { h: q.height, ok: q.top >= 0 && q.left >= 0 && q.bottom <= innerHeight && q.right <= innerWidth, hit: el.contains(document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2)) }; });
      expect(r.h).toBeGreaterThanOrEqual(44);
      expect(r).toMatchObject({ ok: true, hit: true });
    }
    await page.waitForTimeout(450);
    await close();
    await expect(ask(page)).toHaveCount(0);
  }
  expect(await opens(page)).toBe(0);
  await expect(stop(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

for (const [name, type] of [["Pastor", "full"], ["Standard", "simple"], ["No slate", "off"]] as const) {
  test(`${name} starts the recording, and the slate is locked`, async ({ page }) => {
    const errors = await open(page);
    await record(page).click();
    await pickSlate(page, name);
    await expect(stop(page)).toBeVisible();
    expect(await opens(page)).toBe(1);
    await expect.poll(() => saved(page)).toBe(type);
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const card = page.locator(".rc-p-intro");
    await expect(card.locator("#rc-intro-type")).toBeDisabled();
    await expect(card.locator("#rc-intro-type option")).toHaveText([/^Pastor:/, /^Standard:/]);
    await expect(card.locator("#rc-intro-sec")).toBeDisabled();
    for (const r of await card.getByRole("radio").all()) await expect(r).toBeDisabled();
    await expect(card.getByRole("switch")).toBeDisabled();
    expect(errors).toEqual([]);
  });
}

test("Stop answers at the first tap, says it is saving until the file is finished, then says it is saved", async ({ page }) => {
  const errors = await open(page);
  await record(page).click();
  await pickSlate(page, "No slate");
  await expect(page.getByLabel("Recording time")).toHaveText(/^0:00:0[1-9]/);
  await stop(page).dblclick();
  const cover = page.locator(".rc-saving");
  await expect(cover).toContainText("Saving your recording");
  await expect(cover).toContainText("Keep this page open");
  await expect(page.getByRole("button", { name: "Saving…" })).toBeDisabled();
  await expect(stop(page)).toHaveCount(0);
  const time = await page.getByLabel("Recording time").textContent();
  await page.waitForTimeout(2500);
  await expect(cover).toContainText("Saving your recording");   // stays for as long as it takes
  expect(await page.getByLabel("Recording time").textContent()).toBe(time);
  expect(await cover.evaluate((el) => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; })).toBe(true);
  expect(await page.evaluate(() => (window as unknown as W).__closes)).toBe(1);
  await page.evaluate(() => (window as unknown as W).__finish());
  await expect(cover).toContainText("Recording saved");
  await expect(cover).toContainText("Saved as Sunday.mp4.");
  await expect(record(page)).toBeEnabled();
  await expect(cover).toHaveCount(0, { timeout: 8000 });
  await expect(page.locator(".st-msgs")).toContainText("Saved as Sunday.mp4.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("a save that fails says so, and the next recording can start", async ({ page }) => {
  await open(page);
  await record(page).click();
  await pickSlate(page, "No slate");
  await stop(page).click();
  await expect(page.locator(".rc-saving")).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as W).__closes)).toBe(1);
  await page.evaluate(() => (window as unknown as W).__fail());
  await expect(page.getByRole("alert")).toContainText("The file could not be finished");
  await expect(page.locator(".rc-saving")).toHaveCount(0);
  await record(page).click();
  await pickSlate(page, "Standard");
  await expect(stop(page)).toBeVisible();
});
