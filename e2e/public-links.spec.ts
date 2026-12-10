import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { watchConsole } from "./helpers";
type AxePage = ConstructorParameters<typeof AxeBuilder>[0]["page"];

/**
 * The public link library (owner request, 10 December 2026). The test build has no service-role key, so the read
 * fails; the page must still be reachable without a session and say so, never redirect to the login page.
 */
test("the public link library is reachable logged out and reports a failed read", async ({ page }) => {
  const response = await page.goto("/odkazy");
  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL(/\/odkazy$/);
  await expect(page.getByRole("heading", { level: 1, name: "Odkazy pro vývojáře" })).toBeVisible();
  await expect(page.getByTestId("public-links").getByRole("alert")).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  // The page and its link preview carry their own title, not the dashboard's name.
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", "Odkazy pro vývojáře");
  await expect(page.locator('meta[name="application-name"]')).toHaveAttribute("content", "Odkazy pro vývojáře");
});

const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const COPY = {
  en: { category: "Category", pricing: "Pricing", paid: "Paid only", free: "Fully free", all: "All categories", search: "Search the links", clear: "Clear filters", expandAll: "Show all descriptions", collapseAll: "Hide descriptions", show: "Show description", hide: "Hide description", none: "No link matches" },
  cs: { category: "Kategorie", pricing: "Cena", paid: "Jen placené", free: "Plně zdarma", all: "Všechny kategorie", search: "Hledat v odkazech", clear: "Zrušit filtry", expandAll: "Rozbalit popisy", collapseAll: "Sbalit popisy", show: "Zobrazit popis", hide: "Skrýt popis", none: "Žádný odkaz neodpovídá" },
};

/** The list itself runs on `/dev-preview/odkazy`: the real page component over the fixture links, logos stubbed. */
async function openPreview(page: Page, lang: "en" | "cs", theme: "light" | "dark") {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(([l, t]) => { try { localStorage.setItem("lang", l); localStorage.setItem("theme", t); } catch { /* ignore */ } }, [lang, theme] as const);
  await page.route("https://www.google.com/s2/favicons**", (route) => route.fulfill({ contentType: "image/png", body: PIXEL }));
  await page.goto("/dev-preview/odkazy");
}
const axe = async (page: Page) => (await new AxeBuilder({ page: page as unknown as AxePage }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations.map((violation) => violation.id);

for (const lang of ["en", "cs"] as const) {
  test(`the public link library groups, filters and opens descriptions (${lang})`, async ({ page }) => {
    const t = COPY[lang];
    const errors = watchConsole(page);
    await openPreview(page, lang, lang === "cs" ? "dark" : "light");
    const library = page.getByTestId("public-links");
    const links = library.getByTestId("public-link");
    const total = await links.count();
    expect(total).toBeGreaterThan(5);
    expect(await library.getByTestId("public-category").count()).toBeGreaterThan(3);
    // Every link carries a logo and a pricing dot with a name.
    await expect(links.first().locator("img, span[aria-hidden]").first()).toBeVisible();
    await expect(library.getByRole("img", { name: t.paid }).first()).toBeVisible();
    await expect(library.getByRole("img", { name: t.free }).first()).toBeVisible();
    expect(await axe(page)).toEqual([]);

    // Words.
    await library.getByRole("searchbox", { name: t.search }).fill("FIGMA");
    await expect(links).toHaveCount(1);
    await expect(links.first()).toContainText("Figma");
    await library.getByRole("button", { name: t.clear }).click();
    await expect(links).toHaveCount(total);

    // Pricing.
    await library.getByRole("combobox", { name: t.pricing }).click();
    await page.getByRole("option", { name: t.paid }).click();
    await expect(links.filter({ hasText: "Midjourney" })).toHaveCount(1);
    expect(await links.count()).toBeLessThan(total);
    for (const dot of await links.getByRole("img").all()) await expect(dot).toHaveAccessibleName(t.paid);

    // Category on top of pricing leaves nothing; the page says so and offers a way back.
    await library.getByRole("combobox", { name: t.category }).click();
    await page.getByRole("option", { name: /^SEO/ }).click();
    await expect(links).toHaveCount(0);
    await expect(library.getByText(t.none)).toBeVisible();
    await library.getByRole("button", { name: t.clear }).click();
    await expect(links).toHaveCount(total);

    // Descriptions: one, then all.
    const vercel = links.filter({ hasText: "Vercel" });
    await expect(vercel.getByText("preview deployments")).toBeHidden();
    await vercel.getByRole("button", { name: `${t.show}: Vercel` }).click();
    await expect(vercel.getByText("preview deployments")).toBeVisible();
    await expect(vercel.getByRole("button", { name: `${t.hide}: Vercel` })).toHaveAttribute("aria-expanded", "true");
    await library.getByRole("button", { name: t.expandAll }).click();
    await expect(library.getByRole("button", { name: new RegExp(`^${t.hide}:`) })).toHaveCount(total);
    expect(await axe(page)).toEqual([]);
    await library.getByRole("button", { name: t.collapseAll }).click();
    await expect(library.getByRole("button", { name: new RegExp(`^${t.show}:`) })).toHaveCount(total);

    // The site opens in a new tab from the host line, with no referrer and no opener.
    const visit = vercel.getByRole("link").first();
    await expect(visit).toHaveAttribute("href", "https://vercel.com");
    await expect(visit).toHaveAttribute("target", "_blank");
    await expect(visit).toHaveAttribute("rel", /noopener/);
    expect(errors).toEqual([]);
  });
}

test("the public link library shows four columns on a wide screen", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "column count is a wide-screen rule");
  await page.setViewportSize({ width: 1392, height: 900 });
  await openPreview(page, "cs", "light");
  const columns = await page.getByTestId("public-category").first().evaluate((card) => getComputedStyle(card.parentElement!).columnCount);
  expect(columns).toBe("4");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

  // One category alone spreads its links over the four columns instead of sitting in the first one.
  await page.getByRole("combobox", { name: "Kategorie" }).click();
  await page.getByRole("option", { name: /^SEO/ }).click();
  await expect(page.getByTestId("public-category")).toHaveCount(1);
  const tracks = await page.getByTestId("public-category-links").evaluate((list) => getComputedStyle(list).gridTemplateColumns.split(" ").length);
  expect(tracks).toBe(4);
  const [first, second] = await page.getByTestId("public-link").evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect()));
  expect(first!.top).toBe(second!.top);
  expect(second!.left).toBeGreaterThan(first!.left);
});
