import type { CvTextStyle } from "./template";

/**
 * Line breaking the way Google Docs does it: greedy first fit, no hyphenation, justification that only stretches
 * spaces. react-pdf's own breaker (Knuth and Plass with shrinking spaces) fits more words on a line, so the layout
 * breaks every line itself and hands react-pdf single lines it never breaks again.
 *
 * Break opportunities: a normal space, and after "-" with a letter before and after it. U+00A0 is measured like a
 * space but never breaks. "\n" forces a break. A word wider than the whole line is split at the last character that
 * fits (long addresses).
 */

/** `tag` names the field a run comes from (for click to locate); pieces never merge across tags. */
export type CvRun = { text: string; style: CvTextStyle; href?: string; tag?: string };
export type CvPiece = { text: string; style: CvTextStyle; href?: string; tag?: string; width: number; space: boolean };
export type CvLine = {
  pieces: CvPiece[];
  /** Sum of the piece widths, trailing spaces left out. */
  width: number;
  /** Ends the paragraph or a forced break: never justified. */
  last: boolean;
};

/** Width in pt of `text` in `style`: shaped advance plus the letter-spacing after every glyph. */
export type CvMeasure = (style: CvTextStyle, text: string) => number;

type Word = { pieces: CvPiece[]; width: number; spaceAfter: CvRun | null; breakAfter: "space" | "hyphen" | "newline" | "end" };

const LETTER = /\p{L}/u;
const TOLERANCE = 0.01;

/** Splits runs into words. A word may span runs (a label and its colon), and a link keeps its address per piece. */
function words(runs: readonly CvRun[], measure: CvMeasure): Word[] {
  const out: Word[] = [];
  let current: CvPiece[] = [];
  const pushPiece = (run: CvRun, text: string) => {
    if (!text) return;
    const last = current[current.length - 1];
    if (last && last.style === run.style && last.href === run.href && last.tag === run.tag) {
      last.text += text;
    } else {
      current.push({ text, style: run.style, href: run.href, tag: run.tag, width: 0, space: false });
    }
  };
  const endWord = (breakAfter: Word["breakAfter"], spaceAfter: CvRun | null) => {
    if (current.length === 0) {
      // Leading or repeated breaks: a forced break still counts, a space does not.
      if (breakAfter === "newline") out.push({ pieces: [], width: 0, spaceAfter: null, breakAfter });
      else if (spaceAfter && out.length > 0 && !out[out.length - 1].spaceAfter && out[out.length - 1].breakAfter !== "newline") {
        out[out.length - 1].spaceAfter = spaceAfter;
        out[out.length - 1].breakAfter = "space";
      }
      return;
    }
    for (const piece of current) piece.width = measure(piece.style, piece.text);
    out.push({ pieces: current, width: current.reduce((sum, piece) => sum + piece.width, 0), spaceAfter, breakAfter });
    current = [];
  };

  const flat = runs.flatMap((run) => [...run.text].map((char) => ({ char, run })));
  flat.forEach(({ char, run }, index) => {
    if (char === "\n") return endWord("newline", null);
    // The space is measured in the face of the word before it, the rule that reproduced every Google Docs break.
    if (char === " ") return endWord("space", { text: " ", style: current[current.length - 1]?.style ?? run.style, href: run.href, tag: run.tag });
    pushPiece(run, char);
    if (char === "-" && index > 0 && LETTER.test(flat[index - 1].char) && LETTER.test(flat[index + 1]?.char ?? "")) endWord("hyphen", null);
  });
  endWord("end", null);
  return out;
}

/** Splits an over-long word at the last code point that still fits `width`. */
function splitWord(word: Word, width: number, measure: CvMeasure): [Word, Word] {
  const chars = word.pieces.flatMap((piece) => [...piece.text].map((char) => ({ char, piece })));
  let used = 0;
  let cut = 0;
  for (; cut < chars.length; cut += 1) {
    const next = measure(chars[cut].piece.style, chars[cut].char);
    if (cut > 0 && used + next > width + TOLERANCE) break;
    used += next;
  }
  const build = (slice: typeof chars): CvPiece[] => {
    const pieces: CvPiece[] = [];
    for (const { char, piece } of slice) {
      const last = pieces[pieces.length - 1];
      if (last && last.style === piece.style && last.href === piece.href && last.tag === piece.tag) last.text += char;
      else pieces.push({ ...piece, text: char, width: 0 });
    }
    for (const piece of pieces) piece.width = measure(piece.style, piece.text);
    return pieces;
  };
  const head = build(chars.slice(0, cut));
  const tail = build(chars.slice(cut));
  return [
    { pieces: head, width: head.reduce((sum, piece) => sum + piece.width, 0), spaceAfter: null, breakAfter: "end" },
    { pieces: tail, width: tail.reduce((sum, piece) => sum + piece.width, 0), spaceAfter: word.spaceAfter, breakAfter: word.breakAfter },
  ];
}

/** Greedy first fit: a word goes to the next line when it and the space before it no longer fit. */
export function breakRuns(runs: readonly CvRun[], width: number, measure: CvMeasure): CvLine[] {
  const lines: CvLine[] = [];
  let pieces: CvPiece[] = [];
  let used = 0;
  let pendingSpace: CvRun | null = null;
  const finish = (last: boolean) => {
    lines.push({ pieces, width: used, last });
    pieces = [];
    used = 0;
    pendingSpace = null;
  };

  const queue = words(runs, measure);
  for (let index = 0; index < queue.length; index += 1) {
    const word = queue[index];
    if (word.pieces.length > 0) {
      const spaceWidth = pieces.length > 0 && pendingSpace ? measure(pendingSpace.style, " ") : 0;
      if (pieces.length > 0 && used + spaceWidth + word.width > width + TOLERANCE) {
        finish(false);
        index -= 1;
        continue;
      }
      if (pieces.length === 0 && word.width > width + TOLERANCE) {
        const [head, tail] = splitWord(word, width, measure);
        pieces.push(...head.pieces);
        used = head.width;
        finish(false);
        queue.splice(index + 1, 0, tail);
        continue;
      }
      if (pieces.length > 0 && pendingSpace) {
        pieces.push({ text: " ", style: pendingSpace.style, href: pendingSpace.href, tag: pendingSpace.tag, width: spaceWidth, space: true });
        used += spaceWidth;
      }
      pieces.push(...word.pieces);
      used += word.width;
    }
    pendingSpace = word.breakAfter === "space" ? word.spaceAfter : null;
    if (word.breakAfter === "newline") finish(true);
  }
  if (pieces.length > 0 || lines.length === 0) finish(true);
  else lines[lines.length - 1].last = true;
  return lines;
}

/** The width a line's ink takes: its width minus the letter-spacing after its last glyph. */
export function visualWidth(line: { pieces: CvPiece[]; width: number }): number {
  const last = line.pieces[line.pieces.length - 1];
  return last ? line.width - last.style.letterSpacingEm * last.style.size : 0;
}

/** Extra width for every space of a justified line, so its last glyph ends at the column's right edge. */
export function justifyExtra(line: CvLine, width: number): number {
  const spaces = line.pieces.filter((piece) => piece.space).length;
  if (line.last || spaces === 0) return 0;
  return Math.max(0, (width - visualWidth(line)) / spaces);
}
