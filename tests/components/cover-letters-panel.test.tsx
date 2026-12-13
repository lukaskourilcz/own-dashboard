// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CoverLetter } from "@/lib/cover-letters";
import type { JobApplication, SavedJobPosition } from "@/lib/types";

// The section's only network edge is the Supabase client on `cover_letters`. Synthetic letters only.
type Call = { op: string; payload?: unknown; filters: [string, unknown][] };
const calls: Call[] = [];
let rows: CoverLetter[] = [];
let failRead = false;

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
          const row = { id: `new-${calls.length}`, created_at: "2026-12-13T10:00:00Z", updated_at: "2026-12-13T10:00:00Z", ...payload } as CoverLetter;
          rows = [row, ...rows];
          return { data: row, error: null };
        });
      },
      update: (payload: Record<string, unknown>) => {
        const call: Call = { op: "update", payload, filters: [] };
        calls.push(call);
        return chain(call, () => {
          const row = { ...rows.find((item) => item.id === call.filters[0]?.[1])!, ...payload, updated_at: "2026-12-13T11:00:00Z" } as CoverLetter;
          rows = rows.map((item) => (item.id === row.id ? row : item));
          return { data: row, error: null };
        });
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

import { ConfirmationProvider } from "@/components/ui/confirmation-dialog";
import { CoverLettersPanel, type LetterIntent } from "@/components/panels/cover-letters-panel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const letter = (fields: Partial<CoverLetter> & Pick<CoverLetter, "id" | "title" | "body">): CoverLetter => ({
  company: "", role: "", language: "en", saved_position_id: null, sent_on: null, tags: [], created_at: "2026-11-01T10:00:00Z", updated_at: "2026-11-01T10:00:00Z", ...fields,
});
const NORTHWIND = letter({ id: "l-northwind", title: "Northwind Labs · Frontend Engineer", company: "Northwind Labs", role: "Frontend Engineer", sent_on: "2026-11-18", tags: ["frontend"], body: "Dear Northwind Labs team,\n\nI build calm React interfaces.", updated_at: "2026-11-18T10:00:00Z" });
const CZECH = letter({ id: "l-czech", title: "Ukázková firma · Vývojář", company: "Ukázková firma", role: "Vývojář", language: "cs", saved_position_id: "offer-example", body: "Dobrý den,\n\nrád bych pracoval ve firmě {firma}.", updated_at: "2026-12-01T10:00:00Z" });
const EXAMPLE: SavedJobPosition = {
  id: "offer-example", user_id: "u", listing_id: null, title: "Frontend Developer", company: "Example Studio", url: "https://jobs.example.com/frontend", source: null,
  location: null, description: "We build React products.", cover_letter: "", notes: null, saved_at: "2026-12-10T10:00:00Z", updated_at: "2026-12-10T10:00:00Z",
};
const APPLICATION = {
  id: "app-1", user_id: "u", listing_id: null, title: "Data Analyst", company: "Atlas Retail", url: null, source: null, location: null,
  cover_letter: "Hello Atlas Retail,\n\nI like clear dashboards.", status: "applied", applied_on: "2026-10-02", notes: null,
  created_at: "2026-10-02T10:00:00Z", updated_at: "2026-10-02T10:00:00Z",
} as JobApplication;

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;
const clipboard = vi.fn(async () => undefined);

async function settle() {
  for (let turn = 0; turn < 4; turn += 1) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
}
async function render(intent: LetterIntent | null = null) {
  act(() => root.render(
    <QueryClientProvider client={client}>
      <ConfirmationProvider>
        <CoverLettersPanel savedPositions={[EXAMPLE]} applications={[APPLICATION]} careerStatus={{ ready: true, failed: false }} intent={intent} />
      </ConfirmationProvider>
    </QueryClientProvider>,
  ));
  await settle();
}
const byLabel = (name: string, scope: ParentNode = document.body) =>
  [...scope.querySelectorAll<HTMLElement>("button")].find((item) => (item.getAttribute("aria-label") ?? item.textContent?.trim()) === name);
async function click(element: HTMLElement | undefined) {
  expect(element).toBeDefined();
  await act(async () => { element!.click(); });
  await settle();
}
function setValue(element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value")!.set!.call(element, value);
  element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
}
const field = (label: string) => {
  const target = [...container.querySelectorAll("label")].find((item) => item.textContent === label)!.getAttribute("for")!;
  return container.querySelector<HTMLInputElement>(`[id="${target}"]`)!;
};
const rowTitles = () => [...container.querySelectorAll("[data-testid='cover-letter-row'] button")].map((item) => item.textContent);
const dialog = () => document.body.querySelector<HTMLElement>("[role='dialog'], [role='alertdialog']");

beforeEach(() => {
  calls.length = 0;
  rows = [NORTHWIND, CZECH];
  failRead = false;
  sessionStorage.clear();
  clipboard.mockClear();
  Object.defineProperty(navigator, "clipboard", { value: { writeText: clipboard }, configurable: true });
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

describe("Cover letters", () => {
  it("lists the letters newest first, and filters them by search and language", async () => {
    await render();
    expect(rowTitles()).toEqual(["Ukázková firma · Vývojář", "Northwind Labs · Frontend Engineer"]);
    const rowsText = [...container.querySelectorAll("[data-testid='cover-letter-row']")].map((row) => row.textContent);
    expect(rowsText[0]).toContain("Not sent");
    expect(rowsText[0]).toContain("For an offer: Frontend Developer");
    expect(rowsText[1]).toContain("Sent 18 Nov");
    // A title made of the company and role is not repeated under itself.
    expect(rowsText[1].split("Northwind Labs · Frontend Engineer").length).toBe(2);
    act(() => setValue(field("Search letters"), "react"));
    expect(rowTitles()).toEqual(["Northwind Labs · Frontend Engineer"]);
    act(() => setValue(field("Search letters"), ""));
    await click(byLabel("Czech", container));
    expect(byLabel("Czech", container)?.getAttribute("aria-pressed")).toBe("true");
    expect(rowTitles()).toEqual(["Ukázková firma · Vývojář"]);
    act(() => setValue(field("Search letters"), "northwind"));
    expect(container.textContent).toContain("No letter matches this search.");
  });

  it("opens a letter to copy it, and goes back to the same row", async () => {
    await render();
    await click(byLabel("Northwind Labs · Frontend Engineer", container));
    expect(container.querySelector("[data-testid='cover-letter-body']")?.textContent).toBe(NORTHWIND.body);
    expect(document.activeElement?.tagName).toBe("H2");
    expect(container.textContent).toContain("Tags: frontend");
    await click(byLabel("Copy", container));
    expect(clipboard).toHaveBeenCalledWith(NORTHWIND.body);
    expect(byLabel("Copied", container)).toBeDefined();
    await click(byLabel("All letters", container));
    expect(document.activeElement?.textContent).toBe("Northwind Labs · Frontend Engineer");
  });

  it("adds a pasted letter after checking it, with the title following the company and role", async () => {
    await render();
    await click(byLabel("Add a letter", container));
    await act(async () => { container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    expect(container.textContent).toContain("Write a title.");
    expect(container.textContent).toContain("The letter is empty.");
    act(() => setValue(field("Company"), "Harbour Systems"));
    act(() => setValue(field("Role"), "Backend Engineer"));
    expect(field("Title").value).toBe("Harbour Systems · Backend Engineer");
    act(() => setValue(field("Tags (comma separated)"), "backend, Backend, go"));
    act(() => setValue(field("Text") as unknown as HTMLTextAreaElement, "  Hello Harbour Systems,\n\nI build services.  "));
    await act(async () => { container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    await settle();
    expect(calls.find((call) => call.op === "insert")?.payload).toEqual({
      title: "Harbour Systems · Backend Engineer", company: "Harbour Systems", role: "Backend Engineer", language: "en",
      body: "Hello Harbour Systems,\n\nI build services.", saved_position_id: null, sent_on: null, tags: ["backend", "go"],
    });
    expect(container.querySelector("[data-testid='cover-letter-body']")?.textContent).toBe("Hello Harbour Systems,\n\nI build services.");
    expect(sessionStorage.length).toBe(0);
  });

  it("edits a letter and deletes one only after confirming", async () => {
    await render();
    await click(byLabel("Northwind Labs · Frontend Engineer", container));
    await click(byLabel("Edit", container));
    expect(field("Title").value).toBe(NORTHWIND.title);
    act(() => setValue(field("Title"), "Northwind, short version"));
    await act(async () => { container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    await settle();
    const update = calls.find((call) => call.op === "update")!;
    expect(update.filters).toEqual([["id", "l-northwind"]]);
    expect(update.payload).toMatchObject({ title: "Northwind, short version", tags: ["frontend"], sent_on: "2026-11-18" });
    await click(byLabel("Delete", container));
    expect(dialog()?.textContent).toContain("Delete this letter?");
    await click(byLabel("Cancel", dialog()!));
    expect(calls.some((call) => call.op === "delete")).toBe(false);
    await click(byLabel("Delete", container));
    await click([...dialog()!.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent === "Delete"));
    expect(calls.find((call) => call.op === "delete")?.filters).toEqual([["id", "l-northwind"]]);
    expect(rowTitles()).toEqual(["Ukázková firma · Vývojář"]);
  });

  it("keeps an unfinished letter for this tab and offers to continue or discard it", async () => {
    await render();
    await click(byLabel("Add a letter", container));
    act(() => setValue(field("Text") as unknown as HTMLTextAreaElement, "Half a letter"));
    act(() => root.unmount());
    root = createRoot(container);
    await render();
    expect(container.textContent).toContain("You have an unfinished letter.");
    await click(byLabel("Continue", container));
    expect((field("Text") as unknown as HTMLTextAreaElement).value).toBe("Half a letter");
    // Leaving a restored draft asks first.
    await click(byLabel("Cancel", container));
    expect(dialog()?.textContent).toContain("Discard this letter?");
    await click([...dialog()!.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent === "Discard"));
    expect(container.textContent).not.toContain("You have an unfinished letter.");
    expect(sessionStorage.length).toBe(0);
  });

  it("lists letters stored with applications and adds one to the letters", async () => {
    await render();
    const toggle = [...container.querySelectorAll<HTMLButtonElement>("button[aria-expanded]")].find((item) => item.textContent?.endsWith("Letters stored with applications and offers (1)"));
    expect(toggle?.getAttribute("aria-expanded")).toBe("false");
    await click(toggle);
    expect(container.querySelector("[data-testid='stored-letter']")?.textContent).toContain("Atlas Retail · Data Analyst");
    await click(byLabel("Add to my letters: Atlas Retail · Data Analyst", container));
    expect(calls.find((call) => call.op === "insert")?.payload).toMatchObject({
      title: "Atlas Retail · Data Analyst", company: "Atlas Retail", role: "Data Analyst", body: APPLICATION.cover_letter, sent_on: "2026-10-02",
    });
    expect(container.querySelector("[data-testid='stored-letter']")?.textContent).toContain("In your letters");
  });

  it("opens the composer for an offer from Dev jobs", async () => {
    await render({ compose: "offer-example" });
    expect(container.querySelector("h2")?.textContent).toBe("Compose a new letter");
    expect(container.querySelector<HTMLSelectElement>("select")!.value).toBe("offer-example");
  });

  it("shows a load failure with Try again, and an empty list", async () => {
    failRead = true;
    await render();
    expect(container.querySelector("[role='alert']")?.textContent).toContain("Letters could not be loaded.");
    failRead = false;
    rows = [];
    await click(byLabel("Try again", container));
    expect(container.querySelector("[data-testid='letters-empty']")?.textContent).toContain("No letter yet.");
  });

  it("speaks Czech", async () => {
    document.documentElement.lang = "cs";
    await render();
    expect(container.querySelector("h1")?.textContent).toBe("Motivační dopis");
    expect(byLabel("Složit nový dopis", container)).toBeDefined();
    expect(container.textContent).toContain("2 dopisy");
  });
});
