import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { createDeck, resplitDeck } from "@/lib/text-carousels/deck";
import { plainText } from "@/lib/text-carousels/inline";
import { bodyHeight, contentMax, memoMeasureFor, setBody, splitHeight } from "@/lib/text-carousels/layout";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { BODY_SIZE_MIN, coverSlide, DeckSchema, DEFAULT_TEXT_STYLE, FORMAT_HEIGHTS, FORMATS, MAX_BODY_CHARS, MAX_SLIDES, type Deck, type Format, type TextSlide } from "@/lib/text-carousels/model";
import { normalizeStoryText, SLIDE_BREAK } from "@/lib/text-carousels/normalize";
import { joinBodies, paginateStory, type Pagination } from "@/lib/text-carousels/paginate";

/**
 * A story split into a number of slides the owner chose. The texts are the synthetic fixtures the other tests
 * use: a hike, a bakery, a cabin, a trip notice, a chat, a list, a poem and a recipe written in Markdown.
 */
const dir = path.join(__dirname, "../fixtures/text-carousels");
const read = (name: string) => fs.readFileSync(path.join(dir, `${name}.txt`), "utf8").trim();
const NAMES = ["bakery-paragraph", "hike-story", "paste-bakery", "paste-cabin", "paste-chat", "paste-chat-punctuated", "paste-list", "paste-markdown", "paste-poem", "trip-numbers"];
const TEXTS: Record<string, string> = Object.fromEntries(NAMES.map((name) => [name, read(name)]));
TEXTS["hike+bakery"] = `${TEXTS["hike-story"]}\n\n${TEXTS["bakery-paragraph"]}`;
TEXTS["hike---numbers"] = `${TEXTS["hike-story"]}\n---\n${TEXTS["trip-numbers"]}`;
/** Eight copies of the story and the bakery paragraph in turn: 20,000 characters in 32 paragraphs. */
const LONGEST = Array.from({ length: 8 }, (_, index) => (index % 2 ? TEXTS["bakery-paragraph"] : TEXTS["hike-story"])).join("\n\n").slice(0, 20_000);
/** Short lines of speech, each a paragraph: 20,000 characters that run out of slides first. */
const DIALOGUE = Array.from({ length: 400 }, (_, index) => `„Je to už ${index + 1}. zastávka a pořád nikde nic,“ ${index % 2 ? "řekl Tomáš" : "odpověděla Marta"}.`).join("\n").slice(0, 20_000);

// One measurer for the file: the sweeps split the same texts hundreds of times and widths are remembered.
const measureFor = memoMeasureFor(metricsMeasureFor);
const heightOf = (body: string, size: number) => bodyHeight(setBody(body, size, measureFor, DEFAULT_TEXT_STYLE), size, DEFAULT_TEXT_STYLE.lineHeight);
const letters = (text: string) => plainText(text).replace(/\s/g, "");
const textSlides = (deck: Deck) => deck.slides.filter((slide): slide is TextSlide => slide.kind === "text");
/** The slides read as one text again: a slide that continues a paragraph joins the one before it after a space. */
const joined = (split: Pagination) => split.bodies.reduce((text, body, index) => joinBodies(text, body, split.continues[index]), "");
const story = (paragraphs: string[]) => paragraphs.filter((paragraph) => paragraph !== SLIDE_BREAK);
const sizes = (format: Format) => ({ usual: splitHeight(FORMAT_HEIGHTS[format]), most: contentMax(FORMAT_HEIGHTS[format]) });
const options = (format: Format, size = 36) => ({ size, measureFor, height: sizes(format).usual, maxHeight: sizes(format).most });

// The sweeps split hundreds of stories. They take seconds on a busy machine, so they get more than the usual 5 s.
vi.setConfig({ testTimeout: 60_000 });

describe("without a number of slides", () => {
  // What the split gave at commit 616dc432, before a number could be asked for. Per format (4:5, 3:4, 1:1): the
  // slides and the size of the plain split and a digest of it, the same for a split held to three slides by
  // `maxSlides` ("!" where its end was cut off), and digests of the deck and of the same deck split again at 30 px.
  const BEFORE: Record<string, string> = {
    "bakery-paragraph": "4@36:86cc54cfb171/3@30:a2024167ff33/5d644e03255e/d9ecd5b457b6 4@36:86cc54cfb171/3@32:81cc98fa5588/be47fe8ba4f8/2eb9488819fb 6@36:cb78ba07bac7/3@28:c9054df272f6/b88d6f50ca57/56734c1737a3",
    "hike-story": "5@36:74fd4799895e/3@30:5e3eb792b742/4ec64303ab8b/598ca299d106 5@36:cd9fa0badeac/3@30:23dc0b9a0d83/7b26545ead4d/1e5512fc7e65 6@36:443bbc953301/3@26:0de1baf4e285/7c66c8bae55e/a229d6047acf",
    "paste-bakery": "4@36:86cc54cfb171/3@30:a2024167ff33/5d644e03255e/d9ecd5b457b6 4@36:86cc54cfb171/3@32:81cc98fa5588/be47fe8ba4f8/2eb9488819fb 6@36:cb78ba07bac7/3@28:c9054df272f6/b88d6f50ca57/56734c1737a3",
    "paste-cabin": "1@36:b1a9f76d3f46/1@36:b1a9f76d3f46/249faec8c105/c267282a477d 1@36:b1a9f76d3f46/1@36:b1a9f76d3f46/85600d248fc1/df6a57ec1385 2@36:0c483d551411/2@36:0c483d551411/2fb7334e54af/c2223a544928",
    "paste-chat-punctuated": "2@36:04e51a6445f6/2@36:04e51a6445f6/fac3dff9deca/6632ca23fb3a 2@36:04e51a6445f6/2@36:04e51a6445f6/6ff687b1bb74/e9021d1726a7 2@36:04e51a6445f6/2@36:04e51a6445f6/5d2e370b3504/6ca7c6d03eb4",
    "paste-chat": "2@36:ed5350023f1c/2@36:ed5350023f1c/f0004f679f37/af87c16f7d03 2@36:ed5350023f1c/2@36:ed5350023f1c/4ea4be6fcd23/413fc1c4e1a8 2@36:ed5350023f1c/2@36:ed5350023f1c/e0c059df892f/11bde4a6d5aa",
    "paste-list": "1@36:c448348c7c92/1@36:c448348c7c92/ff4ebc8e1466/bc4ac430a45d 1@36:c448348c7c92/1@36:c448348c7c92/987048a9a48c/5000be8694fa 2@36:2f2295381fba/2@36:2f2295381fba/ad1f77e7a60e/12646176a250",
    "paste-markdown": "3@36:ece0ceafbdb3/3@36:ece0ceafbdb3/41608c5f8077/c7147fcd472d 3@36:ece0ceafbdb3/3@36:ece0ceafbdb3/c6266f561bf6/d1585e704762 4@36:34d4502a69ae/3@28:c181c6c8c32b/b975d925aca6/fbe07deac633",
    "paste-poem": "2@36:a5de64392dd3/2@36:a5de64392dd3/b814cefe8a53/57430eb43a9c 2@36:a5de64392dd3/2@36:a5de64392dd3/6124c8327a30/59ebcbfc6262 2@36:a5de64392dd3/2@36:a5de64392dd3/603f97c5237c/4708abc2ed53",
    "trip-numbers": "2@36:2574282d7ed7/2@36:2574282d7ed7/0b6ffd74d83e/4290d3f2a4ea 2@36:2574282d7ed7/2@36:2574282d7ed7/a72f46c25456/99fd680f826d 2@36:2574282d7ed7/2@36:2574282d7ed7/8b61acf534b0/2205f2b9381c",
    "hike+bakery": "9@36:a7f849b30da7/3@22:2586875bffc2/1c23bdf1eb32/89a098af8805 8@36:221c17b882b4/3@22:6d1c3c93ce52/74e1b8252b84/f1120f64730d 11@36:012c8a4f5f26/3@22:2586875bffc2/2eff7bfa951a/318fb3e46b55",
    "hike---numbers": "7@36:812bb04f235a/3@24:c2f858ce6d41/a5616f56d9be/f60df6b67961 7@36:2dbb4732d9df/3@24:c2f858ce6d41/2069672b6d2e/8c9c5a98dbb5 8@36:c79d08b4234b/3@22:3d0dd56852f4/e40ef4656fc4/decd0b1a4b35",
    // These two need smaller text than the 36 px asked for, so their decks now also hold `askedSize: 36`. The
    // two deck digests of each format changed with that field alone; the slides are the ones of that commit.
    longest: "19@28:0fb0c02fadb3/3@22!:423f734ba39b/342d4ad7e26e/bcc0a09c843d 18@28:0d88ad701953/3@22!:423f734ba39b/e1f52fa5bc0c/9b04ef8a1109 18@24:b3c459bec7d2/3@22!:423f734ba39b/b121b3d10f1a/2a9c4fb99a95",
    dialogue: "18@22:063bae17fedb/3@22!:87dea1b21948/f5aaed664fe5/3e0993f47734 19@22:8eeecf5cd8d3/3@22!:0c02dc7a8890/e7703f75403c/14d5dab1bbdf 19@22:a14d36aace38/3@22!:3f0bd5b2f6a6/fdd780dbfa35/ffc59da35f7c",
  };
  const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 12);
  /** Slide ids are random, so they are left out of a digest. */
  const strip = (deck: Deck) => ({ ...deck, slides: deck.slides.map((slide) => Object.fromEntries(Object.entries(slide).filter(([key]) => key !== "id"))) });

  it("splits every fixture exactly as before", () => {
    const now: Record<string, string> = {};
    for (const [name, text] of Object.entries({ ...TEXTS, longest: LONGEST, dialogue: DIALOGUE })) {
      const paragraphs = normalizeStoryText(text);
      now[name] = FORMATS.map((format) => {
        const height = FORMAT_HEIGHTS[format];
        const plain = paginateStory(paragraphs, { size: 36, measureFor: metricsMeasureFor, height: splitHeight(height), maxHeight: contentMax(height) });
        const tight = paginateStory(paragraphs, { size: 36, measureFor: metricsMeasureFor, height: splitHeight(height), maxHeight: contentMax(height), maxSlides: 3 });
        const made = createDeck({ text, title: "", subtitle: "", format }, metricsMeasureFor);
        const again = resplitDeck({ ...made.deck, bodySize: 30 }, metricsMeasureFor);
        for (const result of [plain, tight, made, again]) expect("count" in result).toBe(false);
        return `${plain.bodies.length}@${plain.size}:${digest(plain)}/${tight.bodies.length}@${tight.size}${tight.truncated ? "!" : ""}:${digest(tight)}/${digest({ ...made, deck: strip(made.deck) })}/${digest({ ...again, deck: strip(again.deck) })}`;
      }).join(" ");
    }
    expect(now).toEqual(BEFORE);
  });

  it("takes a number that is not a number for none", () => {
    const paragraphs = normalizeStoryText(TEXTS["hike-story"]);
    const plain = paginateStory(paragraphs, options("4:5"));
    expect(paginateStory(paragraphs, { ...options("4:5"), slides: undefined })).toStrictEqual(plain);
    expect(paginateStory(paragraphs, { ...options("4:5"), slides: Number.NaN })).toStrictEqual(plain);
  });
});

describe("a chosen number of slides", () => {
  const COUNTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 19];
  /** The sizes and slide heights in the order the split tries them. */
  const candidates = (format: Format, size = 36) => {
    const { usual, most } = sizes(format);
    const list = [{ size, tall: usual }];
    for (let step = 1; step <= 4; step += 1) list.push({ size, tall: Math.round(usual + ((most - usual) * step) / 4) });
    for (let smaller = size - 2; smaller >= BODY_SIZE_MIN; smaller -= 2) list.push({ size: smaller, tall: most });
    return list;
  };
  /** The split at one size and one slide height only. */
  const alone = (paragraphs: string[], candidate: { size: number; tall: number }, slides: number) => paginateStory(paragraphs, { size: candidate.size, minSize: candidate.size, measureFor, height: candidate.tall, slides });

  it("gives that many even slides at the first size and height that hold them, and keeps every word", () => {
    const stats = { cases: 0, met: 0, more: 0, fewer: 0, asked: 0, grown: 0, shrunk: 0, even: 0, gap: 0, widest: 0, widestAt: "" };
    // The bakery paragraph is left out: the pasted bakery is the same text.
    for (const [name, text] of Object.entries(TEXTS).filter(([key]) => key !== "bakery-paragraph")) {
      const paragraphs = normalizeStoryText(text);
      const parts = paragraphs.filter((paragraph) => paragraph === SLIDE_BREAK).length + 1;
      for (const format of FORMATS) {
        const plain = paginateStory(paragraphs, options(format));
        const tries = candidates(format);
        for (const slides of COUNTS) {
          const held = paginateStory(paragraphs, { ...options(format), slides });
          const label = `${name} ${format} ${slides}`;
          const outcome = held.count!.outcome;
          stats.cases += 1;
          stats[outcome] += 1;
          expect(held.count!.asked, label).toBe(slides);
          // Nothing is cut off and nothing is lost, whatever the number.
          expect(held, label).toMatchObject({ truncated: false, rest: [] });
          expect(letters(held.bodies.join(" ")), label).toBe(letters(plain.bodies.join(" ")));
          expect(joined(held).split("\n"), label).toEqual(joined(plain).split("\n"));
          expect(held.continues, label).toHaveLength(held.bodies.length);
          expect(Math.max(...held.bodies.map((body) => body.length)), label).toBeLessThanOrEqual(MAX_BODY_CHARS);
          if (outcome === "met") expect(held.bodies.length, label).toBe(slides);
          if (outcome === "more") expect(held.bodies.length, label).toBeGreaterThan(slides);
          if (outcome === "fewer") expect(held.bodies.length, label).toBeLessThan(slides);

          // The size and height the slides were made at, read off the slides: none is taller than that height.
          const heights = held.bodies.map((body) => heightOf(body, held.size));
          const used = tries.findIndex((candidate) => candidate.size === held.size && Math.max(...heights) <= candidate.tall);
          expect(used, label).toBeGreaterThanOrEqual(0);
          if (outcome === "more") {
            // No size and height hold it: as many slides as the smallest text on the fullest slides needs.
            const least = alone(paragraphs, tries[tries.length - 1], slides);
            expect(least.count!.outcome, label).toBe("more");
            expect(held.bodies.length, label).toBe(least.bodies.length);
            continue;
          }
          if (used === 0) stats.asked += 1;
          else if (held.size === 36) stats.grown += 1;
          else stats.shrunk += 1;
          // Slides fill up, and the text shrinks, only when the step before does not hold the story. That step
          // is the asked size on the fullest slides for the first smaller size, so the text keeps the asked size
          // whenever the story fits there.
          if (used > 0) {
            expect(outcome, label).toBe("met");
            expect(held, label).toEqual(alone(paragraphs, tries[used], slides));
            expect(alone(paragraphs, tries[used - 1], slides).count!.outcome, label).toBe("more");
          }
          // How even the slides are, for a story of one part: a forced break makes parts of their own length.
          if (parts === 1 && held.bodies.length > 1 && outcome === "met") {
            const gap = (Math.max(...heights) - Math.min(...heights)) / tries[used].tall;
            stats.even += 1;
            stats.gap += gap;
            if (gap > stats.widest) Object.assign(stats, { widest: gap, widestAt: `${label}: ${Math.round(Math.min(...heights))} to ${Math.round(Math.max(...heights))} px` });
          }
        }
      }
    }
    // Eleven texts in three formats at thirteen numbers. Measured: 340 splits at the asked size and the usual
    // height, 38 on fuller slides at the asked size and 27 with smaller text. 24 need more slides than asked and
    // 30 have too few sentences.
    expect(stats).toMatchObject({ cases: 429, met: 375, more: 24, fewer: 30, asked: 340, grown: 38, shrunk: 27 });
    // Measured over the 291 splits of one part into two slides or more: the tallest slide is taller than the
    // shortest by 0.11 of the slide height on average and by 0.38 at most. That one is the hike and the bakery
    // on ten 4:5 slides of 358 to 613 px, where the breaks keep clear of speech and of paragraph ends.
    expect(stats.even).toBe(291);
    expect(stats.gap / stats.even).toBeLessThan(0.13);
    expect(stats.widest).toBeLessThan(0.4);
    expect(stats.widestAt).toBe("hike+bakery 4:5 10: 358 to 613 px");
  });

  it("fills the slides before it shrinks the text", () => {
    // The hike story takes five 4:5 slides of 680 px at 36 px. Four fit at 36 px on slides of 768 px, three on
    // slides of 1,030 px, and two only at 30 px.
    const paragraphs = normalizeStoryText(TEXTS["hike-story"]);
    const tallest = (split: Pagination) => Math.max(...split.bodies.map((body) => heightOf(body, split.size)));
    const { usual, most } = sizes("4:5");
    const [two, three, four, five, eight] = [2, 3, 4, 5, 8].map((slides) => paginateStory(paragraphs, { ...options("4:5"), slides }));
    expect(five).toMatchObject({ size: 36, count: { asked: 5, outcome: "met" } });
    expect(five.bodies).toEqual(paginateStory(paragraphs, options("4:5")).bodies);
    expect(eight.bodies).toHaveLength(8);
    expect(eight.size).toBe(36);
    expect(tallest(eight)).toBeLessThan(usual * 0.7);
    expect(four.bodies).toHaveLength(4);
    expect(four.size).toBe(36);
    expect(tallest(four)).toBeGreaterThan(usual);
    expect(tallest(four)).toBeLessThanOrEqual(Math.round(usual + (most - usual) / 4));
    expect(three.bodies).toHaveLength(3);
    expect(three.size).toBe(36);
    expect(tallest(three)).toBeGreaterThan(Math.round(usual + (most - usual) / 2));
    expect(tallest(three)).toBeLessThanOrEqual(most);
    expect(two).toMatchObject({ size: 30, count: { asked: 2, outcome: "met" } });
    expect(tallest(two)).toBeLessThanOrEqual(most);
  });

  it("keeps a forced break a slide start and hands the slides out to the fullest part", () => {
    const paragraphs = normalizeStoryText(TEXTS["hike---numbers"]);
    const second = paragraphs[paragraphs.indexOf(SLIDE_BREAK) + 1];
    const before = paragraphs[paragraphs.indexOf(SLIDE_BREAK) - 1];
    for (const format of FORMATS) {
      for (const slides of COUNTS) {
        const held = paginateStory(paragraphs, { ...options(format), slides });
        const at = held.bodies.findIndex((body) => second.startsWith(body.split("\n")[0]));
        expect(at).toBeGreaterThan(0);
        expect(held.continues[at]).toBe(false);
        expect(before.endsWith(held.bodies[at - 1].split("\n").pop()!)).toBe(true);
      }
    }
    // Set as one body at 36 px the story is 2,792 px tall and the notice 971 px. Six 4:5 slides: four and two.
    const six = paginateStory(paragraphs, { ...options("4:5"), slides: 6 });
    expect(six.count).toEqual({ asked: 6, outcome: "met" });
    expect(six.bodies.findIndex((body) => second.startsWith(body.split("\n")[0]))).toBe(4);
  });

  it("says so when the story has more forced parts than slides were asked for, and keeps the text size", () => {
    const parts = ["První část o cestě vlakem přes hory.", "Druhá část o pekárně na náměstí.", "Třetí část o noci na chatě."];
    const paragraphs = normalizeStoryText(parts.join("\n---\n"));
    for (const slides of [1, 2]) {
      expect(paginateStory(paragraphs, { ...options("4:5"), slides })).toEqual({ bodies: parts, size: 36, truncated: false, continues: [false, false, false], rest: [], count: { asked: slides, outcome: "more" } });
    }
    expect(paginateStory(paragraphs, { ...options("4:5"), slides: 3 }).count).toEqual({ asked: 3, outcome: "met" });
    // The recipe has three parts, each under a heading.
    const recipe = paginateStory(normalizeStoryText(TEXTS["paste-markdown"]), { ...options("4:5"), slides: 2 });
    expect(recipe).toMatchObject({ size: 36, count: { asked: 2, outcome: "more" } });
    expect(recipe.bodies).toHaveLength(3);
  });

  it("never cuts a sentence to make up the number", () => {
    const two = ["Vlak přijel na nádraží přesně v sedm hodin ráno. Na nástupišti čekal jen výpravčí."];
    expect(paginateStory(two, { ...options("4:5"), slides: 6 })).toEqual({
      bodies: ["Vlak přijel na nádraží přesně v sedm hodin ráno.", "Na nástupišti čekal jen výpravčí."],
      size: 36,
      truncated: false,
      continues: [false, true],
      rest: [],
      count: { asked: 6, outcome: "fewer" },
    });
    expect(paginateStory(two, { ...options("4:5"), slides: 2 }).count).toEqual({ asked: 2, outcome: "met" });
    expect(paginateStory(two, { ...options("4:5"), slides: 1 })).toMatchObject({ bodies: two, count: { asked: 1, outcome: "met" } });
    expect(paginateStory([], { ...options("4:5"), slides: 3 })).toMatchObject({ bodies: [], count: { asked: 3, outcome: "fewer" } });
  });

  it("keeps the number inside what a carousel holds", () => {
    const paragraphs = normalizeStoryText(TEXTS["hike+bakery"]);
    expect(paginateStory(paragraphs, { ...options("4:5"), slides: 0 }).count!.asked).toBe(1);
    expect(paginateStory(paragraphs, { ...options("4:5"), slides: -4 }).count!.asked).toBe(1);
    expect(paginateStory(paragraphs, { ...options("4:5"), slides: 6.6 })).toMatchObject({ count: { asked: 7, outcome: "met" } });
    const most = paginateStory(paragraphs, { ...options("4:5"), slides: 99 });
    expect(most.count).toEqual({ asked: MAX_SLIDES - 1, outcome: "met" });
    expect(most.bodies).toHaveLength(MAX_SLIDES - 1);
    expect(paginateStory(paragraphs, { ...options("4:5"), slides: 99, maxSlides: 12 }).bodies).toHaveLength(12);
  });

  it("cuts a story off only when it needs more slides than a carousel holds, as without a number", () => {
    const paragraphs = normalizeStoryText(DIALOGUE);
    const plain = paginateStory(paragraphs, options("1:1"));
    expect(plain.truncated).toBe(true);
    for (const slides of [5, 19]) expect(paginateStory(paragraphs, { ...options("1:1"), slides })).toEqual({ ...plain, count: { asked: slides, outcome: "more" } });
    // In 4:5 the dialogue needs 15 slides at the least, so nothing is cut: the largest text that gives 15 is used.
    const held = paginateStory(paragraphs, { ...options("4:5"), slides: 5 });
    expect(held).toMatchObject({ truncated: false, rest: [], size: 22, count: { asked: 5, outcome: "more" } });
    expect(held.bodies).toHaveLength(15);
    expect(joined(held).split("\n")).toEqual(story(paragraphs));
  });

  it("splits the longest story into nineteen slides in well under two seconds", () => {
    // Measured: 20 to 55 ms per split into nineteen slides. A number the story cannot have costs the most, 35 to
    // 180 ms, because every size is tried before the fewest slides are known.
    for (const text of [LONGEST, DIALOGUE]) {
      const paragraphs = normalizeStoryText(text);
      for (const format of FORMATS) {
        for (const slides of [19, 5]) {
          const started = performance.now();
          const held = paginateStory(paragraphs, { size: 36, measureFor: metricsMeasureFor, height: sizes(format).usual, maxHeight: sizes(format).most, slides });
          expect(performance.now() - started).toBeLessThan(2_000);
          if (slides === 19) expect(held.bodies).toHaveLength(19);
          else expect(held.count).toEqual({ asked: 5, outcome: "more" });
        }
      }
    }
  });

  it("gives the same slides as setting every candidate slide whole", () => {
    const cases: Array<[string, Format, number]> = [["hike-story", "4:5", 3], ["hike-story", "1:1", 2], ["hike---numbers", "4:5", 5], ["bakery-paragraph", "3:4", 8], ["paste-markdown", "1:1", 2], ["trip-numbers", "1:1", 1]];
    for (const [name, format, slides] of cases) {
      const paragraphs = normalizeStoryText(TEXTS[name]);
      const fast = paginateStory(paragraphs, { ...options(format), slides });
      expect(fast).toEqual(paginateStory(paragraphs, { ...options(format), slides, cache: false }));
    }
  });
});

describe("a deck with a chosen number of slides", () => {
  const STORY = TEXTS["hike-story"];
  const bodies = (deck: Deck) => textSlides(deck).map((slide) => slide.body);

  it("makes a new deck with that many text slides, the cover not counted", () => {
    for (const format of FORMATS) {
      for (const slides of [1, 3, 5, 9, 14]) {
        const made = createDeck({ text: STORY, title: "Výlet", subtitle: "", format, slides }, measureFor);
        expect(made.deck.slides[0].kind).toBe("cover");
        expect(textSlides(made.deck)).toHaveLength(Math.max(2, slides));
        expect(made.count).toEqual({ asked: slides, outcome: slides === 1 ? "more" : "met" });
        expect(made.truncated).toBe(false);
        expect(DeckSchema.safeParse(made.deck).success).toBe(true);
        expect(letters(bodies(made.deck).join(" "))).toBe(letters(normalizeStoryText(STORY).join(" ")));
      }
    }
    const short = createDeck({ text: TEXTS["paste-cabin"], title: "", subtitle: "", slides: 15 }, measureFor);
    expect(short.detectedTitle).toBe("Noc na horské chatě");
    expect(short.count).toEqual({ asked: 15, outcome: "fewer" });
    expect(textSlides(short.deck).length).toBeLessThan(15);
  });

  it("reports the size the text needed for the number", () => {
    const made = createDeck({ text: STORY, title: "Výlet", subtitle: "", slides: 2 }, measureFor);
    expect(made.deck.bodySize).toBe(30);
    expect(textSlides(made.deck)).toHaveLength(2);
  });

  it("splits a deck again into that many text slides and back", () => {
    const { deck } = createDeck({ text: STORY, title: "Výlet", subtitle: "" }, measureFor);
    expect(textSlides(deck)).toHaveLength(5);
    const three = resplitDeck(deck, measureFor, { slides: 3 });
    expect(three.count).toEqual({ asked: 3, outcome: "met" });
    expect(three).toMatchObject({ truncated: false, rest: [] });
    expect(textSlides(three.deck)).toHaveLength(3);
    expect(three.deck.slides[0]).toBe(deck.slides[0]);
    expect(three.deck.bodySize).toBe(36);
    expect(DeckSchema.safeParse(three.deck).success).toBe(true);
    const eight = resplitDeck(three.deck, measureFor, { slides: 8 });
    expect(textSlides(eight.deck)).toHaveLength(8);
    // Without a number the text goes back to the slides it had.
    const back = resplitDeck(eight.deck, measureFor);
    expect("count" in back).toBe(false);
    expect(bodies(back.deck)).toEqual(bodies(deck));
    expect(resplitDeck(eight.deck, measureFor, {}).deck.slides.map((slide) => (slide.kind === "text" ? slide.body : ""))).toEqual(back.deck.slides.map((slide) => (slide.kind === "text" ? slide.body : "")));
  });

  it("keeps the covers out of the number and inside the slide limit", () => {
    const { deck } = createDeck({ text: `${STORY}\n\n${TEXTS["bakery-paragraph"]}`, title: "Výlet", subtitle: "" }, measureFor);
    const twoCovers: Deck = { ...deck, slides: [deck.slides[0], coverSlide("Druhý díl", ""), ...deck.slides.slice(1)] };
    const most = resplitDeck(twoCovers, measureFor, { slides: 19 });
    expect(most.count).toEqual({ asked: MAX_SLIDES - 2, outcome: "met" });
    expect(most.deck.slides).toHaveLength(MAX_SLIDES);
    expect(most.deck.slides.slice(0, 2).map((slide) => slide.kind)).toEqual(["cover", "cover"]);
    expect(DeckSchema.safeParse(most.deck).success).toBe(true);
  });

  it("says so when a heading keeps the text from fewer slides", () => {
    const { deck } = createDeck({ text: TEXTS["paste-markdown"], title: "Chléb", subtitle: "" }, measureFor);
    expect(textSlides(deck)).toHaveLength(3);
    const one = resplitDeck(deck, measureFor, { slides: 1 });
    expect(one.count).toEqual({ asked: 1, outcome: "more" });
    expect(bodies(one.deck).map((body) => body.split("\n")[0])).toEqual(["**Jak upéct chleba doma**", "**Postup**"]);
    // The second part fits one slide only at 30 px, the largest text that still gives two slides.
    expect(one.deck.bodySize).toBe(30);
  });
});

describe("what the studio says about a chosen number of slides", () => {
  const { en, cs } = textCarousels;

  it("says how many slides the text needs when it does not fit the number", () => {
    expect(en.create.countMore(1, 2)).toBe("The text does not fit 1 slide. It needs at least 2.");
    expect(en.create.countMore(3, 5)).toBe("The text does not fit 3 slides. It needs at least 5.");
    expect(cs.create.countMore(1, 2)).toBe("Text se do 1 slidu nevejde. Potřebuje aspoň 2.");
    expect(cs.create.countMore(3, 5)).toBe("Text se do 3 slidů nevejde. Potřebuje aspoň 5.");
    expect(en.editor.resplitMore(5, 3)).toBe("Text split again into 5 slides. It does not fit 3 slides.");
    expect(cs.editor.resplitMore(2, 1)).toBe("Text je znovu rozdělený do 2 slidů. Do 1 slidu se nevejde.");
  });

  it("says how many slides the text breaks into when it has too few sentences", () => {
    expect(en.create.countFewer(6, 2)).toBe("The text has too few sentences for 6 slides. It breaks into 2 at most.");
    expect([2, 4, 5].map((asked) => cs.create.countFewer(asked, 1))).toEqual([
      "Text má na 2 slidy málo vět. Dá se rozdělit nejvýš do 1.",
      "Text má na 4 slidy málo vět. Dá se rozdělit nejvýš do 1.",
      "Text má na 5 slidů málo vět. Dá se rozdělit nejvýš do 1.",
    ]);
    expect(en.editor.resplitFewer(1, 6)).toBe("Text split again into 1 slide. It has too few sentences for 6.");
    expect(en.editor.resplitFewer(2, 6)).toBe("Text split again into 2 slides. It has too few sentences for 6.");
    expect(cs.editor.resplitFewer(1, 3)).toBe("Text je znovu rozdělený do 1 slidu. Na 3 slidy má málo vět.");
    expect(cs.editor.resplitFewer(2, 6)).toBe("Text je znovu rozdělený do 2 slidů. Na 6 slidů má málo vět.");
  });

  it("names a text size the split changed", () => {
    expect(en.editor.resplitSize(34, 36)).toBe("The text is now 34 px instead of 36 px.");
    expect(cs.editor.resplitSize(36, 34)).toBe("Text má teď 36 px místo 34 px.");
  });

  it("has every string of the control in both languages", () => {
    expect(Object.keys(cs.count)).toEqual(Object.keys(en.count));
    for (const text of [...Object.values(en.count), ...Object.values(cs.count), en.editor.changeCount, cs.editor.changeCount]) {
      expect(text).not.toBe("");
      // No dashes in what the owner reads.
      expect(text).not.toMatch(/[\u2013\u2014]/);
    }
  });
});
