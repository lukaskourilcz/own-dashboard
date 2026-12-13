/**
 * Colour helpers for slides: WCAG luminance and contrast, mixing, and the text colour that reads on a background.
 * Pure and free of other imports, so layout.ts, looks.ts and the closing slide's backgrounds can all use them
 * without an import cycle. Colours are `#rrggbb`.
 */

export type Rgb = readonly [number, number, number];

/** Near-black text: softer than pure black, and the dark text colour the looks use. */
export const NEAR_BLACK = "#111111";
export const WHITE = "#ffffff";

/** The red, green and blue of a `#rrggbb` colour, each 0 to 255. Anything else reads as black. */
export function parseHex(hex: string): Rgb {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return [0, 0, 0];
  const channel = (at: number) => Number.parseInt(hex.slice(at, at + 2), 16);
  return [channel(1), channel(3), channel(5)];
}

/** A `#rrggbb` colour from red, green and blue, rounded and kept within 0 to 255. */
export function toHex(rgb: Rgb): string {
  return `#${rgb.map((value) => Math.round(Math.min(255, Math.max(0, value))).toString(16).padStart(2, "0")).join("")}`;
}

/** `a` mixed with `b`: 0 gives `a`, 1 gives `b`. The canvas paints `b` at opacity `t` over `a` the same way. */
export function mix(a: string, b: string, t: number): string {
  const [from, to] = [parseHex(a), parseHex(b)];
  const channel = (index: 0 | 1 | 2) => from[index] + (to[index] - from[index]) * t;
  return toHex([channel(0), channel(1), channel(2)]);
}

/** The average of the colours, channel by channel; black for none. */
export function averageColor(colors: ReadonlyArray<string>): string {
  if (!colors.length) return "#000000";
  const rgbs = colors.map(parseHex);
  const channel = (index: 0 | 1 | 2) => rgbs.reduce((sum, rgb) => sum + rgb[index], 0) / rgbs.length;
  return toHex([channel(0), channel(1), channel(2)]);
}

/** WCAG relative luminance, from 0 for black to 1 for white. */
export function luminance(hex: string): number {
  const linear = (value: number) => {
    const share = value / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  };
  const [red, green, blue] = parseHex(hex);
  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
}

/** WCAG contrast of two colours: 1 for the same colour, 21 for black on white. */
export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** Whether near-black text reads at least as well on this colour as white does. */
export function isLight(hex: string): boolean {
  return contrast(hex, NEAR_BLACK) >= contrast(hex, WHITE);
}

/** White or near-black, whichever reads better on this colour. */
export function readableOn(hex: string): string {
  return isLight(hex) ? NEAR_BLACK : WHITE;
}

/** The darkest colour of a list; the first one wins a tie. Black for an empty list. */
export function darkestOf(colors: ReadonlyArray<string>): string {
  return colors.length ? colors.reduce((darkest, color) => (luminance(color) < luminance(darkest) ? color : darkest)) : "#000000";
}

/**
 * The text colour that reads best over every one of `under`, the colours a block of text may sit on, and the
 * lowest contrast it reaches there. The candidates are tried in order and the first one wins a tie, so a carousel's
 * own text colour is kept when it reads as well as white or near-black.
 */
export function bestText(candidates: ReadonlyArray<string>, under: ReadonlyArray<string>): { color: string; contrast: number } {
  let best = { color: candidates[0] ?? WHITE, contrast: -1 };
  for (const color of candidates) {
    const worst = under.length ? Math.min(...under.map((back) => contrast(color, back))) : 21;
    if (worst > best.contrast + 1e-9) best = { color, contrast: worst };
  }
  return best;
}
