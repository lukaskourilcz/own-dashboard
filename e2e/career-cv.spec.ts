import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { gotoPreview } from "./helpers";

type AxePage = ConstructorParameters<typeof AxeBuilder>[0]["page"];

async function openCv(page: Page, mobile: boolean, name = "CV", more = "More") {
  if (mobile) {
    await page.getByTestId("mobile-nav").getByRole("button", { name: more, exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name, exact: true }).click();
  } else await page.locator("aside nav").getByRole("button", { name, exact: true }).click();
}

async function check(page: Page, label = "") {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), label).toBeLessThanOrEqual(1);
  expect((await new AxeBuilder({ page: page as unknown as AxePage }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations, label).toEqual([]);
}

// Synthetic CV links only: Frontend Engineer in English and Czech, AI-native Software Engineer in English.
const DOC = "https://docs.google.com/document/d/";

test("CV shows each role in English and Czech with Google Docs and PDF links, adds and removes a version", async ({ page }, info) => {
  const mobile = info.project.name === "mobile";
  await gotoPreview(page);
  await openCv(page, mobile);
  const main = page.locator("#main-content");
  await expect(page.locator("header").getByRole("heading", { level: 1, name: "CV" })).toBeVisible();
  const roles = main.getByTestId("cv-role");
  await expect(roles).toHaveCount(2);
  await expect(roles.nth(0).getByRole("heading", { level: 2 })).toHaveText("Frontend Engineer");
  await expect(roles.nth(1).getByRole("heading", { level: 2 })).toHaveText("AI-native Software Engineer");

  // Plain links in a new tab: the document itself and Google's PDF export. No Google API is called.
  const open = main.getByRole("link", { name: "Open in Google Docs: Frontend Engineer, English", exact: true });
  await expect(open).toHaveAttribute("href", `${DOC}preview-frontend-en-000000000/edit`);
  await expect(open).toHaveAttribute("target", "_blank");
  await expect(main.getByRole("link", { name: "Download PDF: Frontend Engineer, Czech", exact: true }))
    .toHaveAttribute("href", `${DOC}preview-frontend-cs-000000000/export?format=pdf`);
  await expect(roles.nth(1).getByTestId("cv-cs")).toContainText("No Czech version");
  await expect(main.getByText("The PDF downloads through your Google sign-in in this browser.")).toBeVisible();
  await check(page);
  await page.screenshot({ path: `test-results/cv-${info.project.name}.png`, fullPage: true });

  // The missing language opens the dialog with the role and language set, and the cursor in the link.
  await main.getByRole("button", { name: "Add Czech: AI-native Software Engineer", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add a CV version" });
  await expect(dialog.getByLabel("Role", { exact: true })).toHaveValue("AI-native Software Engineer");
  await expect(dialog.getByLabel("Google Docs link")).toBeFocused();
  // Google's own Make a copy page starts a new version.
  await expect(dialog.getByRole("link", { name: "Make a copy in Google Docs: Frontend Engineer, Czech", exact: true }))
    .toHaveAttribute("href", `${DOC}preview-frontend-cs-000000000/copy`);
  await dialog.getByLabel("Google Docs link").fill("https://example.com/cv");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog.getByText("Paste a Google Docs document link (docs.google.com/document/d/...).")).toBeVisible();
  await dialog.getByLabel("Google Docs link").fill(`${DOC}preview-ai-native-cs-0000000/edit?usp=sharing`);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(main.getByRole("link", { name: "Open in Google Docs: AI-native Software Engineer, Czech", exact: true }))
    .toHaveAttribute("href", `${DOC}preview-ai-native-cs-0000000/edit`);

  // A second Czech version of the same role is refused.
  await main.getByRole("button", { name: "Add a CV", exact: true }).click();
  const add = page.getByRole("dialog", { name: "Add a CV version" });
  await add.getByLabel("Role", { exact: true }).fill("frontend engineer");
  await add.getByLabel("Language", { exact: true }).click();
  await page.getByRole("option", { name: "Czech", exact: true }).click();
  await add.getByLabel("Google Docs link").fill(`${DOC}preview-frontend-cs-111111111/edit`);
  await add.getByRole("button", { name: "Save", exact: true }).click();
  await expect(add.getByText("This role already has a Czech version.")).toBeVisible();
  await add.getByRole("button", { name: "Cancel", exact: true }).click();

  // Remove asks first and removes only the link.
  await main.getByRole("button", { name: "Remove: Frontend Engineer, Czech", exact: true }).click();
  const confirm = page.getByRole("dialog", { name: "Remove this CV version?" });
  await expect(confirm).toContainText("Only the link leaves the dashboard. The document stays in Google Docs.");
  await confirm.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(main.getByRole("button", { name: "Add Czech: Frontend Engineer", exact: true })).toBeVisible();
});

test("Czech CV reflows across the supported widths", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "run the width matrix once");
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await gotoPreview(page, { lang: "cs", theme: width === 768 ? "dark" : "light" });
    await openCv(page, width < 768, "Životopis", "Více");
    const main = page.locator("#main-content");
    await expect(main.getByRole("link", { name: "Otevřít v Google Docs: Frontend Engineer, Angličtina", exact: true })).toBeVisible();
    await expect(main.getByRole("button", { name: "Přidat českou: AI-native Software Engineer", exact: true })).toBeVisible();
    await check(page, `${width}px`);
    await main.getByRole("button", { name: "Přidat životopis", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Přidat verzi životopisu" });
    // Phones get 16 px fields, so iOS does not zoom in.
    if (width < 768) expect(await dialog.getByLabel("Odkaz na Google Docs").evaluate((el) => getComputedStyle(el).fontSize)).toBe("16px");
    await check(page, `${width}px dialog`);
    await page.screenshot({ path: `test-results/cv-cs-${width}.png`, fullPage: true });
  }
});
