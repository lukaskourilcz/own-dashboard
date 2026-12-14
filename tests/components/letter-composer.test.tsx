// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CoverLetter } from "@/lib/cover-letters";
import type { JobApplication, SavedJobPosition } from "@/lib/types";

vi.mock("@/components/ui/select", () => ({
  SimpleSelect: ({ value, onValueChange, options, id }: { value: string; onValueChange: (value: string) => void; options: { value: string; label: string }[]; id?: string }) => (
    <select id={id} value={value} onChange={(event) => onValueChange(event.target.value)}>
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  ),
}));

import { composerStart, LetterComposer } from "@/components/career/letter-composer";
import { readDraft } from "@/components/career/letter-draft";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Synthetic companies and letters only.
const letter = (fields: Partial<CoverLetter> & Pick<CoverLetter, "id" | "title" | "company" | "role" | "body">): CoverLetter => ({
  language: "en", saved_position_id: null, sent_on: null, tags: [], created_at: "2026-11-01T10:00:00Z", updated_at: "2026-11-01T10:00:00Z", ...fields,
});
const NORTHWIND = letter({
  id: "l-northwind", title: "Northwind Labs · Frontend Engineer", company: "Northwind Labs", role: "Frontend Engineer", sent_on: "2026-11-18",
  body: "Dear Northwind Labs team,\n\nI am applying for the Frontend Engineer role at Northwind Labs. I build calm React interfaces.\n\nI shipped a design system used by four teams.\n\nBest regards,\nAlex Preview",
});
const ATLAS = letter({
  id: "l-atlas", title: "Atlas Retail · Data Analyst", company: "Atlas Retail", role: "Data Analyst", sent_on: "2026-12-01",
  body: "Hello Atlas Retail,\n\nI shipped a design system used by four teams.\n\nI like clear dashboards.",
});
const CZECH = letter({ id: "l-czech", title: "Harbour Systems · Vývojář", company: "Harbour Systems", role: "Vývojář", language: "cs", body: "Dobrý den,\n\nhlásím se na pozici {pozice} ve firmě {firma}." });
const offer = (fields: Partial<SavedJobPosition> & Pick<SavedJobPosition, "id" | "title" | "company">): SavedJobPosition => ({
  user_id: "u", listing_id: null, url: `https://jobs.example.com/${fields.id}`, source: null, location: null, description: "We build React products for calm teams.",
  cover_letter: "", notes: "72% match. Ask about the team size.", saved_at: "2026-12-10T10:00:00Z", updated_at: "2026-12-10T10:00:00Z", ...fields,
});
const EXAMPLE = offer({ id: "offer-example", title: "Frontend Developer", company: "Example Studio" });
const CZECH_OFFER = offer({ id: "offer-czech", title: "Vývojář", company: "Ukázková firma", description: "Hledáme vývojáře, který se nebojí převzít zodpovědnost za uživatelské rozhraní.", notes: null });
const APPLICATIONS: JobApplication[] = [];

let container: HTMLDivElement;
let root: Root;
const saved: unknown[] = [];
const clipboard = vi.fn(async () => undefined);

async function render(start = composerStart(EXAMPLE, "en"), letters = [NORTHWIND, ATLAS, CZECH]) {
  await act(async () => root.render(
    <LetterComposer
      offers={[EXAMPLE, CZECH_OFFER]}
      allOffers={[EXAMPLE, CZECH_OFFER]}
      letters={letters}
      applications={APPLICATIONS}
      initial={start}
      onSave={async (input) => { saved.push(input); return { ...letter({ id: "saved", title: input.title, company: input.company, role: input.role, body: input.body }), ...input }; }}
      onSaved={() => undefined}
      onCancel={() => undefined}
    />,
  ));
}
const byLabel = (name: string) =>
  [...container.querySelectorAll<HTMLElement>("button")].find((item) => (item.getAttribute("aria-label") ?? item.textContent?.trim()) === name);
async function click(name: string) {
  const element = byLabel(name);
  expect(element, name).toBeDefined();
  await act(async () => { element!.click(); });
}
const letterTexts = () => [...container.querySelectorAll<HTMLTextAreaElement>("[data-paragraph] textarea")].map((area) => area.value);
const status = () => [...container.querySelectorAll("[role='status']")].map((item) => item.textContent).join(" ");
function setValue(element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value")!.set!.call(element, value);
  element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
}

beforeEach(() => {
  saved.length = 0;
  clipboard.mockClear();
  sessionStorage.clear();
  Object.defineProperty(navigator, "clipboard", { value: { writeText: clipboard }, configurable: true });
  document.documentElement.lang = "en";
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("composing a letter from the owner's own letters", () => {
  it("groups paragraphs by letter, closest role first, and lists a shared paragraph once", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-13T10:00:00Z") });
    await render();
    vi.useRealTimers();
    const groups = [...container.querySelectorAll("[data-testid='composer-group']")];
    expect(groups.map((group) => group.querySelector("button")?.textContent)).toEqual([
      "›Northwind Labs · Frontend Engineer18 Nov",
      "›Atlas Retail · Data Analyst1 Dec",
    ]);
    // Only the first letter is open; the paragraph both letters share says so.
    expect(groups[0].querySelector("button")?.getAttribute("aria-expanded")).toBe("true");
    expect(groups[1].querySelector("button")?.getAttribute("aria-expanded")).toBe("false");
    expect(groups[0].textContent).toContain("Used in letters: 2");
    // The offer's note is shown under the target, without the match line.
    expect(container.textContent).toContain("Ask about the team size.");
    expect(container.textContent).not.toContain("72% match");
  });

  it("adds a paragraph with the old company and role replaced by the target's", async () => {
    await render();
    await click("Add paragraph 2 from Northwind Labs · Frontend Engineer");
    expect(letterTexts()).toEqual(["I am applying for the Frontend Developer role at Example Studio. I build calm React interfaces."]);
    expect(status()).toContain("Paragraph added to your letter.");
    expect(byLabel("Add paragraph 2 from Northwind Labs · Frontend Engineer")?.textContent).toBe("Added");
    expect(readDraft()).toMatchObject({ kind: "compose", offerId: "offer-example", paragraphs: letterTexts() });
  });

  it("uses a whole letter, moves and removes paragraphs with announcements, and keeps focus on the moved paragraph", async () => {
    await render();
    await click("Use whole letter: Northwind Labs · Frontend Engineer");
    expect(letterTexts()).toHaveLength(4);
    expect(letterTexts()[0]).toBe("Dear Example Studio team,");
    expect(status()).toContain("4 paragraphs added to your letter.");
    await click("Move down: paragraph 1");
    expect(letterTexts()[1]).toBe("Dear Example Studio team,");
    expect(status()).toContain("Paragraph moved to position 2.");
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Move down: paragraph 2");
    await click("Move up: paragraph 2");
    expect(letterTexts()[0]).toBe("Dear Example Studio team,");
    // At the top edge, focus moves to the control that still works.
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Move down: paragraph 1");
    expect(byLabel("Move up: paragraph 1")?.hasAttribute("disabled")).toBe(true);
    await click("Remove: paragraph 1");
    expect(letterTexts()).toHaveLength(3);
    expect(status()).toContain("Paragraph 1 removed.");
    expect(document.activeElement).toBe(container.querySelector("[data-paragraph] textarea"));
  });

  it("copies and saves the letter with paragraphs separated by blank lines, linked to the offer", async () => {
    await render();
    await click("Add paragraph 2 from Northwind Labs · Frontend Engineer");
    await click("Add paragraph 3 from Northwind Labs · Frontend Engineer");
    await click("Copy letter");
    const text = "I am applying for the Frontend Developer role at Example Studio. I build calm React interfaces.\n\nI shipped a design system used by four teams.";
    expect(clipboard).toHaveBeenCalledWith(text);
    await click("Save as new letter");
    expect(saved).toEqual([{
      title: "Example Studio · Frontend Developer", company: "Example Studio", role: "Frontend Developer", language: "en",
      body: text, saved_position_id: "offer-example", sent_on: null, tags: [], universal_track: null,
    }]);
  });

  it("titles a letter without company and role by its date, not by the screen heading", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-13T10:00:00Z") });
    try {
      await render({ ...composerStart(null, "en") });
      await click("Add an empty paragraph");
      act(() => setValue(container.querySelector<HTMLTextAreaElement>("[data-paragraph] textarea")!, "A synthetic paragraph."));
      await click("Save as new letter");
      expect(saved).toHaveLength(1);
      expect((saved[0] as { title: string }).title).toBe("Letter 13 Dec 2026");
    } finally {
      vi.useRealTimers();
    }
  });

  it("warns when the letter still names another company", async () => {
    await render();
    await click("Add an empty paragraph");
    const area = container.querySelector<HTMLTextAreaElement>("[data-paragraph] textarea")!;
    expect(document.activeElement).toBe(area);
    act(() => setValue(area, "I admired the work of Northwind Labs."));
    expect(status()).toContain("The letter names another company: Northwind Labs (paragraph 1).");
  });

  it("keeps placeholders for a typed company until it is known, then fills them", async () => {
    await render({ ...composerStart(null, "cs") });
    expect(container.querySelector<HTMLSelectElement>("select")!.value).toBe("other");
    await click("Add paragraph 2 from Harbour Systems · Vývojář");
    expect(letterTexts()).toEqual(["hlásím se na pozici {pozice} ve firmě {firma}."]);
    expect(status()).toContain("Some placeholders have no value");
    const [company, role] = [...container.querySelectorAll<HTMLInputElement>("input:not([type='search'])")];
    act(() => setValue(company, "Ukázka"));
    act(() => setValue(role, "Tester"));
    await act(async () => { role.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });
    expect(letterTexts()).toEqual(["hlásím se na pozici Tester ve firmě Ukázka."]);
    expect(status()).not.toContain("Some placeholders have no value");
  });

  it("guesses the language from the offer and offers the portfolio when there is no letter in it", async () => {
    await render(composerStart(CZECH_OFFER, "en"), [NORTHWIND]);
    expect(container.querySelectorAll<HTMLSelectElement>("select")[1].value).toBe("cs");
    expect(container.textContent).toContain("No Czech paragraphs yet. Add a letter first.");
    const portfolio = container.querySelector("[data-testid='composer-portfolio']")!;
    expect(portfolio.querySelector("button")?.getAttribute("aria-expanded")).toBe("true");
  });

  it("speaks Czech", async () => {
    document.documentElement.lang = "cs";
    await render();
    expect(container.querySelector("h2")?.textContent).toBe("Složit nový dopis");
    expect(byLabel("Použít celý dopis: Northwind Labs · Frontend Engineer")).toBeDefined();
  });
});

describe("universal letters in the composer", () => {
  // One universal letter per track and language (synthetic), with placeholders.
  const universal = (id: string, universal_track: "fullstack" | "frontend" | "ai", language: "en" | "cs", body: string) =>
    letter({ id, title: `Universal ${universal_track} ${language}`, company: "", role: "", language, body, universal_track, updated_at: "2026-12-14T08:00:00Z" });
  const FRONTEND_EN = universal("u-fe-en", "frontend", "en", "Hello {company} team,\n\nI would like to join you as {role}.\n\nKeyboard first, always.");
  const FRONTEND_CS = universal("u-fe-cs", "frontend", "cs", "Dobrý den,\n\nrád bych ve firmě {firma} pracoval jako {pozice}.");
  const AI_EN = universal("u-ai-en", "ai", "en", "Hello {company},\n\nI build agents for {role} work.");
  const LETTERS = [NORTHWIND, ATLAS, CZECH, FRONTEND_EN, FRONTEND_CS, AI_EN];
  const groupTitles = () => [...container.querySelectorAll("[data-testid='composer-group'] button[aria-expanded] .block:first-child")].map((item) => item.textContent);

  it("offers the universal letter of the offer's track and language first, labelled by its track", async () => {
    await render(composerStart(EXAMPLE, "en"), LETTERS);
    // Frontend Developer is a Frontend offer; the other universal letter in English keeps its usual place.
    expect(groupTitles()).toEqual(["Universal: Frontend", "Northwind Labs · Frontend Engineer", "Universal: AI", "Atlas Retail · Data Analyst"]);
    expect(container.querySelector("[data-testid='composer-group'] button")?.getAttribute("aria-expanded")).toBe("true");
    await click("Use whole letter: Universal: Frontend");
    // Its placeholders are filled from the offer.
    expect(letterTexts()).toEqual(["Hello Example Studio team,", "I would like to join you as Frontend Developer.", "Keyboard first, always."]);
    expect(status()).not.toContain("names another company");
  });

  it("follows the letter's language and the typed role's track for another company", async () => {
    await render({ ...composerStart(null, "en") }, LETTERS);
    const [, role] = [...container.querySelectorAll<HTMLInputElement>("input:not([type='search'])")];
    act(() => setValue(role, "React Developer"));
    expect(groupTitles()[0]).toBe("Universal: Frontend");
    // Northwind shares "Engineer" with the role, but the AI universal letter leads for an AI role.
    act(() => setValue(role, "Machine Learning Engineer"));
    expect(groupTitles()[0]).toBe("Universal: AI");
    expect(groupTitles()[1]).toBe("Northwind Labs · Frontend Engineer");
    const language = container.querySelectorAll<HTMLSelectElement>("select")[1];
    act(() => setValue(language, "cs"));
    act(() => setValue(role, "React vývojář"));
    expect(groupTitles()).toEqual(["Universal: Frontend", "Harbour Systems · Vývojář"]);
  });

  it("keeps the other-company warning for a universal letter's paragraphs", async () => {
    await render(composerStart(EXAMPLE, "en"), LETTERS);
    await click("Use whole letter: Universal: Frontend");
    const first = container.querySelector<HTMLTextAreaElement>("[data-paragraph] textarea")!;
    act(() => setValue(first, "Hello Example Studio team, and hello Northwind Labs."));
    expect(status()).toContain("The letter names another company: Northwind Labs (paragraph 1).");
  });
});
