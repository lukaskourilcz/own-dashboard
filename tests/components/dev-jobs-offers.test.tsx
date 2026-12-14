// @vitest-environment happy-dom
import { act, useMemo, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { JobApplication, SavedJobPosition } from "@/lib/types";

// The screens' only network edge is the Supabase client: table updates and the application RPC.
type Call = { table?: string; rpc?: string; payload: unknown; filters: [string, unknown][] };
const calls: Call[] = [];
let failNext = false;
// Rows a read of `cover_letters` returns (synthetic).
let letterRows: Record<string, unknown>[] = [];
let failLetterUpdate = false;
// The row `update_job_application_progress` answers with, built from its arguments (synthetic).
let progressRow: ((args: Record<string, unknown>) => unknown) | null = null;
const toastApi = vi.hoisted(() => ({ ok: vi.fn(), err: vi.fn(), info: vi.fn() }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => toastApi }));

function builder(call: Call, result: () => { data: unknown; error: unknown }) {
  const chain: Record<string, unknown> = {};
  chain.eq = (column: string, value: unknown) => { call.filters.push([column, value]); return chain; };
  chain.ilike = (column: string, value: unknown) => { call.filters.push([`ilike:${column}`, value]); return chain; };
  chain.not = (column: string, operator: string, value: unknown) => { call.filters.push([`not:${column}:${operator}`, value]); return chain; };
  chain.is = (column: string, value: unknown) => { call.filters.push([`is:${column}`, value]); return chain; };
  chain.in = (column: string, value: unknown) => { call.filters.push([`in:${column}`, value]); return chain; };
  chain.order = () => chain;
  chain.limit = () => chain;
  chain.select = () => chain;
  chain.single = () => Promise.resolve(result());
  chain.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => Promise.resolve(result()).then(resolve, reject);
  return chain;
}

/** A read keeps the rows its filters keep, the way PostgREST would. */
function kept(row: Record<string, unknown>, [column, value]: [string, unknown]): boolean {
  const [kind, name] = column.includes(":") ? column.split(":") : ["eq", column];
  if (kind === "ilike") {
    const source = String(value).replace(/\\(.)|([%_])|([.*+?^${}()|[\]\\])/g, (_, escaped, wild, special) =>
      escaped ? escaped.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : wild ? (wild === "%" ? ".*" : ".") : `\\${special}`);
    return new RegExp(`^${source}$`, "is").test(String(row[name] ?? ""));
  }
  if (kind === "not") return row[name] !== null && row[name] !== undefined;
  if (kind === "in") return (value as unknown[]).includes(row[name]);
  if (kind === "is") return (row[name] ?? null) === value;
  return row[name] === value;
}

function outcome(data: unknown) {
  return () => {
    if (failNext) { failNext = false; return { data: null, error: { message: "failed" } }; }
    return { data, error: null };
  };
}

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    from: (table: string) => ({
      select: () => {
        const call: Call = { table, payload: "select", filters: [] };
        return builder(call, () => ({ data: letterRows.filter((row) => call.filters.every((filter) => kept(row, filter))), error: null }));
      },
      update: (payload: Record<string, unknown>) => {
        const call: Call = { table, payload, filters: [] };
        calls.push(call);
        if (table === "cover_letters" && failLetterUpdate) return builder(call, () => ({ data: null, error: { message: "failed" } }));
        return builder(call, outcome(null));
      },
      upsert: (payload: Record<string, unknown>) => {
        const call: Call = { table, payload, filters: [] };
        calls.push(call);
        return builder(call, outcome({ id: "new-offer", saved_at: "2026-12-01T10:00:00Z", cover_letter: "", notes: null, listing_id: null, source: "manual", ...payload }));
      },
    }),
    rpc: (name: string, args: Record<string, unknown>) => {
      const call: Call = { rpc: name, payload: args, filters: [] };
      calls.push(call);
      if (name === "update_job_application_progress") return Promise.resolve(outcome(progressRow?.(args) ?? null)());
      const body = args.p_payload as Record<string, unknown>;
      return Promise.resolve(outcome({ ...body, id: "sent-new", user_id: "u1", request_id: args.p_request_id, status: "applied", cover_letter: body.cover_letter ?? "", created_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-01T10:00:00Z" })());
    },
  }),
}));

// Radix Select needs layout APIs happy-dom lacks; a native select keeps the value contract.
vi.mock("@/components/ui/select", () => ({
  SimpleSelect: ({ value, onValueChange, options, id, "aria-label": label }: {
    value: string; onValueChange: (value: string) => void; options: { value: string; label: string }[]; id?: string; "aria-label"?: string;
  }) => (
    <select id={id} aria-label={label} value={value} onChange={(event) => onValueChange(event.target.value)}>
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  ),
}));

import { ConfirmationProvider } from "@/components/ui/confirmation-dialog";
import { OfferList } from "@/components/career/offer-list";
import { MarkAppliedDialog } from "@/components/career/mark-applied-dialog";
import { SentApplications } from "@/components/career/sent-applications";
import { AddOfferView, DismissedOffersView } from "@/components/career/dev-jobs-more";
import { formatOfferDate, pragueToday, unansweredOffers } from "@/lib/jobs/offers";
import { writeTrackChoice } from "@/components/career/use-track-choice";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const READY = { ready: true, failed: false };
let container: HTMLDivElement;
let root: Root;
let client: QueryClient;

function offer(id: string, patch: Partial<SavedJobPosition> = {}): SavedJobPosition {
  return {
    id,
    user_id: "u1",
    listing_id: null,
    title: `Role ${id}`,
    company: `Company ${id}`,
    url: `https://jobs.example/${id}`,
    source: "research",
    location: "Praha",
    description: null,
    cover_letter: "",
    notes: null,
    saved_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-01T10:00:00Z",
    ...patch,
  };
}

function application(id: string, patch: Partial<JobApplication> = {}): JobApplication {
  return {
    id,
    user_id: "u1",
    listing_id: null,
    title: `Sent role ${id}`,
    company: `Sent company ${id}`,
    url: `https://jobs.example/sent/${id}`,
    source: "manual",
    location: null,
    cover_letter: "",
    status: "applied",
    applied_on: "2026-11-20",
    notes: null,
    created_at: "2026-11-20T10:00:00Z",
    updated_at: "2026-11-20T10:00:00Z",
    ...patch,
  };
}

// The three share one track, so every row shows under the default Fullstack track; the track tests use their own.
const EXAMPLE = offer("a", {
  title: "Senior Frontend Engineer",
  company: "Example Studio",
  match_score: 88,
  cover_letter_url: "https://docs.google.com/document/d/preview-letter-000000000/edit",
  track: "fullstack",
});
const LUMEN = offer("b", { title: "AI Product Engineer", company: "Lumen Labs", notes: "74% match. Lead with the design system work.", track: "fullstack" });
const QUIET = offer("c", { title: "React Engineer", company: "Quiet Forest", readiness: "needs_review", track: "fullstack" });

function render(node: React.ReactNode) {
  act(() => root.render(<QueryClientProvider client={client}><ConfirmationProvider>{node}</ConfirmationProvider></QueryClientProvider>));
}

async function settle() {
  for (let turn = 0; turn < 3; turn += 1) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
}

/** Lets queries and mutations finish: a few turns of the event loop until the check holds. */
async function until(check: () => boolean) {
  for (let turn = 0; turn < 20 && !check(); turn += 1) await settle();
  expect(check()).toBe(true);
}

const rows = () => [...container.querySelectorAll<HTMLElement>("[data-testid='dev-jobs-offer']")];
const button = (scope: ParentNode, name: string) =>
  [...scope.querySelectorAll<HTMLButtonElement>("button")].find((item) => (item.getAttribute("aria-label") ?? item.textContent?.trim()) === name);
const dialog = () => document.body.querySelector<HTMLElement>("[role='dialog']");

function setValue(element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value")!.set!.call(element, value);
  element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
}

async function submit(form: HTMLFormElement) {
  await act(async () => { form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
  await settle();
}

beforeEach(() => {
  calls.length = 0;
  failNext = false;
  letterRows = [];
  failLetterUpdate = false;
  progressRow = null;
  toastApi.ok.mockClear();
  toastApi.err.mockClear();
  document.documentElement.lang = "en";
  // Every test starts on the default track with empty storage (Node's own localStorage is off without a file).
  vi.stubGlobal("localStorage", new Storage());
  writeTrackChoice("fullstack");
  localStorage.clear();
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("Dev jobs offers not applied for", () => {
  it("shows the logo, the ad link in a new tab, the chance and the two decisions on every row", () => {
    render(<OfferList offers={[EXAMPLE, LUMEN, QUIET]} status={READY} onRetry={() => undefined} setSavedPositions={() => undefined} setApplications={() => undefined} />);
    expect(container.querySelector("h2")?.textContent).toBe("Not applied yet (3)");
    const [first, second, third] = rows();
    const link = first.querySelector<HTMLAnchorElement>("a[data-offer-title]")!;
    expect(link.getAttribute("href")).toBe("https://jobs.example/a");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noreferrer");
    expect(link.getAttribute("aria-label")).toBe("Senior Frontend Engineer at Example Studio, opens the job ad in a new tab");
    expect(first.querySelector("[data-testid='company-logo']")?.textContent).toBe("ES");
    expect(first.textContent).toContain("88% chance");
    expect(first.textContent).toContain("88% chance of getting the role");
    expect(first.querySelector<HTMLAnchorElement>("a[aria-label^='Letter in Drive']")?.getAttribute("href")).toBe(EXAMPLE.cover_letter_url);
    expect(button(first, "Mark as applied: Senior Frontend Engineer")).toBeDefined();
    expect(button(first, "Dismiss Senior Frontend Engineer")).toBeDefined();

    // The score read from the notes; the note shows without its score sentence.
    expect(second.textContent).toContain("74% chance");
    expect(second.textContent).toContain("Lead with the design system work.");
    expect(second.textContent).not.toContain("74% match.");
    expect(second.querySelector("a[aria-label^='Letter in Drive']")).toBeNull();

    expect(third.textContent).toContain("No score");
    expect(third.textContent).toContain("Needs a check");
    expect(third.querySelectorAll("button")).toHaveLength(2);
  });

  it("writes the chance the Czech way", () => {
    document.documentElement.lang = "cs";
    render(<OfferList offers={[EXAMPLE]} status={READY} onRetry={() => undefined} setSavedPositions={() => undefined} setApplications={() => undefined} />);
    expect(container.querySelector("h2")?.textContent).toBe("Zatím bez přihlášky (1)");
    expect(rows()[0].textContent).toMatch(/88\s%\sšance/);
    expect(button(rows()[0], "Skrýt Senior Frontend Engineer")).toBeDefined();
  });

  it("shows ten offers, then all of them on request", () => {
    const many = Array.from({ length: 12 }, (_, index) => offer(String(index + 10), { match_score: 90 - index }));
    render(<OfferList offers={many} status={READY} onRetry={() => undefined} setSavedPositions={() => undefined} setApplications={() => undefined} />);
    expect(rows()).toHaveLength(10);
    const more = button(container, "Show all 12")!;
    expect(more.getAttribute("aria-expanded")).toBe("false");
    act(() => more.click());
    expect(rows()).toHaveLength(12);
    expect(button(container, "Show fewer")).toBeDefined();
  });

  it("says when offers load, fail or are all answered", () => {
    const onRetry = vi.fn();
    render(<OfferList offers={[]} status={{ ready: false, failed: false }} onRetry={onRetry} setSavedPositions={() => undefined} setApplications={() => undefined} />);
    expect(container.querySelector("[role='status']")?.textContent).toBe("Loading offers…");
    render(<OfferList offers={[]} status={{ ready: false, failed: true }} onRetry={onRetry} setSavedPositions={() => undefined} setApplications={() => undefined} />);
    expect(container.querySelector("[role='alert']")?.textContent).toContain("Offers could not be loaded.");
    act(() => button(container, "Try again")!.click());
    expect(onRetry).toHaveBeenCalledOnce();
    render(<OfferList offers={[]} status={READY} onRetry={onRetry} setSavedPositions={() => undefined} setApplications={() => undefined} />);
    expect(container.textContent).toContain("No offer is waiting for an application.");
  });

  it("dismisses an offer by storing the time only, and focus moves to the next offer", async () => {
    function Harness() {
      const [saved, setSaved] = useState<SavedJobPosition[]>([EXAMPLE, LUMEN, QUIET]);
      const offers = useMemo(() => unansweredOffers(saved, []), [saved]);
      return <OfferList offers={offers} status={READY} onRetry={() => undefined} setSavedPositions={setSaved} setApplications={() => undefined} />;
    }
    render(<Harness />);
    act(() => button(rows()[0], "Dismiss Senior Frontend Engineer")!.click());
    await settle();
    expect(calls).toHaveLength(1);
    expect(calls[0].table).toBe("saved_job_positions");
    expect(Object.keys(calls[0].payload as object)).toEqual(["dismissed_at"]);
    expect(Number.isNaN(Date.parse((calls[0].payload as { dismissed_at: string }).dismissed_at))).toBe(false);
    expect(calls[0].filters).toEqual([["id", "a"]]);
    expect(rows().map((row) => row.querySelector("a[data-offer-title]")?.textContent)).toEqual(["AI Product Engineer", "React Engineer"]);
    expect(document.activeElement?.textContent).toBe("AI Product Engineer");
  });

  it("offers each offer its letter: the letters in Cover letters, the Drive letter, or Write letter", async () => {
    letterRows = [
      { id: "letter-old", saved_position_id: "b", updated_at: "2026-12-02T10:00:00Z" },
      { id: "letter-new", saved_position_id: "b", updated_at: "2026-12-05T10:00:00Z" },
    ];
    const onOpenLetters = vi.fn();
    render(<OfferList offers={[EXAMPLE, LUMEN, QUIET]} status={READY} onRetry={() => undefined} setSavedPositions={() => undefined} setApplications={() => undefined} onOpenLetters={onOpenLetters} />);
    await until(() => !!button(rows()[1], "Letter (2): AI Product Engineer"));
    const [first, second, third] = rows();
    // A Drive letter stays the control when no letter in Cover letters is linked.
    expect(first.querySelector("a[aria-label^='Letter in Drive']")).not.toBeNull();
    expect(button(first, "Write letter: Senior Frontend Engineer")).toBeUndefined();
    act(() => button(second, "Letter (2): AI Product Engineer")!.click());
    expect(onOpenLetters).toHaveBeenLastCalledWith({ open: "letter-new" });
    expect(button(second, "Letter (2): AI Product Engineer")?.textContent).toBe("Letter (2)");
    act(() => button(third, "Write letter: React Engineer")!.click());
    expect(onOpenLetters).toHaveBeenLastCalledWith({ compose: "c" });
    expect(third.querySelectorAll("button")).toHaveLength(3);
  });

  it("returns focus to Mark as applied when the dialog closes without a save", async () => {
    render(<OfferList offers={[EXAMPLE, LUMEN]} status={READY} onRetry={() => undefined} setSavedPositions={() => undefined} setApplications={() => undefined} />);
    for (const close of ["Cancel", "Escape"]) {
      const opener = button(rows()[1], "Mark as applied: AI Product Engineer")!;
      opener.focus();
      act(() => opener.click());
      await until(() => !!dialog());
      if (close === "Cancel") act(() => button(dialog()!, "Cancel")!.click());
      else act(() => { document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
      await until(() => !dialog());
      await settle();
      expect(document.activeElement, close).toBe(opener);
    }
  });

  it("keeps the offer when dismissing fails", async () => {
    function Harness() {
      const [saved, setSaved] = useState<SavedJobPosition[]>([EXAMPLE]);
      return <OfferList offers={unansweredOffers(saved, [])} status={READY} onRetry={() => undefined} setSavedPositions={setSaved} setApplications={() => undefined} />;
    }
    render(<Harness />);
    failNext = true;
    act(() => button(rows()[0], "Dismiss Senior Frontend Engineer")!.click());
    await settle();
    expect(rows()).toHaveLength(1);
  });
});

describe("Dev jobs tracks", () => {
  // Synthetic offers over the three tracks, read from their titles; one AI offer is dismissed, one Frontend applied.
  const TRACK_OFFERS = [
    offer("f1", { title: "Fullstack Engineer", company: "Harbor Analytics", match_score: 81 }),
    offer("f2", { title: "Backend Developer (Node.js)", company: "Pine Systems" }),
    offer("fe1", { title: "Senior Frontend Engineer", company: "Example Studio", match_score: 88 }),
    offer("fe2", { title: "React Engineer", company: "Quiet Forest", match_score: 60 }),
    offer("fe3", { title: "Frontend Developer", company: "Northwind Labs", url: "https://jobs.example/applied" }),
    offer("ai1", { title: "AI Product Engineer", company: "Lumen Labs", match_score: 74 }),
    offer("ai2", { title: "Forward Deployed Engineer", company: "Atlas Retail", dismissed_at: "2026-12-02T10:00:00Z" }),
  ];
  const APPLIED = [application("sent-fe3", { title: "Frontend Developer", company: "Northwind Labs", url: "https://jobs.example/applied" })];

  function Harness({ initial = TRACK_OFFERS }: { initial?: SavedJobPosition[] }) {
    const [saved, setSaved] = useState<SavedJobPosition[]>(initial);
    const offers = useMemo(() => unansweredOffers(saved, APPLIED), [saved]);
    return <OfferList offers={offers} status={READY} onRetry={() => undefined} setSavedPositions={setSaved} setApplications={() => undefined} />;
  }
  const radios = () => [...container.querySelectorAll<HTMLButtonElement>("[role='radio']")];
  const radio = (label: string) => radios().find((item) => item.textContent?.startsWith(label))!;
  const titles = () => rows().map((row) => row.querySelector("a[data-offer-title]")?.textContent);
  const press = (element: HTMLElement, key: string) =>
    act(() => { element.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); });
  const status = () => container.querySelector("[role='status']");

  it("counts the offers of each track the way the list shows them and starts on Fullstack", () => {
    render(<Harness />);
    const group = container.querySelector("[role='radiogroup']")!;
    expect(group.getAttribute("aria-label")).toBe("Track");
    // Dismissed and applied offers count nowhere; the heading keeps the total.
    expect(radios().map((item) => item.textContent)).toEqual(["Fullstack2, 2 offers", "Frontend2, 2 offers", "AI1, 1 offer"]);
    expect(radio("Fullstack").getAttribute("aria-checked")).toBe("true");
    expect(container.querySelector("h2")?.textContent).toBe("Not applied yet (5)");
    expect(titles()).toEqual(["Fullstack Engineer", "Backend Developer (Node.js)"]);
  });

  it("switches with the arrow keys, keeps the Dev jobs order and remembers the track on the device", () => {
    render(<Harness />);
    radio("Fullstack").focus();
    press(radio("Fullstack"), "ArrowRight");
    expect(radio("Frontend").getAttribute("aria-checked")).toBe("true");
    expect(document.activeElement).toBe(radio("Frontend"));
    expect(titles()).toEqual(["Senior Frontend Engineer", "React Engineer"]);
    expect(localStorage.getItem("od.devJobsTrack")).toBe("frontend");
    press(radio("Frontend"), "End");
    expect(titles()).toEqual(["AI Product Engineer"]);
    // A new visit on this device opens on the last track.
    act(() => root.unmount());
    root = createRoot(container);
    render(<Harness />);
    expect(radio("AI").getAttribute("aria-checked")).toBe("true");
    expect(titles()).toEqual(["AI Product Engineer"]);
  });

  it("says plainly when a track has no offer, in English and Czech", () => {
    const withoutAi = TRACK_OFFERS.filter((row) => !row.id.startsWith("ai"));
    render(<Harness initial={withoutAi} />);
    act(() => radio("AI").click());
    expect(rows()).toHaveLength(0);
    expect(container.querySelector("[data-testid='dev-jobs-track-empty']")?.textContent).toBe("No AI offers. Switch to another track.");
    document.documentElement.lang = "cs";
    render(<Harness initial={withoutAi} />);
    expect(container.querySelector("[data-testid='dev-jobs-track-empty']")?.textContent).toBe("Žádné AI nabídky. Přepni na jiné zaměření.");
    expect(container.querySelector("[role='radiogroup']")?.getAttribute("aria-label")).toBe("Zaměření");
    expect(radios().map((item) => item.textContent)).toEqual(["Fullstack2, 2 nabídky", "Frontend2, 2 nabídky", "AI0, 0 nabídek"]);
  });

  it("moves an offer to another track by saving only its track, then says where it went and focuses the next offer", async () => {
    render(<Harness />);
    act(() => radio("Frontend").click());
    const select = rows()[0].querySelector<HTMLSelectElement>("select")!;
    expect(select.getAttribute("aria-label")).toBe("Track: Senior Frontend Engineer");
    expect(select.value).toBe("frontend");
    expect([...select.options].map((option) => option.textContent)).toEqual(["Fullstack", "Frontend", "AI"]);
    act(() => setValue(select, "ai"));
    await until(() => rows().length === 1);
    expect(calls).toHaveLength(1);
    expect(calls[0].table).toBe("saved_job_positions");
    expect(calls[0].payload).toEqual({ track: "ai" });
    expect(calls[0].filters).toEqual([["id", "fe1"]]);
    expect(titles()).toEqual(["React Engineer"]);
    expect(status()?.textContent).toBe("Senior Frontend Engineer moved to AI.");
    expect(document.activeElement?.textContent).toBe("React Engineer");
    expect(radios().map((item) => item.textContent)).toEqual(["Fullstack2, 2 offers", "Frontend1, 1 offer", "AI2, 2 offers"]);
    // On the AI track it is listed by its chance among the others.
    act(() => radio("AI").click());
    expect(titles()).toEqual(["Senior Frontend Engineer", "AI Product Engineer"]);
    expect(status()?.textContent).toBe("");
  });

  it("keeps the offer where it was when the move fails", async () => {
    render(<Harness />);
    failNext = true;
    act(() => setValue(rows()[0].querySelector("select")!, "frontend"));
    await settle();
    expect(titles()).toEqual(["Fullstack Engineer", "Backend Developer (Node.js)"]);
    expect(toastApi.err).toHaveBeenCalledWith("The offer could not be moved.");
    expect(status()?.textContent).toBe("");
  });

  it("still switches tracks when the browser refuses to store the choice", () => {
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } });
    render(<Harness />);
    expect(radio("Fullstack").getAttribute("aria-checked")).toBe("true");
    act(() => radio("Frontend").click());
    expect(radio("Frontend").getAttribute("aria-checked")).toBe("true");
    expect(titles()).toEqual(["Senior Frontend Engineer", "React Engineer"]);
  });
});

describe("Mark as applied", () => {
  function open(target: SavedJobPosition) {
    const handlers = { onClose: vi.fn(), onSaved: vi.fn(), setApplications: vi.fn(), setSavedPositions: vi.fn() };
    render(<MarkAppliedDialog offer={target} {...handlers} />);
    return handlers;
  }
  const field = (label: string) => {
    const element = [...dialog()!.querySelectorAll("label")].find((item) => item.textContent === label);
    return dialog()!.querySelector<HTMLInputElement>(`#${CSS.escape(element!.htmlFor)}`)!;
  };

  it("asks for the Drive link by default and records the offer id as the request", async () => {
    const handlers = open(LUMEN);
    expect(dialog()?.textContent).toContain("AI Product Engineer at Lumen Labs. The offer moves to Sent applications.");
    expect(field("Sent on").value).toBe(pragueToday());
    expect(field("Sent on").getAttribute("max")).toBe(pragueToday());
    const form = dialog()!.querySelector("form")!;
    await submit(form);
    expect(dialog()?.textContent).toContain("Enter a Google Drive document link.");
    expect(calls).toHaveLength(0);

    act(() => setValue(field("Google Drive link"), "https://docs.google.com/document/d/preview-letter-111111111/edit"));
    act(() => setValue(field("Note (optional)"), "Sent through the careers page."));
    await submit(form);
    expect(calls).toHaveLength(1);
    const args = calls[0].payload as { p_request_id: string; p_saved_id: string; p_payload: Record<string, unknown> };
    expect(calls[0].rpc).toBe("record_job_application");
    expect(args.p_request_id).toBe("b");
    expect(args.p_saved_id).toBe("b");
    expect(args.p_payload).toMatchObject({
      title: "AI Product Engineer",
      company: "Lumen Labs",
      url: "https://jobs.example/b",
      applied_on: pragueToday(),
      notes: "Sent through the careers page.",
      cover_letter_url: "https://docs.google.com/document/d/preview-letter-111111111/edit",
    });
    // The RPC keeps a letter stored with the offer when the key is missing.
    expect("cover_letter" in args.p_payload).toBe(false);
    expect(handlers.onSaved).toHaveBeenCalledOnce();
    expect(handlers.onClose).toHaveBeenCalledOnce();
    const nextSaved = handlers.setSavedPositions.mock.calls[0][0] as (rows: SavedJobPosition[]) => SavedJobPosition[];
    expect(nextSaved([EXAMPLE, LUMEN]).map((row) => row.id)).toEqual(["a"]);
  });

  it("offers today in Prague after midnight, while it is still the day before in UTC", () => {
    // 00:30 in Prague is 23:30 UTC the day before; `record_job_application` checks the Prague day.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-13T23:30:00Z") });
    try {
      open(QUIET);
      expect(field("Sent on").value).toBe("2026-12-14");
      expect(field("Sent on").getAttribute("max")).toBe("2026-12-14");
    } finally {
      vi.useRealTimers();
    }
  });

  it("prefills a stored Drive link and offers the letter saved with the offer", () => {
    open({ ...EXAMPLE, cover_letter: "Dear team, synthetic letter." });
    expect(field("Google Drive link").value).toBe(EXAMPLE.cover_letter_url);
    const options = [...dialog()!.querySelectorAll("option")].map((option) => option.textContent);
    expect(options).toEqual(["Letter in Google Drive", "Letter saved with the offer", "No letter"]);
  });

  const LIBRARY_LETTER = {
    id: "lib-1", title: "Lumen Labs · AI Product Engineer", company: "Lumen Labs", role: "AI Product Engineer", language: "en",
    body: "Dear Lumen Labs team,\n\nA synthetic letter.", saved_position_id: "b", sent_on: null, tags: [],
    created_at: "2026-12-05T10:00:00Z", updated_at: "2026-12-05T10:00:00Z",
  };

  it("offers the offer's letters from Cover letters first, sends the chosen one and marks it as sent", async () => {
    letterRows = [LIBRARY_LETTER];
    const handlers = open(LUMEN);
    await until(() => dialog()!.querySelectorAll("option").length === 3);
    const select = dialog()!.querySelector("select")!;
    expect([...select.options].map((option) => option.textContent)).toEqual([
      `Lumen Labs · AI Product Engineer, EN, ${formatOfferDate(LIBRARY_LETTER.updated_at, "en")}`, "Letter in Google Drive", "No letter",
    ]);
    // The newest letter for the offer is the default, so no Drive link is asked for.
    expect(select.value).toBe("letter:lib-1");
    expect(dialog()?.textContent).not.toContain("Google Drive link");
    await submit(dialog()!.querySelector("form")!);
    await until(() => handlers.onClose.mock.calls.length === 1);
    const rpc = calls.find((call) => call.rpc)!;
    const payload = (rpc.payload as { p_payload: Record<string, unknown> }).p_payload;
    expect(payload.cover_letter).toBe(LIBRARY_LETTER.body);
    expect("cover_letter_url" in payload).toBe(false);
    // Only after the application is saved, the letter gets the same day as sent.
    const sent = calls.find((call) => call.table === "cover_letters")!;
    expect(calls.indexOf(sent)).toBeGreaterThan(calls.indexOf(rpc));
    expect(sent.payload).toEqual({ sent_on: pragueToday() });
    expect(sent.filters).toEqual([["id", "lib-1"], ["is:sent_on", null]]);
    expect(toastApi.ok).toHaveBeenCalledWith("Moved to Sent applications.");
  });

  it("keeps the application and says so when the letter cannot be marked as sent", async () => {
    letterRows = [LIBRARY_LETTER];
    failLetterUpdate = true;
    const handlers = open(LUMEN);
    await until(() => dialog()!.querySelectorAll("option").length === 3);
    await submit(dialog()!.querySelector("form")!);
    await until(() => handlers.onClose.mock.calls.length === 1);
    expect(handlers.setApplications).toHaveBeenCalledOnce();
    expect(toastApi.err).toHaveBeenCalledWith("The application is saved, but the letter could not be marked as sent.");
    expect(toastApi.ok).not.toHaveBeenCalled();
  });

  it("offers a letter whose company is written with a legal suffix or accents", async () => {
    letterRows = [
      { ...LIBRARY_LETTER, id: "suffix", title: "Lumen Labs s.r.o. letter", company: "Lumen Labs s.r.o.", saved_position_id: null },
      { ...LIBRARY_LETTER, id: "accent", title: "Lúmen Labs letter", company: "Lúmen Labs", saved_position_id: null, updated_at: "2026-12-04T10:00:00Z" },
      { ...LIBRARY_LETTER, id: "other", title: "Other letter", company: "Lumenix", saved_position_id: null },
    ];
    open(LUMEN);
    await until(() => dialog()!.querySelectorAll("option").length === 4);
    expect([...dialog()!.querySelectorAll("option")].map((option) => option.value)).toEqual(["letter:suffix", "letter:accent", "drive", "none"]);
  });

  it("fills the letter's placeholders from the offer before sending it", async () => {
    letterRows = [{ ...LIBRARY_LETTER, body: "Dobrý den,\n\nrád bych se ucházel o pozici {pozice} ve firmě {firma}. {Company} and {role}." }];
    const handlers = open(LUMEN);
    await until(() => dialog()!.querySelectorAll("option").length === 3);
    await submit(dialog()!.querySelector("form")!);
    await until(() => handlers.onClose.mock.calls.length === 1);
    const payload = (calls.find((call) => call.rpc)!.payload as { p_payload: Record<string, unknown> }).p_payload;
    expect(payload.cover_letter).toBe("Dobrý den,\n\nrád bych se ucházel o pozici AI Product Engineer ve firmě Lumen Labs. Lumen Labs and AI Product Engineer.");
  });

  it("asks for the company and holds Save while the chosen letter still has a company placeholder", async () => {
    // An offer saved without a company, with its own letter (synthetic).
    letterRows = [{ ...LIBRARY_LETTER, id: "lib-nc", company: "", saved_position_id: "nc", body: "Dear {company} team,\n\nI would like to join {firma} as {role}." }];
    const handlers = open(offer("nc", { title: "Frontend Engineer", company: null }));
    await until(() => dialog()!.querySelectorAll("option").length === 3);
    expect(dialog()!.querySelector("select")!.value).toBe("letter:lib-nc");
    const warning = "The letter still has {company}, {firma}. Enter the company or pick another letter.";
    expect(dialog()?.textContent).toContain(warning);
    await submit(dialog()!.querySelector("form")!);
    expect(calls).toHaveLength(0);
    expect(document.activeElement).toBe(field("Company"));
    expect(field("Company").getAttribute("aria-invalid")).toBe("true");

    act(() => setValue(field("Company"), "Example Studio"));
    expect(dialog()?.textContent).not.toContain(warning);
    await submit(dialog()!.querySelector("form")!);
    await until(() => handlers.onClose.mock.calls.length === 1);
    const payload = (calls.find((call) => call.rpc)!.payload as { p_payload: Record<string, unknown> }).p_payload;
    expect(payload.company).toBe("Example Studio");
    expect(payload.cover_letter).toBe("Dear Example Studio team,\n\nI would like to join Example Studio as Frontend Engineer.");
  });

  it("lets another letter be picked instead of adding the company, in Czech too", async () => {
    document.documentElement.lang = "cs";
    letterRows = [{ ...LIBRARY_LETTER, id: "lib-nc", company: "", language: "cs", saved_position_id: "nc", body: "Dobrý den, rád bych nastoupil do {firma}." }];
    open(offer("nc", { title: "Frontend Engineer", company: null }));
    await until(() => dialog()!.querySelectorAll("option").length === 3);
    expect(dialog()?.textContent).toContain("V dopise zůstává {firma}. Doplň firmu, nebo vyber jiný dopis.");
    act(() => setValue(dialog()!.querySelector("select")!, "none"));
    expect(dialog()?.textContent).not.toContain("V dopise zůstává");
    expect(dialog()?.textContent).not.toContain("Firma");
    await submit(dialog()!.querySelector("form")!);
    const payload = (calls.find((call) => call.rpc)!.payload as { p_payload: Record<string, unknown> }).p_payload;
    expect(payload.company).toBeNull();
    expect(payload.cover_letter).toBe("");
  });

  it("does not preselect a letter written for another role and never moves its earlier send date", async () => {
    // A letter for the same company, written for another role and sent before (synthetic).
    letterRows = [{ ...LIBRARY_LETTER, id: "old-1", title: "Lumen Labs · Backend Engineer", role: "Backend Engineer", saved_position_id: null, sent_on: "2026-09-01" }];
    const handlers = open(LUMEN);
    await until(() => dialog()!.querySelectorAll("option").length === 3);
    const select = dialog()!.querySelector("select")!;
    expect(select.value).toBe("drive");
    // Picked by hand, it goes with the application; its sent date is written only when it has none.
    act(() => setValue(select, "letter:old-1"));
    await submit(dialog()!.querySelector("form")!);
    await until(() => handlers.onClose.mock.calls.length === 1);
    const sent = calls.find((call) => call.table === "cover_letters")!;
    expect(sent.filters).toEqual([["id", "old-1"], ["is:sent_on", null]]);
  });

  // The universal letters of the AI track (synthetic), with placeholders.
  const UNIVERSAL_EN = {
    ...LIBRARY_LETTER, id: "u-ai-en", title: "Universal letter: AI, EN", company: "", role: "", saved_position_id: null, universal_track: "ai",
    body: "Hello {company} team,\n\nI would like to join you as {role}.",
  };
  const UNIVERSAL_CS = { ...UNIVERSAL_EN, id: "u-ai-cs", title: "Univerzální dopis: AI, CZ", language: "cs", body: "Dobrý den,\n\nrád bych ve firmě {firma} pracoval jako {pozice}." };
  const FRONTEND_EN = { ...UNIVERSAL_EN, id: "u-fe-en", title: "Universal letter: Frontend, EN", universal_track: "frontend" };
  const AI_OFFER = { ...LUMEN, track: "ai" as const };

  it("offers the universal letter of the offer's track first, sends it filled in and never marks it as sent", async () => {
    letterRows = [FRONTEND_EN, UNIVERSAL_CS, UNIVERSAL_EN];
    const handlers = open(AI_OFFER);
    await until(() => dialog()!.querySelectorAll("option").length === 4);
    const select = dialog()!.querySelector("select")!;
    expect([...select.options].map((option) => option.textContent)).toEqual(["Universal: AI, EN", "Universal: AI, CZ", "Letter in Google Drive", "No letter"]);
    // The Frontend universal letter is not offered for an AI offer.
    expect(select.value).toBe("letter:u-ai-en");
    await submit(dialog()!.querySelector("form")!);
    await until(() => handlers.onClose.mock.calls.length === 1);
    const payload = (calls.find((call) => call.rpc)!.payload as { p_payload: Record<string, unknown> }).p_payload;
    expect(payload.cover_letter).toBe("Hello Lumen Labs team,\n\nI would like to join you as AI Product Engineer.");
    // The universal letter stays the template for the next offer.
    expect(calls.some((call) => call.table === "cover_letters")).toBe(false);
    expect(toastApi.ok).toHaveBeenCalledWith("Moved to Sent applications.");
  });

  it("puts the universal letter in the offer's language first, in Czech too", async () => {
    document.documentElement.lang = "cs";
    letterRows = [UNIVERSAL_EN, UNIVERSAL_CS];
    open({ ...AI_OFFER, description: "Hledáme vývojáře, který se nebojí převzít zodpovědnost za uživatelské rozhraní a jazykové modely." });
    await until(() => dialog()!.querySelectorAll("option").length === 4);
    const select = dialog()!.querySelector("select")!;
    expect([...select.options].map((option) => option.textContent).slice(0, 2)).toEqual(["Univerzální: AI, CZ", "Univerzální: AI, EN"]);
    expect(select.value).toBe("letter:u-ai-cs");
  });

  it("prefers a letter written for the offer, and a Drive letter, over the universal one", async () => {
    letterRows = [UNIVERSAL_EN, LIBRARY_LETTER];
    open(AI_OFFER);
    await until(() => dialog()!.querySelectorAll("option").length === 4);
    expect([...dialog()!.querySelectorAll("option")].map((option) => option.value)).toEqual(["letter:u-ai-en", "letter:lib-1", "drive", "none"]);
    expect(dialog()!.querySelector("select")!.value).toBe("letter:lib-1");
    act(() => root.unmount());
    root = createRoot(container);
    letterRows = [UNIVERSAL_EN];
    open({ ...AI_OFFER, cover_letter_url: "https://docs.google.com/document/d/preview-letter-333333333/edit" });
    await until(() => dialog()!.querySelectorAll("option").length === 3);
    expect(dialog()!.querySelector("select")!.value).toBe("drive");
  });

  it("keeps the letter saved with the offer over the universal one", async () => {
    // An agent saved a tailored letter with the offer and no Drive link (synthetic).
    letterRows = [UNIVERSAL_EN];
    const handlers = open({ ...AI_OFFER, cover_letter: "Dear Lumen Labs, a tailored synthetic letter.", cover_letter_url: null });
    await until(() => dialog()!.querySelectorAll("option").length === 4);
    expect(dialog()!.querySelector("select")!.value).toBe("stored");
    await submit(dialog()!.querySelector("form")!);
    await until(() => handlers.onClose.mock.calls.length === 1);
    // Without a cover_letter key the RPC keeps the offer's own letter on the application.
    const payload = (calls.find((call) => call.rpc)!.payload as { p_payload: Record<string, unknown> }).p_payload;
    expect(payload).not.toHaveProperty("cover_letter");
  });

  it("keeps a typed Drive link when the letters arrive later", async () => {
    letterRows = [LIBRARY_LETTER];
    open(LUMEN);
    act(() => setValue(field("Google Drive link"), "https://docs.google.com/document/d/preview-letter-222222222/edit"));
    await until(() => dialog()!.querySelectorAll("option").length === 3);
    expect(dialog()!.querySelector("select")!.value).toBe("drive");
  });

  it("carries the offer's notes and score into the application", async () => {
    open(LUMEN);
    // The saved row is deleted with the save, so its notes start the application's note.
    expect(field("Note (optional)").value).toBe("74% match. Lead with the design system work.");
    act(() => setValue(dialog()!.querySelector("select")!, "none"));
    await submit(dialog()!.querySelector("form")!);
    const payload = (calls[0].payload as { p_payload: Record<string, unknown> }).p_payload;
    expect(payload.notes).toBe("74% match. Lead with the design system work.");
  });

  it("keeps a score that lives only in match_score in the note", async () => {
    open({ ...QUIET, match_score: 61, notes: "Lead with the booking product." });
    expect(field("Note (optional)").value).toBe("61% match. Lead with the booking product.");
    act(() => root.unmount());
    root = createRoot(container);
    open(EXAMPLE);
    expect(field("Note (optional)").value).toBe("88% match.");
    act(() => setValue(field("Google Drive link"), EXAMPLE.cover_letter_url!));
    await submit(dialog()!.querySelector("form")!);
    expect((calls[0].payload as { p_payload: Record<string, unknown> }).p_payload.notes).toBe("88% match.");
  });

  it("sends an empty letter and no link for No letter", async () => {
    open(QUIET);
    act(() => setValue(dialog()!.querySelector("select")!, "none"));
    expect(dialog()?.textContent).not.toContain("Google Drive link");
    await submit(dialog()!.querySelector("form")!);
    const payload = (calls[0].payload as { p_payload: Record<string, unknown> }).p_payload;
    expect(payload.cover_letter).toBe("");
    expect("cover_letter_url" in payload).toBe(false);
  });

  it("refuses a future date and keeps the dialog open when saving fails", async () => {
    const handlers = open(QUIET);
    act(() => setValue(dialog()!.querySelector("select")!, "none"));
    act(() => setValue(field("Sent on"), "2999-01-01"));
    await submit(dialog()!.querySelector("form")!);
    expect(dialog()?.textContent).toContain("Pick a date that is not in the future.");
    expect(calls).toHaveLength(0);

    act(() => setValue(field("Sent on"), pragueToday()));
    failNext = true;
    await submit(dialog()!.querySelector("form")!);
    expect(dialog()?.querySelector("[role='alert']")?.textContent).toBe("The application could not be saved. Nothing changed.");
    expect(handlers.onClose).not.toHaveBeenCalled();
  });
});

describe("Sent applications", () => {
  const sent = [
    application("1", { title: "Product Engineer", company: "Northwind Labs", applied_on: "2026-11-02" }),
    application("2", { title: "Frontend Developer", company: "Harbor Analytics", applied_on: "2026-11-25", status: "rejected", response_kind: "negative", responded_on: "2026-11-30" }),
    application("3", { title: "Web Engineer", company: "Pine Systems", applied_on: "2026-11-10", status: "interviewing" }),
  ];
  const titles = () => [...container.querySelectorAll("[data-testid='dev-jobs-sent']")].map((row) => row.querySelector("a")?.textContent);

  it("lists the newest first with stage, answer and one Update per row", () => {
    render(<SentApplications applications={sent} setApplications={() => undefined} status={READY} />);
    expect(container.querySelector("h2")?.textContent).toBe("Sent applications (3)");
    expect(container.textContent).toContain("3 sent,");
    expect(titles()).toEqual(["Frontend Developer", "Web Engineer", "Product Engineer"]);
    const first = container.querySelector("[data-testid='dev-jobs-sent']")!;
    expect(first.textContent).toContain("Rejected");
    expect(first.textContent).toContain(`Answer ${formatOfferDate("2026-11-30", "en")}: rejection`);
    expect(first.querySelector("[data-testid='company-logo'], span[aria-hidden]")?.textContent).toBe("HA");
    expect(first.querySelectorAll("button")).toHaveLength(1);
    expect(button(first, "Update Frontend Developer")).toBeDefined();
  });

  it("filters by one stage", () => {
    render(<SentApplications applications={sent} setApplications={() => undefined} status={READY} />);
    const select = container.querySelector("select")!;
    expect([...select.options].map((option) => option.textContent)).toEqual([
      "Stage: All (3)", "Stage: Applied (1)", "Stage: Interviewing (1)", "Stage: Offer (0)", "Stage: Rejected (1)", "Stage: Withdrawn (0)",
    ]);
    act(() => setValue(select, "interviewing"));
    expect(titles()).toEqual(["Web Engineer"]);
    act(() => setValue(select, "offer"));
    expect(container.textContent).toContain("No application in this stage.");
  });

  it("opens the Update dialog with the application's history", async () => {
    const events = [
      { id: "e1", user_id: "u1", application_id: "2", kind: "applied" as const, detail: "2026-11-25", created_at: "2026-11-25T09:00:00Z" },
      { id: "e2", user_id: "u1", application_id: "2", kind: "status" as const, detail: "rejected", created_at: "2026-11-30T09:00:00Z" },
      { id: "e3", user_id: "u1", application_id: "3", kind: "applied" as const, detail: "2026-11-10", created_at: "2026-11-12T09:00:00Z" },
    ];
    render(<SentApplications applications={sent} setApplications={() => undefined} status={READY} previewEvents={events} />);
    act(() => button(container, "Update Frontend Developer")!.click());
    await until(() => !!dialog()?.textContent?.includes("Stage changed to"));
    expect(dialog()?.textContent).toContain("Update application");
    expect(dialog()?.textContent).toContain("Stage changed to Rejected");
    // Sent and recorded on the same day: the row's date is enough.
    const items = [...dialog()!.querySelectorAll("li")].map((item) => item.textContent);
    expect(items).toEqual([`${formatOfferDate("2026-11-30T09:00:00Z", "en")}Stage changed to Rejected`, `${formatOfferDate("2026-11-25T09:00:00Z", "en")}Sent`]);
    expect(calls).toHaveLength(0);

    // Recorded two days after it was sent: the line keeps the send date.
    act(() => button(dialog()!, "Cancel")!.click());
    act(() => button(container, "Update Web Engineer")!.click());
    await until(() => !!dialog()?.textContent?.includes("Sent "));
    expect(dialog()?.textContent).toContain(`Sent ${formatOfferDate("2026-11-10", "en")}`);
  });

  it("returns focus to Update when the dialog closes without a delete", async () => {
    render(<SentApplications applications={sent} setApplications={() => undefined} status={READY} previewEvents={[]} />);
    const opener = button(container, "Update Web Engineer")!;
    opener.focus();
    act(() => opener.click());
    await until(() => !!dialog());
    act(() => button(dialog()!, "Cancel")!.click());
    await until(() => !dialog());
    await settle();
    expect(document.activeElement).toBe(opener);
  });

  it("moves focus to the heading when a save moves the row out of the stage filter", async () => {
    progressRow = (args) => ({ ...sent.find((app) => app.id === args.p_id), status: args.p_status });
    function Harness() {
      const [apps, setApps] = useState(sent);
      return <SentApplications applications={apps} setApplications={setApps} status={READY} previewEvents={[]} />;
    }
    render(<Harness />);
    act(() => setValue(container.querySelector("select")!, "applied"));
    expect(titles()).toEqual(["Product Engineer"]);
    const opener = button(container, "Update Product Engineer")!;
    opener.focus();
    act(() => opener.click());
    await until(() => !!dialog());
    act(() => setValue(dialog()!.querySelector<HTMLSelectElement>("select[aria-label='Stage']")!, "interviewing"));
    await submit(dialog()!.querySelector("form")!);
    await until(() => !dialog());
    await settle();
    expect(calls.map((call) => call.rpc)).toEqual(["update_job_application_progress"]);
    expect(container.textContent).toContain("No application in this stage.");
    expect(document.activeElement).toBe(container.querySelector("h2"));
  });

  it("lets a first answer be dated today in Prague after midnight", async () => {
    // 00:30 in Prague is 23:30 UTC the day before; `update_job_application_progress` checks the Prague day.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-13T23:30:00Z") });
    try {
      render(<SentApplications applications={sent} setApplications={() => undefined} status={READY} previewEvents={[]} />);
      act(() => button(container, "Update Web Engineer")!.click());
      await until(() => !!dialog());
      act(() => setValue(dialog()!.querySelector<HTMLSelectElement>("select[aria-label='First substantive response']")!, "positive"));
      expect(dialog()!.querySelector("#response-date")?.getAttribute("max")).toBe("2026-12-14");
    } finally {
      vi.useRealTimers();
    }
  });

  it("says when nothing was sent yet", () => {
    render(<SentApplications applications={[]} setApplications={() => undefined} status={READY} />);
    expect(container.textContent).toContain("No application sent yet.");
    expect(container.querySelector("select")).toBeNull();
  });
});

describe("More", () => {
  it("restores a dismissed offer by clearing the dismissal", async () => {
    const setSaved = vi.fn();
    render(<DismissedOffersView offers={[{ ...LUMEN, dismissed_at: "2026-12-05T10:00:00Z" }]} setSavedPositions={setSaved} />);
    expect(container.textContent).toContain(`dismissed ${formatOfferDate("2026-12-05T10:00:00Z", "en")}`);
    act(() => button(container, "Restore AI Product Engineer")!.click());
    await settle();
    expect(calls[0]).toMatchObject({ table: "saved_job_positions", payload: { dismissed_at: null }, filters: [["id", "b"]] });
    const next = setSaved.mock.calls[0][0] as (rows: SavedJobPosition[]) => SavedJobPosition[];
    expect(next([{ ...LUMEN, dismissed_at: "2026-12-05T10:00:00Z" }])[0].dismissed_at).toBeNull();
  });

  it("says when no offer is dismissed", () => {
    render(<DismissedOffersView offers={[]} setSavedPositions={() => undefined} />);
    expect(container.textContent).toBe("No dismissed offers.");
  });

  it("adds an offer from a link with a checked score and company website", async () => {
    const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
      url: "https://jobs.example/new", title: "Frontend Engineer", company: "Atlas Retail", location: "Brno",
    }), { status: 200, headers: { "Content-Type": "application/json" } }));
    const setSaved = vi.fn();
    render(<AddOfferView userId="u1" savedPositions={[]} setSavedPositions={setSaved} />);
    const input = (id: string) => container.querySelector<HTMLInputElement>(`[id$='-${id}']`)!;
    act(() => setValue(input("url"), "https://jobs.example/new"));
    act(() => button(container, "Read the ad")!.click());
    await settle();
    expect(fetcher).toHaveBeenCalledWith("/api/jobs/enrich", expect.objectContaining({ method: "POST" }));
    expect(input("title").value).toBe("Frontend Engineer");

    act(() => setValue(input("score"), "120"));
    act(() => setValue(input("website"), "ftp://atlas.example"));
    await submit(container.querySelector("form")!);
    expect(container.textContent).toContain("Enter a whole number from 0 to 100, or leave it empty.");
    expect(container.textContent).toContain("Enter an address that starts with http:// or https://.");
    expect(calls).toHaveLength(0);

    act(() => setValue(input("score"), "75"));
    act(() => setValue(input("website"), "https://atlas.example"));
    await submit(container.querySelector("form")!);
    expect(calls[0].table).toBe("saved_job_positions");
    expect(calls[0].payload).toMatchObject({ user_id: "u1", title: "Frontend Engineer", company: "Atlas Retail", url: "https://jobs.example/new", match_score: 75, company_website: "https://atlas.example" });
    expect(setSaved).toHaveBeenCalledOnce();
    fetcher.mockRestore();
  });
});
