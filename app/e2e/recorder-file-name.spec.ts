import { expect, test } from "@playwright/test";
import { pickSlate } from "./pick-slate";
import { stubPrograms } from "./program-stub";

// Every recording gets its own file name: the start time, to the second, is at the end of the name the save window suggests.
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

for (const passage of [true, false]) {
  test(`two recordings of one day get different names (${passage ? "with a passage" : "with a typed title"})`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    // The save window is replaced by one that notes the suggested name and is then cancelled
    await page.addInitScript(() => {
      const w = window as unknown as { names: string[]; showSaveFilePicker: unknown };
      w.names = [];
      w.showSaveFilePicker = async (o: { suggestedName: string }) => { w.names.push(o.suggestedName); throw new DOMException("cancelled", "AbortError"); };
      localStorage.setItem("recorderTitle", "Faith in the storm");
    });
    if (passage) await stubPrograms(page);
    await page.goto("/#live");
    if (passage) await expect(page.locator(".rc-p-intro")).toContainText("Verse on the slate: John 3:16");
    const names = () => page.evaluate(() => (window as unknown as { names: string[] }).names);
    const start = page.getByRole("button", { name: "Start recording" }).first();
    for (const n of [1, 2]) {
      await expect(start).toBeEnabled({ timeout: 15000 });
      await start.click();
      await pickSlate(page, "Standard");
      await expect.poll(async () => (await names()).length).toBe(n);
      await page.waitForTimeout(1100);
    }
    const [a, b] = await names();
    const shape = passage ? /^John 3-16 - Jordan Lee, Mary Tan - \d{4}-\d{2}-\d{2} \d{2}-\d{2}-\d{2}\.\w+$/ : /^Faith in the storm - Service \d{4}-\d{2}-\d{2} \d{2}-\d{2}-\d{2}\.\w+$/;
    expect(a).toMatch(shape);
    expect(b).toMatch(shape);
    expect(b).not.toBe(a);

    // The preview under "Recording file name" shows the same pattern and stays inside the page
    const hint = page.locator(".rc-file-name");
    if (!(await hint.isVisible())) await page.getByRole("button", { name: /^(Setup|Settings)$/ }).first().click();
    await expect(hint).toBeVisible();
    expect(`${await hint.textContent()}.mp4`).toMatch(shape);
    const box = (await hint.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await hint.scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath("name.png") });
    expect(errors).toEqual([]);
  });
}
