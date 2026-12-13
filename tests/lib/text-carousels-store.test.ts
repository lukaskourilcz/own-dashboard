import { beforeEach, describe, expect, it, vi } from "vitest";
import { demoCarousel } from "@/lib/demo/text-carousel-demo";
import { newDeckLogo } from "@/lib/text-carousels/logo";
import { CHANGED_ELSEWHERE, MAX_BODY_CHARS, type CoverSlide, type Deck } from "@/lib/text-carousels/model";
import { createCarousel, saveCarousel, uploadPhoto, uploadType } from "@/lib/text-carousels/store";

/** The Supabase client stood in for by one that records the request it is asked to build. */
const request = vi.hoisted(() => ({
  calls: [] as string[],
  filters: [] as Array<[string, string]>,
  payload: null as unknown,
  uploads: [] as Array<{ path: string; contentType: string }>,
  answer: { data: { id: "c", title: "t", deck: {}, updated_at: "2026-12-13T09:00:01.000000+00:00" } as unknown, error: null as unknown },
}));

vi.mock("@/lib/supabase/client", () => {
  const builder = {
    insert(payload: unknown) { request.calls.push("insert"); request.payload = payload; return builder; },
    update(payload: unknown) { request.calls.push("update"); request.payload = payload; return builder; },
    eq(column: string, value: string) { request.filters.push([column, value]); return builder; },
    select() { return builder; },
    single: async () => request.answer,
    maybeSingle: async () => request.answer,
  };
  const storage = {
    upload: async (path: string, _file: Blob, options: { contentType: string }) => {
      request.uploads.push({ path, contentType: options.contentType });
      return { error: null };
    },
  };
  return {
    createClient: () => ({
      from: () => builder,
      auth: { getSession: async () => ({ data: { session: { user: { id: "00000000-0000-4000-8000-0000000000aa" } } } }) },
      storage: { from: () => storage },
    }),
  };
});

const deck = demoCarousel().deck;
/** A deck the read path would drop: one slide holds more text than the schema allows. */
const unreadable: Deck = { ...deck, slides: deck.slides.map((slide, index) => (index === 1 && slide.kind === "text" ? { ...slide, body: "a".repeat(MAX_BODY_CHARS + 1) } : slide)) };

beforeEach(() => {
  request.calls = [];
  request.filters = [];
  request.payload = null;
  request.uploads = [];
  request.answer = { data: { id: "c", title: "t", deck: {}, updated_at: "2026-12-13T09:00:01.000000+00:00" }, error: null };
});

describe("saveCarousel", () => {
  it("writes the row only while it still is the version the editor holds", async () => {
    const version = await saveCarousel("c", "Název", deck, "2026-12-13T09:00:00.000000+00:00");

    expect(version).toBe("2026-12-13T09:00:01.000000+00:00");
    expect(request.filters).toEqual([["id", "c"], ["updated_at", "2026-12-13T09:00:00.000000+00:00"]]);
    expect(request.payload).toEqual({ title: "Název", deck });
  });

  it("says the carousel was changed elsewhere when no row matched", async () => {
    request.answer = { data: null, error: null };

    await expect(saveCarousel("c", "Název", deck, "2026-12-13T09:00:00.000000+00:00")).rejects.toThrow(CHANGED_ELSEWHERE);
  });

  it("writes whatever the row holds when no version is given", async () => {
    await saveCarousel("c", "Název", deck, null);

    expect(request.filters).toEqual([["id", "c"]]);
  });

  it("passes a database error on", async () => {
    request.answer = { data: null, error: new Error("permission denied") };

    await expect(saveCarousel("c", "Název", deck, null)).rejects.toThrow("permission denied");
  });

  it("sends nothing for a deck that could not be read back", async () => {
    await expect(saveCarousel("c", "Název", unreadable, null)).rejects.toThrow("invalid-deck");
    await expect(createCarousel("Název", unreadable)).rejects.toThrow("invalid-deck");

    expect(request.calls).toEqual([]);
  });
});

describe("the stored version", () => {
  const folder = "00000000-0000-4000-8000-0000000000aa/00000000-0000-4000-8000-0000000000bb";
  const logo: Deck = { ...deck, logo: newDeckLogo({ path: `${folder}/1060a000-0000-4000-8000-000000000001.png`, width: 520, height: 150, alpha: true }, true) };
  const framed: Deck = {
    ...deck,
    slides: deck.slides.map((slide, index) => (index === 0 ? ({ ...slide, instants: [{ id: "1a57a0f0-0000-4000-8000-000000000001", photo: { kind: "upload", path: `${folder}/1a57a000-0000-4000-8000-000000000001.jpg`, focus: { x: 0.5, y: 0.5 } }, note: "Nástupiště 3" }] } as CoverSlide) : slide)),
  };
  const sent = () => (request.payload as { deck: Deck }).deck;

  it("is 2 for a deck with the logo or an instant photo, and the deck given is left as it is", async () => {
    await saveCarousel("c", "Název", logo, null);
    expect(sent()).toEqual({ ...logo, version: 2 });
    expect(logo.version).toBe(1);

    await saveCarousel("c", "Název", framed, null);
    expect(sent()).toEqual({ ...framed, version: 2 });

    const created = await createCarousel("Název", framed);
    expect(sent().version).toBe(2);
    // The editor keeps the very deck it gave.
    expect(created.deck).toBe(framed);
  });

  it("stays 1 for a deck without them, sent as it is", async () => {
    await saveCarousel("c", "Název", deck, null);
    expect(sent()).toBe(deck);
    await createCarousel("Název", { ...deck, logo: null });
    expect(sent().version).toBe(1);
    // A deck stamped 2 whose logo was removed goes back to 1.
    await saveCarousel("c", "Název", { ...logo, version: 2, logo: null }, null);
    expect(sent().version).toBe(1);
  });
});

describe("uploadPhoto", () => {
  const carousel = "00000000-0000-4000-8000-0000000000bb";

  it("keeps a PNG a PNG, so a cover or logo keeps its see-through parts", async () => {
    const photo = await uploadPhoto(carousel, new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" }));

    expect(photo.kind === "upload" && photo.path).toMatch(new RegExp(`^00000000-0000-4000-8000-0000000000aa/${carousel}/[0-9a-f-]{36}\\.png$`));
    expect(request.uploads).toEqual([{ path: photo.kind === "upload" ? photo.path : "", contentType: "image/png" }]);
  });

  it("stores every other picture as a JPEG, as before", async () => {
    const photo = await uploadPhoto(carousel, new Blob([new Uint8Array([255, 216])], { type: "image/jpeg" }));
    await uploadPhoto(carousel, new Blob([new Uint8Array([1])]));

    expect(photo.kind === "upload" && photo.path.endsWith(".jpg")).toBe(true);
    expect(request.uploads.map((upload) => upload.contentType)).toEqual(["image/jpeg", "image/jpeg"]);
    expect(uploadType(new Blob([], { type: "image/webp" }))).toEqual({ extension: "jpg", contentType: "image/jpeg" });
  });
});
