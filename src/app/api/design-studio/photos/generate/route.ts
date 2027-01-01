import { NextResponse } from "next/server";
import { z } from "zod";
import { rejectCrossOrigin } from "@/lib/csrf";
import { generateDneskaiIllustration } from "@/lib/marketing/dneskai-media-sources";
import { rateLimit } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { UPLOAD_PATH, type Photo } from "@/lib/text-carousels/model";
import { PEXELS_QUERY_MAX } from "@/lib/text-carousels/pexels";

export const runtime = "nodejs";

const PHOTO_BUCKET = "design-studio-photos";

const GenerateRequestSchema = z.object({
  query: z.string().trim().min(1).max(PEXELS_QUERY_MAX),
  carouselId: z.string().uuid(),
});

function buildDesignStudioPrompt(query: string): string {
  return [
    "Editorial background photography or clean conceptual visual for an Instagram carousel slide.",
    `Topic keywords: ${query}`,
    "Composition: vertical 4:5 portrait framing, moody aesthetic lighting, clean negative space for typography overlay, high visual craft.",
    "No text, letters, numbers, logos, watermarks, or UI overlays.",
  ].join("\n");
}

/**
 * POST /api/design-studio/photos/generate  { query, carouselId }
 *
 * Fallback photo generator for Design Studio using Fal AI Seedream 4.5 (or Gemini when FAL_API_KEY is unset),
 * reusing DNESKAi's image generation pipeline. Stores the resulting image in the user's private
 * `design-studio-photos` bucket and returns a standard `upload` Photo object.
 */
export async function POST(request: Request) {
  const csrf = rejectCrossOrigin(request);
  if (csrf) return csrf;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "not-authenticated" }, { status: 401 });

  const limit = await rateLimit(user.id, { key: "design-studio-photo-generate", limit: 15, windowSec: 60 });
  if (!limit.ok) {
    return NextResponse.json(
      { error: "rate-limited" },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
    );
  }

  const parsed = GenerateRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid-request" }, { status: 400 });

  const bytes = await generateDneskaiIllustration(buildDesignStudioPrompt(parsed.data.query), process.env);
  if (!bytes) return NextResponse.json({ error: "generation-unavailable" }, { status: 503 });

  const path = `${user.id}/${parsed.data.carouselId}/${globalThis.crypto.randomUUID()}.jpg`;
  if (!UPLOAD_PATH.test(path)) return NextResponse.json({ error: "invalid-upload-path" }, { status: 500 });

  const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, bytes, {
    contentType: "image/jpeg",
    upsert: false,
  });
  if (error) return NextResponse.json({ error: "upload-failed" }, { status: 502 });

  const photo: Photo = { kind: "upload", path, focus: { x: 0.5, y: 0.5 } };
  return NextResponse.json({ photo }, { headers: { "Cache-Control": "no-store" } });
}
