import { expect, test } from "@playwright/test";

/* The booking page on a phone: fits the screen, the name check and the form are usable. */
test("book-rohith fits a phone screen", async ({ page }) => {
  await page.goto("/book-rohith");
  await expect(page.getByRole("heading", { name: /Book Rohith \/ Boss for a Day/i })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  const input = page.getByLabel("Who's making this official?");
  await expect(input).toBeVisible();
  const box = await page.getByRole("button", { name: "Open the booking desk" }).boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(40); // easy to tap
});
