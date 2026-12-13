import { test, expect } from "@playwright/test";
import { gotoPreview } from "./helpers";

test.describe("responsive chrome", () => {
  test("desktop: sidebar visible, mobile navigation hidden", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "desktop-only assertion");
    await gotoPreview(page);
    await expect(page.locator("aside")).toBeVisible();
    await expect(page.getByTestId("mobile-nav")).toBeHidden();
  });

  test("mobile: primary navigation visible, sidebar hidden", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile", "mobile-only assertion");
    await gotoPreview(page);
    await expect(page.locator("aside")).toBeHidden();
    await expect(page.getByTestId("mobile-nav")).toBeVisible();
    for (const name of ["Home", "Work overview", "Projects", "Tasks", "More"]) {
      await expect(page.getByTestId("mobile-nav").getByRole("button", { name, exact: true })).toBeVisible();
    }

    // No horizontal overflow on a 393px-wide device.
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test("mobile More keeps every destination reachable", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile", "mobile-only assertion");
    await gotoPreview(page);
    await page.getByRole("button", { name: "More", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "All areas" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Opportunities", exact: true })).toBeVisible();
    await dialog.getByRole("button", { name: "Opportunities", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator("header").getByRole("heading", { level: 1, name: "Opportunities" })).toBeVisible();
  });

  test("mobile Dev jobs reads without page overflow and opens job board details", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile", "mobile-only assertion");
    await gotoPreview(page);
    await page.getByRole("button", { name: "More", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "All areas" });
    await expect(dialog.getByText("Career", { exact: true })).toBeVisible();
    await dialog.getByRole("button", { name: "Dev jobs", exact: true }).click();
    await expect(page.locator("header").getByRole("heading", { level: 1, name: "Dev jobs" })).toBeVisible();
    const main = page.locator("#main-content");
    // Every row action is a 44 px target and the offers never widen the page.
    const markApplied = main.getByRole("button", { name: /^Mark as applied: / }).first();
    expect((await markApplied.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.body.scrollWidth - document.body.clientWidth)).toBeLessThanOrEqual(1);
    await main.getByRole("button", { name: "Find offers: research, job boards, companies", exact: true }).click();
    await main.getByRole("tab", { name: "Job boards", exact: true }).click();
    const overflow = await page.evaluate(
      () => document.body.scrollWidth - document.body.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    await page.getByRole("button", { name: "Senior Frontend Engineer (React)", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByRole("dialog").getByRole("button", { name: "Save position", exact: true })).toBeVisible();
  });

  test("mobile Cover letters and CV read without page overflow", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile", "mobile-only assertion");
    await gotoPreview(page);
    for (const [path, title, control] of [
      ["/dev-preview?tab=cover-letters", "Cover letters", "Compose a new letter"],
      ["/dev-preview?tab=cv", "CV", "Add a CV"],
    ] as const) {
      await page.goto(path);
      await expect(page.locator("header").getByRole("heading", { level: 1, name: title })).toBeVisible();
      const main = page.locator("#main-content");
      // The main action is a 44 px target and the section never widens the page.
      expect((await main.getByRole("button", { name: control, exact: true }).boundingBox())!.height, path).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(() => document.body.scrollWidth - document.body.clientWidth), path).toBeLessThanOrEqual(1);
    }
  });

  test("representative widths reflow without page overflow", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "run the width matrix once");
    for (const width of [360, 430, 768, 1024, 1440, 1728]) {
      await page.setViewportSize({ width, height: width < 768 ? 844 : 1000 });
      await gotoPreview(page, { lang: width === 360 ? "cs" : "en", theme: width === 1024 ? "dark" : "light" });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `overflow at ${width}px`).toBeLessThanOrEqual(1);
      if (width < 768) {
        await expect(page.getByTestId("mobile-nav")).toBeVisible();
        await expect(page.locator("aside")).toBeHidden();
      } else {
        await expect(page.getByTestId("mobile-nav")).toBeHidden();
        await expect(page.locator("aside")).toBeVisible();
      }
    }
  });
});
