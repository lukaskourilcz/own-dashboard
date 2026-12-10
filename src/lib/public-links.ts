import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { groupPublicLinks, PUBLIC_LINK_LIMIT, type PublicLinkCategory, type PublicLinkRow } from "@/lib/public-links-model";

/**
 * Reads the public link library with the service role, because the page has no session and `ai_links` is own-only.
 * The select names the public columns and nothing else, and the filters are the publishing rule: a public
 * description, an ordinary link, not a saved Instagram tip. Returns null when the read is not possible, so the page
 * can say so instead of failing.
 */
export async function fetchPublicLinks(): Promise<PublicLinkCategory[] | null> {
  try {
    const { data, error } = await createAdminClient()
      .from("ai_links")
      .select("title,url,public_description,pricing,icon_url,category:ai_categories(name,sort_order)")
      .not("public_description", "is", null)
      .eq("record_type", "link")
      .is("tip_group", null)
      // Newest first: the position becomes the link's `rank`, so no date has to leave the server.
      .order("created_at", { ascending: false })
      .order("title", { ascending: true })
      .limit(PUBLIC_LINK_LIMIT);
    if (error) return null;
    return groupPublicLinks((data ?? []) as unknown as PublicLinkRow[]);
  } catch {
    return null;
  }
}
