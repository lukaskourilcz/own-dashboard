import { readFile } from "node:fs/promises";
import { test, expect, type Download, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { rgbaPng } from "../tests/helpers/png";
import { gotoPreview, watchConsole } from "./helpers";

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

/** The downloaded PDF read back with pdf.js: its page count and its text with every space removed. */
async function readPdf(download: Download) {
  const bytes = new Uint8Array(await readFile((await download.path())!));
  expect(Buffer.from(bytes.subarray(0, 5)).toString("latin1")).toBe("%PDF-");
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false });
  const doc = await task.promise;
  let text = "";
  for (let number = 1; number <= doc.numPages; number += 1) {
    const content = await (await doc.getPage(number)).getTextContent();
    text += content.items.map((item) => ("str" in item ? item.str : "")).join("").replace(/\s+/g, "");
  }
  const pages = doc.numPages;
  await task.destroy();
  return { pages, text };
}

async function download(page: Page, button: Locator) {
  const [file] = await Promise.all([page.waitForEvent("download"), button.click()]);
  return file;
}

async function chooseFile(page: Page, button: Locator, file: { name: string; mimeType: string; buffer: Buffer }) {
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), button.click()]);
  await chooser.setFiles(file);
}

// Synthetic preview data only: the made-up Alex Example CV for Frontend Engineer in English and Czech, and an
// AI-native Software Engineer version that has only its (made-up) Google Docs reference.
const DOC = "https://docs.google.com/document/d/";

test("CV cards open the editor, make PDFs in the browser, and add and remove versions", async ({ page }, info) => {
  const mobile = info.project.name === "mobile";
  const errors = watchConsole(page);
  const google: string[] = [];
  page.on("request", (request) => { if (/google(apis)?\.com/.test(new URL(request.url()).hostname) && !request.url().includes("/s2/favicons")) google.push(request.url()); });
  await gotoPreview(page);
  await openCv(page, mobile);
  const main = page.locator("#main-content");
  await expect(page.locator("header").getByRole("heading", { level: 1, name: "CV" })).toBeVisible();
  const roles = main.getByTestId("cv-role");
  await expect(roles).toHaveCount(2);
  await expect(roles.nth(0).getByRole("heading", { level: 2 })).toHaveText("Frontend Engineer");
  await expect(roles.nth(1).getByRole("heading", { level: 2 })).toHaveText("AI-native Software Engineer");
  await expect(main.getByRole("button", { name: "Open CV: Frontend Engineer, English", exact: true })).toBeVisible();
  // A version with only its Google Docs original says so and offers Edit.
  const ai = roles.nth(1).getByTestId("cv-en");
  await expect(ai).toContainText("No content yet");
  await expect(ai.getByRole("button", { name: "Edit: AI-native Software Engineer, English", exact: true })).toBeVisible();
  const original = ai.getByRole("link", { name: "Original in Google Docs: AI-native Software Engineer, English", exact: true });
  await expect(original).toHaveAttribute("href", `${DOC}preview-ai-native-en-0000000/edit`);
  await expect(original).toHaveAttribute("target", "_blank");
  await expect(roles.nth(1).getByTestId("cv-cs")).toContainText("No Czech version");
  await expect(main.getByText("PDFs are made in this browser from the saved CV. Nothing is sent to Google.")).toBeVisible();
  await check(page);
  await page.screenshot({ path: `test-results/cv-${info.project.name}.png`, fullPage: true });

  // The card's Download PDF makes the saved Czech CV on one A4 page, named by role and language.
  const czech = await download(page, main.getByRole("button", { name: "Download PDF: Frontend Engineer, Czech", exact: true }));
  expect(czech.suggestedFilename()).toBe("CV - Frontend Engineer - CZ.pdf");
  const czechPdf = await readPdf(czech);
  expect(czechPdf.pages).toBe(1);
  expect(czechPdf.text).toContain("AlexExample");
  expect(czechPdf.text).toContain("ZKUŠENOSTI");
  expect(czechPdf.text).toContain("žluťoučkýkůň");

  // A version without content starts from a copy of another one in the editor.
  await ai.getByRole("button", { name: "Edit: AI-native Software Engineer, English", exact: true }).click();
  const start = page.getByRole("dialog", { name: "CV: AI-native Software Engineer, English" });
  await expect(start.getByRole("group", { name: "Start this CV" })).toBeVisible();
  await expect(start.getByRole("radio", { name: /Empty template/ })).toBeFocused();
  await start.getByRole("radio", { name: "Copy of Frontend Engineer, EN" }).check();
  await start.getByRole("button", { name: "Start", exact: true }).click();
  await expect(start.getByLabel("Name", { exact: true })).toHaveValue("Alex Example");
  await expect(start.getByTestId("cv-save-state")).toHaveText("Unsaved changes");
  await start.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("CV saved.")).toBeVisible();
  await start.getByRole("button", { name: "Close", exact: true }).click();
  await expect(start).toBeHidden();
  await expect(main.getByRole("button", { name: "Download PDF: AI-native Software Engineer, English", exact: true })).toBeEnabled();

  // A new version from the empty template opens straight in the editor.
  await main.getByRole("button", { name: "Add Czech: AI-native Software Engineer", exact: true }).click();
  const add = page.getByRole("dialog", { name: "Add a CV version" });
  await expect(add.getByLabel("Role", { exact: true })).toHaveValue("AI-native Software Engineer");
  await expect(add.getByRole("radio", { name: /Copy of AI-native Software Engineer, EN/ })).toBeChecked();
  await add.getByRole("radio", { name: /Empty template/ }).check();
  await add.getByLabel("Google Docs link (optional)").fill("https://example.com/cv");
  await add.getByRole("button", { name: "Create and open", exact: true }).click();
  await expect(add.getByText("Paste a Google Docs document link (docs.google.com/document/d/...).")).toBeVisible();
  await add.getByLabel("Google Docs link (optional)").fill("");
  await add.getByRole("button", { name: "Create and open", exact: true }).click();
  const fresh = page.getByRole("dialog", { name: "CV: AI-native Software Engineer, Czech" });
  await expect(fresh.getByLabel("Name", { exact: true })).toHaveValue("");
  await expect(fresh.getByRole("group", { name: "ZKUŠENOSTI" })).toBeVisible();
  await fresh.getByRole("button", { name: "Close", exact: true }).click();
  await expect(fresh).toBeHidden();

  // A second Czech version of the same role is refused.
  await main.getByRole("button", { name: "Add a CV", exact: true }).click();
  const second = page.getByRole("dialog", { name: "Add a CV version" });
  await second.getByLabel("Role", { exact: true }).fill("frontend engineer");
  await second.getByLabel("Language", { exact: true }).click();
  await page.getByRole("option", { name: "Czech", exact: true }).click();
  await second.getByRole("button", { name: "Create and open", exact: true }).click();
  await expect(second.getByText("This role already has a Czech version.")).toBeVisible();
  await second.getByRole("button", { name: "Cancel", exact: true }).click();

  // Remove asks first.
  await main.getByRole("button", { name: "Remove: Frontend Engineer, Czech", exact: true }).click();
  const confirm = page.getByRole("dialog", { name: "Remove this CV version?" });
  await expect(confirm).toContainText("The CV and everything in it leave the dashboard. An original in Google Docs stays there.");
  await confirm.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(main.getByRole("button", { name: "Add Czech: Frontend Engineer", exact: true })).toBeVisible();
  expect(google).toEqual([]);
  expect(errors).toEqual([]);
});

test("the CV editor previews, edits, saves, downloads and saves as a new version", async ({ page }, info) => {
  const mobile = info.project.name === "mobile";
  const errors = watchConsole(page);
  await gotoPreview(page);
  await openCv(page, mobile);
  const main = page.locator("#main-content");
  await main.getByRole("button", { name: "Open CV: Frontend Engineer, English", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "CV: Frontend Engineer, English" });
  const name = editor.getByLabel("Name", { exact: true });
  await expect(name).toBeFocused();
  await expect(editor.getByTestId("cv-preview-status")).toHaveText("Preview ready");
  await expect(editor.getByTestId("cv-fit")).toContainText("Fits on one page.");
  await expect(editor.getByTestId("cv-save-state")).toHaveText("All changes saved");
  // The frame itself has nothing to scroll: the hidden file inputs stay inside the scrolling form, so a scroll into view
  // can never push the header and Save out of sight.
  expect(await editor.evaluate((element) => element.scrollHeight - element.clientHeight)).toBeLessThanOrEqual(1);
  // Phones get 16 px fields, so iOS does not zoom in.
  if (mobile) expect(await name.evaluate((element) => getComputedStyle(element).fontSize)).toBe("16px");
  const showPreview = async () => { if (mobile) await editor.getByRole("tab", { name: "Preview", exact: true }).click(); };
  const showEdit = async () => { if (mobile) await editor.getByRole("tab", { name: "Edit", exact: true }).click(); };
  await showPreview();
  await expect(editor.getByTestId("cv-preview-page")).toHaveCount(1);
  await expect(editor.getByTestId("cv-preview-page")).toHaveAttribute("aria-label", /1/);
  await check(page, "editor");
  await page.screenshot({ path: `test-results/cv-editor-${info.project.name}.png` });
  await showEdit();

  await name.fill("Alex Q. Example");
  await expect(editor.getByTestId("cv-save-state")).toHaveText("Unsaved changes");

  // The owner's own icons: a blue disc on a transparent PNG drawn here replaces the LinkedIn icon, a file of the wrong
  // type is refused under its button, and without a GitHub icon the row says the PDF leaves its place empty.
  const linkedinIcon = editor.getByRole("img", { name: "The LinkedIn icon in the CV", exact: true });
  const sampleIcon = await linkedinIcon.getAttribute("src");
  const disc = rgbaPng(64, 64, (x, y) => (Math.hypot(x - 31.5, y - 31.5) <= 28 ? [10, 102, 194, 255] : [0, 0, 0, 0]));
  await chooseFile(page, editor.getByRole("button", { name: "Change LinkedIn icon", exact: true }), { name: "icon.png", mimeType: "image/png", buffer: disc });
  await expect(linkedinIcon).toHaveAttribute("src", /^data:image\/png;base64,/);
  await expect(linkedinIcon).not.toHaveAttribute("src", sampleIcon!);
  await editor.getByRole("button", { name: "Remove GitHub icon", exact: true }).click();
  const uploadGitHub = editor.getByRole("button", { name: "Upload GitHub icon", exact: true });
  await expect(uploadGitHub).toBeFocused();
  await expect(editor.getByText(/^No icon yet\. The PDF leaves the icon space empty\./)).toBeVisible();
  await chooseFile(page, uploadGitHub, { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("not a picture") });
  await expect(editor.getByRole("alert").filter({ hasText: "Choose a PNG, JPEG or WebP picture." })).toBeVisible();

  // Bullets from the keyboard: Enter adds the next one, Backspace in an empty one removes it.
  await editor.getByRole("button", { name: "Show fields: Example Studio: Senior Fullstack Engineer · 4/2024 - 10/2026", exact: true }).click();
  const bullets = editor.getByTestId("cv-bullet").locator("textarea");
  const before = await bullets.count();
  await bullets.first().focus();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await expect(bullets).toHaveCount(before + 1);
  await expect(bullets.nth(1)).toBeFocused();
  await expect(editor.getByTestId("cv-announcement")).toHaveText("Added: Bullet 2.");
  await page.keyboard.press("Backspace");
  await expect(bullets).toHaveCount(before);
  await expect(bullets.first()).toBeFocused();

  // Longer bullets push SKILLS onto page 2, and the status says how much to cut.
  for (let index = 0; index < 4; index += 1) await bullets.nth(index).fill("Extra words for a much longer bullet point. ".repeat(10).trim());
  await expect(editor.getByTestId("cv-fit")).toContainText(/Does not fit on one page: \S+ runs onto page 2\. Shorten it by about \d+ lines?\./);
  await showPreview();
  await expect(editor.getByTestId("cv-preview-page")).toHaveCount(2);
  await expect(editor.getByText("Page 2", { exact: true })).toBeVisible();

  // Download PDF in the editor takes what is on screen, unsaved edits included.
  const pdf = await readPdf(await download(page, editor.getByRole("button", { name: "Download PDF", exact: true })));
  expect(pdf.pages).toBe(2);
  expect(pdf.text).toContain("AlexQ.Example");
  await showEdit();
  for (let index = 0; index < 4; index += 1) await bullets.nth(index).fill(`Short bullet ${index + 1}.`);
  await expect(editor.getByTestId("cv-fit")).toContainText("Fits on one page.");

  // Ctrl+S saves; Close then needs no confirmation.
  await name.press("ControlOrMeta+s");
  await expect(page.getByText("CV saved.")).toBeVisible();
  await expect(editor.getByTestId("cv-save-state")).toHaveText("All changes saved");

  // Closing with unsaved changes asks first.
  await name.fill("Someone Else");
  await page.keyboard.press("Escape");
  const discard = page.getByRole("alertdialog", { name: "Discard unsaved changes?" }).or(page.getByRole("dialog", { name: "Discard unsaved changes?" }));
  await discard.getByRole("button", { name: "Keep editing", exact: true }).click();
  await expect(name).toHaveValue("Someone Else");
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await discard.getByRole("button", { name: "Discard", exact: true }).click();
  await expect(editor).toBeHidden();
  await expect(main.getByRole("button", { name: "Open CV: Frontend Engineer, English", exact: true })).toBeFocused();

  // The saved name stays; Save as makes a new version from what is in the editor.
  await main.getByRole("button", { name: "Open CV: Frontend Engineer, English", exact: true }).click();
  await expect(name).toHaveValue("Alex Q. Example");
  await expect(editor.getByRole("button", { name: "Upload GitHub icon", exact: true })).toBeVisible();
  await expect(linkedinIcon).not.toHaveAttribute("src", sampleIcon!);
  await editor.getByRole("button", { name: "Save as new version…", exact: true }).click();
  const saveAs = page.getByRole("dialog", { name: "Save as a new version" });
  await saveAs.getByRole("button", { name: "Create", exact: true }).click();
  await expect(saveAs.getByText("This role already has a Czech version.")).toBeVisible();
  await saveAs.getByLabel("Role", { exact: true }).fill("Platform Engineer");
  await saveAs.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByText("New version created.")).toBeVisible();
  const platform = page.getByRole("dialog", { name: "CV: Platform Engineer, Czech" });
  await expect(platform.getByLabel("Name", { exact: true })).toHaveValue("Alex Q. Example");
  await platform.getByRole("button", { name: "Close", exact: true }).click();
  await expect(main.getByRole("button", { name: "Open CV: Platform Engineer, Czech", exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test("the CV editor works from the keyboard alone", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "keyboard flow on desktop");
  await gotoPreview(page);
  await openCv(page, false);
  const main = page.locator("#main-content");
  const open = main.getByRole("button", { name: "Open CV: Frontend Engineer, Czech", exact: true });
  await open.focus();
  await page.keyboard.press("Enter");
  const editor = page.getByRole("dialog", { name: "CV: Frontend Engineer, Czech" });
  await expect(editor.getByLabel("Name", { exact: true })).toBeFocused();
  await expect(editor.getByTestId("cv-preview-status")).toHaveText("Preview ready");
  // Tab walks the form in print order: headline after name.
  await page.keyboard.press("Tab");
  await expect(editor.getByLabel("Headline, line 1", { exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(editor).toBeHidden();
  await expect(open).toBeFocused();
});

test("Czech CV and its editor reflow across the supported widths", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "run the width matrix once");
  const errors = watchConsole(page);
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await gotoPreview(page, { lang: "cs", theme: width === 768 ? "dark" : "light" });
    await openCv(page, width < 768, "Životopis", "Více");
    const main = page.locator("#main-content");
    await expect(main.getByRole("button", { name: "Stáhnout PDF: Frontend Engineer, Angličtina", exact: true })).toBeVisible();
    await expect(main.getByRole("button", { name: "Přidat českou: AI-native Software Engineer", exact: true })).toBeVisible();
    await check(page, `${width}px`);
    await main.getByRole("button", { name: "Přidat životopis", exact: true }).click();
    const add = page.getByRole("dialog", { name: "Přidat verzi životopisu" });
    if (width < 768) expect(await add.getByLabel("Odkaz na Google Docs (nepovinné)").evaluate((element) => getComputedStyle(element).fontSize)).toBe("16px");
    await check(page, `${width}px add`);
    await add.getByRole("button", { name: "Zrušit", exact: true }).click();
    await main.getByRole("button", { name: "Otevřít životopis: Frontend Engineer, Čeština", exact: true }).click();
    const editor = page.getByRole("dialog", { name: "Životopis: Frontend Engineer, Čeština" });
    await expect(editor.getByTestId("cv-preview-status")).toHaveText("Náhled je aktuální");
    await expect(editor.getByTestId("cv-fit")).toContainText("Vejde se na jednu stránku.");
    if (width < 1024) {
      expect(await editor.getByLabel("Jméno", { exact: true }).evaluate((element) => getComputedStyle(element).fontSize)).toBe(width < 768 ? "16px" : "13px");
      await editor.getByRole("tab", { name: "Náhled", exact: true }).click();
    }
    await expect(editor.getByTestId("cv-preview-page")).toBeVisible();
    // The page fits the panel width; nothing scrolls sideways.
    expect(await editor.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    await check(page, `${width}px editor`);
    await page.screenshot({ path: `test-results/cv-cs-${width}.png` });
    await page.keyboard.press("Escape");
    await expect(editor).toBeHidden();
  }
  expect(errors).toEqual([]);
});
