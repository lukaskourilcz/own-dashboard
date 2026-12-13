// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DesignStudioPanel } from "@/components/panels/design-studio-panel";
import { TooltipProvider } from "@/components/ui/tooltip";
import { demoCarousel } from "@/lib/demo/text-carousel-demo";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import type { Carousel, Deck } from "@/lib/text-carousels/model";

/**
 * How the editor saves, on the real panel, editor and store hook. Only the calls to Supabase, the canvas and the
 * fonts are stood in for.
 */

type Save = { id: string; title: string; deck: Deck; known: string | null };

const server = vi.hoisted(() => ({
  rows: [] as Carousel[],
  saves: [] as Save[],
  reads: 0,
  /** What the next save does: write the row, fail as a dead network would, or find the row changed elsewhere. */
  mode: "ok" as "ok" | "offline" | "changed",
}));

vi.mock("@/lib/text-carousels/store", () => ({
  PHOTO_BUCKET: "design-studio-photos",
  CAROUSEL_READ_LIMIT: 200,
  fetchCarousels: async () => {
    server.reads += 1;
    return { carousels: server.rows.map((row) => ({ ...row })), unreadable: 0 };
  },
  createCarousel: async () => { throw new Error("not used"); },
  saveCarousel: async (id: string, title: string, deck: Deck, known: string | null) => {
    server.saves.push({ id, title, deck, known });
    if (server.mode === "offline") throw new Error("Failed to fetch");
    const row = server.rows.find((item) => item.id === id);
    if (!row || (known !== null && row.updatedAt !== known)) throw new Error("carousel-changed-elsewhere");
    row.title = title;
    row.deck = deck;
    row.updatedAt = `2026-12-13T09:00:${String(server.saves.length).padStart(2, "0")}.000Z`;
    return row.updatedAt;
  },
  deleteCarousel: async () => undefined,
  uploadPhoto: async () => { throw new Error("not used"); },
  downloadPhoto: async () => { throw new Error("not used"); },
  removePhotos: async () => undefined,
  searchPexels: async () => { throw new Error("not used"); },
}));
vi.mock("@/components/text-carousels/use-studio-renderer", async () => {
  const { metricsMeasureFor } = await import("@/lib/text-carousels/metrics");
  const renderer = { status: "ready", measureFor: metricsMeasureFor, photos: new Map(), failedPhotos: new Set(), version: 0, ensure: async () => undefined, fontsReady: () => true, ensureFonts: async () => undefined };
  return { useStudioRenderer: () => renderer };
});
vi.mock("@/components/text-carousels/carousel-canvas", () => ({ CarouselCanvas: () => null, useSlideLayout: () => null }));
const answers = vi.hoisted(() => ({ asked: [] as string[], next: true }));
vi.mock("@/components/ui/confirmation-dialog", () => ({
  useConfirmation: () => async (question: { title: string }) => {
    answers.asked.push(question.title);
    return answers.next;
  },
}));

const t = textCarousels.en;
const e = t.editor;
const FIRST = "2026-12-13T09:00:00.000Z";

class MemoryStorage {
  private items = new Map<string, string>();
  getItem(key: string) { return this.items.get(key) ?? null; }
  setItem(key: string, value: string) { this.items.set(key, String(value)); }
  removeItem(key: string) { this.items.delete(key); }
  clear() { this.items.clear(); }
}

let root: Root;
let host: HTMLDivElement;
let client: QueryClient;
/** Reads the list again, as coming back to the window does. */
const readListAgain = async () => {
  await act(async () => { await client.invalidateQueries(); });
  await wait(30);
};

const wait = (ms: number) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const editor = () => host.querySelector<HTMLElement>('[data-testid="carousel-editor"]');
const list = () => host.querySelector<HTMLElement>('[data-testid="carousel-list"]');
const nameField = () => editor()!.querySelector<HTMLInputElement>(`input[aria-label="${e.name}"]`)!;
const button = (label: string, within: HTMLElement = host) => [...within.querySelectorAll("button")].find((item) => item.textContent?.trim() === label || item.getAttribute("aria-label") === label);
const click = (node: Element | undefined) => act(async () => { node!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const status = () => editor()?.querySelector('[role="status"], [role="alert"]')?.textContent ?? "";

async function rename(name: string) {
  const field = nameField();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, name);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function openPanel() {
  await act(async () => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    root.render(
      <QueryClientProvider client={client}>
        <TooltipProvider><DesignStudioPanel /></TooltipProvider>
      </QueryClientProvider>,
    );
  });
  await wait(20);
}
const openCarousel = async () => {
  await click(button(t.open(server.rows[0].title)) ?? [...list()!.querySelectorAll("button")][0]);
  await wait(20);
};

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  document.documentElement.lang = "en";
  vi.stubGlobal("localStorage", new MemoryStorage());
  vi.stubGlobal("sessionStorage", new MemoryStorage());
  server.rows = [{ ...demoCarousel(), updatedAt: FIRST }];
  server.saves = [];
  server.reads = 0;
  server.mode = "ok";
  answers.asked = [];
  answers.next = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

// These tests wait out the editor's save delay several times; on a busy machine that passes the default five seconds.
describe("saving a carousel", { timeout: 20_000 }, () => {
  it("saves on the version the editor holds and moves that version on with every save", async () => {
    await openPanel();
    await openCarousel();
    await rename("První název");
    await wait(950);
    await rename("Druhý název");
    await wait(950);

    expect(server.saves.map((save) => [save.title, save.known])).toEqual([["První název", FIRST], ["Druhý název", "2026-12-13T09:00:01.000Z"]]);
    expect(status()).toBe(e.saved);
  });

  it("waits for the save on the way back, so the list shows what was saved", async () => {
    await openPanel();
    await openCarousel();
    await rename("Uložený název");
    await click(button(e.back));
    await wait(20);

    expect(server.saves).toHaveLength(1);
    expect(answers.asked).toEqual([]);
    expect(list()?.textContent).toContain("Uložený název");
    expect(list()?.textContent).not.toContain(t.unsavedEdits);
  });

  it("asks before leaving with edits that could not be saved, and stays when the owner says so", async () => {
    await openPanel();
    await openCarousel();
    server.mode = "offline";
    await rename("Neuložený název");
    answers.next = false;
    await click(button(e.back));
    await wait(20);

    expect(answers.asked).toEqual([e.leaveUnsavedTitle]);
    expect(editor()).not.toBeNull();
    expect(status()).toBe(e.saveFailed);
  });

  it("keeps edits that could not be saved, marks the carousel in the list and saves them when it is opened again", async () => {
    await openPanel();
    await openCarousel();
    server.mode = "offline";
    await rename("Neuložený název");
    await click(button(e.back));
    await wait(20);

    // The list shows what the server holds and says that edits are waiting.
    expect(editor()).toBeNull();
    expect(list()?.textContent).toContain("Noční vlak");
    expect(list()?.textContent).toContain(t.unsavedEdits);
    expect(server.rows[0].title).toBe("Noční vlak");

    server.mode = "ok";
    server.saves = [];
    await click([...list()!.querySelectorAll("button")][0]);
    await wait(20);
    expect(nameField().value).toBe("Neuložený název");
    expect(status()).toBe(e.unsaved);
    await wait(950);

    expect(server.saves.map((save) => [save.title, save.known])).toEqual([["Neuložený název", FIRST]]);
    expect(server.rows[0].title).toBe("Neuložený název");
    expect(status()).toBe(e.saved);
  });

  it("does not write over a carousel changed elsewhere until the owner keeps his version", async () => {
    await openPanel();
    await openCarousel();
    // The phone saved a new name after this window read the list.
    server.rows[0] = { ...server.rows[0], title: "Název z telefonu", updatedAt: "2026-12-13T09:30:00.000Z" };
    await rename("Název z počítače");
    await wait(950);

    expect(server.rows[0].title).toBe("Název z telefonu");
    expect(status()).toBe(e.saveConflict);
    // Further edits do not save on their own while the owner has not chosen.
    const before = server.saves.length;
    await rename("Název z počítače, znovu");
    await wait(950);
    expect(server.saves).toHaveLength(before);

    await click(button(e.keepMine));
    await wait(20);
    expect(server.saves.at(-1)).toMatchObject({ title: "Název z počítače, znovu", known: null });
    expect(server.rows[0].title).toBe("Název z počítače, znovu");
    expect(status()).toBe(e.saved);

    // The version moved on with the forced save, so the next edit saves as usual.
    const forced = server.rows[0].updatedAt;
    await rename("Další název");
    await wait(950);
    expect(server.saves.at(-1)).toMatchObject({ title: "Další název", known: forced });
    expect(server.rows[0].title).toBe("Další název");
    expect(status()).toBe(e.saved);
  });

  it("opens a newer version on its own when the list is read again and nothing is unsaved here", async () => {
    await openPanel();
    await openCarousel();
    server.rows[0] = { ...server.rows[0], title: "Název z telefonu", updatedAt: "2026-12-13T09:30:00.000Z" };
    await readListAgain();

    expect(nameField().value).toBe("Název z telefonu");
    expect(status()).toBe(e.saved);
    expect(answers.asked).toEqual([]);
    expect(server.saves).toEqual([]);

    // The editor now stands on the newer version, so its next edit saves without a question.
    await rename("Další název");
    await wait(950);
    expect(server.saves.map((save) => [save.title, save.known])).toEqual([["Další název", "2026-12-13T09:30:00.000Z"]]);
    expect(status()).toBe(e.saved);
  });

  it("asks which version stays when the list brings a newer one while edits wait here", async () => {
    await openPanel();
    await openCarousel();
    server.mode = "offline";
    await rename("Název z počítače");
    await wait(950);
    expect(status()).toBe(e.saveFailed);

    server.mode = "ok";
    server.rows[0] = { ...server.rows[0], title: "Název z telefonu", updatedAt: "2026-12-13T09:30:00.000Z" };
    await readListAgain();

    expect(nameField().value).toBe("Název z počítače");
    expect(status()).toBe(e.saveConflict);
    expect(server.rows[0].title).toBe("Název z telefonu");
  });

  it("does not take its own save for a change made elsewhere", async () => {
    await openPanel();
    await openCarousel();
    await rename("První název");
    await wait(950);
    await readListAgain();

    expect(nameField().value).toBe("První název");
    expect(status()).toBe(e.saved);
    expect(server.saves).toHaveLength(1);
  });

  it("opens the version the server holds when the owner takes it", async () => {
    await openPanel();
    await openCarousel();
    server.rows[0] = { ...server.rows[0], title: "Název z telefonu", updatedAt: "2026-12-13T09:30:00.000Z" };
    await rename("Název z počítače");
    await wait(950);
    expect(status()).toBe(e.saveConflict);

    const saves = server.saves.length;
    await click(button(e.loadOther));
    await wait(50);

    expect(answers.asked).toEqual([e.loadOtherTitle]);
    expect(nameField().value).toBe("Název z telefonu");
    expect(status()).toBe(e.saved);
    // The edits given up are not saved as the old editor closes.
    expect(server.saves).toHaveLength(saves);
    expect(server.rows[0].title).toBe("Název z telefonu");
  });
});
