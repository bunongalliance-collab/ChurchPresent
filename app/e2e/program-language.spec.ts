import { test, expect } from "@playwright/test";
import { stubPrograms } from "./program-stub";

test("the language setting changes the item names in the order", async ({ page }) => {
  await stubPrograms(page);
  await page.goto("/#program");
  await expect(page.getByText("Opening Song").first()).toBeVisible();
  await page.getByRole("radio", { name: "Bunong" }).check();
  await expect(page.getByText("Mprơ Lăp Rbun").first()).toBeVisible();
  await page.getByRole("radio", { name: "English" }).check();
  await expect(page.getByText("Opening Song").first()).toBeVisible();
});

test("an item with no Bunong name stays in English with a note, and the choice is kept", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await stubPrograms(page);
  await page.goto("/#program");
  const table = page.getByRole("table", { name: "Order of worship" });
  await table.getByRole("button", { name: "+ Add an item" }).first().click();
  await table.getByRole("menuitem", { name: "Something else…" }).click();
  const custom = table.locator("input.ot-item:focus");
  await custom.fill("Special Music");
  const note = table.getByText("No Bunong name yet, English shown.");
  await expect(note).toHaveCount(0);
  await page.getByRole("radio", { name: "Bunong" }).check();
  await expect(note).toHaveCount(1);
  await page.reload();
  await expect(page.getByRole("radio", { name: "Bunong" })).toBeChecked();
  await expect(table.getByText("Mprơ Lăp Rbun").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("in Bunong, an item name that starts like a known one can still be typed in full", async ({ page }) => {
  await stubPrograms(page);
  await page.goto("/#program");
  await page.getByRole("radio", { name: "Bunong" }).check();
  const table = page.getByRole("table", { name: "Order of worship" });
  await table.getByRole("button", { name: "+ Add an item" }).first().click();
  await table.getByRole("menuitem", { name: "Something else…" }).click();
  const custom = table.locator("input.ot-item:focus");
  await custom.pressSequentially("Offering & Announcements");
  await expect(custom).toHaveValue("Offering & Announcements");
});
