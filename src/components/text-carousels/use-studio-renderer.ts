"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { canvasMeasureFor, deckFaces, loadFaces, loadPhoto, loadStudioFonts, photoKey, type PhotoImage } from "@/lib/text-carousels/canvas";
import type { MeasureFor } from "@/lib/text-carousels/layout";
import type { Deck, Photo } from "@/lib/text-carousels/model";

export type StudioRenderer = {
  status: "loading" | "ready" | "failed";
  measureFor: MeasureFor | null;
  photos: ReadonlyMap<string, PhotoImage>;
  failedPhotos: ReadonlySet<string>;
  /** Changes whenever a photo or a font finishes loading, so canvases redraw. */
  version: number;
  /**
   * Starts loading the photos not loaded yet; resolves when each has loaded or failed. A photo that failed in the
   * last half minute is left alone.
   */
  ensure: (photos: ReadonlyArray<Photo | null | undefined>) => Promise<void>;
  /** Forgets that the given photos failed and loads them again at once; for a "Try again" the owner presses. */
  retry?: (photos: ReadonlyArray<Photo | null | undefined>) => Promise<void>;
  /** Whether every face the carousel draws with has loaded, so its text can be measured. */
  fontsReady: (deck: Deck) => boolean;
  /** Loads the faces the carousel draws with; rejects when one cannot be loaded. */
  ensureFonts: (deck: Deck) => Promise<void>;
};

/** How long a photo that failed to load is left alone, unless a retry is asked for. */
export const PHOTO_RETRY_MS = 30_000;

type Photos = ReadonlyArray<Photo | null | undefined>;
type Download = (path: string) => Promise<Blob>;

/**
 * Decoded photos by key; a photo is loaded once. One that failed is not asked for again for half a minute, so an
 * offline or deleted photo is not requested on every edit of the carousel; `retry` asks at once.
 */
export class PhotoCache {
  readonly images = new Map<string, PhotoImage>();
  readonly failed = new Set<string>();
  private readonly failedAt = new Map<string, number>();
  private readonly pending = new Map<string, Promise<void>>();

  constructor(private readonly load: (photo: Photo, download: Download) => Promise<PhotoImage> = loadPhoto, private readonly now: () => number = Date.now) {}

  /**
   * `changed` runs when a photo arrives or fails for the first time. A failure that only repeats changes nothing
   * on screen, so it redraws nothing.
   */
  ensure(list: Photos, download: Download, changed: () => void): Promise<void> {
    const waits: Promise<void>[] = [];
    for (const photo of list) {
      if (!photo) continue;
      const key = photoKey(photo);
      if (this.images.has(key)) continue;
      let wait = this.pending.get(key);
      if (!wait) {
        const failedAt = this.failedAt.get(key);
        if (failedAt !== undefined && this.now() - failedAt < PHOTO_RETRY_MS) continue;
        wait = this.load(photo, download).then(
          (image) => {
            this.pending.delete(key);
            this.images.set(key, image);
            this.failed.delete(key);
            this.failedAt.delete(key);
            changed();
          },
          () => {
            this.pending.delete(key);
            const known = this.failed.has(key);
            this.failed.add(key);
            this.failedAt.set(key, this.now());
            if (!known) changed();
          },
        );
        this.pending.set(key, wait);
      }
      waits.push(wait);
    }
    return Promise.all(waits).then(() => undefined);
  }

  /** Forgets that the given photos failed and loads them again. */
  retry(list: Photos, download: Download, changed: () => void): Promise<void> {
    for (const photo of list) {
      if (!photo) continue;
      const key = photoKey(photo);
      this.failed.delete(key);
      this.failedAt.delete(key);
    }
    return this.ensure(list, download, changed);
  }
}

/** Faces that have finished loading, by file. Text is measured only once its faces are in, or the widths would be wrong. */
class FaceCache {
  readonly loaded = new Set<string>();

  ready(deck: Deck): boolean {
    return deckFaces(deck).every((face) => this.loaded.has(face.url));
  }

  ensure(deck: Deck, changed: () => void): Promise<void> {
    const missing = deckFaces(deck).filter((face) => !this.loaded.has(face.url));
    if (!missing.length) return Promise.resolve();
    return loadFaces(missing).then(() => {
      for (const face of missing) this.loaded.add(face.url);
      changed();
    });
  }
}

/** Fonts, the canvas measurer and a cache of decoded photos, shared by every canvas of the studio. */
export function useStudioRenderer(download: (path: string) => Promise<Blob>): StudioRenderer {
  const [status, setStatus] = useState<StudioRenderer["status"]>("loading");
  const [measureFor, setMeasureFor] = useState<MeasureFor | null>(null);
  const [version, setVersion] = useState(0);
  const [cache] = useState(() => new PhotoCache());
  const [faces] = useState(() => new FaceCache());

  useEffect(() => {
    let live = true;
    loadStudioFonts()
      .then(() => {
        if (!live) return;
        setMeasureFor(() => canvasMeasureFor());
        setStatus("ready");
      })
      .catch(() => { if (live) setStatus("failed"); });
    return () => { live = false; };
  }, []);

  const bump = useCallback(() => setVersion((value) => value + 1), []);
  const ensure = useCallback((list: Photos) => cache.ensure(list, download, bump), [cache, download, bump]);
  const retry = useCallback((list: Photos) => cache.retry(list, download, bump), [cache, download, bump]);
  // `version` changes after a face loads, so the checker is new then and layouts waiting for a face run again.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- version is the signal that `faces.loaded` grew
  const fontsReady = useCallback((deck: Deck) => faces.ready(deck), [faces, version]);
  const ensureFonts = useCallback((deck: Deck) => faces.ensure(deck, bump), [faces, bump]);

  return useMemo(
    () => ({ status, measureFor, photos: cache.images, failedPhotos: cache.failed, version, ensure, retry, fontsReady, ensureFonts }),
    [status, measureFor, cache, version, ensure, retry, fontsReady, ensureFonts],
  );
}
