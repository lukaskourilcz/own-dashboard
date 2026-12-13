import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { gotoPreview, watchConsole } from "./helpers";
type AxePage = ConstructorParameters<typeof AxeBuilder>[0]["page"];

/**
 * Design studio (owner request, 13 December 2026) on /dev-preview: the demo carousel, editing one slide, downloads,
 * and a new carousel split from pasted text. The preview reads and writes nothing.
 */
const STORY = [
  "Ráno jsme vyrazili k jezeru ještě za tmy. Cesta vedla lesem a pod nohama křupal zmrzlý sníh. Nikdo nemluvil, protože jsme všichni chtěli slyšet první ptáky.",
  "U vody jsme rozdělali oheň a uvařili kávu v plechové konvici. Slunce vyšlo nad kopce a mlha nad hladinou se začala trhat. Bylo to přesně to ticho, pro které jsme sem jeli.",
  "Cestou zpátky jsme potkali starého rybáře, který nám ukázal, kde se v létě dá koupat. Slíbili jsme si, že se vrátíme, až roztaje led.",
].join("\n\n");

for (const lang of ["en", "cs"] as const) {
  test(`Design studio edits the demo carousel and splits a new story (${lang})`, async ({ page }) => {
    const errors = watchConsole(page);
    await gotoPreview(page, { lang, theme: lang === "cs" ? "dark" : "light" });
    await page.goto("/dev-preview?tab=design-studio");

    const panel = page.getByTestId("design-studio-panel");
    await expect(panel).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Design studio" }).first()).toBeVisible();
    const list = panel.getByTestId("carousel-list");
    await expect(list.getByRole("button", { name: lang === "cs" ? "Otevřít Noční vlak" : "Open Noční vlak" })).toBeVisible();
    await list.getByRole("button", { name: lang === "cs" ? "Otevřít Noční vlak" : "Open Noční vlak" }).click();

    const editor = panel.getByTestId("carousel-editor");
    await expect(editor).toBeVisible();
    const tabs = editor.getByRole("tab");
    await expect(tabs).toHaveCount(3);
    await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
    await expect(editor.getByLabel(lang === "cs" ? "Titulek" : "Title", { exact: true })).toHaveValue("Noční vlak");

    await tabs.nth(1).click();
    await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
    const body = editor.getByLabel(lang === "cs" ? "Text slidu" : "Slide text");
    await body.fill("Vlak stál v lese a sníh padal na střechy vagonů.");
    await expect(editor.getByRole("img", { name: /Vlak stál v lese/ })).toBeVisible();
    await expect(editor.getByRole("status").filter({ hasText: lang === "cs" ? "Uloženo" : "Saved" })).toBeVisible();

    await editor.getByRole("button", { name: lang === "cs" ? "Přidat slide za tenhle" : "Add a slide after this one" }).click();
    await expect(tabs).toHaveCount(4);
    await expect(tabs.nth(2)).toHaveAttribute("aria-selected", "true");

    const download = page.waitForEvent("download");
    await editor.getByRole("button", { name: lang === "cs" ? "Stáhnout vše (ZIP)" : "Download all (ZIP)" }).click();
    expect((await download).suggestedFilename()).toBe("nocni-vlak.zip");

    const scan = await new AxeBuilder({ page: page as unknown as AxePage }).include('[data-testid="design-studio-panel"]').withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(scan.violations.map((violation) => violation.id)).toEqual([]);

    await editor.getByRole("button", { name: lang === "cs" ? "Všechny karusely" : "All carousels" }).click();
    await panel.getByRole("button", { name: lang === "cs" ? "Nový karusel" : "New carousel" }).first().click();
    const dialog = page.getByTestId("new-carousel-dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByLabel(lang === "cs" ? "Titulek na úvodním slidu" : "Cover title").fill("Jezero");
    await dialog.getByLabel(lang === "cs" ? "Příběh" : "Story").fill(STORY);
    await dialog.getByRole("button", { name: lang === "cs" ? "Rozdělit do slidů" : "Split into slides" }).click();
    await expect(dialog).toBeHidden();
    await expect(panel.getByTestId("carousel-editor")).toBeVisible();
    expect(await panel.getByRole("tab").count()).toBeGreaterThanOrEqual(2);
    await expect(panel.getByLabel(lang === "cs" ? "Název karuselu" : "Carousel name")).toHaveValue("Jezero");
    expect(errors).toEqual([]);
  });
}
