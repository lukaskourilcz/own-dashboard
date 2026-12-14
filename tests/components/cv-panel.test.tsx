// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CvVersion } from "@/lib/cv-versions";

// The CV section's only network edge is the Supabase client on `cv_versions`. Synthetic document ids only.
type Call = { op: string; payload?: unknown; filters: [string, unknown][] };
const calls: Call[] = [];
let rows: CvVersion[] = [];
let failRead = false;
let failWrite: { code?: string } | null = null;

function chain(call: Call, result: () => { data: unknown; error: unknown }) {
  const self: Record<string, unknown> = {};
  for (const name of ["select", "order", "limit"]) self[name] = () => self;
  self.eq = (column: string, value: unknown) => { call.filters.push([column, value]); return self; };
  self.single = () => Promise.resolve(result());
  self.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => Promise.resolve(result()).then(resolve, reject);
  return self;
}

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    from: () => ({
      select: () => {
        const call: Call = { op: "select", filters: [] };
        calls.push(call);
        return chain(call, () => (failRead ? { data: null, error: { message: "down" } } : { data: rows, error: null }));
      },
      insert: (payload: Record<string, unknown>) => {
        const call: Call = { op: "insert", payload, filters: [] };
        calls.push(call);
        return chain(call, () => {
          if (failWrite) return { data: null, error: failWrite };
          const row = { id: "new", created_at: "2026-12-13T10:00:00Z", updated_at: "2026-12-13T10:00:00Z", ...payload } as CvVersion;
          rows = [...rows.filter((item) => item.id !== row.id), row];
          return { data: row, error: null };
        });
      },
      update: (payload: Record<string, unknown>) => {
        const call: Call = { op: "update", payload, filters: [] };
        calls.push(call);
        return chain(call, () => ({ data: { ...rows.find((row) => row.id === call.filters[0]?.[1]), ...payload }, error: null }));
      },
      delete: () => {
        const call: Call = { op: "delete", filters: [] };
        calls.push(call);
        return chain(call, () => {
          rows = rows.filter((row) => row.id !== call.filters[0]?.[1]);
          return { data: null, error: null };
        });
      },
    }),
  }),
}));

vi.mock("@/components/ui/select", () => ({
  SimpleSelect: ({ value, onValueChange, options, id }: { value: string; onValueChange: (value: string) => void; options: { value: string; label: string }[]; id?: string }) => (
    <select id={id} value={value} onChange={(event) => onValueChange(event.target.value)}>
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  ),
}));

// The editor is its own lazy chunk with its own test; here a stand-in shows which version it was opened on.
vi.mock("next/dynamic", () => ({
  default: () => function FakeEditor({ version, onClose }: { version: CvVersion; onClose: () => void }) {
    return (
      <div data-testid="cv-editor-fake" data-version={version.id}>
        <button type="button" onClick={onClose}>Close editor</button>
      </div>
    );
  },
}));
const downloads: { input: { content: unknown; language: string; role?: string }; fileName: string }[] = [];
vi.mock("@/components/career/cv-pdf/render", () => ({
  downloadCvPdf: async (input: { content: unknown; language: string; role?: string }, fileName: string) => {
    downloads.push({ input, fileName });
    return {};
  },
}));
// Keys the storage stand-in fails to load, as after a network blip or a key with no file.
let missingKeys: string[] = [];
vi.mock("@/components/career/cv-pdf/assets", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/career/cv-pdf/assets")>()),
  loadCvAssets: async () => ({ assets: {}, missing: missingKeys }),
}));

// The old Settings links, as the preference store would hold them.
const settingsLinks = { cs: "", en: "" };
vi.mock("@/lib/use-prefs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/use-prefs")>()),
  useCvLinks: () => ({ ...settingsLinks, setCs: () => undefined, setEn: () => undefined }),
}));

import { ConfirmationProvider } from "@/components/ui/confirmation-dialog";
import { CvPanel } from "@/components/panels/cv-panel";
import { emptyCvContent } from "@/lib/cv-edit";
import { SAMPLE_GITHUB_ICON_KEY, SAMPLE_PHOTO_KEY, sampleCvCs, sampleCvEn } from "@/lib/demo/cv-sample";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const doc = (id: string) => `https://docs.google.com/document/d/${id}/edit`;
const version = (fields: Partial<CvVersion> & Pick<CvVersion, "id" | "role" | "language">): CvVersion => ({
  doc_url: null, content: null, note: "", sort_order: 0, created_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-01T10:00:00Z", ...fields,
});
const FRONTEND_EN = version({ id: "fe-en", role: "Frontend Engineer", language: "en", content: sampleCvEn });
const FRONTEND_CS = version({ id: "fe-cs", role: "Frontend Engineer", language: "cs", content: sampleCvCs, note: "Synthetic Czech note." });
const AI_EN = version({ id: "ai-en", role: "AI-native Software Engineer", language: "en", sort_order: 1, doc_url: doc("preview-ai-en-000000000000000") });

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;

async function settle() {
  for (let turn = 0; turn < 4; turn += 1) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
}
async function render() {
  act(() => root.render(<QueryClientProvider client={client}><ConfirmationProvider><CvPanel /></ConfirmationProvider></QueryClientProvider>));
  await settle();
}
const byLabel = (name: string) =>
  [...document.body.querySelectorAll<HTMLElement>("button, a")].find((item) => (item.getAttribute("aria-label") ?? item.textContent?.trim()) === name);
const dialog = () => document.body.querySelector<HTMLElement>("[role='dialog']");
const editor = () => document.body.querySelector<HTMLElement>("[data-testid='cv-editor-fake']");
async function click(element: HTMLElement | undefined) {
  expect(element).toBeDefined();
  await act(async () => { element!.click(); });
  await settle();
}
function setValue(element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value")!.set!.call(element, value);
  element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
}
async function submit() {
  await act(async () => { dialog()!.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
  await settle();
}
const field = (label: string) => {
  const target = [...dialog()!.querySelectorAll("label")].find((item) => item.textContent === label)!.getAttribute("for")!;
  return dialog()!.querySelector<HTMLInputElement>(`[id="${target}"]`)!;
};
const radio = (label: string) => [...dialog()!.querySelectorAll("label")].find((item) => item.textContent?.startsWith(label))!.querySelector<HTMLInputElement>("input[type='radio']")!;

beforeEach(() => {
  calls.length = 0;
  downloads.length = 0;
  missingKeys = [];
  rows = [FRONTEND_EN, FRONTEND_CS, AI_EN];
  failRead = false;
  failWrite = null;
  settingsLinks.cs = "";
  settingsLinks.en = "";
  document.documentElement.lang = "en";
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = "";
});

describe("CV section", () => {
  it("shows Open and Download PDF for a saved CV, and Edit with the original for a version without content", async () => {
    await render();
    const cards = [...container.querySelectorAll<HTMLElement>("[data-testid='cv-role']")];
    expect(cards.map((card) => card.querySelector("h2")?.textContent)).toEqual(["Frontend Engineer", "AI-native Software Engineer"]);
    expect(byLabel("Open CV: Frontend Engineer, English")).toBeDefined();
    expect(byLabel("Download PDF: Frontend Engineer, Czech")).toBeDefined();
    expect(cards[0].textContent).toContain("Synthetic Czech note.");
    const english = cards[1].querySelector<HTMLElement>("[data-testid='cv-en']")!;
    expect(english.textContent).toContain("No content yet");
    expect(english.textContent).toContain("Start from an empty template or from a copy of another version.");
    expect(byLabel("Edit: AI-native Software Engineer, English")).toBeDefined();
    expect(byLabel("Download PDF: AI-native Software Engineer, English")).toBeUndefined();
    const original = byLabel("Original in Google Docs: AI-native Software Engineer, English") as HTMLAnchorElement;
    expect(original.getAttribute("href")).toBe(doc("preview-ai-en-000000000000000"));
    expect(original.getAttribute("target")).toBe("_blank");
    // A missing language is shown as missing, with a way to add it.
    expect(cards[1].querySelector<HTMLElement>("[data-testid='cv-cs']")!.textContent).toContain("No Czech version");
    expect(byLabel("Add Czech: AI-native Software Engineer")).toBeDefined();
    expect(container.textContent).toContain("PDFs are made in this browser from the saved CV. Nothing is sent to Google.");
  });

  it("opens the editor on the version and returns when it closes", async () => {
    await render();
    await click(byLabel("Open CV: Frontend Engineer, English"));
    expect(editor()?.dataset.version).toBe("fe-en");
    await click(byLabel("Close editor"));
    expect(editor()).toBeNull();
    await click(byLabel("Edit: AI-native Software Engineer, English"));
    expect(editor()?.dataset.version).toBe("ai-en");
  });

  it("downloads the saved CV as a PDF made in the browser, named by role and language", async () => {
    await render();
    await click(byLabel("Download PDF: Frontend Engineer, Czech"));
    expect(downloads).toHaveLength(1);
    expect(downloads[0].fileName).toBe("CV - Frontend Engineer - CZ.pdf");
    expect(downloads[0].input).toMatchObject({ language: "cs", role: "Frontend Engineer", content: sampleCvCs });
  });

  it("asks before downloading a PDF whose photo or icons did not load", async () => {
    missingKeys = [SAMPLE_PHOTO_KEY, SAMPLE_GITHUB_ICON_KEY];
    await render();
    await click(byLabel("Download PDF: Frontend Engineer, English"));
    expect(downloads).toHaveLength(0);
    expect(dialog()!.textContent).toContain("Some pictures did not load");
    expect(dialog()!.textContent).toContain("These could not be loaded: the photo, the GitHub icon.");
    await click([...dialog()!.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent === "Cancel"));
    expect(downloads).toHaveLength(0);
    await click(byLabel("Download PDF: Frontend Engineer, English"));
    await click([...dialog()!.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent === "Download anyway"));
    expect(downloads).toHaveLength(1);
    expect(downloads[0].fileName).toBe("CV - Frontend Engineer - EN.pdf");
  });

  it("says when a stored CV cannot be read, and only lets it be opened", async () => {
    rows = [version({ id: "broken", role: "Backend Engineer", language: "en", content: { schemaVersion: 2 } })];
    await render();
    expect(container.textContent).toContain("The saved CV cannot be read. Open it to copy what is stored.");
    expect((byLabel("Download PDF: Backend Engineer, English") as HTMLButtonElement).disabled).toBe(true);
    await click(byLabel("Open CV: Backend Engineer, English"));
    expect(editor()?.dataset.version).toBe("broken");
  });

  it("adds the missing language from the empty template and opens it in the editor", async () => {
    await render();
    await click(byLabel("Add Czech: AI-native Software Engineer"));
    expect(field("Role").value).toBe("AI-native Software Engineer");
    expect(dialog()!.querySelector<HTMLSelectElement>("select")!.value).toBe("cs");
    // The English version has no content to copy, so the empty template is chosen and focused.
    expect(radio("Empty template").checked).toBe(true);
    expect(document.activeElement).toBe(radio("Empty template"));
    expect(byLabel("Create and open")).toBeDefined();
    await submit();
    const insert = calls.find((call) => call.op === "insert")!;
    expect(insert.payload).toMatchObject({ role: "AI-native Software Engineer", language: "cs", doc_url: null, note: "", sort_order: 1 });
    // The empty template in Czech: its ids are new, so compare what prints.
    const content = (insert.payload as { content: ReturnType<typeof emptyCvContent> }).content;
    expect(content.header).toEqual(emptyCvContent("cs").header);
    expect(content.sections.map((section) => section.title)).toEqual([null, "ZKUŠENOSTI", "VZDĚLÁNÍ", "ZNALOSTI"]);
    expect(editor()?.dataset.version).toBe("new");
  });

  it("checks the role, an optional link and a second version in the same language, then copies another version", async () => {
    await render();
    await click(byLabel("Add a CV"));
    act(() => setValue(field("Role"), " "));
    act(() => setValue(field("Google Docs link (optional)"), "https://drive.google.com/file/d/preview-fe-xx-000000000000000/view"));
    await submit();
    expect(dialog()!.textContent).toContain("Write the role.");
    expect(dialog()!.textContent).toContain("Paste a Google Docs document link (docs.google.com/document/d/...).");
    act(() => setValue(field("Role"), "frontend engineer "));
    act(() => setValue(field("Google Docs link (optional)"), ""));
    await submit();
    expect(dialog()!.textContent).toContain("This role already has an English version.");
    expect(calls.some((call) => call.op === "insert")).toBe(false);
    act(() => setValue(field("Role"), "Backend Engineer"));
    act(() => radio("Copy of Frontend Engineer, EN").click());
    await submit();
    const insert = calls.find((call) => call.op === "insert")!;
    expect(insert.payload).toMatchObject({ role: "Backend Engineer", language: "en", doc_url: null, sort_order: 2 });
    expect((insert.payload as { content: unknown }).content).toEqual(sampleCvEn);
  });

  it("shows the database's duplicate answer as the same message", async () => {
    failWrite = { code: "23505" };
    rows = [];
    await render();
    await click(container.querySelector<HTMLElement>("[data-testid='cv-empty'] button") ?? undefined);
    act(() => setValue(field("Role"), "Frontend Engineer"));
    await submit();
    expect(dialog()!.textContent).toContain("This role already has an English version.");
  });

  it("changes a version's details without touching its CV", async () => {
    await render();
    await click(byLabel("Details: Frontend Engineer, Czech"));
    expect(dialog()!.textContent).toContain("CV version details");
    expect(dialog()!.textContent).not.toContain("Empty template");
    act(() => setValue(field("Note (optional)"), "Shorter one"));
    await submit();
    const update = calls.find((call) => call.op === "update")!;
    expect(update.payload).toEqual({ role: "Frontend Engineer", language: "cs", doc_url: null, note: "Shorter one", sort_order: 0 });
  });

  it("keeps the Google Docs link of a version without content, which would otherwise hold nothing", async () => {
    await render();
    await click(byLabel("Details: AI-native Software Engineer, English"));
    act(() => setValue(field("Google Docs link"), ""));
    await submit();
    expect(calls.some((call) => call.op === "update")).toBe(false);
    expect(dialog()!.textContent).toContain("Keep the link until this CV has content.");
    // A version with content may drop its link.
    await click([...dialog()!.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent === "Cancel"));
    await click(byLabel("Details: Frontend Engineer, English"));
    act(() => setValue(field("Google Docs link (optional)"), ""));
    await submit();
    expect(calls.find((call) => call.op === "update")?.payload).toMatchObject({ doc_url: null });
  });

  it("removes a version only after confirming", async () => {
    await render();
    await click(byLabel("Remove: Frontend Engineer, Czech"));
    expect(dialog()!.textContent).toContain("The CV and everything in it leave the dashboard. An original in Google Docs stays there.");
    await click([...dialog()!.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent === "Remove"));
    const remove = calls.find((call) => call.op === "delete")!;
    expect(remove.filters).toEqual([["id", "fe-cs"]]);
    expect(container.querySelector("[data-testid='cv-role'] [data-testid='cv-cs']")?.textContent).toContain("No Czech version");
  });

  it("says what to do when there is no CV yet, and adds an old Settings link as a version without content", async () => {
    rows = [];
    settingsLinks.en = "https://docs.google.com/document/d/preview-old-en-000000000000/edit?usp=sharing";
    await render();
    expect(container.querySelector("[data-testid='cv-empty']")?.textContent).toContain("No CV yet. Add one for a role and fill it in here.");
    expect(container.textContent).toContain("Settings still holds an older English CV link.");
    await click(byLabel("Add it as a version"));
    expect(field("Google Docs link").value).toBe(doc("preview-old-en-000000000000"));
    expect(dialog()!.textContent).not.toContain("Empty template");
    act(() => setValue(field("Role"), "Frontend Engineer"));
    await submit();
    expect(calls.find((call) => call.op === "insert")?.payload).toMatchObject({ doc_url: doc("preview-old-en-000000000000"), content: null });
    expect(editor()).toBeNull();
  });

  it("shows a load failure with Try again", async () => {
    failRead = true;
    await render();
    expect(container.querySelector("[role='alert']")?.textContent).toContain("CVs could not be loaded.");
    failRead = false;
    await click(byLabel("Try again"));
    expect(container.querySelectorAll("[data-testid='cv-role']")).toHaveLength(2);
  });

  it("speaks Czech", async () => {
    document.documentElement.lang = "cs";
    await render();
    expect(container.querySelector("h1")?.textContent).toBe("Životopis");
    expect(byLabel("Stáhnout PDF: Frontend Engineer, Angličtina")).toBeDefined();
    expect(byLabel("Otevřít životopis: Frontend Engineer, Čeština")).toBeDefined();
    expect(container.textContent).toContain("Zatím bez obsahu");
    expect(container.textContent).toContain("Česká verze chybí");
  });
});
