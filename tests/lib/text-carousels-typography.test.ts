import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isOneLetterWord, isPreposition } from "@/lib/text-carousels/czech";
import { setBody, TEXT_WIDTH, bodyFont } from "@/lib/text-carousels/layout";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { DEFAULT_TEXT_STYLE, type Align } from "@/lib/text-carousels/model";
import { normalizeStoryText } from "@/lib/text-carousels/normalize";
import type { SetLine } from "@/lib/text-carousels/typeset";

// Two synthetic texts: a hiking story with speech, and a trip notice full of dates, sums, units and titles.
const read = (name: string) => fs.readFileSync(path.join(__dirname, "../fixtures/text-carousels", name), "utf8").trim();
const STORY = read("hike-story.txt");
const NUMBERS = read("trip-numbers.txt");
const SIZES = [28, 30, 32, 34, 36, 38, 40, 42, 44];

/** Pairs the Czech rules never part. A split shows as the first part ending one line and the second starting the next. */
const WHOLE = [
  "13. 12.", "100 Kč", "20 %", "80 Kč", "5 km", "12 min", "č. 7", "J. Novák", "MUDr. Eva", "s. r. o.", "tj. stejná", "např. bundu", "−5 °C",
  "1 020 m n. m.", "1 500 Kč", "30. 11.", "2 350,50 Kč", "§ 5", "odst. 2", "tel. 123 456 789", "12,5 km", "640 m", "s. 15", "1 : 50 000", "3 × 200 Kč", "p. Dvořák",
];

type Stats = { lines: number; oneLetter: number; prepositions: number; orphans: number; stubs: number; loose: number; veryLoose: number; ragged: number; overfull: number; unfilled: number; split: string[] };

function gaps(line: SetLine): number[] {
  const out: number[] = [];
  for (let i = 1; i < line.words.length; i += 1) {
    const gap = line.words[i].x - (line.words[i - 1].x + line.words[i - 1].width);
    if (gap > 0.01) out.push(gap);
  }
  return out;
}

function measureText(text: string, align: Align): Stats {
  const stats: Stats = { lines: 0, oneLetter: 0, prepositions: 0, orphans: 0, stubs: 0, loose: 0, veryLoose: 0, ragged: 0, overfull: 0, unfilled: 0, split: [] };
  for (const size of SIZES) {
    const space = metricsMeasureFor(bodyFont(size, "figtree"))(" ");
    const set = setBody(normalizeStoryText(text).join("\n"), size, metricsMeasureFor, { ...DEFAULT_TEXT_STYLE, align });
    for (const paragraph of set.paragraphs) {
      const flat = paragraph.map((line) => line.words.map((word) => word.text).join(" ")).join("⏎");
      for (const phrase of WHOLE) {
        const parts = phrase.split(" ");
        for (let cut = 1; cut < parts.length; cut += 1) {
          if (flat.includes(`${parts.slice(0, cut).join(" ")}⏎${parts.slice(cut).join(" ")}`)) stats.split.push(`${phrase} @${size}`);
        }
      }
      paragraph.forEach((line, index) => {
        stats.lines += 1;
        const last = index === paragraph.length - 1;
        const end = line.words[line.words.length - 1];
        const right = end.x + end.width;
        if (right > TEXT_WIDTH + 0.5) stats.overfull += 1;
        if (!last) {
          if (isOneLetterWord(end.text)) stats.oneLetter += 1;
          else if (isPreposition(end.text)) stats.prepositions += 1;
          if (align === "justify") {
            if (!line.justified) stats.ragged += 1;
            else if (Math.abs(right - TEXT_WIDTH) > 0.5) stats.unfilled += 1;
            if (Math.max(0, ...gaps(line)) > 2 * space) stats.loose += 1;
            if (Math.max(0, ...gaps(line)) > 3 * space) stats.veryLoose += 1;
          }
        } else if (paragraph.length > 1) {
          if (line.words.length === 1) stats.orphans += 1;
          else if (right - line.words[0].x < 0.2 * TEXT_WIDTH) stats.stubs += 1;
        }
      });
    }
  }
  return stats;
}

describe("Czech typesetting of a whole story", () => {
  const texts = { STORY, NUMBERS };

  for (const [name, text] of Object.entries(texts)) {
    for (const align of ["justify", "left", "center"] as Align[]) {
      it(`${name} ${align}: keeps the Czech line-end rules at every size`, () => {
        const stats = measureText(text, align);
        // Never: a one-letter preposition or conjunction at a line end, a number parted from its unit, a date,
        // a title or an abbreviation cut in two.
        expect(stats.oneLetter).toBe(0);
        expect(stats.split).toEqual([]);
        // No word alone and no stub on the last line of a paragraph.
        expect(stats.orphans).toBe(0);
        expect(stats.stubs).toBe(0);
        expect(stats.overfull).toBe(0);
        if (align === "justify") {
          // Justified text trades: a preposition ends a line only where the other choice is a far looser line.
          expect(stats.prepositions / stats.lines).toBeLessThan(0.005);
          expect(stats.unfilled).toBe(0);
          expect(stats.ragged).toBeLessThanOrEqual(1);
          expect(stats.loose / stats.lines).toBeLessThan(0.25);
          expect(stats.veryLoose / stats.lines).toBeLessThan(0.04);
        } else {
          expect(stats.prepositions).toBe(0);
        }
      });
    }
  }

  it("stretches the space of a tie like any other space of a justified line", () => {
    const set = setBody(STORY.split("\n")[0], 36, metricsMeasureFor, { ...DEFAULT_TEXT_STYLE, align: "justify" });
    const line = set.paragraphs[0].find((candidate) => candidate.justified && candidate.words.some((word, index) => index < candidate.words.length - 1 && isOneLetterWord(word.text)));
    expect(line).toBeDefined();
    const all = gaps(line!);
    expect(all.length).toBe(line!.words.length - 1);
    expect(Math.max(...all) - Math.min(...all)).toBeLessThan(0.01);
  });

  it("breaks an address at its own signs instead of running off the slide", () => {
    const body = "Více najdete na https://example.com/velmi/dlouha/adresa/ktera/se/nevejde/na/jeden/radek/slidu a to je vše.";
    const set = setBody(body, 36, metricsMeasureFor, DEFAULT_TEXT_STYLE);
    expect(set.tooWide).toEqual([]);
    for (const line of set.paragraphs[0]) {
      const end = line.words[line.words.length - 1];
      expect(end.x + end.width).toBeLessThanOrEqual(TEXT_WIDTH + 0.5);
    }
    const text = set.paragraphs[0].map((line) => line.words.map((word) => word.text).join(" ")).join(" ");
    // Nothing is added at the break: put together again, the address is as typed.
    expect(text.replace(/(?<=[/._-]) /g, "")).toContain("https://example.com/velmi/dlouha/adresa/ktera/se/nevejde/na/jeden/radek/slidu");
  });
});
