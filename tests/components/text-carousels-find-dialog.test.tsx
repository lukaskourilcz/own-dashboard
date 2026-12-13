// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FindDialog } from "@/components/text-carousels/find-dialog";
import { demoCarousel } from "@/lib/demo/text-carousel-demo";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import type { Deck } from "@/lib/text-carousels/model";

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
});
