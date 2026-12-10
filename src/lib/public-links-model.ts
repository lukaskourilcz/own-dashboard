import { safeIconUrl } from "@/lib/link-library";

/**
 * The public link library (owner request, 10 December 2026): what the page `/odkazy` shows. Only these fields ever
 * leave the server; the private description, ratings, project relevance, sources and dates stay in `ai_links`.
 */

export type PublicPricing = "free" | "freemium" | "paid";
/** `rank` is the link's place in the library by age, 0 for the newest. It is also the link's key on the page. */
export type PublicLink = { title: string; url: string; description: string; pricing: PublicPricing | null; icon: string | null; rank: number };
export type PublicLinkCategory = { name: string; links: PublicLink[] };
export type PublicLinkRow = { title: string; url: string; public_description: string | null; pricing: string | null; icon_url?: string | null; category: { name: string; sort_order: number | null } | null };

export type PublicPricingFilter = "all" | "unknown" | PublicPricing;
export type PublicLinkSort = "name" | "newest";
/** `category` is a category name; an empty string means every category. */
export type PublicLinkFilter = { query?: string; category?: string; pricing?: PublicPricingFilter; sort?: PublicLinkSort };

export const PUBLIC_LINK_LIMIT = 1000;
export const PUBLIC_PRICING: readonly PublicPricing[] = ["free", "freemium", "paid"];
const OTHER = "Other";

/** A link the page may render: an http(s) URL and a public description. Anything else is dropped, not repaired. */
function publicLink(row: PublicLinkRow, rank: number): PublicLink | null {
  const description = row.public_description?.trim();
  if (!description || !row.title.trim()) return null;
  try { if (!/^https?:$/.test(new URL(row.url).protocol)) return null; } catch { return null; }
  return { title: row.title.trim(), url: row.url, description, pricing: PUBLIC_PRICING.find((value) => value === row.pricing) ?? null, icon: safeIconUrl(row.icon_url), rank };
}

/**
 * Categories in the owner's order, then by name; links by title. Uncategorised links come last under "Other".
 * The rows arrive newest first, so a row's position is its `rank`.
 */
export function groupPublicLinks(rows: readonly PublicLinkRow[]): PublicLinkCategory[] {
  const groups = new Map<string, { order: number; links: PublicLink[] }>();
  rows.forEach((row, rank) => {
    const link = publicLink(row, rank);
    if (!link) return;
    const name = row.category?.name?.trim() || OTHER;
    const group = groups.get(name) ?? { order: row.category?.name ? row.category.sort_order ?? 0 : Number.MAX_SAFE_INTEGER, links: [] };
    group.links.push(link);
    groups.set(name, group);
  });
  return [...groups.entries()]
    .sort(([a, x], [b, y]) => x.order - y.order || a.localeCompare(b))
    .map(([name, group]) => ({ name, links: group.links.sort(byName) }));
}

const byName = (a: PublicLink, b: PublicLink) => a.title.localeCompare(b.title) || a.url.localeCompare(b.url);
const fold = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * The page's filters: words over title, description, URL and category name (case and diacritics ignored), one
 * category, one pricing value, and the order of links inside a category. Categories left empty drop out.
 */
export function filterPublicLinks(categories: readonly PublicLinkCategory[], filter: PublicLinkFilter = {}): PublicLinkCategory[] {
  const words = fold(filter.query ?? "").split(/\s+/).filter(Boolean);
  const pricing = filter.pricing ?? "all";
  return categories.flatMap((category) => {
    if (filter.category && filter.category !== category.name) return [];
    const links = category.links.filter((link) => {
      if (pricing !== "all" && (link.pricing ?? "unknown") !== pricing) return false;
      if (!words.length) return true;
      const text = fold(`${link.title} ${link.description} ${link.url} ${category.name}`);
      return words.every((word) => text.includes(word));
    });
    if (!links.length) return [];
    return [{ name: category.name, links: filter.sort === "newest" ? links.sort((a, b) => a.rank - b.rank) : links }];
  });
}

export const countPublicLinks = (categories: readonly PublicLinkCategory[]) => categories.reduce((sum, category) => sum + category.links.length, 0);

export function publicLinkHost(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; }
}
