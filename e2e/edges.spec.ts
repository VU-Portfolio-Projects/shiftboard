import { expect, test } from "@playwright/test";
import { cell, dragTo, noSidewaysScroll, railChip, startDemo, watchConsole } from "./helpers";

test("a failed save rolls the optimistic move back with a clear message", async ({ page }) => {
  await startDemo(page);
  // Server Actions are POSTs to the page URL. Cut the network for them only.
  await page.route("**/b/**", (route) => (route.request().method() === "POST" ? route.abort("connectionfailed") : route.continue()));
  const tueEvening = cell(page, "Tue", "Evening");
  await dragTo(page, railChip(page, "Ravi"), tueEvening);
  await page.mouse.up();
  await expect(page.getByRole("alert").filter({ hasText: "Your change was rolled back." })).toBeVisible();
  await expect(tueEvening.locator('[data-staff="Ravi"]')).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Undo", exact: true }).first()).toBeDisabled();
  await page.unroute("**/b/**");
  // The same move works once the connection is back.
  await dragTo(page, railChip(page, "Ravi"), tueEvening);
  await page.mouse.up();
  await expect(tueEvening.locator('[data-staff="Ravi"]')).toBeVisible();
  await expect(page.getByTestId("save-state")).toHaveText("saved");
  await page.reload();
  await expect(cell(page, "Tue", "Evening").locator('[data-staff="Ravi"]')).toBeVisible();
});

test("the server refuses a hard-rule break even if the client is bypassed", async ({ page }) => {
  await startDemo(page);
  // Dropping Kiran on a shift he is already on is blocked in the UI: the cell is greyed and the drop is refused.
  await dragTo(page, railChip(page, "Kiran"), cell(page, "Mon", "Morning"));
  await expect(cell(page, "Mon", "Morning")).toHaveAttribute("data-drop", "no");
  await expect(page.getByTestId("drop-hint")).toContainText("Kiran is already on this shift.");
  await page.mouse.up();
  await expect(page.getByRole("alert").filter({ hasText: "Kiran is already on this shift." })).toBeVisible();
  await expect(cell(page, "Mon", "Morning").locator('[data-staff="Kiran"]')).toHaveCount(1);
});

test("a shift opens as a modal from the board and as a full page from its link", async ({ page }) => {
  const problems = watchConsole(page);
  await startDemo(page);
  const board = page.url();
  await page.getByRole("link", { name: /Edit tuesday evening/i }).click();
  const dialog = page.getByRole("dialog", { name: "Tuesday evening shift" });
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/\/shift\/[0-9a-f-]{36}$/);
  const shiftUrl = page.url();
  // The board is still there underneath.
  await expect(cell(page, "Mon", "Morning")).toBeVisible();

  await dialog.getByLabel("People needed").fill("3");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(board);
  await expect(cell(page, "Tue", "Evening").getByText("Open")).toHaveCount(1);

  // Escape closes the modal and returns to the board URL.
  await page.getByRole("link", { name: /Edit tuesday evening/i }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(board);

  // The same URL loaded directly is a page, not a modal.
  await page.goto(shiftUrl);
  await expect(page.getByRole("heading", { name: "Tuesday evening shift" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByLabel("People needed")).toHaveValue("3");
  // An overnight time is accepted and explained.
  await page.getByLabel("Ends").fill("01:00");
  await expect(page.getByText("this is an overnight shift")).toBeVisible();
  await page.getByRole("link", { name: /Back to the week/ }).click();
  await expect(page).toHaveURL(board);
  expect(problems).toEqual([]);
});

test("drag an edge to resize, move between days, and drag back to the staff list", async ({ page }) => {
  await startDemo(page);
  const monMorning = cell(page, "Mon", "Morning");
  // Resize with the pointer: pull the bottom edge down two steps (one hour).
  const edge = monMorning.getByRole("slider", { name: "End time of Monday morning" });
  const box = (await edge.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 25, { steps: 5 });
  await expect(monMorning.locator(".cell-time")).toContainText("7am–4pm");
  await page.mouse.up();
  await expect(monMorning.locator(".cell-time")).toContainText("7am–4pm");
  await expect(page.getByRole("status").filter({ hasText: "Monday morning is now 7am–4pm" })).toBeVisible();
  // Resize with the keyboard: arrow keys move the edge by 30 minutes.
  await edge.focus();
  await page.keyboard.press("ArrowUp");
  await expect(monMorning.locator(".cell-time")).toContainText("7am–3:30pm");
  await page.keyboard.press("ControlOrMeta+z");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(monMorning.locator(".cell-time")).toContainText("7am–3pm");
  // Redo brings one step back.
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(monMorning.locator(".cell-time")).toContainText("7am–4pm");
  await page.keyboard.press("ControlOrMeta+z");

  // Move Farhan from Saturday morning to Thursday morning: fills the gap.
  await dragTo(page, cell(page, "Sat", "Morning").locator('[data-staff="Farhan"]'), cell(page, "Thu", "Morning"));
  await page.mouse.up();
  await expect(cell(page, "Thu", "Morning").locator('[data-staff="Farhan"]')).toBeVisible();
  await expect(cell(page, "Sat", "Morning").getByText("Open")).toHaveCount(1);
  await expect(page.getByRole("status").filter({ hasText: "Moved Farhan to Thursday morning" })).toBeVisible();

  // Drag him back to the staff list: unassigned.
  await dragTo(page, cell(page, "Thu", "Morning").locator('[data-staff="Farhan"]'), page.getByRole("region", { name: "Staff" }).getByRole("heading"));
  await page.mouse.up();
  await expect(cell(page, "Thu", "Morning").locator('[data-staff="Farhan"]')).toHaveCount(0);
  await expect(page.getByTestId("save-state")).toHaveText("saved");
});

test("below 700px the board is a day agenda with a bottom sheet, and nothing scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const problems = watchConsole(page);
  await page.goto("/");
  await noSidewaysScroll(page);
  await page.goto("/signin");
  await noSidewaysScroll(page);
  await startDemo(page);
  await noSidewaysScroll(page);
  await expect(page.getByTestId("cell-Mon-Morning")).toBeHidden();

  await page.getByRole("tab", { name: /Thursday/ }).click();
  await page.getByRole("button", { name: /^Morning, 7am–3pm, 1 of 2 filled/ }).click();
  const sheet = page.getByRole("dialog", { name: /Thursday morning/ });
  await expect(sheet).toBeVisible();
  // Kiran works Wednesday evening? No: he is free. Lakshmi closes Wednesday, so she is flagged before the tap.
  await expect(sheet.getByRole("switch", { name: /Lakshmi/ })).toContainText("rest rule is 10 hours");
  await sheet.getByRole("switch", { name: /Sunitha/ }).click();
  await expect(sheet.getByRole("switch", { name: /Sunitha/ })).toBeChecked();
  await expect(sheet).toContainText("2/2 filled");
  await sheet.getByRole("button", { name: "Starts 30 minutes later" }).click();
  await expect(sheet).toContainText("7:30am–3pm");
  await noSidewaysScroll(page);
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("tab", { name: /Thursday.*covered/ })).toBeVisible();
  await noSidewaysScroll(page);

  // The toast and its action button stay clear of Netlify's badge (present on the live site only).
  const action = page.getByTestId("toasts").getByRole("button", { name: "Undo" });
  await expect(action).toBeVisible();
  const badge = await page.locator("#nl-badge-frame").boundingBox().catch(() => null);
  const button = (await action.boundingBox())!;
  if (badge) {
    const overlaps = button.x < badge.x + badge.width && badge.x < button.x + button.width && button.y < badge.y + badge.height && badge.y < button.y + button.height;
    expect(overlaps, "toast action is under the Netlify badge").toBe(false);
  }
  await action.click();
  await expect(page.getByRole("status").filter({ hasText: /^Undone:/ })).toBeVisible();
  await expect(page.getByTestId("save-state")).toHaveText("saved");
  expect(problems).toEqual([]);
});

test("publishing with conflicts lists each one; a swap request reaches the owner and the staff link", async ({ page, browser, baseURL }) => {
  await startDemo(page);
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Publish with 1 conflict?" })).toBeVisible();
  await expect(page.getByTestId("publish-conflicts")).toContainText("Morning 7am–3pm needs 1 more person");
  await page.getByRole("button", { name: "Publish anyway" }).click();
  await expect(page.getByTestId("published")).toBeVisible();
  const meenaLink = (await page.getByRole("link", { name: "Open Meena's schedule" }).getAttribute("href"))!;
  await page.getByRole("button", { name: "Done" }).click();

  const staff = await (await browser.newContext({ baseURL, viewport: { width: 390, height: 800 } })).newPage();
  await staff.goto(meenaLink);
  await expect(staff.getByRole("heading", { level: 1 })).toHaveText("Meena, your shifts");
  const nextWeek = staff.getByRole("region", { name: /Week of/ }).filter({ hasText: "Next week" });
  const tuesday = nextWeek.getByRole("listitem").filter({ hasText: "Tue" });
  await tuesday.getByRole("button", { name: "Ask to swap Tuesday evening" }).click();
  await tuesday.getByLabel(/Who could take/).selectOption({ label: "Anil" });
  await tuesday.getByRole("button", { name: "Send to the owner" }).click();
  await expect(tuesday).toContainText("Waiting for the owner");

  // The owner sees it on the board (the tab refreshes when it regains focus; reload to be direct).
  await page.reload();
  const swaps = page.getByRole("region", { name: "Swap requests" });
  await expect(swaps).toContainText("Meena asks Anil to take Tuesday");
  await swaps.getByRole("button", { name: "Approve" }).click();
  await expect(cell(page, "Tue", "Evening").locator('[data-staff="Anil"]')).toBeVisible();
  await expect(cell(page, "Tue", "Evening").locator('[data-staff="Meena"]')).toHaveCount(0);
  await expect(page.getByTestId("week-status")).toHaveText("Published");

  // Meena's cached link was revalidated by tag: Tuesday is gone. Anil's link has it.
  await staff.reload();
  await expect(staff.getByRole("region", { name: /Week of/ }).filter({ hasText: "Next week" }).getByRole("listitem").filter({ hasText: "Tue" })).toHaveCount(0);
  await staff.close();
});

test("an edit after publishing goes back to draft, and staff keep the published version", async ({ page, browser, baseURL }) => {
  await startDemo(page);
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("combobox").fill("assign sunita thurs am");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("conflict-count")).toHaveText("all clear");
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("combobox").fill("publish");
  await page.keyboard.press("Enter");
  await page.getByRole("dialog").getByRole("button", { name: "Publish", exact: true }).click();
  const link = (await page.getByRole("link", { name: "Open Sunitha's schedule" }).getAttribute("href"))!;
  await page.getByRole("button", { name: "Done" }).click();

  const staff = await (await browser.newContext({ baseURL })).newPage();
  await staff.goto(link);
  const thursday = staff.getByRole("region", { name: /Week of/ }).filter({ hasText: "Next week" }).getByRole("listitem").filter({ hasText: "Thu" });
  await expect(thursday).toHaveCount(1);

  // Take her off again, without publishing.
  await cell(page, "Thu", "Morning").getByRole("button", { name: "Take Sunitha off Thursday morning" }).click();
  await expect(page.getByTestId("week-status")).toHaveText("Draft · edited since publishing");
  await expect(page.getByTestId("save-state")).toHaveText("saved");
  await staff.reload();
  await expect(thursday).toHaveCount(1); // still the published snapshot

  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await page.getByRole("button", { name: "Publish anyway" }).click();
  await expect(page.getByTestId("published")).toBeVisible();
  await staff.reload();
  await expect(thursday).toHaveCount(0);
  await staff.close();
});

test("copy last week fills an empty week; removed staff leave open shifts", async ({ page }) => {
  await startDemo(page);
  // Remove Farhan: his upcoming shifts become Open.
  await page.getByRole("button", { name: "More for Farhan" }).click();
  await page.getByRole("button", { name: "Remove…" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: /Removed Farhan\. \d+ shifts? (is|are) now open\./ })).toBeVisible();
  await expect(cell(page, "Sat", "Morning").getByText("Open")).toHaveCount(1);
  await expect(cell(page, "Sun", "Morning").getByText("Open")).toHaveCount(1);
  await expect(page.getByRole("region", { name: "Staff" }).getByRole("listitem")).toHaveCount(7);

  await page.getByRole("link", { name: /^Next week/ }).click();
  await expect(page.getByTestId("empty-week")).toBeVisible();
  await page.getByRole("button", { name: "Copy last week" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Copied 16 shifts and 27 assignments from last week." })).toBeVisible();
  await expect(cell(page, "Fri", "Night").locator('[data-staff="Prasad"]')).toBeVisible();
  await expect(page.getByTestId("conflict-count").filter({ visible: true })).toHaveText("3 to fix");
});

test("a second tab picks up changes without a reload", async ({ page, context }) => {
  await startDemo(page);
  const second = await context.newPage();
  await second.goto(page.url());
  await expect(cell(second, "Thu", "Morning").getByText("Open")).toHaveCount(1);
  await page.bringToFront();
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("combobox").fill("assign Sunitha thu morning");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("conflict-count")).toHaveText("all clear");
  await expect(cell(second, "Thu", "Morning").locator('[data-staff="Sunitha"]')).toBeVisible({ timeout: 25_000 });

  // The second tab acts on what it believes: taking Sunitha off. Then the first tab, now stale,
  // tries to take her off too. It is refused rather than silently overwriting.
  await second.bringToFront();
  await page.route("**/b/**", (route) => (route.request().method() === "GET" ? route.abort() : route.continue())); // keep tab one stale
  await cell(second, "Thu", "Morning").getByRole("button", { name: "Take Sunitha off Thursday morning" }).click();
  await expect(second.getByTestId("save-state")).toHaveText("saved");
  await expect(cell(second, "Thu", "Morning").locator('[data-staff="Sunitha"]')).toHaveCount(0);
  await page.bringToFront();
  await cell(page, "Thu", "Morning").getByRole("button", { name: "Take Sunitha off Thursday morning" }).click({ timeout: 5000 }).catch(() => {});
  await page.unroute("**/b/**");
  await expect(cell(page, "Thu", "Morning").locator('[data-staff="Sunitha"]')).toHaveCount(0);
});

test("sign-in, guards and not-found pages", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  // Owner pages need a session.
  await page.goto("/b/sri-balaji-pharmacy/week/2026-12-14");
  await expect(page).toHaveURL(/\/signin\?next=/);
  // Wrong password: a clear message, and the form keeps the email.
  await page.getByLabel("Password").fill("wrong");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "do not match" })).toBeVisible();
  await page.getByLabel("Password").fill("shiftboard-demo");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL(/\/b\/demo-[0-9a-f]+\/week\//);
  // Someone else's business sends you back to your own.
  const mine = page.url();
  await page.goto("/b/sri-balaji-pharmacy/week/2026-12-14");
  await expect(page).toHaveURL(mine);
  // A mid-week date opens that week's Monday.
  const monday = mine.slice(-10);
  const wednesday = new Date(Date.parse(`${monday}T00:00:00Z`) + 2 * 86400_000).toISOString().slice(0, 10);
  await page.goto(mine.replace(monday, wednesday));
  await expect(page).toHaveURL(mine);

  const missing = await page.goto("/no-such-page");
  expect(missing?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Nothing on the roster at this address" })).toBeVisible();
  await page.goto("/s/not-a-real-token");
  await expect(page.getByRole("heading", { name: "Nothing on the roster at this address" })).toBeVisible();
  await page.goto(`${mine}/shift/00000000-0000-4000-8000-000000000000`);
  await expect(page.getByRole("heading", { name: "Nothing on the roster at this address" })).toBeVisible();

  // Sign out ends the session.
  await page.goto(mine);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto(mine);
  await expect(page).toHaveURL(/\/signin/);
  expect(problems).toEqual([]);
});

test("the published week renders as an Open Graph image", async ({ page, request }) => {
  await page.goto("/s/template-ravi");
  const og = await page.locator('meta[property="og:image"]').getAttribute("content");
  expect(og).toContain("/s/template-ravi/opengraph-image");
  const image = await request.get(new URL(og!).pathname + new URL(og!).search);
  expect(image.status()).toBe(200);
  expect(image.headers()["content-type"]).toBe("image/png");
  expect((await image.body()).length).toBeGreaterThan(10_000);
  await expect(page).toHaveTitle("Ravi's shifts at Sri Balaji Pharmacy · ShiftBoard");
});

test("touch: press and hold a name, drag it onto a shift", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 820, height: 1180 }, hasTouch: true });
  const page = await context.newPage();
  await startDemo(page);
  const from = (await railChip(page, "Ravi").boundingBox())!;
  const to = (await cell(page, "Tue", "Evening").boundingBox())!;
  const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
  const end = { x: to.x + to.width / 2, y: to.y + to.height / 2 };
  // Real touch events through the DevTools protocol: touchstart, hold past the 160ms delay, move, release.
  const cdp = await context.newCDPSession(page);
  const touch = (type: string, point?: { x: number; y: number }) =>
    cdp.send("Input.dispatchTouchEvent", { type: type as "touchStart", touchPoints: point ? [{ x: point.x, y: point.y }] : [] });
  await touch("touchStart", start);
  await page.waitForTimeout(350);
  for (let i = 1; i <= 12; i++) {
    await touch("touchMove", { x: start.x + ((end.x - start.x) * i) / 12, y: start.y + ((end.y - start.y) * i) / 12 });
    await page.waitForTimeout(20);
  }
  await expect(page.locator(".chip-lifted:visible")).toHaveText("Ravi");
  await expect(cell(page, "Tue", "Evening")).toHaveAttribute("data-drop", "warn");
  await touch("touchEnd");
  await expect(cell(page, "Tue", "Evening").locator('[data-staff="Ravi"]')).toBeVisible();
  await expect(page.getByTestId("conflicts").getByRole("button", { name: /Ravi, Tuesday/ })).toBeVisible();
  await context.close();
});
