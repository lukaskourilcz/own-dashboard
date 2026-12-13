import { describe, expect, it } from "vitest";
import { NAV_GROUPS } from "@/components/nav/sidebar";
import { nav } from "@/lib/i18n/sections/nav";
import { tabFromSlug, tabToPath } from "@/lib/nav-tabs";
import { sortByNavOrder } from "@/lib/use-prefs";

/**
 * The Career heading (owner request, 13 December 2026) sits right after Work, like Work and Money, and holds Dev jobs,
 * Cover letters and CV.
 */
describe("navigation groups", () => {
  it("puts the Career group right after Work with Dev jobs, Cover letters and CV", () => {
    const ids = NAV_GROUPS.map((group) => group.id);
    expect(ids.indexOf("career")).toBe(ids.indexOf("work") + 1);
    const career = NAV_GROUPS.find((group) => group.id === "career")!;
    expect(career.items.map((item) => item.value)).toEqual(["career", "cover-letters", "cv"]);
    expect(NAV_GROUPS.find((group) => group.id === "work")!.items.map((item) => item.value)).not.toContain("career");
    expect(NAV_GROUPS.flatMap((group) => group.items).filter((item) => item.value === "career")).toHaveLength(1);
  });

  it("names the group Career / Kariéra and the section Dev jobs / Dev inzeráty", () => {
    expect(nav.en.groups.career).toBe("Career");
    expect(nav.cs.groups.career).toBe("Kariéra");
    expect(nav.en.sections.career).toBe("Dev jobs");
    expect(nav.cs.sections.career).toBe("Dev inzeráty");
    expect(nav.en.sections["cover-letters"]).toBe("Cover letters");
    expect(nav.cs.sections["cover-letters"]).toBe("Motivační dopis");
    expect(nav.en.sections.cv).toBe("CV");
    expect(nav.cs.sections.cv).toBe("Životopis");
    for (const group of NAV_GROUPS) {
      expect(nav.en.groups[group.id], group.id).toBeTruthy();
      expect(nav.cs.groups[group.id], group.id).toBeTruthy();
    }
  });

  it("keeps the Dev jobs address, its old /jobs alias and the deep links", () => {
    expect(tabToPath("career")).toBe("/career");
    expect(tabFromSlug(["career"])).toBe("career");
    expect(tabFromSlug(["jobs"])).toBe("career");
    expect(tabToPath("cover-letters")).toBe("/cover-letters");
    expect(tabFromSlug(["cover-letters"])).toBe("cover-letters");
    expect(tabToPath("cv")).toBe("/cv");
    expect(tabFromSlug(["cv"])).toBe("cv");
  });

  it("keeps sections a saved order does not know after the ones it does", () => {
    const items = [{ value: "career" }, { value: "later-a" }, { value: "later-b" }];
    expect(sortByNavOrder(items, ["career", "work"]).map((item) => item.value)).toEqual(["career", "later-a", "later-b"]);
  });
});
