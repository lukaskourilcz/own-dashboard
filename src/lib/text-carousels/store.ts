import { createClient } from "@/lib/supabase/client";
import { CHANGED_ELSEWHERE, parseDeck, UPLOAD_PATH, withStoredVersion, type Carousel, type Deck, type Photo } from "./model";
import type { PexelsSearch } from "./pexels";

/**
 * The owner's carousels in Supabase, read and written from the browser under own-only RLS, and their uploaded
 * photos in the private `design-studio-photos` bucket under `<owner>/<carousel>/`.
 */

export const PHOTO_BUCKET = "design-studio-photos";
/** The list is bounded; the owner keeps a few dozen carousels at most. */
export const CAROUSEL_READ_LIMIT = 200;

type Row = { id: string; title: string; deck: unknown; updated_at: string };

/** Carousels, newest first. A row whose JSON no longer parses is counted, not shown. */
export async function fetchCarousels(): Promise<{ carousels: Carousel[]; unreadable: number }> {
  const { data, error } = await createClient().from("design_carousels").select("id,title,deck,updated_at").order("updated_at", { ascending: false }).limit(CAROUSEL_READ_LIMIT);
  if (error) throw error;
  const carousels: Carousel[] = [];
  let unreadable = 0;
  for (const row of (data ?? []) as Row[]) {
    const deck = parseDeck(row.deck);
    if (deck) carousels.push({ id: row.id, title: row.title, deck, updatedAt: row.updated_at });
    else unreadable += 1;
  }
  return { carousels, unreadable };
}

/** A deck the read path would drop must never replace a readable row, so it is refused before it is sent. */
function assertReadable(deck: Deck) {
  if (!parseDeck(deck)) throw new Error("invalid-deck");
}

/**
 * Inserts a new carousel. The row is written with the version its content needs (`withStoredVersion`); the deck
 * that comes back is the one given, so the editor's copy stays the same object.
 */
export async function createCarousel(title: string, deck: Deck): Promise<Carousel> {
  const stored = withStoredVersion(deck);
  assertReadable(stored);
  const { data, error } = await createClient().from("design_carousels").insert({ title, deck: stored }).select("id,title,deck,updated_at").single();
  if (error) throw error;
  const row = data as Row;
  return { id: row.id, title: row.title, deck, updatedAt: row.updated_at };
}

/**
 * Writes the carousel and returns its new `updated_at`. With `known` the row is written only while it still is
 * that version: a carousel changed since then in another window or on another device is left alone and the save
 * fails with `CHANGED_ELSEWHERE`. Without `known` the row is written whatever it holds.
 *
 * A deck with the logo or instant photos is written as version 2 (`withStoredVersion`), so a tab still on the
 * previous bundle cannot read it and so cannot save it back without them. The deck given is left as it is.
 */
export async function saveCarousel(id: string, title: string, deck: Deck, known: string | null): Promise<string> {
  const stored = withStoredVersion(deck);
  assertReadable(stored);
  const update = createClient().from("design_carousels").update({ title, deck: stored }).eq("id", id);
  const { data, error } = await (known ? update.eq("updated_at", known) : update).select("updated_at").maybeSingle();
  if (error) throw error;
  if (!data) throw new Error(CHANGED_ELSEWHERE);
  return String((data as { updated_at: string }).updated_at);
}

async function ownerId(): Promise<string> {
  const { data } = await createClient().auth.getSession();
  const id = data.session?.user.id;
  if (!id) throw new Error("not-authenticated");
  return id;
}

/** Deletes the carousel's photos, then the row, so no file is left without its carousel. */
export async function deleteCarousel(id: string): Promise<void> {
  const client = createClient();
  const folder = `${await ownerId()}/${id}`;
  const { data: files, error: listError } = await client.storage.from(PHOTO_BUCKET).list(folder, { limit: 1000 });
  if (listError) throw listError;
  if (files?.length) {
    const { error } = await client.storage.from(PHOTO_BUCKET).remove(files.map((file) => `${folder}/${file.name}`));
    if (error) throw error;
  }
  const { error } = await client.from("design_carousels").delete().eq("id", id);
  if (error) throw error;
}

/**
 * The file name ending and content type an upload is stored with. A PNG stays a PNG, so a cover or logo with
 * see-through parts keeps them; everything else is stored as the JPEG the photo upload makes.
 */
export function uploadType(file: Blob): { extension: "png" | "jpg"; contentType: "image/png" | "image/jpeg" } {
  return file.type === "image/png" ? { extension: "png", contentType: "image/png" } : { extension: "jpg", contentType: "image/jpeg" };
}

export async function uploadPhoto(carouselId: string, file: Blob): Promise<Photo> {
  const { extension, contentType } = uploadType(file);
  const path = `${await ownerId()}/${carouselId}/${globalThis.crypto.randomUUID()}.${extension}`;
  if (!UPLOAD_PATH.test(path)) throw new Error("invalid-upload-path");
  const { error } = await createClient().storage.from(PHOTO_BUCKET).upload(path, file, { contentType, upsert: false });
  if (error) throw error;
  return { kind: "upload", path, focus: { x: 0.5, y: 0.5 } };
}

export async function downloadPhoto(path: string): Promise<Blob> {
  const { data, error } = await createClient().storage.from(PHOTO_BUCKET).download(path);
  if (error || !data) throw error ?? new Error("photo-unavailable");
  return data;
}

/** Removes uploads the deck no longer uses. Failures are ignored: a stray file costs storage, not correctness. */
export async function removePhotos(paths: string[]): Promise<void> {
  if (!paths.length) return;
  await createClient().storage.from(PHOTO_BUCKET).remove(paths).catch(() => undefined);
}

export async function searchPexels(query: string, page = 1): Promise<PexelsSearch> {
  const response = await fetch("/api/design-studio/photos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query, page }) });
  const body = (await response.json().catch(() => ({}))) as Partial<PexelsSearch> & { error?: string };
  if (!response.ok) throw new Error(body.error ?? "search-failed");
  return { photos: body.photos ?? [], hasMore: Boolean(body.hasMore) };
}

/** Generates a fallback slide photo via Fal AI Seedream 4.5 (or Gemini) when stock libraries return nothing. */
export async function generateStudioPhoto(carouselId: string, query: string): Promise<Photo | null> {
  const response = await fetch("/api/design-studio/photos/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ carouselId, query }),
  });
  if (!response.ok) return null;
  const body = (await response.json().catch(() => ({}))) as { photo?: Photo };
  return body.photo ?? null;
}
