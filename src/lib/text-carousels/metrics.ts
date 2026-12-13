import { FONT_METRICS } from "@/lib/carousel-studio/font-metrics.generated";
import type { FontFamily } from "./fonts";
import { HAND_METRICS } from "./hand-metrics.generated";
import type { FontSpec, MeasureFor } from "./layout";
import type { Measure } from "./typeset";

/**
 * Text widths from the faces' advance tables, for code without a canvas: unit tests and scripts. The editor
 * measures with the canvas itself (kerning included), so its widths differ by a few pixels per line at most.
 * Italics are drawn as slanted upright letters and keep their widths. The hand faces of the instant photo notes
 * have a table of their own, kept apart from `FONT_METRICS`, which the DNESKAi renderer reads.
 */

const tables = new Map<string, Map<string, number>>();

function table(family: string, weight: number): Map<string, number> {
  const key = `${family}-${weight}`;
  let found = tables.get(key);
  if (found) return found;
  const face = HAND_METRICS[key] ?? FONT_METRICS[key];
  if (!face) throw new Error(`${key} has no metrics`);
  found = new Map<string, number>();
  for (const [advance, characters] of Object.entries(face.widths)) {
    for (const character of characters) found.set(character, Number(advance) / 1_000);
  }
  found.set(" ", found.get(" ") ?? face.fallback / 1_000);
  found.set("fallback", face.fallback / 1_000);
  tables.set(key, found);
  return found;
}

export const metricsMeasureFor: MeasureFor = (font: FontSpec) => {
  const advances = table(font.family, font.weight);
  const fallback = advances.get("fallback") ?? 0.5;
  return (text: string) => {
    let total = 0;
    for (const character of text.normalize("NFC")) total += advances.get(character === "\u00a0" ? " " : character) ?? fallback;
    return total * font.size;
  };
};

/** The measure for Figtree text, kept for tests written before the other faces arrived. */
export const figtreeMeasureFor = (font: Omit<FontSpec, "family"> & { family?: FontFamily }): Measure => metricsMeasureFor({ ...font, family: font.family ?? "figtree" });
