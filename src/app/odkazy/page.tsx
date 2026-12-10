import type { Metadata } from "next";
import { PublicLinkLibrary } from "@/components/links/public-link-library";
import { fetchPublicLinks } from "@/lib/public-links";

/**
 * The public link library (owner request, 10 December 2026): the owner's links by category with a description, for
 * sharing with friends. It needs no session; the proxy exempts this path from the login redirect.
 *
 * Only links with a public description are shown, and only their title, URL, that description, pricing and
 * category. The page says nothing about the owner's projects or which of them uses a link. It is not indexed.
 */
const title = "Odkazy pro vývojáře";
const description = "Nástroje, knihovny a zdroje pro tvorbu webu a práci s AI, rozdělené podle kategorií.";

// Every field the root layout fills with the dashboard's name is set again here, so the shared page and its link
// preview carry only the page's own title.
export const metadata: Metadata = {
  title: { absolute: title },
  description,
  applicationName: title,
  appleWebApp: { capable: false, title },
  openGraph: { title, description, type: "website" },
  twitter: { card: "summary", title, description },
  robots: { index: false, follow: false },
};

// Read on every request: the list changes whenever a link is published, and the read is one bounded query.
export const dynamic = "force-dynamic";

export default async function PublicLinksPage() {
  return <PublicLinkLibrary categories={await fetchPublicLinks()} />;
}
