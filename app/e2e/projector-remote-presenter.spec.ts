import { expect, test } from "@playwright/test";

// The presenter on another computer (#projector:remote:<CODE>): asks for the code, and says what is missing
// when there is no church sign-in. The two-computer handover needs a signed-in church and live realtime, so it is
// checked by the unit tests and by hand, not here.
test("the remote presenter asks for the code, then says the church sign-in is missing", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/#projector:remote:");
  const input = page.getByLabel("Enter the code from the operator's Presenter view, under Phone remote");
  await expect(input).toBeVisible();
  await input.fill("abcd2345");
  await page.getByRole("button", { name: "Open presenter" }).click();
  await expect(page).toHaveURL(/#projector:remote:ABCD2345$/);
  await expect(page.getByRole("alert")).toContainText("Sign in to the church first");
  expect(errors).toEqual([]);
});

test("the code box waits for all 8 characters before it opens the presenter", async ({ page }) => {
  await page.goto("/#projector:remote:");
  const input = page.getByLabel("Enter the code from the operator's Presenter view, under Phone remote");
  const open = page.getByRole("button", { name: "Open presenter" });
  await expect(open).toBeDisabled();
  await input.fill("abc");
  await expect(page.getByText("The code has 8 letters and numbers.")).toBeVisible();
  await expect(open).toBeDisabled();
  await input.fill("abcd-2345 x");   // spaces and dashes are dropped; 8 letters and numbers are left
  await expect(open).toBeEnabled();
});

test("a problem with the service can be tried again", async ({ page }) => {
  await page.goto("/#projector:remote:ABCD2345");
  await expect(page.getByRole("alert")).toContainText("Sign in to the church first");
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
});
