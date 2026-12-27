import { expect, test } from "@playwright/test";

// The intro switch must show a track in both themes, off and on (a general button rule once cleared it).
test("the intro switch track is visible off and on, in light and dark", async ({ page }) => {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/#live");
    await page.evaluate((sc) => {
      localStorage.setItem("theme", sc); // the app's own theme choice, so the page really is in this scheme
      localStorage.setItem("recorderIntro", JSON.stringify({ on: false, duck: false, type: "simple", style: "glass", pastor: "", introSec: 1, fadeSec: 0.2 }));
    }, scheme);
    await page.reload();
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const sw = page.getByRole("switch", { name: "Lower the mic in the intro" });
    await sw.scrollIntoViewIfNeeded();
    const bg = () => sw.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(await page.evaluate(() => document.documentElement.getAttribute("data-theme"))).toBe(scheme);
    const off = await bg();
    expect(off, `${scheme} off`).not.toBe("rgba(0, 0, 0, 0)");
    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", "true");
    // The phone layout has its own on colour (amber), so the check is that on is a visible colour and differs from off
    const on = await bg();
    expect(on, `${scheme} on`).not.toBe("rgba(0, 0, 0, 0)");
    expect(on, `${scheme} on differs from off`).not.toBe(off);
    await sw.click(); // back off, so the next theme starts from the same state
  }
});
