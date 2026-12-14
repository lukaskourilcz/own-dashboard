import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { gotoPreview } from "./helpers";

type AxePage = ConstructorParameters<typeof AxeBuilder>[0]["page"];

/** Requests a destination would make for its own data. */
function watchDataRequests(page: Page): string[] {
  const seen: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (/\/rest\/v1\/|\/api\/jobs\/|\/api\/cron\//.test(url)) seen.push(`${request.method()} ${url}`);
  });
  return seen;
}

async function open(page: Page, mobile: boolean, name: string) {
  if (mobile) {
    const bar = page.getByTestId("mobile-nav");
    if (await bar.getByRole("button", { name, exact: true }).count()) {
      await bar.getByRole("button", { name, exact: true }).click();
      return;
    }
    await bar.getByRole("button", { name: /^(More|Více)$/ }).click();
    await page.getByRole("dialog").getByRole("button", { name, exact: true }).click();
  } else {
    await page.locator("aside nav").getByRole("button", { name, exact: true }).click();
  }
}

test("Dev jobs opens on the offers not applied for, and job boards load only under Find offers", async ({ page }, testInfo) => {
  const mobile = testInfo.project.name === "mobile";
  await gotoPreview(page);
  const requests = watchDataRequests(page);
  await open(page, mobile, "Dev jobs");
  const main = page.locator("#main-content");
  // The first card is the offers not applied for, best chance first; the sent applications follow.
  const offersHeading = main.getByRole("heading", { level: 2, name: /^Not applied yet \(\d+\)$/ });
  const sentHeading = main.getByRole("heading", { level: 2, name: /^Sent applications \(\d+\)$/ });
  await expect(offersHeading).toBeVisible();
  // The list opens on the Fullstack track.
  await expect(main.getByTestId("dev-jobs-offer").first()).toContainText("81% chance");
  expect((await offersHeading.boundingBox())!.y).toBeLessThan((await sentHeading.boundingBox())!.y);
  await page.waitForTimeout(500);
  expect(requests).toEqual([]);
  if (!mobile) {
    expect((await new AxeBuilder({ page: page as unknown as AxePage }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
  }

  // Research is public and loads nothing private; the job boards load when their tab opens.
  await main.getByRole("button", { name: "Find offers: research, job boards, companies", exact: true }).click();
  await expect(main.getByRole("heading", { level: 2, name: "Find offers" })).toBeFocused();
  await expect(main.getByRole("heading", { name: "Your next role in Czechia." })).toBeVisible();
  expect(requests).toEqual([]);
  await main.getByRole("tab", { name: "Job boards", exact: true }).click();
  await expect(main.getByRole("button", { name: "Senior Frontend Engineer (React)", exact: true })).toBeVisible();
  await expect(main.getByRole("button", { name: "Check for new offers", exact: true })).toBeVisible();

  // Leaving and returning opens on the offers again; the boards stay loaded for the session.
  await open(page, mobile, "Projects");
  await open(page, mobile, "Dev jobs");
  await expect(offersHeading).toBeVisible();
  await main.getByRole("button", { name: "Find offers: research, job boards, companies", exact: true }).click();
  await main.getByRole("tab", { name: "Job boards", exact: true }).click();
  await expect(main.getByRole("button", { name: "Senior Frontend Engineer (React)", exact: true })).toBeVisible();
  await main.getByRole("button", { name: "Back to Dev jobs", exact: true }).click();
  await expect(main.getByRole("button", { name: "Find offers: research, job boards, companies", exact: true })).toBeFocused();
});
