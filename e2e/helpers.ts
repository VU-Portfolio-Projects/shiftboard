import { expect, type Locator, type Page } from "@playwright/test";

/** Console errors and failed requests seen on a page. Each test asserts this stays empty. */
export function watchConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  return problems;
}

export async function startDemo(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: /try the demo/i }).click();
  await page.waitForURL(/\/b\/demo-[0-9a-f]+\/week\/\d{4}-\d{2}-\d{2}$/, { timeout: 60_000 });
  await expect(page.getByRole("heading", { name: "Sri Balaji Pharmacy" })).toBeVisible();
}

/**
 * Next.js keeps earlier routes mounted but hidden, so after moving between weeks there can be
 * two boards in the DOM. Tests only ever mean the one on screen.
 */
export const cell = (page: Page, day: string, label: string) => page.getByTestId(`cell-${day}-${label}`).filter({ visible: true });
export const railChip = (page: Page, name: string) => page.getByTestId(`rail-${name}`);

/** A real pointer drag: press, move in steps so dnd-kit sees the movement, release. */
export async function dragTo(page: Page, from: Locator, to: Locator) {
  const a = await from.boundingBox();
  const b = await to.boundingBox();
  if (!a || !b) throw new Error("drag source or target is not visible");
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 8, a.y + a.height / 2 + 8, { steps: 3 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 14 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + 2);
}

export async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "page should not scroll sideways").toBeLessThanOrEqual(0);
}
