import type { Page } from "@playwright/test";

// Record asks which slate first. This answers it, which starts the recording.
// The page ignores taps in the first 0.4 s, so a double tap on Record is not an answer.
export async function pickSlate(page: Page, slate: "Pastor" | "Standard" | "No slate") {
  const choice = page.getByRole("dialog", { name: "Start with a slate?" }).getByRole("button", { name: new RegExp(`^${slate}`) });
  await choice.waitFor();
  await page.waitForTimeout(450);
  await choice.click();
}
