import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { gotoPreview, watchConsole } from "./helpers";
type AxePage = ConstructorParameters<typeof AxeBuilder>[0]["page"];

/**
 * Design studio (owner request, 13 December 2026) on /dev-preview: the demo carousel, formatting a slide, ticking
 * slides for a photo and a download, undo, and a new carousel split from pasted text. The preview reads and writes
 * nothing.
 */
const STORY = [
  "Ráno jsme vyrazili k jezeru ještě za tmy. Cesta vedla lesem a pod nohama křupal zmrzlý sníh. Nikdo nemluvil, protože jsme všichni chtěli slyšet první ptáky.",
  "U vody jsme rozdělali oheň a uvařili kávu v plechové konvici. Slunce vyšlo nad kopce a mlha nad hladinou se začala trhat.",
  "---",
  "Cestou zpátky jsme potkali starého rybáře, který nám ukázal, kde se v létě dá koupat.",
].join("\n\n");

/** A small JPEG drawn in the page, standing in for the owner's own photo. */
async function photoFile(page: import("@playwright/test").Page) {
  const bytes = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 600;
    canvas.height = 450;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#2f4a6b";
    context.fillRect(0, 0, 600, 450);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((value) => resolve(value!), "image/jpeg", 0.9));
    return [...new Uint8Array(await blob.arrayBuffer())];
  });
  return { name: "les.jpg", mimeType: "image/jpeg", buffer: Buffer.from(bytes) };
}

for (const lang of ["en", "cs"] as const) {
  const cs = lang === "cs";
  test(`Design studio formats, ticks, downloads and splits a new story (${lang})`, async ({ page }) => {
    const errors = watchConsole(page);
    await gotoPreview(page, { lang, theme: cs ? "dark" : "light" });
    await page.goto("/dev-preview?tab=design-studio");

    const panel = page.getByTestId("design-studio-panel");
    await expect(panel).toBeVisible();
    const list = panel.getByTestId("carousel-list");
    await list.getByRole("button", { name: cs ? "Otevřít Noční vlak" : "Open Noční vlak" }).click();

    const editor = panel.getByTestId("carousel-editor");
    await expect(editor).toBeVisible();
    const slides = editor.getByRole("list", { name: cs ? "Slidy" : "Slides" }).getByRole("listitem");
    await expect(slides).toHaveCount(3);
    await expect(editor.getByLabel(cs ? "Titulek" : "Title", { exact: true })).toHaveValue("Noční vlak");

    // The grid with the centre lines and rulers is on by default and can be hidden and shown again.
    const guides = editor.getByTestId("carousel-guides");
    await expect(guides).toBeVisible();
    await editor.getByRole("button", { name: cs ? "Skrýt mřížku" : "Hide grid" }).click();
    await expect(guides).toHaveCount(0);
    await editor.getByRole("button", { name: cs ? "Zobrazit mřížku" : "Show grid" }).click();
    await expect(guides).toBeVisible();

    // Formatting: select a word and make it bold with the toolbar.
    await slides.nth(1).getByRole("button").click();
    const body = editor.getByLabel(cs ? "Text slidu" : "Slide text");
    await body.fill("Vlak stál v lese a sníh padal na střechy vagonů.");
    await body.evaluate((element: HTMLTextAreaElement) => element.setSelectionRange(5, 9));
    await editor.getByRole("button", { name: cs ? "Tučně (Cmd/Ctrl + B)" : "Bold (Cmd/Ctrl + B)" }).click();
    await expect(body).toHaveValue("Vlak **stál** v lese a sníh padal na střechy vagonů.");
    await expect(editor.getByRole("img", { name: /Vlak stál v lese/ })).toBeVisible();
    await expect(editor.getByRole("status").filter({ hasText: cs ? "Uloženo" : "Saved" })).toBeVisible();

    // Undo takes the bold back off.
    await editor.getByRole("button", { name: cs ? "Zpět (Cmd/Ctrl + Z)" : "Undo (Cmd/Ctrl + Z)" }).click();
    await expect(body).toHaveValue("Vlak stál v lese a sníh padal na střechy vagonů.");

    // Tick slides 2 and 3, add a photo and put it on the ticked slides only.
    await slides.nth(1).getByRole("checkbox").click();
    await slides.nth(2).getByRole("checkbox").click();
    const bulk = editor.getByTestId("carousel-bulk-bar");
    await expect(bulk).toBeVisible();
    await editor.getByRole("tab", { name: cs ? "Fotky" : "Photos" }).click();
    await editor.getByRole("button", { name: cs ? "Přidat fotky" : "Add photos" }).click();
    const photos = page.getByTestId("carousel-photo-dialog");
    await photos.locator('input[type="file"]').setInputFiles(await photoFile(page));
    await expect(photos.getByRole("status")).toBeVisible();
    await photos.getByRole("button", { name: cs ? "Hotovo" : "Done" }).click();
    await editor.getByRole("button", { name: cs ? "Na vybrané (2)" : "On 2 selected" }).click();
    await expect(editor.getByText(cs ? "Na 2 slidech" : "On 2 slides")).toBeVisible();

    // Download the ticked slides as a ZIP numbered in posting order.
    await bulk.getByRole("button", { name: cs ? "Stáhnout 2" : "Download 2" }).click();
    const exporter = page.getByTestId("carousel-export-dialog");
    await expect(exporter.getByRole("button", { name: cs ? "Vybrané (2)" : "Selected (2)" })).toHaveAttribute("aria-pressed", "true");
    const download = page.waitForEvent("download");
    await exporter.getByRole("button", { name: cs ? "Stáhnout" : "Download", exact: true }).click();
    expect((await download).suggestedFilename()).toBe("nocni-vlak-2.zip");
    await expect(exporter).toBeHidden();

    // One slide comes as a plain picture.
    await editor.getByRole("button", { name: cs ? "Stáhnout tenhle slide" : "Download this slide" }).click();
    const single = page.waitForEvent("download");
    await exporter.getByRole("button", { name: cs ? "Stáhnout" : "Download", exact: true }).click();
    expect((await single).suggestedFilename()).toMatch(/^nocni-vlak-0\d\.png$/);
    // An open dialog switches pointer events off for the page, which hides touch targets from the scan.
    await expect(exporter).toBeHidden();

    const scan = await new AxeBuilder({ page: page as unknown as AxePage }).include('[data-testid="design-studio-panel"]').withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(scan.violations.map((violation) => violation.id)).toEqual([]);

    await editor.getByRole("button", { name: cs ? "Všechny karusely" : "All carousels" }).click();
    await panel.getByRole("button", { name: cs ? "Nový karusel" : "New carousel" }).first().click();
    const dialog = page.getByTestId("new-carousel-dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByLabel(cs ? "Titulek na úvodním slidu" : "Cover title").fill("Jezero");
    await dialog.getByLabel(cs ? "Příběh" : "Story").fill(STORY);
    await dialog.getByRole("button", { name: cs ? "Rozdělit do slidů" : "Split into slides" }).click();
    await expect(dialog).toBeHidden();
    const created = panel.getByTestId("carousel-editor");
    await expect(created).toBeVisible();
    // The line of dashes forces a slide break: the cover and two text slides.
    await expect(created.getByRole("list", { name: cs ? "Slidy" : "Slides" }).getByRole("listitem")).toHaveCount(3);
    await expect(panel.getByLabel(cs ? "Název karuselu" : "Carousel name")).toHaveValue("Jezero");
    expect(errors).toEqual([]);
  });
}
