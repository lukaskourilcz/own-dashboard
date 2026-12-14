// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SegmentedControl } from "@/components/ui/segmented-control";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

const OPTIONS = [
  { value: "one", label: "One", badge: 1, badgeLabel: "1 item" },
  { value: "two", label: "Two", badge: 0, badgeLabel: "0 items" },
  { value: "three", label: "Three" },
] as const;

function Harness({ start = "one" }: { start?: string }) {
  const [value, setValue] = useState(start);
  return <SegmentedControl value={value} onValueChange={setValue} options={OPTIONS} aria-label="Pick one" />;
}

const radios = () => [...container.querySelectorAll<HTMLButtonElement>("[role='radio']")];
const checked = () => radios().find((radio) => radio.getAttribute("aria-checked") === "true")?.textContent;
const press = (element: HTMLElement, key: string) =>
  act(() => { element.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); });

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("SegmentedControl", () => {
  it("is a labelled radio group with one tab stop on the selected segment", () => {
    act(() => root.render(<Harness />));
    const group = container.querySelector("[role='radiogroup']")!;
    expect(group.getAttribute("aria-label")).toBe("Pick one");
    expect(radios().map((radio) => radio.tabIndex)).toEqual([0, -1, -1]);
    expect(radios().map((radio) => radio.getAttribute("aria-checked"))).toEqual(["true", "false", "false"]);
    // The badge is shown, and spoken through its own words.
    expect(radios()[0].textContent).toBe("One1, 1 item");
    expect(radios()[0].querySelector("[aria-hidden]")?.textContent).toBe("1");
    expect(radios()[2].textContent).toBe("Three");
  });

  it("moves and selects with the arrow keys, wrapping at both ends, and jumps with Home and End", () => {
    act(() => root.render(<Harness />));
    radios()[0].focus();
    press(radios()[0], "ArrowRight");
    expect(checked()).toBe("Two0, 0 items");
    expect(document.activeElement).toBe(radios()[1]);
    press(radios()[1], "ArrowDown");
    expect(checked()).toBe("Three");
    press(radios()[2], "ArrowRight");
    expect(checked()).toBe("One1, 1 item");
    expect(document.activeElement).toBe(radios()[0]);
    press(radios()[0], "ArrowLeft");
    expect(checked()).toBe("Three");
    press(radios()[2], "ArrowUp");
    expect(checked()).toBe("Two0, 0 items");
    press(radios()[1], "Home");
    expect(checked()).toBe("One1, 1 item");
    press(radios()[0], "End");
    expect(checked()).toBe("Three");
    expect(radios().map((radio) => radio.tabIndex)).toEqual([-1, -1, 0]);
    // Other keys do nothing.
    press(radios()[2], "a");
    expect(checked()).toBe("Three");
  });

  it("selects on click", () => {
    act(() => root.render(<Harness />));
    act(() => radios()[1].click());
    expect(checked()).toBe("Two0, 0 items");
  });

  it("keeps the first segment reachable when the value matches no option", () => {
    act(() => root.render(<Harness start="none" />));
    expect(radios().map((radio) => radio.tabIndex)).toEqual([0, -1, -1]);
    expect(checked()).toBeUndefined();
  });
});
