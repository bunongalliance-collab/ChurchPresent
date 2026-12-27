import { expect, test } from "@playwright/test";
import { pickSlate } from "./pick-slate";

// The studio shell fits one screen at every size: nothing scrolls but the open tab, and nothing runs off the side.
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

for (const [width, height] of [[320, 568], [375, 812], [390, 844], [844, 390], [899, 1000], [900, 700], [1280, 800], [1920, 1080]]) {
  test(`the shell fits ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/#live");
    for (const tab of ["Lower third", "Overlays", "FB Live", "Setup"]) {
      await page.getByRole("tab", { name: tab }).click();
      const r = await page.evaluate(() => ({
        x: document.documentElement.scrollWidth - innerWidth,
        y: document.documentElement.scrollHeight - innerHeight,
        panel: ((p) => p.scrollWidth - p.clientWidth)(document.querySelector(".st-panel:not([hidden])")!),
        // Film tiles scroll sideways inside their own row, by design
        off: [...document.querySelectorAll<HTMLElement>(".studio *")].filter((e) => e.offsetParent && !e.closest(".rc-film-row"))
          .filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.right > innerWidth + 0.5 || b.left < -0.5); }).length,
        short: innerWidth >= 900 ? 0 : [...document.querySelectorAll<HTMLElement>(".st-panel:not([hidden]) :is(button, select, input:not([type=radio])), .st-bar button, .st-tools button, .st-tabs button")]
          .filter((e) => e.offsetParent && !e.matches(".rc-switch") && e.getBoundingClientRect().height < 43.5).length,
      }));
      expect(r, tab).toEqual({ x: 0, y: 0, panel: 0, off: 0, short: 0 });
    }
    const box = async (s: string) => (await page.locator(s).boundingBox())!;
    const [top, stage, rail, bar] = [await box(".st-top"), await box(".st-stage"), await box(".st-rail"), await box(".st-bar")];
    expect(Math.round(bar.y + bar.height)).toBe(height);
    if (width >= 900) {
      expect([top.height, bar.height, rail.width]).toEqual([48, 64, 370]);
      expect(rail.x).toBe(0);
      expect(stage.x).toBe(370);
    } else if (height > 500) {
      expect(stage.y + stage.height).toBeLessThanOrEqual(rail.y + 0.5); // the preview is above the controls
    }
  });
}

test("9:16 changes the picture, and is locked while recording", async ({ page }) => {
  await page.addInitScript(() => { delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker; });
  await page.goto("/#live");
  const size = () => page.locator(".rc-canvas").evaluate((c: HTMLCanvasElement) => [c.width, c.height]);
  expect(await size()).toEqual([1920, 1080]);
  const shape = page.getByRole("button", { name: /16:9/ });
  await shape.click();
  await expect.poll(size).toEqual([1080, 1920]);
  await shape.click();
  await expect.poll(size).toEqual([1920, 1080]);
  await page.getByRole("button", { name: "Start recording" }).click();
  await pickSlate(page, "No slate");
  await expect(page.getByRole("button", { name: "Stop recording" })).toBeVisible();
  await expect(shape).toBeDisabled();
  await page.getByRole("button", { name: "Stop recording" }).click();
});

test("Snap saves a picture, and Mute silences the sound the recording uses", async ({ page }) => {
  await page.addInitScript(() => {
    const ask = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => { const s = await ask(c); if (c?.audio) (window as unknown as { mic: MediaStream }).mic = s; return s; };
  });
  await page.goto("/#live");
  const mic = () => page.evaluate(() => (window as unknown as { mic?: MediaStream }).mic?.getAudioTracks()[0].enabled);
  await page.getByRole("button", { name: /^Mic on/ }).click();
  await expect.poll(mic).toBe(false);
  await page.getByRole("button", { name: /^Muted/ }).click();
  await expect.poll(mic).toBe(true);
  const saved = page.waitForEvent("download");
  await page.getByRole("button", { name: "Snap" }).click();
  expect((await saved).suggestedFilename()).toMatch(/^Snapshot .*\.png$/);
});

test("Go live without an admin sign-in opens the FB Live tab and says why", async ({ page }) => {
  await page.goto("/#live");
  await page.getByRole("button", { name: "Go live" }).click();
  await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
  await expect(page.getByText(/Sign in as an admin of your church/)).toBeVisible();
});

test("the menu button opens the app's pages, and Escape closes them", async ({ page }) => {
  await page.goto("/#live");
  await page.getByRole("button", { name: "Open pages menu" }).click();
  await expect(page.locator(".st-nav").getByRole("link", { name: "Program", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".st-nav")).toHaveCount(0);
});
