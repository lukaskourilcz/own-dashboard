import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { gotoPreview, watchConsole } from "./helpers";
type AxePage = ConstructorParameters<typeof AxeBuilder>[0]["page"];

/**
 * Design studio (owner request, 13 December 2026) on /dev-preview: the demo carousel, formatting a slide, ticking
 * slides for a photo and a download, undo, and a new carousel split from pasted text; then instant photos on the
 * cover and a logo on the slides. The preview reads and writes nothing, and every picture is drawn in the page.
 */
const STORY = [
  "Ráno jsme vyrazili k jezeru ještě za tmy. Cesta vedla lesem a pod nohama křupal zmrzlý sníh. Nikdo nemluvil, protože jsme všichni chtěli slyšet první ptáky.",
  "U vody jsme rozdělali oheň a uvařili kávu v plechové konvici. Slunce vyšlo nad kopce a mlha nad hladinou se začala trhat.",
  "---",
  "Cestou zpátky jsme potkali starého rybáře, který nám ukázal, kde se v létě dá koupat.",
].join("\n\n");

/** A revised story pasted into the carousel again: short enough for one slide. */
const NEW_STORY = "Na jaře jsme se k jezeru vrátili. Led byl pryč a na břehu kvetly blatouchy.";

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

/**
 * Covers drawn in the page, standing in for the owner's own: a book photographed on a plain white backdrop, which
 * the studio offers cut out, and a full-bleed audiobook cover, which goes up as it is. Plain shapes, no text.
 */
async function coverFile(page: import("@playwright/test").Page, kind: "book" | "audiobook") {
  const bytes = await page.evaluate(async (cover) => {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d")!;
    if (cover === "book") {
      canvas.width = 600;
      canvas.height = 900;
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, 600, 900);
      context.fillStyle = "#8a6a46";
      context.fillRect(130, 120, 340, 640);
      context.fillStyle = "#efe6cf";
      context.fillRect(180, 260, 240, 160);
    } else {
      canvas.width = 800;
      canvas.height = 800;
      context.fillStyle = "#3b2a6b";
      context.fillRect(0, 0, 800, 800);
      context.fillStyle = "#c84f8a";
      context.beginPath();
      context.arc(260, 300, 220, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = "#9bd23c";
      context.fillRect(420, 420, 380, 380);
    }
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((value) => resolve(value!), "image/jpeg", 0.92));
    return [...new Uint8Array(await blob.arrayBuffer())];
  }, kind);
  return { name: `${kind}.jpg`, mimeType: "image/jpeg", buffer: Buffer.from(bytes) };
}

/**
 * A made-up wordmark drawn in the page, standing in for the owner's logo: white bold "VZOR" on a plain #202020
 * ground, which the studio takes away before the logo is used.
 */
async function logoFile(page: import("@playwright/test").Page) {
  const bytes = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 520;
    canvas.height = 150;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#202020";
    context.fillRect(0, 0, 520, 150);
    context.fillStyle = "#ffffff";
    context.font = "bold 112px sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText("VZOR", 260, 78);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((value) => resolve(value!), "image/png"));
    return [...new Uint8Array(await blob.arrayBuffer())];
  });
  return { name: "vzor.png", mimeType: "image/png", buffer: Buffer.from(bytes) };
}

/** A part of the slide in slide pixels: the slide is 1080 px wide whatever size the preview shows it at. */
type SlideBox = { x: number; y: number; w: number; h: number };

/**
 * The share of `box` on the preview canvas whose pixels are light (R, G and B at least 220), near the frame's paper
 * (#f1ede4, each channel within 12) or near the logo's black (#111111, each channel within 10). The canvas is as
 * wide as it shows times the pixel density, not 1080, so the box is scaled by canvas.width / 1080 before it is read.
 */
function shareOf(canvas: import("@playwright/test").Locator, box: SlideBox, kind: "light" | "paper" | "black") {
  return canvas.evaluate((element: HTMLCanvasElement, [area, which]) => {
    const scale = element.width / 1080;
    const x = Math.round(area.x * scale);
    const y = Math.round(area.y * scale);
    const w = Math.max(1, Math.round(area.w * scale));
    const h = Math.max(1, Math.round(area.h * scale));
    const data = element.getContext("2d")!.getImageData(x, y, w, h).data;
    let hits = 0;
    for (let index = 0; index < data.length; index += 4) {
      const [r, g, b] = [data[index], data[index + 1], data[index + 2]];
      const near = (red: number, green: number, blue: number, by: number) => Math.abs(r - red) <= by && Math.abs(g - green) <= by && Math.abs(b - blue) <= by;
      const hit = which === "light" ? r >= 220 && g >= 220 && b >= 220 : which === "paper" ? near(0xf1, 0xed, 0xe4, 12) : near(0x11, 0x11, 0x11, 10);
      if (hit) hits += 1;
    }
    return hits / (w * h);
  }, [box, kind] as const);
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

    // The shortcuts sheet and the slide at full size open and close.
    await editor.getByRole("button", { name: cs ? "Klávesové zkratky" : "Keyboard shortcuts" }).click();
    const sheet = page.getByTestId("carousel-shortcuts-dialog");
    await expect(sheet).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await editor.getByRole("button", { name: cs ? "Zvětšit" : "Full size", exact: true }).click();
    const proof = page.getByTestId("carousel-proof-dialog");
    await expect(proof).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(proof).toBeHidden();

    // All slides as a grid: still one item per slide, and back to the strip.
    await editor.getByRole("button", { name: cs ? "Všechny slidy v mřížce" : "All slides as a grid" }).click();
    await expect(slides).toHaveCount(3);
    await editor.getByRole("button", { name: cs ? "Slidy v pásu" : "Slides in a strip" }).click();
    await expect(body).toBeVisible();

    // The outline holds every slide's text in one column.
    await editor.getByRole("button", { name: cs ? "Osnova" : "Outline", exact: true }).click();
    await expect(editor.getByTestId("carousel-outline").locator("textarea")).toHaveCount(2);
    await editor.getByRole("button", { name: cs ? "Jeden slide" : "One slide", exact: true }).click();
    await expect(body).toBeVisible();

    // A long paste into a slide flows on to new slides, with the caret after it; Undo in the status line takes it back.
    const pasted = Array.from({ length: 12 }, () => "Ráno jsme vyšli z chaty ještě za tmy a v údolí se držela hustá mlha. Cesta vedla podél potoka a po chvíli se stočila k lesu, kde jsme u staré lávky potkali hajného se psem.").join("\n\n");
    await body.evaluate((element: HTMLTextAreaElement, text) => {
      element.focus();
      element.setSelectionRange(element.value.length, element.value.length);
      const clipboard = new DataTransfer();
      clipboard.setData("text/plain", `\n${text}`);
      element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: clipboard, bubbles: true, cancelable: true }));
    }, pasted);
    const notice = editor.getByTestId("carousel-notice");
    await expect(notice).toContainText(cs ? "Vložený text přetekl na" : "The pasted text went on to");
    expect(await slides.count()).toBeGreaterThan(4);
    await expect(body).toBeFocused();
    await notice.getByRole("button", { name: cs ? "Zpět" : "Undo" }).click();
    await expect(slides).toHaveCount(3);

    // Backspace at the start of a slide's text joins it into the slide before; a split at the same place undoes it.
    await slides.nth(2).getByRole("button").click();
    await body.evaluate((element: HTMLTextAreaElement) => {
      element.focus();
      element.setSelectionRange(0, 0);
    });
    await page.keyboard.press("Backspace");
    await expect(slides).toHaveCount(2);
    await expect(body).toBeFocused();
    await page.keyboard.press(`${process.platform === "darwin" ? "Meta" : "Control"}+Enter`);
    await expect(slides).toHaveCount(3);
    await slides.nth(1).getByRole("button").click();

    // A ready-made look takes one click, and Undo brings the old look back.
    await editor.getByRole("tab", { name: cs ? "Vzhled" : "Look" }).click();
    const looks = editor.getByTestId("carousel-looks");
    await looks.locator('[data-look="paper"]').click();
    await expect(looks.locator('[data-look="paper"]')).toHaveAttribute("aria-pressed", "true");
    await editor.getByRole("button", { name: cs ? "Zpět (Cmd/Ctrl + Z)" : "Undo (Cmd/Ctrl + Z)" }).click();
    await expect(looks.locator('[data-look="paper"]')).toHaveAttribute("aria-pressed", "false");
    await editor.getByRole("tab", { name: "Text", exact: true }).click();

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

    // The failing elements are named, so a failure says which control to fix. The bar of the ticked slides floats
    // over the page, where its buttons would count as covering whatever lies under them, so it is scanned on its own
    // and the page is scanned once the ticks are cleared.
    const scan = async (include: string) => {
      // From the top of the page and of the dashboard's scrolling content, so no control sits under the sticky editor
      // header, which axe counts as a covered target.
      await page.evaluate(() => {
        window.scrollTo(0, 0);
        for (const scroller of document.querySelectorAll(".mac-content-scroll")) scroller.scrollTop = 0;
      });
      const result = await new AxeBuilder({ page: page as unknown as AxePage }).include(include).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      return result.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(" | ")}`);
    };
    expect(await scan('[data-testid="carousel-bulk-bar"]')).toEqual([]);
    await bulk.getByRole("button", { name: cs ? "Zrušit výběr" : "Clear selection" }).click();
    await expect(bulk).toHaveCount(0);
    expect(await scan('[data-testid="design-studio-panel"]')).toEqual([]);

    await editor.getByRole("button", { name: cs ? "Všechny karusely" : "All carousels" }).click();
    await panel.getByRole("button", { name: cs ? "Nový karusel" : "New carousel" }).first().click();
    const dialog = page.getByTestId("new-carousel-dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByLabel(cs ? "Titulek na úvodním slidu" : "Cover title").fill("Jezero");
    await dialog.getByLabel(cs ? "Příběh" : "Story").fill(STORY);
    // The split shows before the carousel exists: two text slides at the default size.
    await expect(dialog.getByTestId("new-carousel-split-status")).toContainText(/^2 .*36 px/);
    // A chosen number spreads the story over that many slides; Automatic goes back to the studio's own count.
    await dialog.getByRole("button", { name: cs ? "O slide víc" : "One slide more" }).click();
    await expect(dialog.getByRole("textbox", { name: cs ? "Počet slidů" : "Number of slides" })).toHaveValue("3");
    await expect(dialog.getByTestId("new-carousel-split-status")).toContainText(/^3 /);
    await dialog.getByRole("button", { name: cs ? "Automaticky" : "Automatic" }).click();
    await expect(dialog.getByTestId("new-carousel-split-status")).toContainText(/^2 .*36 px/);
    await dialog.getByRole("button", { name: cs ? "Rozdělit do slidů" : "Split into slides" }).click();
    await expect(dialog).toBeHidden();
    const created = panel.getByTestId("carousel-editor");
    await expect(created).toBeVisible();
    // The line of dashes forces a slide break: the cover and two text slides.
    await expect(created.getByRole("list", { name: cs ? "Slidy" : "Slides" }).getByRole("listitem")).toHaveCount(3);
    await expect(panel.getByLabel(cs ? "Název karuselu" : "Carousel name")).toHaveValue("Jezero");
    // The cover's band and subtitle box share one opacity, which follows the carousel until the cover gets its own.
    await expect(created.getByTestId("cover-band-opacity").getByRole("slider")).toHaveValue("90");
    // The number of slides can be changed above the strip: one more text slide, and Undo is offered.
    await created.getByRole("button", { name: cs ? "Změnit počet" : "Change the number" }).click();
    const resplit = page.getByTestId("carousel-resplit-dialog");
    await expect(resplit.getByRole("textbox", { name: cs ? "Počet slidů" : "Number of slides" })).toHaveValue("2");
    await resplit.getByRole("button", { name: cs ? "O slide víc" : "One slide more" }).click();
    await resplit.getByRole("button", { name: cs ? "Rozdělit znovu" : "Split again" }).click();
    await expect(resplit).toBeHidden();
    await expect(created.getByRole("list", { name: cs ? "Slidy" : "Slides" }).getByRole("listitem")).toHaveCount(4);
    await expect(created.getByTestId("carousel-notice").getByRole("button", { name: cs ? "Zpět" : "Undo" })).toBeVisible();
    // A whole new text replaces the slides' text. Its first line repeats the cover title and is not put on a slide again.
    await created.getByRole("button", { name: cs ? "Nahrát text znovu" : "Load the text again" }).first().click();
    const replace = page.getByTestId("carousel-replace-dialog");
    await expect(replace).toBeVisible();
    await expect(replace.getByLabel(cs ? "Titulek na úvodním slidu" : "Cover title")).toHaveValue("Jezero");
    await replace.getByLabel(cs ? "Příběh" : "Story").fill(`Jezero\n\n${NEW_STORY}`);
    await expect(replace.getByTestId("new-carousel-split-status")).toContainText(/^1 .*36 px/);
    await replace.getByRole("button", { name: cs ? "Nahradit text" : "Replace the text" }).click();
    await expect(replace).toBeHidden();
    const strip = created.getByRole("list", { name: cs ? "Slidy" : "Slides" }).getByRole("listitem");
    await expect(strip).toHaveCount(2);
    // The status line is the one the first carousel used: the panel shows one editor at a time.
    await expect(notice).toContainText(cs ? "Text je nahrazený: 1 slide." : "Text replaced: 1 slide.");
    // Undo brings the slides from before the replacement back.
    await notice.getByRole("button", { name: cs ? "Zpět" : "Undo" }).click();
    await expect(strip).toHaveCount(4);

    // The closing slide: added last from above the strip, with the default line under the logos, an empty line
    // under the covers and boxes where the covers go.
    const closingName = cs ? /Dostupná na všech platformách/ : /Available on all platforms/;
    const closingLast = async () => expect(strip.last().getByRole("button", { name: closingName })).toBeVisible();
    await created.getByRole("button", { name: cs ? "Přidat závěrečný slide" : "Add closing slide" }).click();
    await expect(strip).toHaveCount(5);
    await closingLast();
    await expect(created.getByLabel(cs ? "Text pod obálkami" : "Line under the covers", { exact: true })).toHaveValue("");
    await expect(created.getByLabel(cs ? "Text pod logy" : "Line under the logos", { exact: true })).toHaveValue(cs ? "Dostupná na všech platformách" : "Available on all platforms");
    await expect(created.getByTestId("closing-slots")).toBeVisible();

    // The book stands on a white backdrop: the check shows it cut out before it is uploaded.
    const coverRow = (name: string) => created.getByRole("group", { name, exact: true });
    const upload = async (row: string, kind: "book" | "audiobook") => {
      const chooser = page.waitForEvent("filechooser");
      await coverRow(row).getByRole("button", { name: cs ? "Nahrát" : "Upload", exact: true }).click();
      await (await chooser).setFiles(await coverFile(page, kind));
    };
    const bookRow = cs ? "Obálka knihy" : "Book cover";
    const audiobookRow = cs ? "Obálka audioknihy" : "Audiobook cover";
    await upload(bookRow, "book");
    const backdrop = page.getByTestId("closing-backdrop-check");
    await expect(backdrop).toBeVisible();
    await expect(backdrop.getByRole("switch", { name: cs ? "Odstranit pozadí" : "Remove the background" })).toBeChecked();
    await backdrop.getByRole("button", { name: cs ? "Použít obrázek" : "Use this picture" }).click();
    await expect(backdrop).toBeHidden();
    await expect(coverRow(bookRow)).toContainText(/\d+ × \d+ px/);
    // The full-bleed audiobook cover has no plain backdrop and goes up as it is.
    await upload(audiobookRow, "audiobook");
    await expect(coverRow(audiobookRow)).toContainText("800 × 800 px");
    await expect(created.getByTestId("closing-slots")).toHaveCount(0);

    // A credit line under the covers, a larger line under the logos and the book moved to the right margin, over
    // the audiobook: each changes the picture.
    await created.getByLabel(cs ? "Text pod obálkami" : "Line under the covers", { exact: true }).fill("napsala: Eva Vzorová | čte: Adam Vzor");
    const preview = created.getByRole("img", { name: /Eva Vzorová/ });
    await expect(preview).toBeVisible();
    const drawn = () => preview.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
    const before = await drawn();
    const size = created.getByRole("slider", { name: cs ? "Velikost písma: Text pod logy" : "Font size: Line under the logos" });
    await expect(size).toHaveAttribute("aria-valuetext", "100 %");
    await size.focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(size).toHaveAttribute("aria-valuetext", "110 %");
    await expect.poll(drawn).not.toBe(before);
    const sized = await drawn();
    const shift = coverRow(bookRow).getByRole("slider", { name: cs ? "Posun doleva nebo doprava: Obálka knihy" : "Shift left or right: Book cover" });
    await expect(shift).toHaveAttribute("aria-valuetext", "0 px");
    await shift.focus();
    await page.keyboard.press("End");
    await expect(shift).toHaveAttribute("aria-valuetext", cs ? /^\d+ px doprava$/ : /^\d+ px right$/);
    await expect.poll(drawn).not.toBe(sized);
    // Undo takes the whole move back, and the size stays.
    await created.getByRole("button", { name: cs ? "Zpět (Cmd/Ctrl + Z)" : "Undo (Cmd/Ctrl + Z)" }).click();
    await expect(shift).toHaveAttribute("aria-valuetext", "0 px");
    await expect(size).toHaveAttribute("aria-valuetext", "110 %");
    await shift.focus();
    await page.keyboard.press("End");
    await expect(shift).toHaveAttribute("aria-valuetext", cs ? /^\d+ px doprava$/ : /^\d+ px right$/);

    // It cannot be moved, and no slide moves past it.
    await expect(created.getByRole("button", { name: cs ? "Posunout doleva" : "Move left" })).toBeDisabled();
    await page.keyboard.press("Alt+Shift+ArrowUp");
    await closingLast();
    await strip.nth(3).getByRole("button").first().click();
    await expect(created.getByRole("button", { name: cs ? "Posunout doprava" : "Move right" })).toBeDisabled();
    await page.keyboard.press("Alt+Shift+ArrowDown");
    await closingLast();

    // Split the text again: one text slide more, and the closing slide is still last.
    await created.getByRole("button", { name: cs ? "Změnit počet" : "Change the number" }).click();
    await expect(resplit.getByRole("textbox", { name: cs ? "Počet slidů" : "Number of slides" })).toHaveValue("3");
    await resplit.getByRole("button", { name: cs ? "O slide víc" : "One slide more" }).click();
    await resplit.getByRole("button", { name: cs ? "Rozdělit znovu" : "Split again" }).click();
    await expect(resplit).toBeHidden();
    await expect(strip).toHaveCount(6);
    await closingLast();

    // Another background style, and other colours in it.
    await strip.last().getByRole("button").first().click();
    await created.getByRole("tab", { name: "Text", exact: true }).click();
    const styles = created.getByRole("group", { name: cs ? "Z barev obálek" : "From the covers", exact: true });
    const mist = styles.getByRole("button", { name: cs ? "Mlha" : "Mist", exact: true });
    await mist.click();
    await expect(mist).toHaveAttribute("aria-pressed", "true");
    await created.getByRole("button", { name: cs ? "Jiné barvy" : "Other colours" }).click();
    expect(await scan('[data-testid="design-studio-panel"]')).toEqual([]);

    // The download check passes and the slide comes as a picture.
    await created.getByRole("button", { name: cs ? "Stáhnout tenhle slide" : "Download this slide" }).click();
    await expect(exporter).toBeVisible();
    await expect(exporter.getByText(cs ? "Všechny slidy jsou připravené." : "Every slide is ready.")).toBeVisible();
    const closingFile = page.waitForEvent("download");
    await exporter.getByRole("button", { name: cs ? "Stáhnout" : "Download", exact: true }).click();
    expect((await closingFile).suggestedFilename()).toBe("jezero-06.png");
    await expect(exporter).toBeHidden();
    expect(errors).toEqual([]);
  });

  test(`Design studio puts instant photos and a logo on the slides (${lang})`, async ({ page }) => {
    const errors = watchConsole(page);
    await gotoPreview(page, { lang, theme: cs ? "dark" : "light" });
    await page.goto("/dev-preview?tab=design-studio&studioFixture=instants");

    const panel = page.getByTestId("design-studio-panel");
    await panel.getByTestId("carousel-list").getByRole("button", { name: cs ? "Otevřít Noční vlak" : "Open Noční vlak" }).click();
    const editor = panel.getByTestId("carousel-editor");
    await expect(editor).toBeVisible();
    const slides = editor.getByRole("list", { name: cs ? "Slidy" : "Slides" }).getByRole("listitem");
    // The preview of the open slide is the one canvas in the editor that has a name.
    const preview = editor.locator('canvas[role="img"]');
    const undo = editor.getByRole("button", { name: cs ? "Zpět (Cmd/Ctrl + Z)" : "Undo (Cmd/Ctrl + Z)" });

    // The fixture's cover holds two instant photos with their notes.
    const instants = editor.getByTestId("instant-fields");
    const rows = instants.getByRole("list", { name: cs ? "Instantní fotky" : "Instant photos" }).getByRole("listitem");
    const note = (index: number) => instants.getByLabel(cs ? `Popisek fotky ${index}` : `Note on photo ${index}`, { exact: true });
    await expect(rows).toHaveCount(2);
    await expect(note(1)).toHaveValue("Nástupiště 3");
    await expect(note(2)).toHaveValue("Cesta domů");
    // The frames are drawn on the canvas: their paper shows above the title. The grid is an SVG over the canvas.
    const frames: SlideBox = { x: 72, y: 125, w: 936, h: 665 };
    await expect.poll(() => shareOf(preview, frames, "paper")).toBeGreaterThan(0.01);

    // Down to one photo, then a second one from a picture drawn in the page, uploaded through the picker.
    await instants.getByRole("button", { name: cs ? "Odebrat fotku 2 z úvodu" : "Remove photo 2 from the cover" }).click();
    await expect(rows).toHaveCount(1);
    const addPhoto = instants.getByRole("button", { name: cs ? "Přidat fotku" : "Add photo", exact: true });
    await addPhoto.click();
    await instants.getByRole("button", { name: cs ? "Nahrát nebo najít nové fotky" : "Upload or find new photos" }).click();
    const photoDialog = page.getByTestId("carousel-photo-dialog");
    await photoDialog.locator('input[type="file"]').setInputFiles(await photoFile(page));
    await expect(photoDialog.getByRole("status")).toBeVisible();
    await photoDialog.getByRole("button", { name: cs ? "Hotovo" : "Done", exact: true }).click();
    await expect(photoDialog).toBeHidden();
    await instants.getByRole("button", { name: cs ? "Zavřít" : "Close", exact: true }).click();
    await expect(rows).toHaveCount(2);
    await note(2).fill("Les u trati");
    await expect(note(2)).toHaveValue("Les u trati");

    // The writing switches to the black marker, and the film look goes on and off.
    const marker = instants.getByRole("button", { name: cs ? "Černá fixa" : "Black marker", exact: true });
    await marker.click();
    await expect(marker).toHaveAttribute("aria-pressed", "true");
    const film = instants.getByRole("switch", { name: cs ? "Filmový vzhled" : "Film look" });
    await film.click();
    await expect(film).toBeChecked();
    await film.click();
    await expect(film).not.toBeChecked();

    // A third photo from the carousel's own photos, with a note. Undo takes the note back, then the photo.
    await addPhoto.click();
    await instants.getByRole("button", { name: cs ? "Vybrat: fotka 3" : "Choose photo 3", exact: true }).click();
    await instants.getByRole("button", { name: cs ? "Přidat (1)" : "Add (1)", exact: true }).click();
    await expect(rows).toHaveCount(3);
    await expect(note(3)).toBeFocused();
    await note(3).fill("Nádraží");
    await undo.click();
    await expect(note(3)).toHaveValue("");
    await undo.click();
    await expect(rows).toHaveCount(2);

    // The logo: the fixture's is removed, and a wordmark drawn in the page is added with its dark ground taken away.
    await editor.getByRole("tab", { name: cs ? "Karusel" : "Carousel" }).click();
    const logo = editor.getByTestId("logo-fields");
    await expect(logo.getByRole("img", { name: cs ? "Tvoje logo na tmavém a světlém pozadí" : "Your logo on a dark and a light background" })).toBeVisible();
    await logo.getByRole("button", { name: cs ? "Odebrat logo" : "Remove logo" }).click();
    await expect(logo.getByRole("button", { name: cs ? "Přidat logo" : "Add logo" })).toBeVisible();
    await logo.getByTestId("logo-file").setInputFiles(await logoFile(page));
    const check = page.getByTestId("logo-check");
    await expect(check).toBeVisible();
    await check.getByRole("button", { name: cs ? "Použít logo" : "Use logo", exact: true }).click();
    await expect(check).toBeHidden();
    await expect(logo.getByRole("button", { name: cs ? "Odebrat logo" : "Remove logo" })).toBeVisible();

    // White, chosen outright. Auto says what it would pick on this dark cover.
    await logo.getByRole("button", { name: cs ? "Bílé" : "White", exact: true }).click();
    await expect(logo.getByRole("button", { name: cs ? "Automaticky (bílé)" : "Auto (white)", exact: true })).toBeVisible();
    // The cover's logo stands top centre. Its letters are light, and the ground between them stays the slide's own:
    // a box would make the whole mark light.
    const top: SlideBox = { x: 300, y: 40, w: 480, h: 60 };
    // The middle of the mark itself, about 210 × 58 px from y 40: letters fill under half of it.
    const mark: SlideBox = { x: 440, y: 48, w: 200, h: 40 };
    await expect.poll(() => shareOf(preview, top, "light")).toBeGreaterThan(0.01);
    const white = await shareOf(preview, top, "light");
    expect(await shareOf(preview, mark, "light")).toBeLessThan(0.6);
    // Black takes the light away and draws the letters dark, still without a box round them. Undo brings white
    // back in one step.
    await logo.getByRole("button", { name: cs ? "Černé" : "Black", exact: true }).click();
    await expect.poll(() => shareOf(preview, top, "light")).toBeLessThan(white / 5);
    const dark = await shareOf(preview, mark, "black");
    expect(dark).toBeGreaterThan(0.01);
    expect(dark).toBeLessThan(0.6);
    await undo.click();
    await expect.poll(() => shareOf(preview, top, "light")).toBeGreaterThan(white * 0.8);
    // With Show off on the cover, nothing light is left there.
    await logo.getByTestId("logo-cover").getByRole("switch", { name: cs ? "Zobrazit" : "Show" }).click();
    await expect.poll(() => shareOf(preview, top, "light")).toBeLessThan(0.001);
    await undo.click();
    await expect.poll(() => shareOf(preview, top, "light")).toBeGreaterThan(white * 0.8);

    // A text slide shows the logo once its Look tab says so, bottom centre, and can give it its own colour.
    await slides.nth(1).getByRole("button").first().click();
    await editor.getByRole("tab", { name: cs ? "Vzhled" : "Look" }).click();
    const own = editor.getByTestId("slide-logo-fields");
    await own.getByRole("switch", { name: cs ? "Logo na tomto slidu" : "Logo on this slide" }).click();
    const height = 1350;
    const bottom: SlideBox = { x: 400, y: height - 80, w: 280, h: 40 };
    await expect.poll(() => shareOf(preview, bottom, "light")).toBeGreaterThan(0.01);
    const textWhite = await shareOf(preview, bottom, "light");
    await own.getByRole("button", { name: cs ? "Černé" : "Black", exact: true }).click();
    await expect.poll(() => shareOf(preview, bottom, "light")).toBeLessThan(textWhite / 5);

    // The cover still downloads as a 1080 × 1350 picture.
    await slides.nth(0).getByRole("button").first().click();
    await editor.getByRole("button", { name: cs ? "Stáhnout tenhle slide" : "Download this slide" }).click();
    const exporter = page.getByTestId("carousel-export-dialog");
    await expect(exporter.getByText(cs ? "Všechny slidy jsou připravené." : "Every slide is ready.")).toBeVisible();
    const download = page.waitForEvent("download");
    await exporter.getByRole("button", { name: cs ? "Stáhnout" : "Download", exact: true }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^nocni-vlak-0\d\.png$/);
    const png = readFileSync((await file.path())!);
    // A PNG's header gives the width and the height as 32-bit numbers from byte 16.
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, height]);
    await expect(exporter).toBeHidden();

    // On a phone the page does not scroll sideways and every button of both sections is a 44 px target. A role
    // of button leaves out the switches, which are 20 px high with a label to press beside them.
    await page.setViewportSize({ width: 360, height: 740 });
    await editor.getByRole("tab", { name: "Text", exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    const targets = async (section: import("@playwright/test").Locator) => {
      for (const button of await section.getByRole("button").all()) {
        const box = await button.boundingBox();
        expect(box?.height ?? 0, (await button.getAttribute("aria-label")) ?? (await button.textContent()) ?? "").toBeGreaterThanOrEqual(44);
      }
    };
    await targets(instants);
    const scan = async (include: string) => {
      // From the top, as in the test above, so no control sits under the sticky editor header.
      await page.evaluate(() => {
        window.scrollTo(0, 0);
        for (const scroller of document.querySelectorAll(".mac-content-scroll")) scroller.scrollTop = 0;
      });
      const result = await new AxeBuilder({ page: page as unknown as AxePage }).include(include).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      return result.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(" | ")}`);
    };
    expect(await scan('[data-testid="instant-fields"]')).toEqual([]);
    await editor.getByRole("tab", { name: cs ? "Karusel" : "Carousel" }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await targets(logo);
    expect(await scan('[data-testid="logo-fields"]')).toEqual([]);
    expect(errors).toEqual([]);
  });
}
