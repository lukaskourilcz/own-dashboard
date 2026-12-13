import { NextResponse } from "next/server";
import { rejectCrossOrigin } from "@/lib/csrf";
import { rateLimit } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { mapPexelsSearch, PEXELS_PAGE_SIZE, PexelsRequestSchema } from "@/lib/text-carousels/pexels";

export const runtime = "nodejs";

/**
 * POST /api/design-studio/photos  { query, page? }
 *
 * Searches Pexels for portrait photos for a Design studio carousel. Only the search words go to Pexels; nothing is
 * stored. The key stays on the server.
 */
export async function POST(request: Request) {
  const csrf = rejectCrossOrigin(request);
  if (csrf) return csrf;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "not-authenticated" }, { status: 401 });

  const limit = await rateLimit(user.id, { key: "design-studio-photos", limit: 30, windowSec: 60 });
  if (!limit.ok) return NextResponse.json({ error: "rate-limited" }, { status: 429, headers: { "Retry-After": String(limit.retryAfter) } });

  const parsed = PexelsRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid-query" }, { status: 400 });

  const key = process.env.PEXELS_API_KEY;
  if (!key) return NextResponse.json({ error: "search-unavailable" }, { status: 503 });

  const url = new URL("https://api.pexels.com/v1/search");
  url.searchParams.set("query", parsed.data.query);
  url.searchParams.set("page", String(parsed.data.page));
  url.searchParams.set("per_page", String(PEXELS_PAGE_SIZE));
  url.searchParams.set("orientation", "portrait");
  try {
    const response = await fetch(url, { headers: { Authorization: key }, signal: AbortSignal.timeout(10_000), cache: "no-store" });
    if (response.status === 429) return NextResponse.json({ error: "rate-limited" }, { status: 429 });
    if (!response.ok) return NextResponse.json({ error: "search-failed" }, { status: 502 });
    return NextResponse.json(mapPexelsSearch(await response.json()), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "search-failed" }, { status: 502 });
  }
}
