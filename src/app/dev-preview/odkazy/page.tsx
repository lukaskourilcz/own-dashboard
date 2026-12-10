import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { PublicLinkLibrary } from "@/components/links/public-link-library";
import { aiCategories, aiLinks } from "@/lib/demo/fixtures";
import { groupPublicLinks } from "@/lib/public-links-model";

/**
 * Dev/E2E-only harness for the public link library: the real page component over the invented fixture links, so
 * Playwright and axe can exercise the list without a service-role key. Returns 404 in production, like
 * `/dev-preview`. The live page is `/odkazy`.
 */
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function PublicLinksPreviewPage() {
  if (process.env.NODE_ENV === "production" && process.env.NEXT_E2E !== "1") notFound();
  const categories = new Map(aiCategories.map((category) => [category.id, category]));
  const rows = aiLinks
    .filter((link) => (link.record_type ?? "link") === "link" && !link.tip_group)
    .map((link) => {
      const category = link.category_id ? categories.get(link.category_id) : undefined;
      return { title: link.title, url: link.url, public_description: link.description ?? null, pricing: link.pricing ?? null, icon_url: link.icon_url ?? null, category: category ? { name: category.name, sort_order: category.sort_order ?? null } : null };
    });
  return <PublicLinkLibrary categories={groupPublicLinks(rows)} />;
}
