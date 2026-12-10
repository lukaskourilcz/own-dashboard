/**
 * The public link library (owner request, 10 December 2026): what the page `/odkazy` shows. Only these fields ever
 * leave the server; the private description, ratings, project relevance and sources stay in `ai_links`.
 */
export type PublicLink = { title: string; url: string; description: string; pricing: "free" | "freemium" | "paid" | null };
export type PublicLinkCategory = { name: string; links: PublicLink[] };
export type PublicLinkRow = { title: string; url: string; public_description: string | null; pricing: string | null; category: { name: string; sort_order: number | null } | null };

export const PUBLIC_LINK_LIMIT = 1000;
const OTHER = "Other";
const PRICING = new Set(["free", "freemium", "paid"]);

/** A link the page may render: an http(s) URL and a public description. Anything else is dropped, not repaired. */
function publicLink(row: PublicLinkRow): PublicLink | null {
  const description = row.public_description?.trim();
  if (!description || !row.title.trim()) return null;
  try { if (!/^https?:$/.test(new URL(row.url).protocol)) return null; } catch { return null; }
  return { title: row.title.trim(), url: row.url, description, pricing: PRICING.has(row.pricing ?? "") ? (row.pricing as PublicLink["pricing"]) : null };
}

/** Categories in the owner's order, then by name; links by title. Uncategorised links come last under "Other". */
export function groupPublicLinks(rows: readonly PublicLinkRow[]): PublicLinkCategory[] {
  const groups = new Map<string, { order: number; links: PublicLink[] }>();
  for (const row of rows) {
    const link = publicLink(row);
    if (!link) continue;
    const name = row.category?.name?.trim() || OTHER;
    const group = groups.get(name) ?? { order: row.category?.name ? row.category.sort_order ?? 0 : Number.MAX_SAFE_INTEGER, links: [] };
    group.links.push(link);
    groups.set(name, group);
  }
  return [...groups.entries()]
    .sort(([a, x], [b, y]) => x.order - y.order || a.localeCompare(b))
    .map(([name, group]) => ({ name, links: group.links.sort((a, b) => a.title.localeCompare(b.title) || a.url.localeCompare(b.url)) }));
}

/** Search over title, description, host and category name, case and diacritics ignored. Empty categories drop out. */
export function filterPublicLinks(categories: readonly PublicLinkCategory[], query: string): PublicLinkCategory[] {
  const fold = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [...categories];
  return categories.flatMap((category) => {
    const links = category.links.filter((link) => { const text = fold(`${link.title} ${link.description} ${link.url} ${category.name}`); return words.every((word) => text.includes(word)); });
    return links.length ? [{ name: category.name, links }] : [];
  });
}

export function publicLinkHost(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; }
}
