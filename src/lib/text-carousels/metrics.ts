import { FONT_METRICS } from "@/lib/carousel-studio/font-metrics.generated";
import type { FontSpec, MeasureFor } from "./layout";

/**
 * Text widths from Figtree's advance tables, for code without a canvas: unit tests and scripts. The editor measures
 * with the canvas itself (kerning included), so its widths differ by a few pixels per line at most.
 */

const tables = new Map<number, Map<string, number>>();

function table(weight: number): Map<string, number> {
  let found = tables.get(weight);
  if (found) return found;
  const face = FONT_METRICS[`figtree-${weight}`];
  if (!face) throw new Error(`figtree-${weight} has no metrics`);
  found = new Map<string, number>();
  for (const [advance, characters] of Object.entries(face.widths)) {
    for (const character of characters) found.set(character, Number(advance) / 1_000);
  }
  found.set(" ", found.get(" ") ?? face.fallback / 1_000);
  found.set("fallback", face.fallback / 1_000);
  tables.set(weight, found);
  return found;
}

export const figtreeMeasureFor: MeasureFor = (font: FontSpec) => {
  const advances = table(font.weight);
  const fallback = advances.get("fallback") ?? 0.5;
  return (text: string) => {
    let total = 0;
    for (const character of text.normalize("NFC")) total += advances.get(character) ?? fallback;
    return total * font.size;
  };
};
