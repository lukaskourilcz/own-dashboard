import { describe, expect, it } from "vitest";
import { fnv, handLine, mulberry32, NOTE, noteUnits, RECIPES } from "@/lib/text-carousels/handwriting";
import { INSTANT_FRAMES } from "@/lib/text-carousels/instant-layout";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";

/**
 * The handwriting of the notes on instant photos as pure data: which units a line is drawn in and how each one
 * wobbles. Every random number comes from the photo's id, the line and the unit, never from the text.
 */

const ID = "1a57a0f0-0000-4000-8000-000000000001";
const NBSP = String.fromCharCode(0xa0);
const ACUTE = String.fromCharCode(0x301);
const CARON = String.fromCharCode(0x30c);
const pen = (size: number) => metricsMeasureFor({ family: "caveat", weight: 400, size });
const marker = (size: number) => metricsMeasureFor({ family: "caveat-brush", weight: 400, size });

describe("the seeds", () => {
  it("are pinned, so a change to the hash or the generator shows", () => {
    expect(fnv(`${ID}|note`)).toBe(2196414161);
    expect(fnv(`${ID}|line|0`)).toBe(1547310375);
    expect(mulberry32(fnv(`${ID}|0|0`))()).toBe(0.5128844347782433);
  });
});

describe("noteUnits", () => {
  it("draws a pen word by word and keeps words tied by a no-break space as one", () => {
    expect(noteUnits(`v${NBSP}lese a dál`, "word")).toEqual([
      { text: `v${NBSP}lese`, start: 0 },
      { text: "a", start: 7 },
      { text: "dál", start: 9 },
    ]);
    expect(noteUnits("", "word")).toEqual([]);
  });

  it("draws a marker letter by letter, a letter with its marks as one, and skips every space", () => {
    expect(noteUnits(`Ráno u${NBSP}jezera`, "glyph").map((unit) => unit.text).join("|")).toBe("R|á|n|o|u|j|e|z|e|r|a");
    expect(noteUnits("Ráno u", "glyph").map((unit) => unit.start)).toEqual([0, 1, 2, 3, 5]);
    // A thumb with a skin tone is one letter, as the eye sees it.
    const thumb = String.fromCodePoint(0x1f44d, 0x1f3fd);
    expect(noteUnits(`ok ${thumb}`, "glyph").map((unit) => unit.text)).toEqual(["o", "k", thumb]);
  });

  it("keeps an emoji made of joined emoji and a flag as one unit", () => {
    const family = String.fromCodePoint(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467);
    const flag = String.fromCodePoint(0x1f1e8, 0x1f1ff);
    expect(noteUnits(`${family} doma ${flag}`, "glyph").map((unit) => unit.text)).toEqual([family, "d", "o", "m", "a", flag]);
    expect(noteUnits(`${family} doma ${flag}`, "word").map((unit) => unit.text)).toEqual([family, "doma", flag]);
  });

  it("gives an NFD note the same units as its NFC form", () => {
    const decomposed = `Na${ACUTE}stupis${CARON}te${CARON} 3`;
    expect(decomposed).not.toBe("Nástupiště 3");
    for (const unit of ["word", "glyph"] as const) expect(noteUnits(decomposed, unit)).toEqual(noteUnits("Nástupiště 3", unit));
    expect(handLine(ID, 0, decomposed, 40, RECIPES.pen, pen(40))).toEqual(handLine(ID, 0, "Nástupiště 3", 40, RECIPES.pen, pen(40)));
  });
});

describe("handLine", () => {
  it("is the same for the same input", () => {
    expect(handLine(ID, 0, "Cesta domů", 36, RECIPES.marker, marker(36))).toEqual(handLine(ID, 0, "Cesta domů", 36, RECIPES.marker, marker(36)));
    expect(handLine(ID, 1, "Cesta domů", 36, RECIPES.pen, pen(36))).not.toEqual(handLine(ID, 0, "Cesta domů", 36, RECIPES.pen, pen(36)));
  });

  it("keeps the earlier words exactly as they were when a word is typed after them", () => {
    // A square frame 420 px wide writes a short note at 0.44 of its strip; every earlier unit keeps its wobble.
    const frame = INSTANT_FRAMES.square;
    const size = Math.round(NOTE.oneMax * ((frame.height - frame.top - frame.pictureH) / frame.width) * 420);
    const first = handLine(ID, 0, "Nástupiště 3", size, RECIPES.pen, pen(size));
    const second = handLine(ID, 0, "Nástupiště 3 a", size, RECIPES.pen, pen(size));
    expect(second.units).toHaveLength(3);
    expect(second.angle).toBe(first.angle);
    first.units.forEach((unit, index) => {
      const { size: drawn, angle, alpha, y, text } = second.units[index];
      expect({ drawn, angle, alpha, y, text }).toEqual({ drawn: unit.size, angle: unit.angle, alpha: unit.alpha, y: unit.y, text: unit.text });
    });
  });

  it("draws its random numbers in a fixed order", () => {
    const line = handLine(ID, 0, "Nástupiště 3", 40, RECIPES.pen, pen(40));
    expect(line.angle).toBeCloseTo(-0.7504901349544526, 12);
    expect(line.width).toBeCloseTo(173.28, 9);
    const [unit] = line.units;
    expect(unit.text).toBe("Nástupiště");
    expect(unit.x).toBeCloseTo(-13.84, 9);
    expect(unit.w).toBeCloseTo(145.6, 9);
    expect(unit.size).toBeCloseTo(40.02576886955649, 12);
    expect(unit.y).toBeCloseTo(0.4057962050210317, 12);
    expect(unit.angle).toBeCloseTo(-0.29756404794752594, 12);
    expect(unit.alpha).toBeCloseTo(0.9556850254675373, 12);
    expect(line.patches[0]).toEqual({ x: expect.closeTo(-34.94582495978102, 10), y: expect.closeTo(-35.53592137992382, 10), radius: expect.closeTo(12.564923423528672, 10), alpha: expect.closeTo(0.13262589985504747, 10) });
  });

  it("places each unit from the line's centre and keeps every wobble within its recipe", () => {
    for (const [recipe, measure] of [[RECIPES.pen, pen(40)], [RECIPES.marker, marker(40)]] as const) {
      const text = "Ráno u jezera v lese";
      const line = handLine(ID, 2, text, 40, recipe, measure);
      const starts = noteUnits(text, recipe.unit);
      expect(Math.abs(line.angle)).toBeLessThanOrEqual(recipe.slope);
      expect(line.width).toBeCloseTo(measure(text), 9);
      expect(line.units.map((unit) => unit.text)).toEqual(starts.map((unit) => unit.text));
      line.units.forEach((unit, index) => {
        expect(unit.w).toBeCloseTo(measure(unit.text), 9);
        expect(unit.x).toBeCloseTo(measure(text.slice(0, starts[index].start)) + unit.w / 2 - line.width / 2, 6);
        expect(Math.abs(unit.angle)).toBeLessThanOrEqual(recipe.rotate);
        expect(Math.abs(unit.size / 40 - 1)).toBeLessThanOrEqual(recipe.size);
        expect(Math.abs(unit.y)).toBeLessThanOrEqual((recipe.wave + recipe.baseline) * 40 + 1e-9);
        expect(unit.alpha).toBeGreaterThanOrEqual(recipe.alpha[0]);
        expect(unit.alpha).toBeLessThanOrEqual(recipe.alpha[1]);
      });
    }
  });

  it("gives a pen pale spots and a marker two extra strokes per letter", () => {
    const ballpoint = handLine(ID, 0, "Nástupiště 3", 40, RECIPES.pen, pen(40));
    const layer = Math.ceil(ballpoint.width + 2 * Math.ceil(0.9 * 40));
    expect(ballpoint.patches).toHaveLength(Math.round((layer / 40) * 5));
    expect(ballpoint.units.every((unit) => unit.passes.length === 0)).toBe(true);
    for (const patch of ballpoint.patches) {
      expect(Math.abs(patch.x)).toBeLessThanOrEqual(layer / 2);
      expect(patch.y).toBeLessThanOrEqual(0);
      expect(patch.y).toBeGreaterThanOrEqual(-0.9 * 40);
      expect(patch.alpha).toBeLessThanOrEqual(RECIPES.pen.patches);
    }
    const felt = handLine(ID, 1, "Cesta domů", 34, RECIPES.marker, marker(34));
    expect(felt.patches).toEqual([]);
    expect(felt.units).toHaveLength(9);
    expect(felt.units[0].passes).toEqual([
      { dx: expect.closeTo(-0.1394939182335511, 10), dy: expect.closeTo(0.07689943551644683, 10) },
      { dx: expect.closeTo(-0.20129919503163546, 10), dy: expect.closeTo(-0.22857955645397304, 10) },
    ]);
    for (const unit of felt.units) for (const pass of unit.passes) expect(Math.max(Math.abs(pass.dx), Math.abs(pass.dy))).toBeLessThanOrEqual(RECIPES.marker.passes * 34);
  });
});
