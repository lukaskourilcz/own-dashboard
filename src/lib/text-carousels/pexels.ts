import { z } from "zod";
import { PEXELS_SRC, type Photo } from "./model";

/**
 * Pexels photo search for the Design studio. The server asks Pexels with the API key (`PEXELS_API_KEY`) and returns
 * only what a slide needs; the browser then loads the chosen photo straight from images.pexels.com. Pexels photos
 * may be used free of charge, also commercially, without credit; the studio still shows the photographer.
 */

export const PEXELS_PAGE_SIZE = 24;
export const PEXELS_QUERY_MAX = 80;

export const PexelsRequestSchema = z.object({
  query: z.string().trim().min(1).max(PEXELS_QUERY_MAX),
  page: z.number().int().min(1).max(50).default(1),
});

export type PexelsResult = {
  id: number;
  src: string;
  thumb: string;
  page: string;
  photographer: string;
  alt: string;
  width: number;
  height: number;
  color: string;
};

export type PexelsSearch = { photos: PexelsResult[]; hasMore: boolean };

/** What a new carousel searches for when its owner names no photo: a dark texture keeps white text readable. */
export const DEFAULT_PHOTO_QUERY = "dark texture";

/** A search result as the photo of a deck or slide, cropped at its centre. */
export function pexelsPhoto(result: PexelsResult): Photo {
  return { kind: "pexels", id: result.id, src: result.src, page: result.page, photographer: result.photographer, alt: result.alt, focus: { x: 0.5, y: 0.5 } };
}

const RawPhoto = z.object({
  id: z.number().int().positive(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  url: z.string(),
  photographer: z.string().default(""),
  avg_color: z.string().nullable().optional(),
  alt: z.string().nullable().optional(),
  src: z.object({ original: z.string() }),
});

const PAGE = /^https:\/\/www\.pexels\.com\/[A-Za-z0-9/_%.-]{1,300}$/;
const COLOR = /^#[0-9A-Fa-f]{6}$/;

export function mapPexelsPhoto(value: unknown): PexelsResult | null {
  const parsed = RawPhoto.safeParse(value);
  if (!parsed.success) return null;
  const photo = parsed.data;
  if (!PEXELS_SRC.test(photo.src.original) || !PAGE.test(photo.url)) return null;
  return {
    id: photo.id,
    src: photo.src.original,
    thumb: `${photo.src.original}?auto=compress&cs=tinysrgb&w=420`,
    page: photo.url,
    photographer: photo.photographer.slice(0, 120),
    alt: (photo.alt ?? "").slice(0, 300),
    width: photo.width,
    height: photo.height,
    color: photo.avg_color && COLOR.test(photo.avg_color) ? photo.avg_color : "#3a3846",
  };
}

export function mapPexelsSearch(value: unknown): PexelsSearch {
  const body = z.object({ photos: z.array(z.unknown()).default([]), next_page: z.string().nullable().optional() }).safeParse(value);
  if (!body.success) return { photos: [], hasMore: false };
  return { photos: body.data.photos.map(mapPexelsPhoto).filter((photo): photo is PexelsResult => photo !== null), hasMore: Boolean(body.data.next_page) };
}
