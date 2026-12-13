import { newestLogo, withLogoPicture } from "@/lib/text-carousels/logo";
import {
  CLOSING_LOGO_PLACES,
  COVER_LOGO_PLACES,
  LOGO_SIZE_MAX,
  LOGO_SIZE_MIN,
  TEXT_LOGO_PLACES,
  type Deck,
  type DeckLogo,
  type LogoInk,
  type LogoKind,
  type LogoPlace,
  type Photo,
  type Slide,
} from "@/lib/text-carousels/model";
import type { CarouselStore } from "./use-carousel-store";

/**
 * What the logo controls do to a deck, and the copy of a logo from another carousel. The deck edits are pure and
 * return the same deck when nothing changes, so the editor's history gets no empty step.
 */

/** The places each kind of slide offers, in the order the controls list them. */
export const LOGO_PLACES: Readonly<Record<LogoKind, readonly LogoPlace[]>> = { cover: COVER_LOGO_PLACES, text: TEXT_LOGO_PLACES, closing: CLOSING_LOGO_PLACES };

export type CopiedLogo = {
  logo: DeckLogo;
  /** The file uploaded into this carousel's folder, for the editor's record of uploads. */
  uploads: Photo[];
};

/**
 * The logo of the newest other carousel that has one, with its colour, places and sizes. Its file is downloaded and
 * uploaded again into this carousel's folder, so deleting the other carousel never takes it away. Null when no
 * other carousel has a logo; a download or upload that fails rejects.
 */
export async function copyLogo(store: Pick<CarouselStore, "carousels" | "download" | "upload">, carouselId: string): Promise<CopiedLogo | null> {
  const source = newestLogo(store.carousels, carouselId)?.deck.logo;
  if (!source) return null;
  // The blob keeps its type, so a PNG goes up as a PNG and keeps its see-through parts.
  const photo = await store.upload(carouselId, await store.download(source.picture.path));
  if (photo.kind !== "upload") throw new Error("upload-not-stored");
  return { logo: withLogoPicture(source, { ...source.picture, path: photo.path }, source.mono), uploads: [photo] };
}

/**
 * The deck with the logo's switch, place or size changed for one kind of slide. A place that kind does not offer
 * is ignored, and a size is held between LOGO_SIZE_MIN and LOGO_SIZE_MAX, so the deck always stays valid. No logo,
 * no change.
 */
export function setLogoSpot(deck: Deck, kind: LogoKind, change: { on?: boolean; place?: LogoPlace; size?: number }): Deck {
  const logo = deck.logo;
  if (!logo) return deck;
  const spot = logo[kind];
  const next: { on: boolean; place: LogoPlace; size: number } = { ...spot };
  if (change.on !== undefined) next.on = change.on;
  if (change.place !== undefined && LOGO_PLACES[kind].includes(change.place)) next.place = change.place;
  if (change.size !== undefined && Number.isFinite(change.size)) next.size = Math.min(LOGO_SIZE_MAX, Math.max(LOGO_SIZE_MIN, change.size));
  if (next.on === spot.on && next.place === spot.place && next.size === spot.size) return deck;
  // The place was checked against this kind's list above, so the spot keeps its kind's shape.
  return { ...deck, logo: { ...logo, [kind]: next } as DeckLogo };
}

/** The deck with the carousel's logo colour changed. No logo, no change. */
export function setLogoInk(deck: Deck, ink: LogoInk): Deck {
  if (!deck.logo || deck.logo.ink === ink) return deck;
  return { ...deck, logo: { ...deck.logo, ink } };
}

/** The deck without its logo. The slides keep their own logo settings, so a logo added again finds them. */
export function removeLogo(deck: Deck): Deck {
  return deck.logo ? { ...deck, logo: null } : deck;
}

/**
 * The deck with one slide's own logo settings changed. A value sets the slide's own switch or colour; null takes it
 * away, so the slide follows the carousel again. A slide that is gone changes nothing.
 */
export function setSlideLogo(deck: Deck, slideId: string, change: { showLogo?: boolean | null; logoInk?: LogoInk | null }): Deck {
  const index = deck.slides.findIndex((slide) => slide.id === slideId);
  const slide = deck.slides[index];
  if (!slide) return deck;
  const next: Slide = { ...slide };
  if (change.showLogo === null) delete next.showLogo;
  else if (change.showLogo !== undefined) next.showLogo = change.showLogo;
  if (change.logoInk === null) delete next.logoInk;
  else if (change.logoInk !== undefined) next.logoInk = change.logoInk;
  if (next.showLogo === slide.showLogo && next.logoInk === slide.logoInk) return deck;
  const slides = [...deck.slides];
  slides[index] = next;
  return { ...deck, slides };
}
