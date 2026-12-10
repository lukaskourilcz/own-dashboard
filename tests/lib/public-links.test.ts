import { describe, expect, it } from "vitest";
import { filterPublicLinks, groupPublicLinks, publicLinkHost, type PublicLinkRow } from "@/lib/public-links-model";

const row = (title: string, category: string | null, extra: Partial<PublicLinkRow> = {}): PublicLinkRow => ({
  title, url: `https://${title.toLowerCase().replace(/\s+/g, "")}.dev/`, public_description: `Popis nástroje ${title}.`, pricing: "free",
  category: category ? { name: category, sort_order: category === "Testing" ? 2 : 1 } : null, ...extra,
});

describe("public link library", () => {
  it("groups by category in the owner's order with uncategorised links last", () => {
    const groups = groupPublicLinks([row("Vitest", "Testing"), row("Zod", null), row("Motion", "Animation"), row("Knip", "Testing")]);
    expect(groups.map((group) => group.name)).toEqual(["Animation", "Testing", "Other"]);
    expect(groups[1]!.links.map((link) => link.title)).toEqual(["Knip", "Vitest"]);
  });

  it("drops a link without a public description, a title or an http(s) URL", () => {
    const groups = groupPublicLinks([
      row("Private", "Testing", { public_description: null }), row("Blank", "Testing", { public_description: "  " }),
      row("Script", "Testing", { url: "javascript:alert(1)" }), row("Broken", "Testing", { url: "not a url" }), row("Kept", "Testing"),
    ]);
    expect(groups.flatMap((group) => group.links.map((link) => link.title))).toEqual(["Kept"]);
  });

  it("keeps only the public fields and a known pricing value", () => {
    const [group] = groupPublicLinks([row("Tool", "Testing", { pricing: "enterprise" })]);
    expect(group!.links[0]).toEqual({ title: "Tool", url: "https://tool.dev/", description: "Popis nástroje Tool.", pricing: null });
  });

  it("searches title, description, host and category without case or diacritics", () => {
    const groups = groupPublicLinks([row("Vitest", "Testing"), row("Motion", "Animation", { public_description: "Knihovna pro plynulé animace." })]);
    expect(filterPublicLinks(groups, "PLYNULE").map((group) => group.name)).toEqual(["Animation"]);
    expect(filterPublicLinks(groups, "testing").flatMap((group) => group.links.map((link) => link.title))).toEqual(["Vitest"]);
    expect(filterPublicLinks(groups, "vitest.dev")).toHaveLength(1);
    expect(filterPublicLinks(groups, "nothing here")).toEqual([]);
    expect(filterPublicLinks(groups, "  ")).toHaveLength(2);
  });

  it("shows a host without www", () => {
    expect(publicLinkHost("https://www.example.com/docs")).toBe("example.com");
  });
});
