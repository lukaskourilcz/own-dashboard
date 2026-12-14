// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CvContent } from "@/lib/cv-content";
import type { CvLayout, CvMeasurer } from "@/lib/cv-layout/layout";
import type { CvCreateInput, CvVersion } from "@/lib/cv-versions";

// The editor without its PDF engine: fonts, the PDF render and pdf.js are stand-ins. Synthetic CVs only.
const fakeMeasurer: CvMeasurer = { width: (_face, _size, _ls, text) => [...text].length, ascent: () => 0.9, hasGlyph: (_face, codePoint) => codePoint < 0x1f000 };
const renders: CvContent[] = [];
const downloads: { content: CvContent; fileName: string }[] = [];
vi.mock("@/components/career/cv-pdf/render", () => ({
  prepareCvFonts: async () => fakeMeasurer,
  renderCvPdf: async (input: { content: CvContent }) => {
    renders.push(input.content);
    return { blob: new Blob(["%PDF-1.7"], { type: "application/pdf" }), layout: {} as CvLayout };
  },
  downloadCvPdf: async (input: { content: CvContent }, fileName: string) => {
    downloads.push({ content: input.content, fileName });
    return {} as CvLayout;
  },
}));
vi.mock("@/components/career/cv-editor/pdfjs", () => ({ drawPdfPages: async () => [document.createElement("canvas")] }));
// Keys the storage stand-in fails to load, as after a network blip or a key with no file. Every other key loads as a
// tiny stand-in data URL that names it.
let missingKeys: string[] = [];
// The icon upload stand-in: the real type and size checks run first, then this.
let iconUpload: (file: Blob) => Promise<string>;
const iconUploads: Blob[] = [];
vi.mock("@/components/career/cv-pdf/assets", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/career/cv-pdf/assets")>();
  return {
    ...actual,
    loadCvAssets: async (content: CvContent) => ({
      assets: Object.fromEntries(actual.cvAssetKeys(content).filter((key) => !missingKeys.includes(key)).map((key) => [key, `data:image/png;base64,${btoa(key)}`])),
      missing: missingKeys,
    }),
    checkCvPhoto: () => null,
    uploadCvPhoto: async () => "00000000-0000-0000-0000-000000000000/00000000-0000-0000-0000-000000000009.jpg",
    uploadCvIcon: async (file: Blob) => {
      const problem = actual.checkCvIcon(file);
      if (problem) throw new Error(problem);
      iconUploads.push(file);
      return iconUpload(file);
    },
  };
});
const toasts: string[] = [];
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ ok: (message: string) => toasts.push(message), err: (message: string) => toasts.push(message), info: (message: string) => toasts.push(message) }) }));
vi.mock("@/components/ui/select", () => ({
  SimpleSelect: ({ value, onValueChange, options, id }: { value: string; onValueChange: (value: string) => void; options: { value: string; label: string }[]; id?: string }) => (
    <select id={id} value={value} onChange={(event) => onValueChange(event.target.value)}>
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  ),
}));

import CvEditorDialog from "@/components/career/cv-editor/cv-editor-dialog";
import { ConfirmationProvider } from "@/components/ui/confirmation-dialog";
import { CvSaveConflict } from "@/lib/cv-versions";
import { SAMPLE_LINKEDIN_ICON_KEY, sampleCvCs, sampleCvEn } from "@/lib/demo/cv-sample";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const version = (fields: Partial<CvVersion> & Pick<CvVersion, "id" | "role" | "language">): CvVersion => ({
  doc_url: null, content: null, note: "", sort_order: 0, created_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-01T10:00:00Z", ...fields,
});
const FRONTEND_EN = version({ id: "fe-en", role: "Frontend Engineer", language: "en", content: sampleCvEn });
const FRONTEND_CS = version({ id: "fe-cs", role: "Frontend Engineer", language: "cs", content: sampleCvCs });
const AI_EN = version({ id: "ai-en", role: "AI-native Software Engineer", language: "en", doc_url: "https://docs.google.com/document/d/preview-ai-en-000000000000000/edit" });

let container: HTMLDivElement;
let root: Root;
let saves: { id: string; content: CvContent; expected: string | null }[];
let creates: CvCreateInput[];
let saveResult: "ok" | "fail" | "conflict";
let closed: number;

async function settle(rounds = 6) {
  for (let turn = 0; turn < rounds; turn += 1) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
}
async function open(row: CvVersion, versions: CvVersion[] = [FRONTEND_EN, FRONTEND_CS, AI_EN]) {
  act(() => root.render(
    <ConfirmationProvider>
      <CvEditorDialog
        version={row}
        versions={versions}
        isPreview
        onClose={() => { closed += 1; }}
        saveContent={async (id, content, expected) => {
          saves.push({ id, content, expected });
          if (saveResult === "fail") throw new Error("down");
          if (saveResult === "conflict") throw new CvSaveConflict();
          return { ...row, id, content, updated_at: "2026-12-14T12:00:00.000Z" };
        }}
        create={async (input) => {
          creates.push(input);
          return version({ id: "created", ...input, updated_at: "2026-12-14T12:30:00.000Z" });
        }}
        reload={async () => row}
      />
    </ConfirmationProvider>,
  ));
  await settle();
}
const editorDialog = () => document.body.querySelector<HTMLElement>("[data-testid='cv-editor']")!;
const dialogs = () => [...document.body.querySelectorAll<HTMLElement>("[role='dialog']")];
const button = (name: string, scope: ParentNode = document.body) =>
  [...scope.querySelectorAll<HTMLButtonElement>("button")].find((item) => (item.getAttribute("aria-label") ?? item.textContent?.trim()) === name && !item.closest("[hidden]"));
const input = (label: string, scope: ParentNode = document.body) => {
  const target = [...scope.querySelectorAll("label")].find((item) => item.textContent === label)?.getAttribute("for");
  return target ? scope.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[id="${target}"]`) : null;
};
async function click(element: HTMLElement | undefined | null) {
  expect(element).toBeTruthy();
  await act(async () => { element!.click(); });
  await settle(3);
}
async function type(element: HTMLInputElement | HTMLTextAreaElement | null, value: string) {
  expect(element).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value")!.set!.call(element, value);
    element!.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settle(2);
}
async function key(element: Element | null, name: string, init: KeyboardEventInit = {}) {
  await act(async () => { element!.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...init })); });
  await settle(3);
}
/** Chooses a file in a profile's hidden icon input, as the file picker would. */
async function chooseIcon(field: "linkedin" | "github", file: File) {
  const picker = editorDialog().querySelector<HTMLInputElement>(`[data-testid='cv-icon-file-${field}']`);
  expect(picker).toBeTruthy();
  await act(async () => {
    Object.defineProperty(picker, "files", { configurable: true, value: [file] });
    picker!.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await settle(3);
}
const NEW_ICON = "00000000-0000-0000-0000-000000000000/00000000-0000-0000-0000-0000000000a1.png";
const iconFile = (type = "image/png", size = 64) => new File([new Uint8Array(size)], "icon", { type });
const announcement = () => document.body.querySelector("[data-testid='cv-announcement']")?.textContent;
const saveState = () => document.body.querySelector("[data-testid='cv-save-state']")?.textContent;

beforeEach(() => {
  renders.length = 0;
  downloads.length = 0;
  toasts.length = 0;
  missingKeys = [];
  iconUploads.length = 0;
  iconUpload = async () => NEW_ICON;
  saves = [];
  creates = [];
  saveResult = "ok";
  closed = 0;
  window.sessionStorage.clear();
  document.documentElement.lang = "en";
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = "";
});

describe("CV editor", () => {
  it("opens on the saved CV with Name focused, the fit status and the preview", async () => {
    await open(FRONTEND_EN);
    expect(editorDialog().textContent).toContain("CV: Frontend Engineer, English");
    expect(document.activeElement).toBe(input("Name"));
    expect((input("Name") as HTMLInputElement).value).toBe("Alex Example");
    expect(saveState()).toBe("All changes saved");
    expect(document.body.querySelector("[data-testid='cv-fit']")?.textContent).toContain("Fits on one page.");
    await settle(20);
    expect(renders.length).toBeGreaterThan(0);
    expect(document.body.querySelector("[data-testid='cv-preview-status']")?.textContent).toBe("Preview ready");
  });

  it("saves the edited CV against the loaded version, then shows it as saved", async () => {
    await open(FRONTEND_EN);
    await type(input("Name"), "Alex Q. Example");
    expect(saveState()).toBe("Unsaved changes");
    await click(button("Save"));
    expect(saves).toHaveLength(1);
    expect(saves[0]).toMatchObject({ id: "fe-en", expected: "2026-12-01T10:00:00Z" });
    expect(saves[0].content.header.name).toBe("Alex Q. Example");
    expect(toasts).toContain("CV saved.");
    expect(saveState()).toBe("All changes saved");
    // The next save checks against the stamp the first one returned; Ctrl+S saves too.
    await type(input("Name"), "Alex Example");
    await key(editorDialog(), "s", { ctrlKey: true });
    expect(saves[1].expected).toBe("2026-12-14T12:00:00.000Z");
  });

  it("keeps the changes when saving fails and offers to overwrite after a conflict", async () => {
    await open(FRONTEND_EN);
    await type(input("Name"), "Alex Changed");
    saveResult = "fail";
    await click(button("Save"));
    expect(editorDialog().querySelector("[role='alert']")?.textContent).toContain("Saving did not work. Your changes are still here.");
    expect((input("Name") as HTMLInputElement).value).toBe("Alex Changed");
    saveResult = "conflict";
    await click(button("Try again"));
    expect(editorDialog().querySelector("[role='alert']")?.textContent).toContain("This CV was changed somewhere else after you opened it.");
    saveResult = "ok";
    await click(button("Save mine over it"));
    expect(saves.at(-1)?.expected).toBeNull();
    expect(saveState()).toBe("All changes saved");
  });

  it("asks before closing with unsaved changes", async () => {
    await open(FRONTEND_EN);
    await type(input("Name"), "Someone Else");
    await key(editorDialog(), "Escape");
    expect(document.body.textContent).toContain("Discard unsaved changes?");
    await click(button("Keep editing"));
    expect(closed).toBe(0);
    expect(editorDialog()).toBeTruthy();
    await click(button("Close", editorDialog()));
    await click(button("Discard"));
    expect(closed).toBe(1);
  });

  it("adds, removes and moves bullets from the keyboard and announces each change", async () => {
    await open(FRONTEND_EN);
    await click(button("Show fields: Example Studio: Senior Fullstack Engineer · 4/2024 - 10/2026"));
    const bullets = () => [...editorDialog().querySelectorAll<HTMLTextAreaElement>("[data-testid='cv-bullet'] textarea")];
    const before = bullets().length;
    await key(bullets()[0], "Enter");
    expect(bullets()).toHaveLength(before + 1);
    expect(document.activeElement).toBe(bullets()[1]);
    expect(announcement()).toBe("Added: Bullet 2.");
    await key(bullets()[1], "Backspace");
    expect(bullets()).toHaveLength(before);
    expect(document.activeElement).toBe(bullets()[0]);
    expect(announcement()).toBe("Removed: Bullet 2.");
    const firstText = bullets()[0].value;
    const down = button("Move down: Bullet 1")!;
    await click(down);
    expect(bullets()[1].value).toBe(firstText);
    expect(announcement()).toBe("Bullet 1 moved to position 2 of 4.");
    // Focus stays with the moved bullet's button, which now belongs to Bullet 2.
    expect(document.activeElement).toBe(down);
    expect(down.getAttribute("aria-label")).toBe("Move down: Bullet 2");
  });

  it("refuses to save an invalid address and moves to the field", async () => {
    await open(FRONTEND_EN);
    await type(input("Website: address"), "not a link");
    await click(button("Save"));
    expect(saves).toHaveLength(0);
    expect(editorDialog().querySelector("[role='alert']")?.textContent).toContain("Fix the marked fields first.");
    expect(document.activeElement).toBe(input("Website: address"));
    expect(input("Website: address")!.getAttribute("aria-invalid")).toBe("true");
    expect(editorDialog().textContent).toContain("Write the full address, starting with https://.");
  });

  it("stops adding bullets at the limit and says so", async () => {
    const full: CvContent = structuredClone(sampleCvEn);
    (full.sections[1].blocks[0] as { bullets: string[] }).bullets = Array.from({ length: 12 }, (_, index) => `Bullet ${index + 1}`);
    await open({ ...FRONTEND_EN, content: full });
    await click(button("Show fields: Example Studio: Senior Fullstack Engineer · 4/2024 - 10/2026"));
    expect(button("Add bullet")!.disabled).toBe(true);
    expect(editorDialog().textContent).toContain("At most 12 bullets.");
    const bullets = () => [...editorDialog().querySelectorAll<HTMLTextAreaElement>("[data-testid='cv-bullet'] textarea")];
    await key(bullets()[11], "Enter");
    expect(bullets()).toHaveLength(12);
    expect(announcement()).toBe("At most 12 bullets.");
  });

  it("moves to a list with too many items when saving, and drops the alert once it is fixed", async () => {
    const draft = structuredClone(sampleCvEn);
    (draft.sections[1].blocks[0] as { bullets: string[] }).bullets = Array.from({ length: 13 }, (_, index) => `Bullet ${index + 1}`);
    window.sessionStorage.setItem("od.cvDraft.fe-en", JSON.stringify({ baseUpdatedAt: FRONTEND_EN.updated_at, content: draft }));
    await open(FRONTEND_EN);
    await click(button("Continue"));
    await click(button("Save"));
    expect(saves).toHaveLength(0);
    expect(editorDialog().querySelector("[role='alert']")?.textContent).toContain("Fix the marked fields first.");
    const list = document.activeElement as HTMLElement;
    expect(list.id).toBe("cv-field-sections-1-blocks-0-bullets");
    expect(list.textContent).toBe("At most 12 bullets. Remove the extra ones to save.");
    await click(button("Remove: Bullet 13"));
    expect(editorDialog().querySelector("[role='alert']")).toBeNull();
    await click(button("Save"));
    expect(saves).toHaveLength(1);
  });

  it("marks an invalid field instead of opening Save as new version", async () => {
    await open(FRONTEND_EN);
    await type(input("Website: address"), "notaurl");
    await click(button("Save as new version…"));
    expect(dialogs()).toHaveLength(1);
    expect(editorDialog().querySelector("[role='alert']")?.textContent).toContain("Fix the marked fields first.");
    expect(document.activeElement).toBe(input("Website: address"));
    expect(creates).toHaveLength(0);
  });

  it("names the section that runs onto page 2", async () => {
    const long: CvContent = structuredClone(sampleCvEn);
    const job = long.sections[1].blocks[0] as { bullets: string[] };
    for (let index = 0; index < 8; index += 1) job.bullets.push(`Bullet ${index} `.repeat(70).trim().slice(0, 480));
    await open({ ...FRONTEND_EN, content: long });
    const fit = document.body.querySelector("[data-testid='cv-fit']")?.textContent ?? "";
    expect(fit).toMatch(/Does not fit on one page: (SKILLS|EDUCATION|EXPERIENCE) runs onto page 2\. Shorten it by about \d+ lines?\./);
  });

  it("only offers to copy a CV it cannot read", async () => {
    const writes: string[] = [];
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text: string) => { writes.push(text); } } });
    await open(version({ id: "broken", role: "Backend Engineer", language: "en", content: { schemaVersion: 2, header: {} } }));
    expect(editorDialog().textContent).toContain("This CV cannot be opened");
    expect(editorDialog().textContent).toContain("schemaVersion uses schema version 2, which this app does not know");
    expect(input("Name")).toBeNull();
    await click(button("Copy stored content"));
    expect(JSON.parse(writes[0])).toEqual({ schemaVersion: 2, header: {} });
    expect(toasts).toContain("Copied.");
  });

  it("starts a version without content from a copy of another version", async () => {
    await open(AI_EN);
    expect(editorDialog().textContent).toContain("Start this CV");
    const copy = [...editorDialog().querySelectorAll("label")].find((label) => label.textContent === "Copy of Frontend Engineer, EN")!.querySelector("input")!;
    await click(copy);
    await click(button("Start"));
    expect((input("Name") as HTMLInputElement).value).toBe("Alex Example");
    expect(saveState()).toBe("Unsaved changes");
    expect(editorDialog().textContent).toContain("Original in Google Docs");
  });

  it("downloads exactly what is in the editor, unsaved edits included", async () => {
    await open(FRONTEND_EN);
    await type(input("Name"), "Alex Downloaded");
    await click(button("Download PDF"));
    expect(downloads).toHaveLength(1);
    expect(downloads[0].fileName).toBe("CV - Frontend Engineer - EN.pdf");
    expect(downloads[0].content.header.name).toBe("Alex Downloaded");
  });

  it("names a header icon that did not load and asks before downloading without it", async () => {
    missingKeys = [SAMPLE_LINKEDIN_ICON_KEY];
    await open(FRONTEND_EN);
    expect(document.body.querySelector("[data-testid='cv-fit']")?.textContent).toContain("The LinkedIn icon could not be loaded, so its place stays empty.");
    await click(button("Download PDF"));
    expect(downloads).toHaveLength(0);
    expect(dialogs().at(-1)!.textContent).toContain("Could not load the LinkedIn icon.");
    await click(button("Cancel", dialogs().at(-1)!));
    expect(downloads).toHaveLength(0);
    await click(button("Download PDF"));
    await click(button("Download anyway"));
    expect(downloads).toHaveLength(1);
    // A later try that loads the icon downloads at once and clears the warning.
    missingKeys = [];
    await click(button("Download PDF"));
    expect(downloads).toHaveLength(2);
    expect(document.body.querySelector("[data-testid='cv-fit']")?.textContent).not.toContain("could not be loaded");
  });

  it("changes the LinkedIn icon from the profile row, shows it and saves it like any edit", async () => {
    await open(FRONTEND_EN);
    const linkedinIcon = () => editorDialog().querySelector<HTMLImageElement>("img[alt='The LinkedIn icon in the CV']");
    expect(linkedinIcon()?.src).toBe(`data:image/png;base64,${btoa(SAMPLE_LINKEDIN_ICON_KEY)}`);
    expect(button("Change LinkedIn icon")).toBeTruthy();
    expect(button("Remove LinkedIn icon")).toBeTruthy();
    await chooseIcon("linkedin", iconFile("image/webp"));
    expect(iconUploads).toHaveLength(1);
    expect(linkedinIcon()?.src).toBe(`data:image/png;base64,${btoa(NEW_ICON)}`);
    expect(saveState()).toBe("Unsaved changes");
    await click(button("Save"));
    expect(saves[0].content.header.linkedin).toEqual({ ...sampleCvEn.header.linkedin, iconKey: NEW_ICON });
    expect(saves[0].content.header.github).toEqual(sampleCvEn.header.github);
    expect(saveState()).toBe("All changes saved");
  });

  it("removes an icon, says the PDF leaves its place empty, and uploads a new one", async () => {
    await open(FRONTEND_EN);
    await click(button("Remove GitHub icon"));
    const upload = button("Upload GitHub icon")!;
    expect(upload).toBeTruthy();
    expect(document.activeElement).toBe(upload);
    expect(button("Remove GitHub icon")).toBeUndefined();
    expect(editorDialog().querySelector("img[alt='The GitHub icon in the CV']")).toBeNull();
    const hint = document.getElementById(upload.getAttribute("aria-describedby")!)!;
    expect(hint.textContent).toBe("No icon yet. The PDF leaves the icon space empty. PNG, JPEG or WebP up to 2 MB. A square one fits best, and a transparent background stays transparent.");
    expect(saveState()).toBe("Unsaved changes");
    // The unsaved removal is kept as a draft, like any other change, 500 ms after it.
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 550)); });
    expect(JSON.parse(window.sessionStorage.getItem("od.cvDraft.fe-en") ?? "null")?.content.header.github.iconKey).toBeNull();
    await click(button("Save"));
    expect(saves[0].content.header.github).toEqual({ ...sampleCvEn.header.github, iconKey: null });
    expect(saves[0].content.header.linkedin?.iconKey).toBe(SAMPLE_LINKEDIN_ICON_KEY);
    await chooseIcon("github", iconFile());
    expect(button("Change GitHub icon")).toBeTruthy();
    await click(button("Save"));
    expect(saves[1].content.header.github?.iconKey).toBe(NEW_ICON);
  });

  it("says why an icon was refused or did not upload, and keeps the one the CV has", async () => {
    await open(FRONTEND_EN);
    const errorText = () => [...editorDialog().querySelectorAll("[role='alert']")].map((item) => item.textContent).join(" | ");
    await chooseIcon("github", iconFile("image/gif"));
    expect(errorText()).toBe("Choose a PNG, JPEG or WebP picture.");
    await chooseIcon("github", iconFile("image/png", 2 * 1024 * 1024 + 1));
    expect(errorText()).toBe("The icon is larger than 2 MB.");
    expect(iconUploads).toHaveLength(0);
    let fail!: (error: Error) => void;
    iconUpload = () => new Promise((_resolve, reject) => { fail = reject; });
    await chooseIcon("github", iconFile());
    expect(errorText()).toBe("");
    expect(editorDialog().textContent).toContain("Uploading icon…");
    expect(button("Change GitHub icon")!.disabled).toBe(true);
    expect(button("Remove GitHub icon")!.disabled).toBe(true);
    await act(async () => fail(new Error("network")));
    await settle(2);
    expect(errorText()).toBe("The icon could not be uploaded.");
    expect(editorDialog().textContent).not.toContain("Uploading icon…");
    expect(button("Change GitHub icon")!.disabled).toBe(false);
    expect(saveState()).toBe("All changes saved");
    // Removing the profile takes its icon and the error with it.
    await click(button("Remove GitHub"));
    expect(errorText()).toBe("");
    await click(button("Add GitHub"));
    expect(errorText()).toBe("");
  });

  it("keeps a profile while its icon uploads, so the upload never lands on a profile added again", async () => {
    await open(FRONTEND_EN);
    const pending: { resolve: (key: string) => void; reject: (error: Error) => void }[] = [];
    iconUpload = () => new Promise((resolve, reject) => { pending.push({ resolve, reject }); });
    const errorText = () => [...editorDialog().querySelectorAll("[role='alert']")].map((item) => item.textContent).join(" | ");
    const linkedinIcon = () => editorDialog().querySelector<HTMLImageElement>("img[alt='The LinkedIn icon in the CV']")?.src;
    await chooseIcon("linkedin", iconFile());
    expect(button("Remove LinkedIn")!.disabled).toBe(true);
    await click(button("Remove LinkedIn"));
    expect(button("Add LinkedIn")).toBeUndefined();
    expect(editorDialog().textContent).toContain("Uploading icon…");
    await act(async () => pending[0].resolve(NEW_ICON));
    await settle(2);
    expect(linkedinIcon()).toBe(`data:image/png;base64,${btoa(NEW_ICON)}`);
    expect(button("Remove LinkedIn")!.disabled).toBe(false);
    // A failed upload frees the profile too, and removing it takes the error along.
    await chooseIcon("linkedin", iconFile());
    expect(button("Remove LinkedIn")!.disabled).toBe(true);
    await act(async () => pending[1].reject(new Error("network")));
    await settle(2);
    expect(errorText()).toBe("The icon could not be uploaded.");
    await click(button("Remove LinkedIn"));
    await click(button("Add LinkedIn"));
    expect(errorText()).toBe("");
    expect(pending).toHaveLength(2);
  });

  it("keeps focus on the photo's button when the photo is removed", async () => {
    await open(FRONTEND_EN);
    await click(button("Remove photo"));
    expect(document.activeElement).toBe(button("Add photo"));
    expect(saveState()).toBe("Unsaved changes");
  });

  it("saves as a new version, refusing a role that already has that language", async () => {
    await open(FRONTEND_EN);
    await click(button("Save as new version…"));
    const saveAs = dialogs().at(-1)!;
    expect(saveAs.textContent).toContain("Save as a new version");
    // The other language of the same role already exists.
    await act(async () => { saveAs.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    await settle(2);
    expect(saveAs.textContent).toContain("This role already has a Czech version.");
    expect(creates).toHaveLength(0);
    await type(input("Role", saveAs), "Platform Engineer");
    await act(async () => { saveAs.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    await settle(3);
    expect(creates[0]).toMatchObject({ role: "Platform Engineer", language: "cs", doc_url: null, note: "", sort_order: 1 });
    expect(creates[0].content).toEqual(sampleCvEn);
    expect(toasts).toContain("New version created.");
    expect(editorDialog().textContent).toContain("CV: Platform Engineer, Czech");
  });

  it("offers a draft left from earlier, and loads or drops it", async () => {
    const draft = structuredClone(sampleCvEn);
    draft.header.name = "Alex From Draft";
    window.sessionStorage.setItem("od.cvDraft.fe-en", JSON.stringify({ baseUpdatedAt: FRONTEND_EN.updated_at, content: draft }));
    await open(FRONTEND_EN);
    expect(editorDialog().textContent).toContain("You have unsaved changes from earlier.");
    await click(button("Continue"));
    expect((input("Name") as HTMLInputElement).value).toBe("Alex From Draft");
    expect(saveState()).toBe("Unsaved changes");
    act(() => root.unmount());
    root = createRoot(container);
    await open(FRONTEND_EN);
    await click(button("Discard"));
    expect(window.sessionStorage.getItem("od.cvDraft.fe-en")).toBeNull();
    expect((input("Name") as HTMLInputElement).value).toBe("Alex Example");
  });

  it("saves a continued draft against the version it started from, so a newer save elsewhere is a conflict", async () => {
    const draft = structuredClone(sampleCvEn);
    draft.header.name = "Alex From Draft";
    window.sessionStorage.setItem("od.cvDraft.fe-en", JSON.stringify({ baseUpdatedAt: "2026-12-01T10:00:00Z", content: draft }));
    const phone = structuredClone(sampleCvEn);
    phone.header.name = "Saved on the phone";
    await open({ ...FRONTEND_EN, content: phone, updated_at: "2026-12-01T11:00:00Z" });
    await click(button("Continue"));
    saveResult = "conflict";
    await click(button("Save"));
    expect(saves[0]).toMatchObject({ id: "fe-en", expected: "2026-12-01T10:00:00Z" });
    expect(editorDialog().querySelector("[role='alert']")?.textContent).toContain("This CV was changed somewhere else after you opened it.");
  });

  it("keeps a draft whose last edit left a field invalid, such as a LinkedIn just added and still empty", async () => {
    const draft = structuredClone(sampleCvEn);
    draft.header.name = "Alex From Draft";
    draft.header.linkedin = { text: "", href: "", iconKey: null };
    draft.sections[1].blocks[0] = { ...(draft.sections[1].blocks[0] as { bullets: string[] }), bullets: Array.from({ length: 13 }, (_, index) => `Bullet ${index + 1}`) } as never;
    window.sessionStorage.setItem("od.cvDraft.fe-en", JSON.stringify({ baseUpdatedAt: FRONTEND_EN.updated_at, content: draft }));
    await open(FRONTEND_EN);
    expect(editorDialog().textContent).toContain("You have unsaved changes from earlier.");
    await click(button("Continue"));
    expect((input("Name") as HTMLInputElement).value).toBe("Alex From Draft");
    expect(input("LinkedIn: address")).toBeTruthy();
  });

  it("ignores a stored draft that is not shaped like a CV", async () => {
    window.sessionStorage.setItem("od.cvDraft.fe-en", JSON.stringify({ baseUpdatedAt: FRONTEND_EN.updated_at, content: { ...sampleCvEn, header: { ...sampleCvEn.header, name: 42 } } }));
    await open(FRONTEND_EN);
    expect(editorDialog().textContent).not.toContain("You have unsaved changes from earlier.");
    expect((input("Name") as HTMLInputElement).value).toBe("Alex Example");
  });

  it("speaks Czech throughout", async () => {
    document.documentElement.lang = "cs";
    await open(FRONTEND_CS);
    const text = editorDialog().textContent ?? "";
    expect(text).toContain("Životopis: Frontend Engineer, Čeština");
    expect(text).toContain("Náhled je PDF přesně tak, jak se stáhne.");
    expect(text).toContain("Vejde se na jednu stránku.");
    expect(button("Uložit")).toBeTruthy();
    expect(button("Stáhnout PDF")).toBeTruthy();
    expect(input("Jméno")).toBeTruthy();
    expect(button("Změnit ikonu LinkedInu")).toBeTruthy();
    expect(button("Odebrat ikonu GitHubu")).toBeTruthy();
    expect(editorDialog().querySelector("img[alt='Ikona GitHubu v životopise']")).toBeTruthy();
    for (const english of ["Save", "Download PDF", "Name", "Header", "Fits on one page"]) expect(text).not.toContain(english);
  });
});
