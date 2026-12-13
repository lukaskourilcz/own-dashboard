// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FindDialog } from "@/components/text-carousels/find-dialog";
import { demoCarousel } from "@/lib/demo/text-carousel-demo";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { createDeck, updateSlide } from "@/lib/text-carousels/deck";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import type { Deck, TextSlide } from "@/lib/text-carousels/model";

const t = textCarousels.en;
const deck = demoCarousel().deck;

let root: Root;
let host: HTMLDivElement;
let replaced: Array<{ deck: Deck; count: number }>;

const dialog = () => document.querySelector<HTMLElement>('[data-testid="carousel-find-dialog"]')!;
const field = (label: string) => [...dialog().querySelectorAll("label")].find((item) => item.textContent === label)!.control as HTMLInputElement;
const type = (input: HTMLInputElement, value: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
});

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  replaced = [];
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root.render(
      <FindDialog
        open
        onOpenChange={() => undefined}
        deck={deck}
        selected={new Set()}
        onReplace={(update, count) => replaced.push({ deck: update(deck), count })}
        onJump={() => undefined}
        t={t}
      />,
    );
  });
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("Find and replace", () => {
  it("replaces nothing when Enter is pressed in a field", async () => {
    await type(field(t.find.query), "vlak");
    await type(field(t.find.replacement), "autobus");
    expect(dialog().querySelector('[role="status"]')?.textContent).not.toBe(t.find.matches(0));

    await act(async () => { dialog().querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });

    expect(replaced).toEqual([]);
  });

  it("replaces every match on a press of Replace all", async () => {
    await type(field(t.find.query), "vlak");
    await type(field(t.find.replacement), "autobus");
    const button = [...dialog().querySelectorAll("button")].find((item) => item.textContent === t.find.replaceAll)!;
    expect(button.type).toBe("button");

    await act(async () => { button.dispatchEvent(new MouseEvent("click", { bubbles: true })); });

    expect(replaced).toHaveLength(1);
    expect(replaced[0].count).toBeGreaterThan(0);
    expect(JSON.stringify(replaced[0].deck)).toContain("autobus");
    expect(dialog().querySelector('[role="status"]')?.textContent).toBe(t.find.replaced(replaced[0].count));
  });

  it("says how many matches were replaced and how many were left because the text would be too long", async () => {
    // 1,769 characters with 30 matches: with the longer word the text would pass the 2,000 a slide holds.
    const source = Array.from({ length: 30 }, (_, index) => `Vlak ${index + 10} projel údolím a zastavil u malé stanice pod lesem.`).join(" ");
    const base = createDeck({ text: "Krátký text o řece.", title: "Noční vlak", subtitle: "" }, metricsMeasureFor).deck;
    const long = updateSlide(base, base.slides[1].id, { body: source });
    await act(async () => {
      root.render(<FindDialog open onOpenChange={() => undefined} deck={long} selected={new Set()} onReplace={(update, count) => replaced.push({ deck: update(long), count })} onJump={() => undefined} t={t} />);
    });
    await type(field(t.find.query), "vlak");
    await type(field(t.find.replacement), "noční rychlík");
    const button = [...dialog().querySelectorAll("button")].find((item) => item.textContent === t.find.replaceAll)!;

    await act(async () => { button.dispatchEvent(new MouseEvent("click", { bubbles: true })); });

    // Only the title had room. Before, the line said that 31 matches were replaced.
    expect(replaced).toHaveLength(1);
    expect(replaced[0].count).toBe(1);
    expect((replaced[0].deck.slides[0] as { title: string }).title).toBe("Noční noční rychlík");
    expect((replaced[0].deck.slides[1] as TextSlide).body).toBe(source);
    expect(dialog().querySelector('[role="status"]')?.textContent).toBe(`${t.find.replaced(1)} ${t.find.skipped(30)}`);
  });

  it("replaces nothing and says so when no match has room", async () => {
    const source = Array.from({ length: 30 }, (_, index) => `Vlak ${index + 10} projel údolím a zastavil u malé stanice pod lesem.`).join(" ");
    const base = createDeck({ text: "Krátký text o řece.", title: "Noční cesta", subtitle: "" }, metricsMeasureFor).deck;
    const long = updateSlide(base, base.slides[1].id, { body: source });
    await act(async () => {
      root.render(<FindDialog open onOpenChange={() => undefined} deck={long} selected={new Set()} onReplace={(update, count) => replaced.push({ deck: update(long), count })} onJump={() => undefined} t={t} />);
    });
    await type(field(t.find.query), "vlak");
    await type(field(t.find.replacement), "noční rychlík");
    const button = [...dialog().querySelectorAll("button")].find((item) => item.textContent === t.find.replaceAll)!;

    await act(async () => { button.dispatchEvent(new MouseEvent("click", { bubbles: true })); });

    expect(replaced).toEqual([]);
    expect(dialog().querySelector('[role="status"]')?.textContent).toBe(`${t.find.replaced(0)} ${t.find.skipped(30)}`);
  });
});
