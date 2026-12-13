"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { demoCarousel } from "@/lib/demo/text-carousel-demo";
import { qk } from "@/lib/queries/keys";
import type { Carousel, Deck, Photo } from "@/lib/text-carousels/model";
import type { PexelsSearch } from "@/lib/text-carousels/pexels";
import { createCarousel, deleteCarousel, downloadPhoto, fetchCarousels, removePhotos, saveCarousel, searchPexels, uploadPhoto } from "@/lib/text-carousels/store";

export type CarouselStore = {
  preview: boolean;
  pending: boolean;
  error: boolean;
  refetch: () => void;
  carousels: Carousel[];
  unreadable: number;
  create: (title: string, deck: Deck) => Promise<Carousel>;
  save: (id: string, title: string, deck: Deck) => Promise<void>;
  remove: (id: string) => Promise<void>;
  upload: (carouselId: string, file: Blob) => Promise<Photo>;
  download: (path: string) => Promise<Blob>;
  discardUploads: (paths: string[]) => Promise<void>;
  search: (query: string, page: number) => Promise<PexelsSearch>;
};

type List = { carousels: Carousel[]; unreadable: number };

const PREVIEW_OWNER = "00000000-0000-4000-8000-000000000000";

function sorted(carousels: Carousel[]): Carousel[] {
  return [...carousels].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/**
 * The owner's carousels through one query. On /dev-preview and /guest nothing is read or written: carousels and
 * uploaded photos live in component state and Pexels is not called.
 */
export function useCarouselStore(isPreview: boolean): CarouselStore {
  const client = useQueryClient();
  const query = useQuery({ queryKey: qk.textCarousels, queryFn: fetchCarousels, enabled: !isPreview, staleTime: 60_000 });
  const [previewList, setPreviewList] = useState<Carousel[]>(() => [demoCarousel()]);
  const previewFiles = useRef(new Map<string, Blob>());
  /** How many saves each carousel has started, so an older save that returns late is told apart from the newest. */
  const saveTurns = useRef(new Map<string, number>());

  const put = useCallback((change: (list: Carousel[]) => Carousel[]) => {
    if (isPreview) setPreviewList((current) => sorted(change(current)));
    else client.setQueryData<List>(qk.textCarousels, (current) => ({ carousels: sorted(change(current?.carousels ?? [])), unreadable: current?.unreadable ?? 0 }));
  }, [client, isPreview]);

  const create = useCallback(async (title: string, deck: Deck) => {
    const carousel = isPreview ? { id: globalThis.crypto.randomUUID(), title, deck, updatedAt: new Date().toISOString() } : await createCarousel(title, deck);
    put((list) => [carousel, ...list.filter((item) => item.id !== carousel.id)]);
    return carousel;
  }, [isPreview, put]);

  const save = useCallback(async (id: string, title: string, deck: Deck) => {
    const turn = (saveTurns.current.get(id) ?? 0) + 1;
    saveTurns.current.set(id, turn);
    const write = (updatedAt?: string) => put((list) => list.map((item) => (item.id === id ? { ...item, title, deck, ...(updatedAt ? { updatedAt } : {}) } : item)));
    // The list holds the edit before the save returns, so a carousel reopened at once starts from this deck. A
    // failed save keeps it: the editor says so and saves again.
    write();
    const updatedAt = isPreview ? new Date().toISOString() : await saveCarousel(id, title, deck);
    // A later save of the same carousel has put its own values in the list by now; this one must not undo them.
    if (saveTurns.current.get(id) === turn) write(updatedAt);
  }, [isPreview, put]);

  const remove = useCallback(async (id: string) => {
    if (!isPreview) await deleteCarousel(id);
    put((list) => list.filter((item) => item.id !== id));
  }, [isPreview, put]);

  const upload = useCallback(async (carouselId: string, file: Blob): Promise<Photo> => {
    if (!isPreview) return uploadPhoto(carouselId, file);
    const path = `${PREVIEW_OWNER}/${carouselId}/${globalThis.crypto.randomUUID()}.jpg`;
    previewFiles.current.set(path, file);
    return { kind: "upload", path, focus: { x: 0.5, y: 0.5 } };
  }, [isPreview]);

  const download = useCallback(async (path: string) => {
    if (!isPreview) return downloadPhoto(path);
    const file = previewFiles.current.get(path);
    if (!file) throw new Error("photo-unavailable");
    return file;
  }, [isPreview]);

  const discardUploads = useCallback(async (paths: string[]) => {
    if (isPreview) for (const path of paths) previewFiles.current.delete(path);
    else await removePhotos(paths);
  }, [isPreview]);

  const search = useCallback(async (text: string, page: number) => {
    if (isPreview) throw new Error("search-preview");
    return searchPexels(text, page);
  }, [isPreview]);

  const refetch = query.refetch;
  return useMemo(() => ({
    preview: isPreview,
    pending: !isPreview && query.isPending,
    error: !isPreview && query.isError,
    refetch: () => void refetch(),
    carousels: isPreview ? previewList : query.data?.carousels ?? [],
    unreadable: isPreview ? 0 : query.data?.unreadable ?? 0,
    create, save, remove, upload, download, discardUploads, search,
  }), [isPreview, query.isPending, query.isError, query.data, previewList, refetch, create, save, remove, upload, download, discardUploads, search]);
}
