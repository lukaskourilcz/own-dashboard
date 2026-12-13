import { describe, expect, it } from "vitest";
import { unusedUploads } from "@/components/text-carousels/editor-helpers";
import { applyPhoto, createDeck, removeFromLibrary } from "@/lib/text-carousels/deck";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import type { Deck, Photo } from "@/lib/text-carousels/model";

const OWNER = "11111111-1111-4111-8111-111111111111";
const CAROUSEL = "0b7c2a43-5f0e-4b55-9d5a-2f4f8e0f1c11";
const upload = (n: number): Extract<Photo, { kind: "upload" }> => ({ kind: "upload", path: `${OWNER}/${CAROUSEL}/00000000-0000-4000-8000-${String(n).padStart(12, "0")}.jpg`, focus: { x: 0.5, y: 0.5 } });

function story(): Deck {
  const text = ["První odstavec o vlaku.", "Druhý odstavec o lese.", "Třetí odstavec o sněhu."].join("\n---\n");
  return createDeck({ text, title: "Vlak", subtitle: "Příběh", photo: upload(1) }, metricsMeasureFor).deck;
}

describe("uploads to remove when the editor closes", () => {
  it("keeps every upload the deck still shows on a slide, as the carousel photo or in the library", () => {
    const deck = applyPhoto(story(), upload(2), [story().slides[1].id]);
    expect(unusedUploads([upload(1).path, upload(2).path], deck)).toEqual([]);
  });

  it("lists an upload once after it left the library, and nothing the editor never saw", () => {
    const deck = removeFromLibrary(applyPhoto(story(), upload(2), "all"), upload(2));
    expect(unusedUploads([upload(1).path, upload(2).path, upload(2).path], deck)).toEqual([upload(2).path]);
    expect(unusedUploads([], deck)).toEqual([]);
  });
});
