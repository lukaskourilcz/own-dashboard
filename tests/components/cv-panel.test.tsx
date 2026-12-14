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
        return chain(call, () => (failWrite ? { data: null, error: failWrite } : { data: { id: "new", created_at: "2026-12-13T10:00:00Z", updated_at: "2026-12-13T10:00:00Z", ...payload }, error: null }));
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

// The old Settings links, as the preference store would hold them.
const settingsLinks = { cs: "", en: "" };
vi.mock("@/lib/use-prefs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/use-prefs")>()),
  useCvLinks: () => ({ ...settingsLinks, setCs: () => undefined, setEn: () => undefined }),
}));

import { ConfirmationProvider } from "@/components/ui/confirmation-dialog";
import { CvPanel } from "@/components/panels/cv-panel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const doc = (id: string) => `https://docs.google.com/document/d/${id}/edit`;
const version = (fields: Partial<CvVersion> & Pick<CvVersion, "id" | "role" | "language">): CvVersion => ({
  doc_url: doc(`preview-${fields.id}-000000000000000`), content: null, note: "", sort_order: 0, created_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-01T10:00:00Z", ...fields,
});
const FRONTEND_EN = version({ id: "fe-en", role: "Frontend Engineer", language: "en" });
const FRONTEND_CS = version({ id: "fe-cs", role: "Frontend Engineer", language: "cs", note: "Synthetic Czech note." });
const AI_EN = version({ id: "ai-en", role: "AI-native Software Engineer", language: "en", sort_order: 1 });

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

beforeEach(() => {
  calls.length = 0;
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
  it("shows one card per role with English and Czech side by side, and the Docs and PDF links in a new tab", async () => {
    await render();
    const cards = [...container.querySelectorAll<HTMLElement>("[data-testid='cv-role']")];
    expect(cards.map((card) => card.querySelector("h2")?.textContent)).toEqual(["Frontend Engineer", "AI-native Software Engineer"]);
    const open = byLabel("Open in Google Docs: Frontend Engineer, English") as HTMLAnchorElement;
    expect(open.getAttribute("href")).toBe(doc("preview-fe-en-000000000000000"));
    expect(open.getAttribute("target")).toBe("_blank");
    const pdf = byLabel("Download PDF: Frontend Engineer, Czech") as HTMLAnchorElement;
    expect(pdf.getAttribute("href")).toBe("https://docs.google.com/document/d/preview-fe-cs-000000000000000/export?format=pdf");
    expect(cards[0].textContent).toContain("Synthetic Czech note.");
    // A missing language is shown as missing, with a way to add it.
    const czech = cards[1].querySelector<HTMLElement>("[data-testid='cv-cs']")!;
    expect(czech.textContent).toContain("No Czech version");
    expect(byLabel("Add Czech: AI-native Software Engineer")).toBeDefined();
    expect(container.textContent).toContain("The PDF downloads through your Google sign-in in this browser.");
  });

  it("adds the missing language with the role and language already set", async () => {
    await render();
    await click(byLabel("Add Czech: AI-native Software Engineer"));
    expect(field("Role").value).toBe("AI-native Software Engineer");
    expect(dialog()!.querySelector<HTMLSelectElement>("select")!.value).toBe("cs");
    // The role and language are known, so the cursor waits in the link field.
    expect(document.activeElement).toBe(field("Google Docs link"));
    act(() => setValue(field("Google Docs link"), "https://docs.google.com/document/u/0/d/preview-ai-cs-0000000000000/edit?usp=sharing"));
    await submit();
    const insert = calls.find((call) => call.op === "insert")!;
    expect(insert.payload).toEqual({ role: "AI-native Software Engineer", language: "cs", doc_url: doc("preview-ai-cs-0000000000000"), note: "", sort_order: 1 });
    expect(dialog()).toBeNull();
  });

  it("checks the role, the link and a second version in the same language before saving", async () => {
    await render();
    await click(byLabel("Add a CV"));
    // The existing versions are offered as Google's own copy pages.
    const copy = byLabel("Make a copy in Google Docs: Frontend Engineer, English") as HTMLAnchorElement;
    expect(copy.getAttribute("href")).toBe("https://docs.google.com/document/d/preview-fe-en-000000000000000/copy");
    await submit();
    expect(dialog()!.textContent).toContain("Write the role.");
    expect(dialog()!.textContent).toContain("Paste a Google Docs document link (docs.google.com/document/d/...).");
    act(() => setValue(field("Role"), "frontend engineer "));
    act(() => setValue(field("Google Docs link"), "https://drive.google.com/file/d/preview-fe-xx-000000000000000/view"));
    await submit();
    expect(dialog()!.textContent).toContain("This role already has an English version.");
    expect(dialog()!.textContent).toContain("Paste a Google Docs document link");
    expect(calls.some((call) => call.op === "insert")).toBe(false);
    act(() => setValue(field("Role"), "Backend Engineer"));
    act(() => setValue(field("Google Docs link"), doc("preview-be-en-000000000000000")));
    await submit();
    expect(calls.find((call) => call.op === "insert")?.payload).toMatchObject({ role: "Backend Engineer", language: "en", sort_order: 2 });
  });

  it("shows the database's duplicate answer as the same message", async () => {
    failWrite = { code: "23505" };
    rows = [];
    await render();
    await click(container.querySelector<HTMLElement>("[data-testid='cv-empty'] button") ?? undefined);
    act(() => setValue(field("Role"), "Frontend Engineer"));
    act(() => setValue(field("Google Docs link"), doc("preview-fe-en-000000000000000")));
    await submit();
    expect(dialog()!.textContent).toContain("This role already has an English version.");
  });

  it("removes a version only after confirming, and only the link", async () => {
    await render();
    await click(byLabel("Remove: Frontend Engineer, Czech"));
    expect(dialog()!.textContent).toContain("Only the link leaves the dashboard. The document stays in Google Docs.");
    await click([...dialog()!.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent === "Remove"));
    const remove = calls.find((call) => call.op === "delete")!;
    expect(remove.filters).toEqual([["id", "fe-cs"]]);
    expect(container.querySelector("[data-testid='cv-role'] [data-testid='cv-cs']")?.textContent).toContain("No Czech version");
  });

  it("says what to do when there is no CV yet, and offers an old Settings link", async () => {
    rows = [];
    settingsLinks.en = "https://docs.google.com/document/d/preview-old-en-000000000000/edit?usp=sharing";
    await render();
    expect(container.querySelector("[data-testid='cv-empty']")?.textContent).toContain("No CV yet. Make a copy of your CV in Google Docs for one role");
    expect(container.textContent).toContain("Settings still holds an older English CV link.");
    await click(byLabel("Add it as a version"));
    expect(field("Google Docs link").value).toBe(doc("preview-old-en-000000000000"));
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
    expect(container.textContent).toContain("Česká verze chybí");
  });
});
