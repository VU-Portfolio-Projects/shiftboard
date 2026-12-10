import { expect, test } from "@playwright/test";

// Guards against an unstyled build: a webpack production build once shipped without
// Tailwind while every behaviour test still passed.
test("the production build is styled", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  const h1 = page.getByRole("heading", { level: 1 });
  await expect(h1).toBeVisible();
  const size = await h1.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(size).toBeGreaterThan(40);
  const weight = await h1.evaluate((el) => getComputedStyle(el).fontWeight);
  expect(Number(weight)).toBeGreaterThanOrEqual(800);
});
