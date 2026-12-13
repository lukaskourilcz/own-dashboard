// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CompanyLogo } from "@/components/career/company-logo";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement; let root: Root;
beforeEach(() => { container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); });

const img = () => container.querySelector("img");
function fire(type: "load" | "error", naturalWidth = 64) {
  const element = img()!;
  Object.defineProperty(element, "naturalWidth", { configurable: true, value: naturalWidth });
  act(() => { element.dispatchEvent(new Event(type)); });
}

describe("CompanyLogo", () => {
  it("shows the initials when there is no logo and no website", () => {
    act(() => root.render(<CompanyLogo name="Example Studio" />));
    expect(img()).toBeNull();
    expect(container.textContent).toBe("ES");
    expect(container.querySelector("[aria-hidden]")).not.toBeNull();
  });

  it("moves from a broken stored logo to the website favicon, then to the initials on the 16 px globe", () => {
    act(() => root.render(<CompanyLogo name="Harbor Analytics" logo_url="https://cdn.example/broken.png" company_website="https://harbor.example" />));
    expect(img()?.getAttribute("src")).toBe("https://cdn.example/broken.png");
    expect(img()?.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(img()?.getAttribute("alt")).toBe("");
    expect(img()?.className).toContain("opacity-0");
    fire("error");
    expect(img()?.getAttribute("src")).toBe("https://www.google.com/s2/favicons?domain=harbor.example&sz=64");
    fire("load", 16);
    expect(img()).toBeNull();
    expect(container.textContent).toBe("HA");
  });

  it("shows a real favicon once it has loaded", () => {
    act(() => root.render(<CompanyLogo name="Lumen Labs" company_website="https://lumen.example" />));
    fire("load", 64);
    expect(img()?.className).toContain("opacity-100");
  });

  it("keeps a stored logo even when it is only 16 px", () => {
    act(() => root.render(<CompanyLogo name="Pine Systems" logo_url="data:image/png;base64,AAAA" size={24} />));
    fire("load", 16);
    expect(img()?.className).toContain("opacity-100");
    expect(container.firstElementChild?.className).toContain("size-6");
  });
});
