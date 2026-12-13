import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { jobApplications, savedJobPositions } from "../src/lib/demo/fixtures";
import { gotoPreview } from "./helpers";

type AxePage = ConstructorParameters<typeof AxeBuilder>[0]["page"];

async function openDevJobs(page: Page, mobile: boolean, name = "Dev jobs", more = "More") {
  if (mobile) {
    await page.getByTestId("mobile-nav").getByRole("button", { name: more, exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name, exact: true }).click();
  } else await page.locator("aside nav").getByRole("button", { name, exact: true }).click();
}

const DRIVE_LETTER = "https://docs.google.com/document/d/example-preview-only/edit";

/**
 * The saved offers as the stubbed database holds them. A write invalidates the list and the browser reads it
 * again, so the stub answers that read with the fixture offers after the same change.
 */
async function serveSavedOffers(page: Page) {
  const state = { rows: savedJobPositions.map((row) => ({ ...row })) };
  await page.route("**/rest/v1/saved_job_positions**", async (route) => {
    const request = route.request();
    if (request.method() === "PATCH") {
      const id = new URL(request.url()).searchParams.get("id")?.replace(/^eq\./, "");
      const change = request.postDataJSON() as Record<string, unknown>;
      state.rows = state.rows.map((row) => (row.id === id ? { ...row, ...change } : row));
      return route.fulfill({ status: 204, body: "" });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(state.rows) });
  });
  return state;
}

test("Dev jobs marks the best offer as applied with its Drive letter, then updates and deletes the application", async ({ page }, info) => {
  await gotoPreview(page);
  await openDevJobs(page, info.project.name === "mobile");
  const main = page.locator("#main-content");
  const offers = main.getByTestId("dev-jobs-offer");
  // Five synthetic offers wait: best chance first, no score last. The dismissed and the applied one stay out.
  await expect(offers).toHaveCount(5);
  await expect(offers.first()).toContainText("88% chance");
  await expect(offers.nth(2)).toContainText("74% chance");
  await expect(offers.last()).toContainText("No score");
  await expect(main.getByText("Platform Engineer", { exact: true })).toHaveCount(0);
  const best = offers.first();
  await expect(best.getByRole("link", { name: "Senior Frontend Engineer at Example Studio, opens the job ad in a new tab" }))
    .toHaveAttribute("href", "https://example.com/careers/frontend");
  await expect(best.getByRole("link", { name: /^Letter in Drive for Senior Frontend Engineer/ })).toHaveAttribute("href", DRIVE_LETTER);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  expect((await new AxeBuilder({ page: page as unknown as AxePage }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
  await page.screenshot({ path: `test-results/dev-jobs-${info.project.name}.png`, fullPage: true });

  const saved = await serveSavedOffers(page);
  let payload: Record<string, unknown> | undefined;
  let recorded: Record<string, unknown> | null = null;
  // The stubbed table still holds the fixture applications. One of them covers the Harbour Systems offer, which
  // must stay out of the offers when Save reads the applications again.
  await page.route("**/rest/v1/job_applications**", route => {
    if (route.request().method() === "DELETE") {
      recorded = null;
      return route.fulfill({ status: 204, body: "" });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([...(recorded ? [recorded] : []), ...jobApplications]) });
  });
  await page.route("**/rest/v1/rpc/record_job_application", async route => {
    payload = route.request().postDataJSON();
    const body = payload!.p_payload as Record<string, unknown>;
    recorded = { ...body, id: "test-sent", user_id: "u1", request_id: payload!.p_request_id, cover_letter: "", status: "applied", created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    // The RPC deletes the saved offer in the same transaction.
    saved.rows = saved.rows.filter((row) => row.id !== payload!.p_saved_id);
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(recorded) });
  });

  await best.getByRole("button", { name: "Mark as applied: Senior Frontend Engineer", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Mark as applied" });
  await expect(dialog.getByLabel("Google Drive link")).toHaveValue(DRIVE_LETTER);
  // Only a Google Drive document link is accepted.
  await dialog.getByLabel("Google Drive link").fill("https://example.com/letter");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog.getByText("Enter a Google Drive document link.")).toBeVisible();
  expect(payload).toBeUndefined();
  await dialog.getByLabel("Google Drive link").fill(DRIVE_LETTER);
  await dialog.getByLabel("Note (optional)").fill("Sent through the careers page.");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();

  expect(payload!.p_saved_id).toBe("00000000-0000-4000-8000-000000000099");
  expect(payload!.p_request_id).toBe(payload!.p_saved_id);
  const sentPayload = payload!.p_payload as Record<string, unknown>;
  expect(sentPayload).toMatchObject({ title: "Senior Frontend Engineer", company: "Example Studio", cover_letter_url: DRIVE_LETTER, notes: "Sent through the careers page.", listing_id: null });
  // No `cover_letter` key: the RPC keeps the letter text stored with the offer.
  expect("cover_letter" in sentPayload).toBe(false);
  await expect(offers).toHaveCount(4);
  await expect(offers.first()).toContainText("Fullstack Engineer (React, Node)");
  // Focus moves to the offer that took its place.
  await expect(offers.first().getByRole("link").first()).toBeFocused();

  const sent = main.getByTestId("dev-jobs-sent");
  const row = sent.filter({ hasText: "Senior Frontend Engineer" });
  // Found by name, not position: from midnight to 1 a.m. (2 a.m. in summer) in Prague it is dated yesterday, below a fixture sent today.
  await expect(row).toHaveCount(1);
  await row.getByRole("button", { name: "Update Senior Frontend Engineer", exact: true }).click();
  const progress = page.getByRole("dialog", { name: "Update application" });
  await expect(progress.getByRole("link", { name: "Open the letter in Google Drive" })).toHaveAttribute("href", DRIVE_LETTER);
  await progress.getByLabel("First substantive response").click();
  await page.getByRole("option", { name: "Interest / invitation", exact: true }).click();
  await progress.getByLabel("First response date").fill(sentPayload.applied_on as string);
  await progress.getByLabel("Notes and next step").fill("Interview invitation received; arrange a time.");
  let responsePayload: Record<string, unknown> | undefined;
  await page.route("**/rest/v1/rpc/update_job_application_progress", async route => {
    responsePayload = route.request().postDataJSON();
    recorded = {
      ...recorded, status: responsePayload!.p_status,
      responded_on: responsePayload!.p_responded_on, response_kind: responsePayload!.p_response_kind,
      next_follow_up_at: responsePayload!.p_follow_up_at, notes: responsePayload!.p_notes,
      updated_at: new Date().toISOString(),
    };
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(recorded) });
  });
  await progress.getByRole("button", { name: "Save", exact: true }).click();
  await expect(progress).toBeHidden();
  expect(responsePayload!.p_response_kind).toBe("positive");
  expect(responsePayload!.p_responded_on).toBe(sentPayload.applied_on);
  await expect(row).toContainText(/Answer .+: interest/);
  await page.screenshot({ path: `test-results/dev-jobs-response-${info.project.name}.png`, fullPage: true });

  // Delete asks first, then the application leaves the list.
  await row.getByRole("button", { name: "Update Senior Frontend Engineer", exact: true }).click();
  await page.getByRole("dialog", { name: "Update application" }).getByRole("button", { name: "Delete application", exact: true }).click();
  await page.getByRole("dialog", { name: "Delete application" }).getByRole("button", { name: "Delete", exact: true }).click();
  await expect(row).toHaveCount(0);
});

test("Update shows the application's history without loading the job boards", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "covered once on desktop");
  await gotoPreview(page);
  const requests: string[] = [];
  page.on("request", request => {
    if (/\/rest\/v1\/(job_listings|job_user_state|cover_letter_templates|job_scrape_runs)/.test(request.url())) requests.push(request.url());
  });
  await openDevJobs(page, false);
  const row = page.getByTestId("dev-jobs-sent").filter({ hasText: "Northwind Labs" });
  await row.getByRole("button", { name: "Update Frontend Engineer", exact: true }).click();
  const progress = page.getByRole("dialog", { name: "Update application" });
  const history = progress.getByRole("region", { name: "History" });
  await expect(history.getByText("Stage changed to Interviewing")).toBeVisible();
  await expect(history.getByText("Sent", { exact: true })).toBeVisible();
  expect(requests).toEqual([]);
});

test("Dismiss hides an offer and Restore under More brings it back", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "covered once on desktop");
  await gotoPreview(page);
  const saved = await serveSavedOffers(page);
  await openDevJobs(page, false);
  const main = page.locator("#main-content");
  const offers = main.getByTestId("dev-jobs-offer");
  await expect(offers).toHaveCount(5);
  await main.getByRole("button", { name: "Dismiss React Engineer", exact: true }).click();
  await expect(offers).toHaveCount(4);
  // Dismissing stores the time only; the row stays.
  expect(saved.rows.find((row) => row.title === "React Engineer")?.dismissed_at).toEqual(expect.any(String));
  await main.getByRole("button", { name: "Dismissed offers (2)", exact: true }).click();
  await expect(main.getByRole("heading", { level: 2, name: "Dismissed offers (2)" })).toBeFocused();
  await main.getByRole("button", { name: "Restore React Engineer", exact: true }).click();
  await expect(main.getByRole("button", { name: "Restore React Engineer", exact: true })).toHaveCount(0);
  await main.getByRole("button", { name: "Back to Dev jobs", exact: true }).click();
  await expect(offers).toHaveCount(5);
});

test("Czech Dev jobs reflow across the supported widths", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "run the width matrix once");
  for (const width of [360, 430, 768, 1024, 1440, 1728]) {
    await page.setViewportSize({ width, height: 1000 });
    await gotoPreview(page, { lang: "cs", theme: width === 1024 ? "dark" : "light" });
    await openDevJobs(page, width < 768, "Dev inzeráty", "Více");
    const main = page.locator("#main-content");
    await expect(main.getByRole("heading", { level: 2, name: /^Zatím bez přihlášky \(\d+\)$/ })).toBeVisible();
    await expect(main.getByTestId("dev-jobs-offer").first()).toContainText(/88\s%\sšance/);
    await expect(main.getByRole("link", { name: /^Dopis v Drive pro / })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width}px`).toBeLessThanOrEqual(1);
    expect((await new AxeBuilder({ page: page as unknown as AxePage }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations, `${width}px`).toEqual([]);
    await page.screenshot({ path: `test-results/dev-jobs-cs-${width}.png`, fullPage: true });
  }
});
