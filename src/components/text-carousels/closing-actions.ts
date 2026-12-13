import { eachLimited } from "@/lib/text-carousels/canvas";
import { closingPictures, copyClosing, newClosingSlide, newestClosing } from "@/lib/text-carousels/closing";
import type { ClosingSlide, Photo } from "@/lib/text-carousels/model";
import type { CarouselStore } from "./use-carousel-store";

/** Pictures copied side by side; each is downloaded and uploaded again. */
const COPIES_AT_ONCE = 3;

export type MadeClosing = {
  slide: ClosingSlide;
  /** The files uploaded into this carousel's folder, for the editor's record of uploads. */
  uploads: Photo[];
  /** True when the slide is a copy of the owner's last closing slide. */
  copied: boolean;
  /** How many of the copied slide's pictures could not be copied; the copy goes without them. */
  failed: number;
};

/**
 * A new closing slide for a carousel. It copies the closing slide of the most recently saved other carousel, so
 * the covers and logos are uploaded once and reused: each of its pictures is downloaded and uploaded again into
 * this carousel's folder, so deleting the other carousel never takes them away. A picture that fails is left out
 * and counted. A copy of a slide saved before the line under the logos gets that line from the slide's only line.
 * With no closing slide anywhere it is a new one with the given line under the logos.
 */
export async function makeClosingSlide(store: Pick<CarouselStore, "carousels" | "download" | "upload">, carouselId: string, footer: string): Promise<MadeClosing> {
  const source = newestClosing(store.carousels, carouselId);
  if (!source) return { slide: newClosingSlide(footer), uploads: [], copied: false, failed: 0 };
  // A file used twice, such as one logo for two names, is copied once.
  const paths = [...new Set(closingPictures(source).map((picture) => picture.path))];
  const copies = await eachLimited(paths, COPIES_AT_ONCE, async (path) => {
    // The blob keeps its type, so a PNG goes up as a PNG and keeps its see-through parts.
    const photo = await store.upload(carouselId, await store.download(path));
    if (photo.kind !== "upload") throw new Error("upload-not-stored");
    return photo;
  });
  const moved = new Map<string, string>();
  const uploads: Photo[] = [];
  copies.forEach((photo, index) => {
    if (!photo || photo.kind !== "upload") return;
    moved.set(paths[index], photo.path);
    uploads.push(photo);
  });
  return { slide: newShape(copyClosing(source, moved)), uploads, copied: true, failed: paths.length - uploads.length };
}

/**
 * A copy of a slide saved before the line under the logos, in today's shape: its one line moves under the logos
 * with the size it was drawn at, and the line under the covers starts empty. The stored slide is not changed.
 */
function newShape(copy: ClosingSlide): ClosingSlide {
  if (copy.footer !== undefined) return copy;
  const { captionScale, ...rest } = copy;
  return { ...rest, caption: "", footer: copy.caption, ...(captionScale === undefined ? {} : { footerScale: captionScale }) };
}
