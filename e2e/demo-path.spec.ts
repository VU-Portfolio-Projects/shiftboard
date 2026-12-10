import { devices, expect, test } from "@playwright/test";
import { cell, dragTo, railChip, startDemo, watchConsole } from "./helpers";

/**
 * The 60-second demo path from the spec, exactly as a visitor would do it:
 * 1. open the demo pharmacy  2. drag Ravi to Tuesday evening: rest-gap conflict
 * 3. Ctrl/Cmd+Z: he is back   4. Ctrl/Cmd+K "assign Sunitha thu morning": gap filled
 * 5. publish, then open a staff link on a phone.
 * Step 2 is done twice: once with the mouse and once with the keyboard alone.
 */
test("the 60-second demo path", async ({ page, browser, baseURL }) => {
  const problems = watchConsole(page);

  await test.step("1. open the demo pharmacy: 8 staff, a full week, one gap", async () => {
    await startDemo(page);
    await expect(page.getByRole("region", { name: "Staff" }).getByRole("listitem")).toHaveCount(8);
    await expect(page.getByTestId("week-status")).toHaveText("Draft");
    await expect(page.getByTestId("conflict-count")).toHaveText("1 to fix");
    await expect(cell(page, "Thu", "Morning").getByText("Open")).toHaveCount(1);
    await expect(page.locator(".slot-open:visible")).toHaveCount(1);
    await expect(page.getByTestId("day-Thu").getByRole("img")).toHaveAttribute("data-level", "short");
  });

  const tueEvening = cell(page, "Tue", "Evening");
  const restConflict = page.getByTestId("conflicts").getByRole("button", { name: /Ravi, Tuesday/ });

  await test.step("2. drag Ravi to Tuesday evening: the rest-gap conflict appears", async () => {
    await dragTo(page, railChip(page, "Ravi"), tueEvening);
    // Mid-drag: the chip is lifted, the target glows as a warning, and the hint explains why.
    await expect(page.locator(".chip-lifted:visible")).toHaveText("Ravi");
    await expect(tueEvening).toHaveAttribute("data-drop", "warn");
    await expect(cell(page, "Mon", "Morning")).toHaveAttribute("data-drop", "no"); // Ravi is already on it
    await expect(page.getByTestId("drop-hint")).toContainText("rest rule is 10 hours");
    await page.mouse.up();

    await expect(tueEvening.locator('[data-staff="Ravi"]')).toHaveAttribute("data-bad", "true");
    await expect(restConflict).toContainText("3pm–11pm shift ends 8 hours before the Wednesday 7am–3pm shift. Your rest rule is 10 hours.");
    await expect(page.getByTestId("day-Tue").getByRole("img")).toHaveAttribute("data-level", "warn");
    await expect(page.getByRole("status").filter({ hasText: "Assigned Ravi to Tuesday evening" })).toBeVisible();
    await expect(page.getByTestId("save-state")).toHaveText("saved");
  });

  await test.step("3. Ctrl+Z: he is back and the conflict is gone", async () => {
    await page.keyboard.press("ControlOrMeta+z");
    await expect(tueEvening.locator('[data-staff="Ravi"]')).toHaveCount(0);
    await expect(restConflict).toHaveCount(0);
    await expect(page.getByTestId("conflict-count")).toHaveText("1 to fix");
    await expect(page.getByTestId("save-state")).toHaveText("saved");
  });

  await test.step("2 again, keyboard only: Space to pick up, arrows to move, Space to drop", async () => {
    const live = page.locator('[id^="DndLiveRegion"]');
    await railChip(page, "Ravi").focus();
    await page.keyboard.press("Space");
    await expect(live).toContainText("Picked up Ravi");
    // Walk the grid by arrow keys until the screen-reader announcement says Tuesday Evening.
    const moves = ["ArrowRight", "ArrowRight", "ArrowDown", "ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft", "ArrowLeft"];
    for (const key of moves) {
      if ((await live.textContent())?.includes("over Tuesday Evening")) break;
      await page.keyboard.press(key);
      await page.waitForTimeout(120);
    }
    await expect(live).toContainText("Ravi over Tuesday Evening, 3pm–11pm. Allowed, but it breaks a rule");
    await page.keyboard.press("Space");
    await expect(live).toContainText("Ravi dropped on Tuesday evening. This breaks a rule.");
    await expect(restConflict).toBeVisible();
    // Focus follows the chip to its new cell, so a keyboard user can carry on from there.
    await expect(tueEvening.locator('[data-staff="Ravi"] [role="button"]')).toBeFocused();

    // The toast's Undo button does the same as Ctrl+Z.
    await page.getByRole("button", { name: "Undo", exact: true }).last().click();
    await expect(restConflict).toHaveCount(0);
    await expect(tueEvening.locator('[data-staff="Ravi"]')).toHaveCount(0);
  });

  await test.step('4. Ctrl+K, "assign Sunitha thu morning": gap filled', async () => {
    await page.keyboard.press("ControlOrMeta+k");
    const box = page.getByRole("combobox", { name: "Type a command" });
    await expect(box).toBeFocused();
    await box.fill("assign Sunitha thu morning");
    const first = page.getByRole("option").first();
    await expect(first).toContainText(/Assign Sunitha → Thu \d+ \w+ · Morning 7am–3pm/);
    await expect(first).toContainText("No conflicts");
    await page.keyboard.press("Enter");
    await expect(cell(page, "Thu", "Morning").locator('[data-staff="Sunitha"]')).toBeVisible();
    await expect(page.locator(".slot-open:visible")).toHaveCount(0);
    await expect(page.getByTestId("conflict-count")).toHaveText("all clear");
    await expect(page.getByTestId("day-Thu").getByRole("img")).toHaveAttribute("data-level", "ok");
    await expect(page.getByTestId("save-state")).toHaveText("saved");
  });

  let staffLink = "";
  await test.step("5a. publish", async () => {
    await page.getByRole("button", { name: "Publish", exact: true }).click();
    await expect(page.getByRole("heading", { name: /Publish the week of/ })).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Publish", exact: true }).click();
    await expect(page.getByTestId("published")).toContainText("Published.");
    staffLink = (await page.getByRole("link", { name: "Open Sunitha's schedule" }).getAttribute("href")) ?? "";
    expect(staffLink).toMatch(/^\/s\/[\w-]{16,}$/);
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByTestId("week-status")).toHaveText("Published");
  });

  await test.step("5b. open the staff link on a phone, with no login", async () => {
    const phone = await browser.newContext({ ...devices["Pixel 7"], baseURL });
    const mobile = await phone.newPage();
    const mobileProblems = watchConsole(mobile);
    await mobile.goto(staffLink);
    await expect(mobile.getByRole("heading", { level: 1 })).toHaveText("Sunitha, your shifts");
    const nextWeek = mobile.getByRole("region", { name: /Week of/ }).filter({ hasText: "Next week" });
    // The Thursday morning shift assigned in step 4 is on her link.
    await expect(nextWeek.getByRole("listitem").filter({ hasText: "Thu" })).toContainText("Morning");
    await expect(nextWeek.getByRole("listitem").filter({ hasText: "Thu" })).toContainText("7am–3pm");
    await expect(nextWeek.getByRole("listitem").filter({ hasText: "Thu" })).toContainText("With Anil");
    const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    expect(mobileProblems).toEqual([]);
    await phone.close();
  });

  expect(problems).toEqual([]);
});
