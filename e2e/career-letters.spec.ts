import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { jobApplications, savedJobPositions } from "../src/lib/demo/fixtures";
import { gotoPreview } from "./helpers";

type AxePage = ConstructorParameters<typeof AxeBuilder>[0]["page"];

const WCAG = ["wcag2a", "wcag2aa", "wcag21aa"];

async function openSection(page: Page, mobile: boolean, name: string, more = "More") {
  if (mobile) {
    await page.getByTestId("mobile-nav").getByRole("button", { name: more, exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name, exact: true }).click();
  } else await page.locator("aside nav").getByRole("button", { name, exact: true }).click();
}

async function noOverflow(page: Page, label = "") {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), label).toBeLessThanOrEqual(1);
}

async function noAxeViolations(page: Page, label = "") {
  expect((await new AxeBuilder({ page: page as unknown as AxePage }).withTags(WCAG).analyze()).violations, label).toEqual([]);
}

// Everything below runs on the synthetic preview letters: Lumen Labs (Czech, for an offer), Atlas Retail and
// Northwind Labs, plus a universal letter for each track in English and Czech. Preview writes stay in the browser, so
// only Mark as applied needs a stubbed database.

test("Cover letters lists, filters, opens, adds and deletes a letter", async ({ page }, info) => {
  const mobile = info.project.name === "mobile";
  await gotoPreview(page);
  await openSection(page, mobile, "Cover letters");
  const main = page.locator("#main-content");
  await expect(page.locator("header").getByRole("heading", { level: 1, name: "Cover letters" })).toBeVisible();
  const rows = main.getByTestId("cover-letter-row");
  await expect(rows).toHaveCount(3);
  await expect(main.getByText("3 letters", { exact: true })).toBeVisible();
  await expect(rows.filter({ hasText: "Lumen Labs" })).toContainText("For an offer: AI Product Engineer");
  await noOverflow(page);
  await noAxeViolations(page);
  await page.screenshot({ path: `test-results/cover-letters-${info.project.name}.png`, fullPage: true });

  // The language filter and the search narrow the same list.
  await main.getByRole("button", { name: "Czech", exact: true }).click();
  await expect(main.getByRole("button", { name: "Czech", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Lumen Labs · AI Product Engineer");
  await main.getByRole("button", { name: "All", exact: true }).click();
  await main.getByLabel("Search letters").fill("northwind");
  await expect(rows).toHaveCount(1);
  await main.getByLabel("Search letters").fill("");
  await expect(rows).toHaveCount(3);

  // One letter opens in full, and back returns to the list.
  await main.getByRole("button", { name: "Northwind Labs · Frontend Developer", exact: true }).click();
  await expect(main.getByRole("heading", { level: 2, name: "Northwind Labs · Frontend Developer" })).toBeFocused();
  await expect(main.getByTestId("cover-letter-body")).toContainText("Hello Northwind Labs team,");
  await expect(main.getByText(/^Sent 18 Nov/)).toBeVisible();
  await main.getByRole("button", { name: "All letters", exact: true }).click();
  await expect(rows).toHaveCount(3);

  // A pasted letter is checked first; its title follows the company and role.
  await main.getByRole("button", { name: "Add a letter", exact: true }).click();
  await expect(main.getByRole("heading", { level: 2, name: "Add a letter" })).toBeVisible();
  await main.getByRole("button", { name: "Save", exact: true }).click();
  await expect(main.getByText("Write a title.", { exact: true })).toBeVisible();
  await main.getByLabel("Company", { exact: true }).fill("Quiet Forest");
  await main.getByLabel("Role", { exact: true }).fill("React Engineer");
  await expect(main.getByLabel("Title", { exact: true })).toHaveValue("Quiet Forest · React Engineer");
  await main.getByLabel("Text", { exact: true }).fill("Dear Quiet Forest team,\n\nI build calm React interfaces.\n\nKind regards,\nAlex Preview");
  await noOverflow(page);
  await main.getByRole("button", { name: "Save", exact: true }).click();
  await expect(main.getByRole("heading", { level: 2, name: "Quiet Forest · React Engineer" })).toBeVisible();
  await main.getByRole("button", { name: "All letters", exact: true }).click();
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).toContainText("Quiet Forest · React Engineer");

  // Delete asks first.
  await main.getByRole("button", { name: "Quiet Forest · React Engineer", exact: true }).click();
  await main.getByRole("button", { name: "Delete", exact: true }).click();
  const confirm = page.getByRole("dialog", { name: "Delete this letter?" });
  await confirm.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(main.getByRole("heading", { level: 2, name: "Quiet Forest · React Engineer" })).toBeVisible();
  await main.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("dialog", { name: "Delete this letter?" }).getByRole("button", { name: "Delete", exact: true }).click();
  await expect(rows).toHaveCount(3);
  await expect(rows.filter({ hasText: "Quiet Forest" })).toHaveCount(0);
});

test("Universal letters: one per track and language, to open, copy, edit, delete and create", async ({ page, context }, info) => {
  const mobile = info.project.name === "mobile";
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await gotoPreview(page);
  await openSection(page, mobile, "Cover letters");
  const main = page.locator("#main-content");
  const block = main.getByTestId("universal-letters");
  await expect(block.getByRole("heading", { level: 2, name: "Universal letters" })).toBeVisible();
  await expect(block.getByRole("heading", { level: 3 })).toHaveText(["Fullstack", "Frontend", "AI"]);
  await expect(block.getByRole("button", { name: /^Open: / })).toHaveCount(6);
  // They are not letters sent to a company.
  await expect(main.getByTestId("cover-letter-row")).toHaveCount(3);
  await expect(main.getByText("3 letters", { exact: true })).toBeVisible();
  await noOverflow(page);
  await noAxeViolations(page);
  await page.screenshot({ path: `test-results/cover-letters-universal-${info.project.name}.png`, fullPage: true });

  await block.getByRole("button", { name: "Copy: Fullstack, English", exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^Hello \{company\} team,/);

  await block.getByRole("button", { name: "Open: AI, Czech", exact: true }).click();
  await expect(main.getByRole("heading", { level: 2, name: "Univerzální dopis: AI, CZ" })).toBeFocused();
  await expect(main.getByTestId("cover-letter-body")).toContainText("{firma}");
  await expect(main.getByText("Universal: AI", { exact: true })).toBeVisible();
  await expect(main.getByText("Not sent", { exact: true })).toHaveCount(0);
  await main.getByRole("button", { name: "All letters", exact: true }).click();
  await expect(block.getByRole("button", { name: "Open: AI, Czech", exact: true })).toBeFocused();

  // Editing keeps the track and language; there is no company, offer or sent date to fill in.
  await block.getByRole("button", { name: "Edit: Frontend, English", exact: true }).click();
  await expect(main.getByRole("heading", { level: 2, name: "Edit universal letter: Frontend, English" })).toBeVisible();
  await expect(main.getByLabel("Company", { exact: true })).toHaveCount(0);
  await expect(main.getByLabel("Sent on", { exact: true })).toHaveCount(0);
  await main.getByLabel("Title", { exact: true }).fill("Frontend, short");
  await noOverflow(page);
  await main.getByRole("button", { name: "Save", exact: true }).click();
  await expect(main.getByRole("heading", { level: 2, name: "Frontend, short" })).toBeVisible();
  await main.getByRole("button", { name: "All letters", exact: true }).click();

  // A deleted one can be written again, with its track and language set.
  await block.getByRole("button", { name: "Open: Fullstack, Czech", exact: true }).click();
  await main.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("dialog", { name: "Delete this letter?" }).getByRole("button", { name: "Delete", exact: true }).click();
  await expect(block.getByTestId("universal-fullstack-cs")).toContainText("Not written yet");
  await block.getByRole("button", { name: "Create: Fullstack, Czech", exact: true }).click();
  await expect(main.getByRole("heading", { level: 2, name: "New universal letter: Fullstack, Czech" })).toBeVisible();
  await expect(main.getByLabel("Title", { exact: true })).toHaveValue("Universal letter: Fullstack, CZ");
  await main.getByLabel("Text", { exact: true }).fill("Dobrý den,\n\nrád bych ve firmě {firma} pracoval jako {pozice}.\n\nAlex Preview");
  await main.getByRole("button", { name: "Save", exact: true }).click();
  await expect(main.getByRole("heading", { level: 2, name: "Universal letter: Fullstack, CZ" })).toBeVisible();
  await main.getByRole("button", { name: "All letters", exact: true }).click();
  await expect(block.getByTestId("universal-fullstack-cs")).toContainText("12 words");
  await expect(main.getByTestId("cover-letter-row")).toHaveCount(3);
});

test("Letters stored with applications and offers can join the letters", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "covered once on desktop");
  await gotoPreview(page);
  await openSection(page, false, "Cover letters");
  const main = page.locator("#main-content");
  await main.getByRole("button", { name: "Letters stored with applications and offers (3)", exact: true }).click();
  const stored = main.getByTestId("stored-letter");
  await expect(stored).toHaveCount(3);
  await stored.filter({ hasText: "Clipster" }).getByRole("button", { name: /^Add to my letters: Clipster/ }).click();
  await expect(main.getByTestId("cover-letter-row")).toHaveCount(4);
  await expect(stored.filter({ hasText: "Clipster" })).toContainText("In your letters");
});

test("Write letter in Dev jobs composes a letter from earlier paragraphs and links it to the offer", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "covered once on desktop");
  await gotoPreview(page);
  await openSection(page, false, "Dev jobs");
  const main = page.locator("#main-content");
  const offer = main.getByTestId("dev-jobs-offer").filter({ hasText: "Harbor Analytics" });
  await offer.getByRole("button", { name: "Write letter: Fullstack Engineer (React, Node)", exact: true }).click();

  await expect(page.locator("header").getByRole("heading", { level: 1, name: "Cover letters" })).toBeVisible();
  await expect(main.getByRole("heading", { level: 2, name: "Compose a new letter" })).toBeFocused();
  await expect(main.getByText("Pick paragraphs from your letters, put them in order and edit them. Nothing is written for you.")).toBeVisible();
  await expect(main.getByLabel("Offer", { exact: true })).toContainText("Harbor Analytics · Fullstack Engineer (React, Node)");
  await expect(main.getByRole("button", { name: "Copy letter", exact: true })).toBeDisabled();
  // The universal letter of the offer's track comes first and open.
  const firstGroup = main.getByTestId("composer-group").first();
  await expect(firstGroup).toContainText("Universal: Fullstack");
  await expect(firstGroup.getByRole("button", { expanded: true })).toHaveCount(1);

  // A whole earlier letter comes in with its company and role replaced by the offer's.
  await main.getByRole("button", { name: "Use whole letter: Northwind Labs · Frontend Developer", exact: true }).click();
  await expect(main.getByRole("status").filter({ hasText: "paragraphs added to your letter." })).toBeAttached();
  await expect(main.getByLabel("Paragraph 1", { exact: true })).toHaveValue("Hello Harbor Analytics team,");
  await expect(main.getByLabel("Paragraph 2", { exact: true })).toHaveValue(/as Fullstack Engineer \(React, Node\)\./);
  await expect(main.getByText(/names another company/)).toHaveCount(0);

  // Order and edit: the moved paragraph keeps focus.
  await main.getByRole("button", { name: "Move down: paragraph 1", exact: true }).click();
  await expect(main.getByLabel("Paragraph 2", { exact: true })).toHaveValue("Hello Harbor Analytics team,");
  await expect(main.getByRole("button", { name: "Move down: paragraph 2", exact: true })).toBeFocused();
  await main.getByRole("button", { name: "Move up: paragraph 2", exact: true }).click();
  await main.getByLabel("Paragraph 1", { exact: true }).fill("Hello Harbor Analytics team, and thank you, Northwind Labs.");
  await expect(main.getByText("The letter names another company: Northwind Labs (paragraph 1).", { exact: true })).toBeVisible();
  await main.getByLabel("Paragraph 1", { exact: true }).fill("Hello Harbor Analytics team,");
  await expect(main.getByText(/names another company/)).toHaveCount(0);
  await noOverflow(page);
  await noAxeViolations(page);
  await page.screenshot({ path: "test-results/cover-letters-compose.png", fullPage: true });

  await main.getByRole("button", { name: "Save as new letter", exact: true }).click();
  await expect(main.getByRole("heading", { level: 2, name: "Harbor Analytics · Fullstack Engineer (React, Node)" })).toBeVisible();
  await expect(main.getByTestId("cover-letter-body")).toContainText("Hello Harbor Analytics team,");
  await expect(main.getByTestId("cover-letter-body")).toContainText("I would like to join you as Fullstack Engineer (React, Node).");

  // Dev jobs now shows the letter on the offer, and opens it.
  await openSection(page, false, "Dev jobs");
  const linked = offer.getByRole("button", { name: "Letter (1): Fullstack Engineer (React, Node)", exact: true });
  await expect(linked).toBeVisible();
  await linked.click();
  await expect(main.getByRole("heading", { level: 2, name: "Harbor Analytics · Fullstack Engineer (React, Node)" })).toBeVisible();
});

test("An unfinished letter survives leaving the section and can be discarded", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "covered once on desktop");
  await gotoPreview(page);
  await openSection(page, false, "Cover letters");
  const main = page.locator("#main-content");
  await main.getByRole("button", { name: "Compose a new letter", exact: true }).click();
  await main.getByRole("button", { name: /^Use whole letter: / }).first().click();
  await openSection(page, false, "Dev jobs");
  await openSection(page, false, "Cover letters");
  await expect(main.getByText("You have an unfinished letter.", { exact: true })).toBeVisible();
  await main.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(main.getByLabel("Paragraph 1", { exact: true })).not.toHaveValue("");
  await main.getByRole("button", { name: "Back to letters", exact: true }).click();
  await page.getByRole("dialog", { name: "Discard this letter?" }).getByRole("button", { name: "Discard", exact: true }).click();
  await expect(main.getByTestId("cover-letter-row")).toHaveCount(3);
  await expect(main.getByText("You have an unfinished letter.", { exact: true })).toHaveCount(0);
});

test("Mark as applied offers the offer's letter first and marks it sent after saving", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "covered once on desktop");
  await gotoPreview(page);
  const state = { rows: savedJobPositions.map((row) => ({ ...row })) };
  await page.route("**/rest/v1/saved_job_positions**", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(state.rows) }));
  let recorded: Record<string, unknown> | null = null;
  await page.route("**/rest/v1/job_applications**", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([...(recorded ? [recorded] : []), ...jobApplications]) }));
  let payload: Record<string, unknown> | undefined;
  await page.route("**/rest/v1/rpc/record_job_application", async (route) => {
    payload = route.request().postDataJSON();
    const body = payload!.p_payload as Record<string, unknown>;
    recorded = { ...body, id: "test-sent", user_id: "u1", request_id: payload!.p_request_id, status: "applied", created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    state.rows = state.rows.filter((row) => row.id !== payload!.p_saved_id);
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(recorded) });
  });

  await openSection(page, false, "Dev jobs");
  const main = page.locator("#main-content");
  await main.getByRole("radiogroup", { name: "Track" }).getByRole("radio", { name: /^AI\b/ }).click();
  await main.getByRole("button", { name: "Mark as applied: AI Product Engineer", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Mark as applied" });
  await expect(dialog.getByLabel("Letter you sent")).toContainText(/^Lumen Labs · AI Product Engineer, CZ, /);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
  const sent = payload!.p_payload as Record<string, unknown>;
  // The library letter's own text goes with the application.
  expect(sent.cover_letter).toEqual(expect.stringMatching(/^Dobrý den,/));
  expect("cover_letter_url" in sent).toBe(false);

  await openSection(page, false, "Cover letters");
  const row = main.getByTestId("cover-letter-row").filter({ hasText: "Lumen Labs" });
  await expect(row).toContainText(/Sent \d/);
  // The offer is gone, so the letter no longer points at it.
  await expect(row).not.toContainText("For an offer");
});

test("Mark as applied offers the track's universal letter, filled in, and leaves it unsent", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "covered once on desktop");
  await gotoPreview(page);
  const state = { rows: savedJobPositions.map((row) => ({ ...row })) };
  await page.route("**/rest/v1/saved_job_positions**", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(state.rows) }));
  let recorded: Record<string, unknown> | null = null;
  await page.route("**/rest/v1/job_applications**", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([...(recorded ? [recorded] : []), ...jobApplications]) }));
  let payload: Record<string, unknown> | undefined;
  await page.route("**/rest/v1/rpc/record_job_application", async (route) => {
    payload = route.request().postDataJSON();
    const body = payload!.p_payload as Record<string, unknown>;
    recorded = { ...body, id: "test-sent", user_id: "u1", request_id: payload!.p_request_id, status: "applied", created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    state.rows = state.rows.filter((row) => row.id !== payload!.p_saved_id);
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(recorded) });
  });

  await openSection(page, false, "Dev jobs");
  const main = page.locator("#main-content");
  // Harbor Analytics is a Fullstack offer with no letter of its own.
  await main.getByRole("button", { name: "Mark as applied: Fullstack Engineer (React, Node)", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Mark as applied" });
  await expect(dialog.getByLabel("Letter you sent")).toContainText("Universal: Fullstack, EN");
  await expect(dialog.getByLabel("Google Drive link")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
  const sent = payload!.p_payload as Record<string, unknown>;
  expect(sent.cover_letter).toEqual(expect.stringMatching(/^Hello Harbor Analytics team,\n\nI would like to join you as Fullstack Engineer \(React, Node\)\./));

  // The universal letter stays a template: unsent and out of the letters list.
  await openSection(page, false, "Cover letters");
  await expect(main.getByTestId("universal-fullstack-en")).toContainText("words");
  await expect(main.getByTestId("cover-letter-row")).toHaveCount(3);
  await expect(main.getByTestId("cover-letter-row").filter({ hasText: "Universal" })).toHaveCount(0);
});

test("Czech Cover letters reflow across the supported widths", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "run the width matrix once");
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await gotoPreview(page, { lang: "cs", theme: width === 768 ? "dark" : "light" });
    await openSection(page, width < 768, "Motivační dopis", "Více");
    const main = page.locator("#main-content");
    await expect(main.getByText("3 dopisy", { exact: true })).toBeVisible();
    await expect(main.getByTestId("universal-letters").getByRole("heading", { level: 2, name: "Univerzální dopisy" })).toBeVisible();
    await noOverflow(page, `${width}px list`);
    await noAxeViolations(page, `${width}px list`);
    await main.getByRole("button", { name: "Složit nový dopis", exact: true }).click();
    await expect(main.getByRole("heading", { level: 2, name: "Složit nový dopis" })).toBeVisible();
    // Phones get 16 px fields, so iOS does not zoom in.
    if (width < 768) expect(await main.getByLabel("Hledat v odstavcích").evaluate((el) => getComputedStyle(el).fontSize)).toBe("16px");
    await noOverflow(page, `${width}px composer`);
    await noAxeViolations(page, `${width}px composer`);
    await page.screenshot({ path: `test-results/cover-letters-cs-${width}.png`, fullPage: true });
  }
});
