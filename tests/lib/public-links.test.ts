import { describe, expect, it } from "vitest";
import { countPublicLinks, filterPublicLinks, groupPublicLinks, publicLinkHost, type PublicLinkRow } from "@/lib/public-links-model";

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
    expect(group!.links[0]).toEqual({ title: "Tool", url: "https://tool.dev/", description: "Popis nástroje Tool.", pricing: null, icon: null, rank: 0 });
  });

  it("searches title, description, host and category without case or diacritics", () => {
    const groups = groupPublicLinks([row("Vitest", "Testing"), row("Motion", "Animation", { public_description: "Knihovna pro plynulé animace." })]);
    const titles = (query: string) => filterPublicLinks(groups, { query }).flatMap((group) => group.links.map((link) => link.title));
    expect(filterPublicLinks(groups, { query: "PLYNULE" }).map((group) => group.name)).toEqual(["Animation"]);
    expect(titles("testing")).toEqual(["Vitest"]);
    expect(titles("vitest.dev")).toEqual(["Vitest"]);
    expect(titles("nothing here")).toEqual([]);
    expect(titles("  ")).toEqual(["Motion", "Vitest"]);
    expect(filterPublicLinks(groups)).toHaveLength(2);
  });

  it("filters by category and by pricing, with links of unknown pricing as their own group", () => {
    const groups = groupPublicLinks([
      row("Vitest", "Testing"), row("Knip", "Testing", { pricing: "freemium" }), row("Motion", "Animation", { pricing: "paid" }), row("Zod", "Animation", { pricing: null }),
    ]);
    const titles = (filter: Parameters<typeof filterPublicLinks>[1]) => filterPublicLinks(groups, filter).flatMap((group) => group.links.map((link) => link.title));
    expect(titles({ category: "Testing" })).toEqual(["Knip", "Vitest"]);
    expect(titles({ category: "" })).toHaveLength(4);
    expect(titles({ pricing: "free" })).toEqual(["Vitest"]);
    expect(titles({ pricing: "freemium" })).toEqual(["Knip"]);
    expect(titles({ pricing: "paid" })).toEqual(["Motion"]);
    expect(titles({ pricing: "unknown" })).toEqual(["Zod"]);
    expect(titles({ category: "Testing", pricing: "paid" })).toEqual([]);
    expect(titles({ category: "Animation", pricing: "paid", query: "motion" })).toEqual(["Motion"]);
  });

  it("orders links inside a category by name, or newest first by their place in the rows", () => {
    // Rows arrive newest first: Zod is the newest, Knip the oldest.
    const rows = [row("Zod", "Testing"), row("Vitest", "Testing"), row("Knip", "Testing")];
    const titles = (sort: "name" | "newest") => filterPublicLinks(groupPublicLinks(rows), { sort })[0]!.links.map((link) => link.title);
    expect(titles("name")).toEqual(["Knip", "Vitest", "Zod"]);
    expect(titles("newest")).toEqual(["Zod", "Vitest", "Knip"]);
    expect(countPublicLinks(groupPublicLinks(rows))).toBe(3);
  });

  it("passes on a stored icon only when it is https or an inline image", () => {
    const icons = groupPublicLinks([
      row("Https", "Icons", { icon_url: "https://cdn.example.com/icon.png" }),
      row("Inline", "Icons", { icon_url: "data:image/svg+xml,%3Csvg%3E%3C/svg%3E" }),
      row("Plain", "Icons", { icon_url: "http://example.com/icon.png" }),
      row("Script", "Icons", { icon_url: "javascript:alert(1)" }),
      row("Html", "Icons", { icon_url: "data:text/html;base64,PHNjcmlwdD4=" }),
      row("None", "Icons"),
    ])[0]!.links.map((link) => [link.title, link.icon]);
    expect(Object.fromEntries(icons)).toEqual({ Https: "https://cdn.example.com/icon.png", Inline: "data:image/svg+xml,%3Csvg%3E%3C/svg%3E", Plain: null, Script: null, Html: null, None: null });
  });

  it("shows a host without www", () => {
    expect(publicLinkHost("https://www.example.com/docs")).toBe("example.com");
  });
});
