"use client";

import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { closingDemoCarousel, drawDemoPicture, PREVIEW_OWNER } from "@/lib/demo/text-carousel-closing-demo";
import { demoCarousel } from "@/lib/demo/text-carousel-demo";
import { drawInstantDemoPicture, instantsDemoCarousel } from "@/lib/demo/text-carousel-instants-demo";
import { qk } from "@/lib/queries/keys";
import type { Carousel, Deck, Photo } from "@/lib/text-carousels/model";
import type { PexelsSearch } from "@/lib/text-carousels/pexels";
import { createCarousel, deleteCarousel, downloadPhoto, fetchCarousels, generateStudioPhoto, removePhotos, saveCarousel, searchPexels, uploadPhoto, uploadType } from "@/lib/text-carousels/store";

export type CarouselStore = {
  preview: boolean;
  pending: boolean;
  error: boolean;
  refetch: () => void;
  carousels: Carousel[];
  unreadable: number;
  create: (title: string, deck: Deck) => Promise<Carousel>;
  /**
   * Saves the carousel when it still is the version `base` on the server and resolves to its new version. A
   * carousel changed elsewhere since `base` fails with `CHANGED_ELSEWHERE`, unless `force` writes over it.
   */
  save: (id: string, title: string, deck: Deck, base: string, force?: boolean) => Promise<string>;
  /** The edits of a carousel that are not saved: a save on its way, or one that failed. Null when all is saved. */
  unsaved: (id: string) => Draft | null;
  /** Drops the unsaved edits of a carousel and reads the list again, for the version the server holds. */
  reload: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  upload: (carouselId: string, file: Blob) => Promise<Photo>;
  download: (path: string) => Promise<Blob>;
  discardUploads: (paths: string[]) => Promise<void>;
  search: (query: string, page: number) => Promise<PexelsSearch>;
  /** Generates a fallback photo via Fal AI / Gemini when stock search yields no photo. */
  generatePhoto?: (carouselId: string, query: string) => Promise<Photo | null>;
};

type List = { carousels: Carousel[]; unreadable: number };

/** Edits waiting to be saved, with the server version they were made on. */
export type Draft = { title: string; deck: Deck; base: string };

/**
 * What the saves of one page have in common. It hangs on the query client and not on the hook, so it outlives the
 * panel: an editor closed by a move to another section still finishes its save here, and a save that failed is
 * found again when the section is opened the next time.
 */
type Ledger = {
  /** How many saves each carousel has started, so an older save that returns late is told apart from the newest. */
  turns: Map<string, number>;
  drafts: Map<string, Draft>;
  /** `<id>:<version>` to the version this page's own save replaced it with. */
  replaced: Map<string, string>;
  /** The last save of each carousel; the next one waits for it. */
  tails: Map<string, Promise<unknown>>;
};

const LEDGERS = new WeakMap<QueryClient, Ledger>();

function ledgerOf(client: QueryClient): Ledger {
  let ledger = LEDGERS.get(client);
  if (!ledger) {
    ledger = { turns: new Map(), drafts: new Map(), replaced: new Map(), tails: new Map() };
    LEDGERS.set(client, ledger);
  }
  return ledger;
}

/** The version `base` has become through this page's own saves: an editor that still holds an older one is not behind. */
function currentVersion(ledger: Ledger, id: string, base: string): string {
  let version = base;
  for (let step = 0; step < 10_000; step += 1) {
    const next = ledger.replaced.get(`${id}:${version}`);
    if (next === undefined || next === version) break;
    version = next;
  }
  return version;
}

/**
 * The preview's carousels to start from: `?studioFixture=closing` asks for "Noční vlak" with a closing slide, and
 * `?studioFixture=instants` for the same with instant photos on the cover and a logo.
 */
type Fixture = "closing" | "instants" | null;

function readFixture(): Fixture {
  const asked = new URLSearchParams(window.location.search).get("studioFixture");
  return asked === "closing" || asked === "instants" ? asked : null;
}

function seedOf(fixture: Fixture): Carousel {
  if (fixture === "closing") return closingDemoCarousel();
  if (fixture === "instants") return instantsDemoCarousel();
  return demoCarousel();
}

/** The address of the page does not change while the panel is open, so there is nothing to listen to. */
function noAddressEvents(): () => void {
  return () => undefined;
}

function sorted(carousels: Carousel[]): Carousel[] {
  return [...carousels].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/**
 * The owner's carousels through one query. On /dev-preview and /guest nothing is read or written: carousels and
 * uploaded photos live in component state and Pexels is not called.
 */
export function useCarouselStore(isPreview: boolean): CarouselStore {
  const client = useQueryClient();
  // The list is read again every time the window is used again, so a carousel edited on another device in the
  // meantime shows as it is now, in the list and in an editor left open.
  const query = useQuery({ queryKey: qk.textCarousels, queryFn: fetchCarousels, enabled: !isPreview, staleTime: 60_000, refetchOnWindowFocus: "always" });
  // The flag is read after hydration: the server and the first render in the browser both start from the plain
  // demo carousel, so the page renders the same on both sides, and the list then becomes the one asked for.
  const fixture = useSyncExternalStore(noAddressEvents, readFixture, () => null);
  const seed = useMemo(() => [seedOf(fixture)], [fixture]);
  /** The preview's carousels once the owner has changed any; until then the seed. */
  const [previewList, setPreviewList] = useState<Carousel[] | null>(null);
  const previewFiles = useRef(new Map<string, Blob>());
  const ledger = ledgerOf(client);

  const put = useCallback((change: (list: Carousel[]) => Carousel[]) => {
    if (isPreview) setPreviewList((current) => sorted(change(current ?? seed)));
    else client.setQueryData<List>(qk.textCarousels, (current) => ({ carousels: sorted(change(current?.carousels ?? [])), unreadable: current?.unreadable ?? 0 }));
  }, [client, isPreview, seed]);

  const create = useCallback(async (title: string, deck: Deck) => {
    const carousel = isPreview ? { id: globalThis.crypto.randomUUID(), title, deck, updatedAt: new Date().toISOString() } : await createCarousel(title, deck);
    put((list) => [carousel, ...list.filter((item) => item.id !== carousel.id)]);
    return carousel;
  }, [isPreview, put]);

  const save = useCallback((id: string, title: string, deck: Deck, base: string, force = false) => {
    const turn = (ledger.turns.get(id) ?? 0) + 1;
    ledger.turns.set(id, turn);
    // The edits are kept apart from the list until the server has them: the list shows what is saved, and a
    // carousel opened again before or after a failed save starts from these edits and saves them.
    ledger.drafts.set(id, { title, deck, base });
    const run = async () => {
      const known = currentVersion(ledger, id, base);
      const updatedAt = isPreview ? new Date().toISOString() : await saveCarousel(id, title, deck, force ? null : known);
      ledger.replaced.set(`${id}:${known}`, updatedAt);
      // A later save of the same carousel carries newer values; this one must not put its own in their place.
      if (ledger.turns.get(id) === turn) {
        ledger.drafts.delete(id);
        put((list) => list.map((item) => (item.id === id ? { ...item, title, deck, updatedAt } : item)));
      }
      return updatedAt;
    };
    // One save of a carousel at a time, also when an editor that is closing and one just opened both save it.
    const result = (ledger.tails.get(id) ?? Promise.resolve()).then(run, run);
    ledger.tails.set(id, result.catch(() => undefined));
    return result;
  }, [isPreview, put, ledger]);

  const unsaved = useCallback((id: string) => ledger.drafts.get(id) ?? null, [ledger]);

  const { refetch } = query;
  const reload = useCallback(async (id: string) => {
    ledger.turns.set(id, (ledger.turns.get(id) ?? 0) + 1);
    ledger.drafts.delete(id);
    if (!isPreview) await refetch();
  }, [isPreview, ledger, refetch]);

  const remove = useCallback(async (id: string) => {
    if (!isPreview) await deleteCarousel(id);
    ledger.drafts.delete(id);
    put((list) => list.filter((item) => item.id !== id));
  }, [isPreview, put, ledger]);

  const upload = useCallback(async (carouselId: string, file: Blob): Promise<Photo> => {
    if (!isPreview) return uploadPhoto(carouselId, file);
    const path = `${PREVIEW_OWNER}/${carouselId}/${globalThis.crypto.randomUUID()}.${uploadType(file).extension}`;
    previewFiles.current.set(path, file);
    return { kind: "upload", path, focus: { x: 0.5, y: 0.5 } };
  }, [isPreview]);

  const download = useCallback(async (path: string) => {
    if (!isPreview) return downloadPhoto(path);
    const file = previewFiles.current.get(path);
    if (file) return file;
    // The demo's covers, logos and photos are drawn the first time they are asked for and kept like an upload.
    const drawn = (await drawDemoPicture(path)) ?? (await drawInstantDemoPicture(path));
    if (!drawn) throw new Error("photo-unavailable");
    previewFiles.current.set(path, drawn);
    return drawn;
  }, [isPreview]);

  const discardUploads = useCallback(async (paths: string[]) => {
    if (isPreview) for (const path of paths) previewFiles.current.delete(path);
    else await removePhotos(paths);
  }, [isPreview]);

  const search = useCallback(async (text: string, page: number) => {
    if (isPreview) throw new Error("search-preview");
    return searchPexels(text, page);
  }, [isPreview]);

  const generatePhoto = useCallback(async (carouselId: string, text: string) => {
    if (isPreview) return null;
    return generateStudioPhoto(carouselId, text);
  }, [isPreview]);

  return useMemo(() => ({
    preview: isPreview,
    pending: !isPreview && query.isPending,
    // A list already read stays on screen when reading it again fails; the next read replaces it.
    error: !isPreview && query.isError && query.data === undefined,
    refetch: () => void refetch(),
    carousels: isPreview ? previewList ?? seed : query.data?.carousels ?? [],
    unreadable: isPreview ? 0 : query.data?.unreadable ?? 0,
    create, save, unsaved, reload, remove, upload, download, discardUploads, search, generatePhoto,
  }), [isPreview, query.isPending, query.isError, query.data, previewList, seed, refetch, create, save, unsaved, reload, remove, upload, download, discardUploads, search, generatePhoto]);
}
