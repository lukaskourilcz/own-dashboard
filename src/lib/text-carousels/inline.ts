/**
 * Inline formatting of slide text, written as light marks the owner can also type by hand:
 * **bold**, *italic*, __underline__, ~~strike~~ and ==highlight== (the slide's highlight colour). Marks may nest and
 * overlap. A mark without a partner, and any mark after a backslash, is plain text, so a stray asterisk never
 * swallows the rest of a paragraph.
 */

export const INLINE_MARKS = ["bold", "italic", "underline", "strike", "mark"] as const;
export type InlineMark = (typeof INLINE_MARKS)[number];
export type InlineStyle = Readonly<Record<InlineMark, boolean>>;
export type Run = { text: string; style: InlineStyle };

export const PLAIN: InlineStyle = { bold: false, italic: false, underline: false, strike: false, mark: false };

/** The written mark of each style; longer marks are matched first. */
export const MARK_TOKENS: Readonly<Record<InlineMark, string>> = { bold: "**", underline: "__", strike: "~~", mark: "==", italic: "*" };
const ORDER: InlineMark[] = ["bold", "underline", "strike", "mark", "italic"];
const ESCAPABLE = new Set(["*", "_", "~", "=", "\\"]);

type Piece = { kind: "text"; text: string; at: number } | { kind: "mark"; mark: InlineMark; token: string; at: number };

function pieces(text: string): Piece[] {
  const out: Piece[] = [];
  let plain = "";
  let plainAt = 0;
  for (let index = 0; index < text.length; ) {
    const char = text[index];
    if (char === "\\" && ESCAPABLE.has(text[index + 1] ?? "")) {
      if (!plain) plainAt = index;
      plain += text[index + 1];
      index += 2;
      continue;
    }
    const mark = ORDER.find((name) => text.startsWith(MARK_TOKENS[name], index));
    if (mark) {
      if (plain) out.push({ kind: "text", text: plain, at: plainAt });
      plain = "";
      out.push({ kind: "mark", mark, token: MARK_TOKENS[mark], at: index });
      index += MARK_TOKENS[mark].length;
      continue;
    }
    if (!plain) plainAt = index;
    plain += char;
    index += 1;
  }
  if (plain) out.push({ kind: "text", text: plain, at: plainAt });
  return out;
}

/** Marks with a partner: the index of every mark piece that toggles a style (an unpaired last one does not). */
function pairedMarks(list: Piece[]): Set<number> {
  const counts = new Map<InlineMark, number>();
  for (const piece of list) if (piece.kind === "mark") counts.set(piece.mark, (counts.get(piece.mark) ?? 0) + 1);
  const seen = new Map<InlineMark, number>();
  const paired = new Set<number>();
  list.forEach((piece, index) => {
    if (piece.kind !== "mark") return;
    const count = (seen.get(piece.mark) ?? 0) + 1;
    seen.set(piece.mark, count);
    const total = counts.get(piece.mark) ?? 0;
    if (!(total % 2 === 1 && count === total)) paired.add(index);
  });
  return paired;
}

/**
 * The marks still open at each offset of a paragraph, in the order they were opened. A paragraph split across
 * slides closes them at the end of one slide and opens them again on the next (see `wrapOpenMarks`).
 */
export function marksOpenAt(text: string, offsets: number[]): InlineMark[][] {
  const list = pieces(text);
  const paired = pairedMarks(list);
  return offsets.map((offset) => {
    const open: InlineMark[] = [];
    list.forEach((piece, index) => {
      if (piece.kind !== "mark" || piece.at >= offset || !paired.has(index)) return;
      const at = open.indexOf(piece.mark);
      if (at >= 0) open.splice(at, 1);
      else open.push(piece.mark);
    });
    return open;
  });
}

/**
 * The offset moved out of a mark: a place between the two characters of a mark, or between a backslash and the
 * mark it escapes, becomes the place in front of them. Text cut there keeps every mark whole. The text is read as
 * the parser reads it, so `***` is bold followed by italic.
 */
export function outsideMarks(text: string, offset: number): number {
  for (let index = 0; index < offset; ) {
    const escaped = text[index] === "\\" && ESCAPABLE.has(text[index + 1] ?? "");
    const mark = escaped ? undefined : ORDER.find((name) => text.startsWith(MARK_TOKENS[name], index));
    const step = escaped ? 2 : mark ? MARK_TOKENS[mark].length : 1;
    if (index + step > offset) return index;
    index += step;
  }
  return offset;
}

/** Text with the marks open before it opened again at its start and the marks open after it closed at its end. */
export function wrapOpenMarks(text: string, before: InlineMark[], after: InlineMark[]): string {
  return before.map((mark) => MARK_TOKENS[mark]).join("") + text + [...after].reverse().map((mark) => MARK_TOKENS[mark]).join("");
}

/** Splits text into runs of one style each; adjacent runs of the same style are merged. */
export function parseInline(text: string): Run[] {
  // Most paragraphs carry no mark at all; they are one plain run.
  if (!/[*_~=\\]/.test(text)) return text ? [{ text, style: PLAIN }] : [];
  const list = pieces(text);
  // A mark that has no partner later in the text stays as written.
  const paired = pairedMarks(list);
  const runs: Run[] = [];
  let style: InlineStyle = PLAIN;
  const push = (value: string) => {
    if (!value) return;
    const last = runs[runs.length - 1];
    if (last && sameStyle(last.style, style)) last.text += value;
    else runs.push({ text: value, style });
  };
  list.forEach((piece, index) => {
    if (piece.kind === "text") push(piece.text);
    else if (!paired.has(index)) push(piece.token);
    else style = { ...style, [piece.mark]: !style[piece.mark] };
  });
  return runs;
}

export function sameStyle(a: InlineStyle, b: InlineStyle): boolean {
  return INLINE_MARKS.every((mark) => a[mark] === b[mark]);
}

/** The text without its marks, as a reader sees it. */
export function plainText(text: string): string {
  return parseInline(text).map((run) => run.text).join("");
}

/** Whether the text uses any formatting at all. */
export function hasFormatting(text: string): boolean {
  return parseInline(text).some((run) => INLINE_MARKS.some((mark) => run.style[mark]));
}

export type Edit = { value: string; start: number; end: number };

/**
 * Turns a style on or off for the selection of a text field. A selection already wrapped in the mark (inside or
 * just outside it) is unwrapped; otherwise it is wrapped, leaving surrounding spaces outside the marks. An empty
 * selection inserts a pair of marks with the caret between them.
 */
export function toggleMark(value: string, start: number, end: number, mark: InlineMark): Edit {
  const selected = value.slice(start, end);
  // Marks pair up within a paragraph, so a selection over several paragraphs is marked one paragraph at a time.
  if (selected.includes("\n")) {
    const token = MARK_TOKENS[mark];
    const parts = selected.split("\n");
    const filled = parts.filter((part) => part.trim());
    const wrapped = (part: string) => {
      const core = part.trim();
      return core.length >= 2 * token.length && core.startsWith(token) && core.endsWith(token);
    };
    const unwrap = filled.length > 0 && filled.every(wrapped);
    const next = parts
      .map((part) => {
        if (!part.trim()) return part;
        const lead = part.slice(0, part.length - part.trimStart().length);
        const trail = part.slice(part.trimEnd().length);
        const core = part.trim();
        return lead + (unwrap ? core.slice(token.length, core.length - token.length) : token + core + token) + trail;
      })
      .join("\n");
    return { value: value.slice(0, start) + next + value.slice(end), start, end: start + next.length };
  }
  return toggleInLine(value, start, end, mark);
}

function toggleInLine(value: string, start: number, end: number, mark: InlineMark): Edit {
  const token = MARK_TOKENS[mark];
  const size = token.length;
  const selected = value.slice(start, end);
  if (selected.length >= 2 * size && selected.startsWith(token) && selected.endsWith(token) && !(mark === "italic" && selected.startsWith("**"))) {
    const inner = selected.slice(size, selected.length - size);
    return { value: value.slice(0, start) + inner + value.slice(end), start, end: start + inner.length };
  }
  if (start >= size && value.slice(start - size, start) === token && value.slice(end, end + size) === token && !(mark === "italic" && (value[start - size - 1] === "*" || value[end + size] === "*"))) {
    return { value: value.slice(0, start - size) + selected + value.slice(end + size), start: start - size, end: end - size };
  }
  const lead = selected.length - selected.trimStart().length;
  const trail = selected.length - selected.trimEnd().length;
  const from = start + lead;
  const to = Math.max(from, end - trail);
  const core = value.slice(from, to);
  return { value: value.slice(0, from) + token + core + token + value.slice(to), start: from + size, end: from + size + core.length };
}

/** Removes every mark inside the selection (or the whole text when nothing is selected). */
export function clearMarks(value: string, start: number, end: number): Edit {
  const [from, to] = start === end ? [0, value.length] : [start, end];
  const cleaned = value.slice(from, to).replace(/\\([*_~=\\])|\*\*|__|~~|==|\*/g, (match, escaped: string | undefined) => (escaped ? match : ""));
  return { value: value.slice(0, from) + cleaned + value.slice(to), start: from, end: from + cleaned.length };
}
