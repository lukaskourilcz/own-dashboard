import { uploadPaths, type Deck } from "@/lib/text-carousels/model";

/** Decisions the carousel editor makes that need no browser, kept apart so they can be tested. */

/** Uploaded files the editor has seen that the deck no longer shows anywhere, so they can leave storage. */
export function unusedUploads(tracked: Iterable<string>, deck: Deck): string[] {
  const used = uploadPaths(deck);
  return [...new Set(tracked)].filter((path) => !used.has(path));
}
