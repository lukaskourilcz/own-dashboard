import { parseInlineLinks, type CvContent, type CvSection } from "@/lib/cv-content";
import { breakRuns, justifyExtra, type CvLine, type CvMeasure, type CvRun } from "./break-lines";
import {
  BODY_LINE_BOX,
  BULLET,
  COLUMN_LEFT,
  COLUMN_RIGHT,
  COLUMN_WIDTH,
  CV_COLORS,
  DATES_MIN_GAP,
  FLOW_TOP,
  HEADER,
  HEADING_SIZE,
  JOB_GAPS,
  MARGIN_TOP,
  PAGE_BOTTOM,
  SPACING,
  TARGET_PAGES,
  TEXT_STYLES,
  UNDERLINE,
  headingStyle,
  metricsOf,
  skillItemsStyle,
  skillLabelStyle,
  BODY_SIZE,
  type CvFace,
  type CvTextStyle,
} from "./template";

/**
 * `layoutCv` places every line of a CV at an absolute position on the page, with the vertical model of the
 * owner's Google Docs CV. It is pure: the content and a measurer in, positioned items out. The PDF drawing, the
 * preview, the "fits on one page" status and the click-to-locate boxes all come from this one layout, so they never
 * disagree.
 */

export type CvMeasurer = {
  /** Shaped advance (kerning and ligatures on) plus the letter-spacing after every glyph, in pt. */
  width(face: CvFace, sizePt: number, letterSpacingEm: number, text: string): number;
  /** hhea ascent / unitsPerEm: where react-pdf puts the baseline below a text box top. */
  ascent(face: CvFace): number;
  hasGlyph(face: CvFace, codePoint: number): boolean;
};

export type CvTextItem = {
  kind: "text";
  x: number;
  baseline: number;
  text: string;
  face: CvFace;
  size: number;
  letterSpacingEm: number;
  color: string;
  /** Ink width: the advance minus the letter-spacing after the last glyph. */
  width: number;
  href?: string;
  /** Content path of the field this text comes from. */
  field?: string;
};
export type CvRectItem = { kind: "rect"; x: number; y: number; w: number; h: number; color: string; opacity: number };
export type CvImageItem = { kind: "image"; storageKey: string; x: number; y: number; w: number; h: number; fit: "cover" | "contain" };
export type CvItem = CvTextItem | CvRectItem | CvImageItem;
export type CvPageItems = { items: CvItem[] };

export type CvHeaderField = "name" | "headline1" | "headline2" | "email" | "phone" | "location" | "website" | "linkedin" | "github";
export type CvFit = {
  pages: number;
  targetPages: number;
  fits: boolean;
  /** pt between the last line box on page 1 and the bottom margin (when it fits). */
  roomPt: number;
  /** How many more 8.5 pt body lines fit. */
  roomLines: number;
  overflow: { sectionId: string; sectionTitle: string | null; linesOver: number } | null;
  /** Header fields wider than their slot. */
  headerTooWide: CvHeaderField[];
  /** Job and school lines whose left part runs into the dates: the field path and the name to show. */
  rowsTooWide: { field: string; name: string }[];
  /** Characters a face has no glyph for, unique, in order of first use. */
  missingGlyphs: string[];
};
export type CvHit = { page: number; x0: number; y0: number; x1: number; y1: number; field: string };
export type CvLayout = { pages: CvPageItems[]; fit: CvFit; hits: CvHit[] };

type PendingText = Omit<CvTextItem, "baseline">;
type FlowLine = { box: number; baselineOffset: number; texts: PendingText[]; underlines: { x: number; w: number }[] };
type FlowBlock = { before: number; after: number; keepWithNext: boolean; lines: FlowLine[]; sectionId: string; sectionTitle: string | null };

const EPSILON = 0.01;

const caches = new WeakMap<CvMeasurer, Map<string, number>>();

/** Memoised widths per face, size, spacing and text, kept per measurer: the layout runs on every keystroke. */
function memoMeasure(measurer: CvMeasurer): CvMeasure {
  let cache = caches.get(measurer);
  if (!cache) {
    cache = new Map();
    caches.set(measurer, cache);
  }
  const widths = cache;
  return (style, text) => {
    const key = `${style.face}|${style.size}|${style.letterSpacingEm}|${text}`;
    let width = widths.get(key);
    if (width === undefined) {
      width = measurer.width(style.face, style.size, style.letterSpacingEm, text);
      widths.set(key, width);
    }
    return width;
  };
}

const spacingOf = (style: CvTextStyle) => style.letterSpacingEm * style.size;

function textItem(text: string, style: CvTextStyle, x: number, measure: CvMeasure, extra: { href?: string; field?: string } = {}): PendingText {
  return {
    kind: "text",
    x,
    text,
    face: style.face,
    size: style.size,
    letterSpacingEm: style.letterSpacingEm,
    color: extra.href ? CV_COLORS.link : style.color,
    width: measure(style, text) - spacingOf(style),
    ...(extra.href ? { href: extra.href } : {}),
    ...(extra.field ? { field: extra.field } : {}),
  };
}

/** Body text as runs: plain text in the role's style, `[text](href)` as links in the same face. */
function inlineRuns(text: string, style: CvTextStyle, tag: string): CvRun[] {
  return parseInlineLinks(text).map((part) => ({ text: part.text, style, href: part.href, tag }));
}

/** A broken line as positioned text items. Justified lines draw each word on its own; links get underlines. */
function lineToFlow(line: CvLine, x0: number, width: number, justify: boolean, box: number, baselineOffset: number, field: string): FlowLine {
  const extra = justify ? justifyExtra(line, width) : 0;
  // Pieces with the same style, link and field join one item; on a justified line the spaces split the words.
  const groups: { x: number; pieces: CvLine["pieces"] }[] = [];
  const underlines: { x: number; w: number }[] = [];
  let underline = null as { x: number; end: number; href: string } | null;
  let x = x0;
  for (const piece of line.pieces) {
    if (piece.href) {
      const end = x + piece.width - spacingOf(piece.style);
      if (underline?.href === piece.href) {
        if (!piece.space) underline.end = end;
      } else {
        if (underline) underlines.push({ x: underline.x, w: underline.end - underline.x });
        underline = { x, end, href: piece.href };
      }
    } else if (underline) {
      underlines.push({ x: underline.x, w: underline.end - underline.x });
      underline = null;
    }
    const last = groups[groups.length - 1]?.pieces.at(-1);
    const joins = last && !(piece.space && extra > 0) && !(last.space && extra > 0)
      && last.style === piece.style && last.href === piece.href && last.tag === piece.tag;
    if (joins) groups[groups.length - 1].pieces.push(piece);
    else groups.push({ x, pieces: [piece] });
    x += piece.width + (piece.space ? extra : 0);
  }
  if (underline) underlines.push({ x: underline.x, w: underline.end - underline.x });

  const texts: PendingText[] = groups
    .map((group) => {
      // A leading space moves the item's start past it.
      const lead = group.pieces.findIndex((piece) => !piece.space);
      const skipped = group.pieces.slice(0, Math.max(lead, 0)).reduce((sum, piece) => sum + piece.width, 0);
      return { x: group.x + skipped, pieces: trimSpaces(group.pieces) };
    })
    .filter((group) => group.pieces.length > 0)
    .map(({ x: groupX, pieces }) => {
      const style = pieces[0].style;
      const href = pieces[0].href;
      return {
        kind: "text",
        x: groupX,
        text: pieces.map((piece) => piece.text).join(""),
        face: style.face,
        size: style.size,
        letterSpacingEm: style.letterSpacingEm,
        color: href ? CV_COLORS.link : style.color,
        width: pieces.reduce((sum, piece) => sum + piece.width, 0) - spacingOf(style),
        ...(href ? { href } : {}),
        field: pieces[0].tag ?? field,
      };
    });
  return { box, baselineOffset, texts, underlines };
}

/** Spaces at the end of an item draw nothing; a justified line's spaces are never drawn at all. */
function trimSpaces(pieces: CvLine["pieces"]): CvLine["pieces"] {
  const out = [...pieces];
  while (out.length > 0 && out[out.length - 1].space) out.pop();
  while (out.length > 0 && out[0].space) out.shift();
  return out;
}

function flowLines(runs: CvRun[], x0: number, width: number, justify: boolean, measure: CvMeasure, field: string, size: number, lineHeight = 1): FlowLine[] {
  const face = runs[0]?.style.face ?? "roboto-300";
  const metrics = metricsOf(face);
  return breakRuns(runs, width, measure).map((line) => lineToFlow(line, x0, width, justify, metrics.box * size * lineHeight, metrics.baseline * size, field));
}

const has = (text: string | null | undefined) => !!text && text.trim().length > 0;

function sectionBlocks(section: CvSection, sectionIndex: number, measure: CvMeasure, rowsTooWide: CvFit["rowsTooWide"]): FlowBlock[] {
  const out: FlowBlock[] = [];
  const base = `sections.${sectionIndex}`;
  const block = (spacing: { before: number; after: number }, lines: FlowLine[], keepWithNext = false) => {
    if (lines.length > 0) out.push({ ...spacing, keepWithNext, lines, sectionId: section.id, sectionTitle: section.title });
  };

  if (has(section.title)) {
    const size = section.style?.titleSizePt ?? HEADING_SIZE;
    const style = headingStyle(size);
    const spacing = { before: section.style?.titleSpaceBeforePt ?? SPACING.heading.before, after: SPACING.heading.after };
    block(spacing, flowLines([{ text: section.title!.trim(), style }], COLUMN_LEFT, COLUMN_WIDTH, false, measure, `${base}.title`, size, section.style?.titleLineHeight ?? 1), true);
  }

  section.blocks.forEach((entry, blockIndex) => {
    const path = `${base}.blocks.${blockIndex}`;
    const bodyBox = metricsOf("roboto-300").box * BODY_SIZE;
    const bodyBaseline = metricsOf("roboto-300").baseline * BODY_SIZE;
    switch (entry.type) {
      case "paragraph": {
        if (!has(entry.text)) return;
        block(SPACING.paragraph, flowLines(inlineRuns(entry.text.trim(), TEXT_STYLES.summary, `${path}.text`), COLUMN_LEFT, COLUMN_WIDTH, true, measure, `${path}.text`, BODY_SIZE));
        return;
      }
      case "experience": {
        const bullets = entry.bullets.map((text, index) => ({ text: text.trim(), index })).filter((bullet) => bullet.text);
        if ([entry.organisation, entry.role, entry.location, entry.dates].some(has)) {
          const field = `${path}.organisation`;
          const texts: PendingText[] = [];
          let x = COLUMN_LEFT;
          const put = (text: string, style: CvTextStyle) => {
            texts.push(textItem(text, style, x, measure, { field }));
            x += measure(style, text);
          };
          const organisation = entry.organisation.trim();
          const role = entry.role.trim();
          const location = entry.location.trim();
          if (organisation) put(`${organisation}:`, TEXT_STYLES.entry);
          if (role) {
            if (organisation) x += JOB_GAPS.afterColon;
            put(role, TEXT_STYLES.entry);
          }
          if (location) {
            if (organisation || role) {
              x += JOB_GAPS.beforeBar;
              put("|", TEXT_STYLES.entryPlace);
              x += JOB_GAPS.afterBar;
            }
            put(location, TEXT_STYLES.entryPlace);
          }
          const lastLeft = texts.at(-1);
          const leftEnd = lastLeft ? lastLeft.x + lastLeft.width : COLUMN_LEFT;
          if (has(entry.dates)) {
            const dates = textItem(entry.dates.trim(), TEXT_STYLES.entryDates, 0, measure, { field });
            dates.x = COLUMN_RIGHT - dates.width;
            if (texts.length > 0 && leftEnd + DATES_MIN_GAP > dates.x) rowsTooWide.push({ field, name: organisation || role || location });
            texts.push(dates);
          }
          block(SPACING.job, [{ box: bodyBox, baselineOffset: bodyBaseline, texts, underlines: [] }], bullets.length > 0);
        }
        for (const bullet of bullets) {
          const field = `${path}.bullets.${bullet.index}`;
          const lines = flowLines(inlineRuns(bullet.text, TEXT_STYLES.bullet, field), BULLET.textX, BULLET.width, false, measure, field, BODY_SIZE);
          lines[0].texts.unshift(textItem(BULLET.dash, TEXT_STYLES.bullet, BULLET.dashX, measure, { field }));
          block({ before: SPACING.bullet.before, after: entry.style?.bulletSpaceAfterPt ?? SPACING.bullet.after }, lines);
        }
        return;
      }
      case "education": {
        const description = entry.description.trim();
        if (has(entry.title) || has(entry.dates)) {
          const field = `${path}.title`;
          const texts: PendingText[] = [];
          if (has(entry.title)) texts.push(textItem(entry.title.trim(), TEXT_STYLES.schoolTitle, COLUMN_LEFT, measure, { field }));
          if (has(entry.dates)) {
            const dates = textItem(entry.dates.trim(), TEXT_STYLES.schoolDates, 0, measure, { field });
            dates.x = COLUMN_RIGHT - dates.width;
            if (texts.length > 0 && COLUMN_LEFT + texts[0].width + DATES_MIN_GAP > dates.x) rowsTooWide.push({ field, name: entry.title.trim() });
            texts.push(dates);
          }
          block(blockIndex === 0 ? SPACING.schoolFirst : SPACING.school, [{ box: bodyBox, baselineOffset: bodyBaseline, texts, underlines: [] }], !!description);
        }
        if (description) {
          const field = `${path}.description`;
          block(SPACING.schoolText, flowLines(inlineRuns(description, TEXT_STYLES.schoolText, field), COLUMN_LEFT, COLUMN_WIDTH, false, measure, field, BODY_SIZE));
        }
        return;
      }
      case "skills": {
        const size = entry.style?.fontSizePt ?? BODY_SIZE;
        const label = skillLabelStyle(size);
        const items = skillItemsStyle(size);
        const runs: CvRun[] = [];
        // A group that ends with a no-break space keeps the next separator on its line, as Google Docs does.
        let glued = false;
        entry.groups.forEach((group, groupIndex) => {
          const tag = `${path}.groups.${groupIndex}.label`;
          const name = group.label.trim();
          const list = group.items.replace(/^\s+/, "").replace(/[ \t\n\r]+$/, "");
          if (!name && !list.trim()) return;
          if (runs.length > 0) runs.push({ text: glued ? "| " : " | ", style: items, tag });
          glued = list.endsWith("\u00A0");
          if (name) runs.push({ text: `${name}:`, style: label, tag });
          if (list) runs.push(...inlineRuns(name ? ` ${list}` : list, items, tag));
        });
        if (runs.length === 0) return;
        block(SPACING.skills, flowLines(runs, COLUMN_LEFT, COLUMN_WIDTH, false, measure, `${path}.groups.0.label`, size));
        return;
      }
    }
  });
  return out;
}

function headerItems(content: CvContent, measure: CvMeasure, tooWide: CvHeaderField[], hits: CvHit[]): CvItem[] {
  const header = content.header;
  const items: CvItem[] = [];
  const text = (field: CvHeaderField, path: string, value: string | undefined, style: CvTextStyle, slot: { x: number; baseline: number }, slotWidth: number, href?: string) => {
    if (!has(value)) return;
    const item = { ...textItem(value!.trim(), style, slot.x, measure, { href, field: path }), baseline: slot.baseline };
    items.push(item);
    if (href) items.push({ kind: "rect", x: item.x, y: item.baseline + UNDERLINE.offset, w: item.width, h: UNDERLINE.thickness, color: CV_COLORS.link, opacity: 1 });
    if (item.width > slotWidth + EPSILON) tooWide.push(field);
    const metrics = metricsOf(style.face);
    const top = slot.baseline - metrics.baseline * style.size;
    hits.push({ page: 0, x0: item.x, y0: top, x1: item.x + Math.max(item.width, 12), y1: top + metrics.box * style.size, field: path });
  };

  if (header.photo) {
    const box = HEADER.photo;
    items.push({ kind: "image", storageKey: header.photo.storageKey, x: box.x, y: box.y, w: box.w, h: box.h, fit: "cover" });
    hits.push({ page: 0, x0: box.x, y0: box.y, x1: box.x + box.w, y1: box.y + box.h, field: "header.photo" });
  }
  text("name", "header.name", header.name, TEXT_STYLES.name, HEADER.name, HEADER.leftSlotWidth);
  text("headline1", "header.headline.0", header.headline[0], TEXT_STYLES.headline, HEADER.headline[0], HEADER.leftSlotWidth);
  text("headline2", "header.headline.1", header.headline[1], TEXT_STYLES.headline, HEADER.headline[1], HEADER.leftSlotWidth);
  text("email", "header.email", header.email?.text, TEXT_STYLES.contactLink, HEADER.email, HEADER.leftSlotWidth, header.email?.href);
  text("phone", "header.phone", header.phone, TEXT_STYLES.contact, HEADER.phone, HEADER.leftSlotWidth);

  // The bar: two stripes, the left one half as opaque, each with soft 0.75 pt ends.
  const bar = HEADER.bar;
  for (const [index, opacity] of [0.5, 1].entries()) {
    const x = bar.x + index * bar.stripe;
    items.push({ kind: "rect", x, y: bar.y, w: bar.stripe, h: bar.softEnd, color: CV_COLORS.bar, opacity: opacity / 2 });
    items.push({ kind: "rect", x, y: bar.y + bar.softEnd, w: bar.stripe, h: bar.h - 2 * bar.softEnd, color: CV_COLORS.bar, opacity });
    items.push({ kind: "rect", x, y: bar.y + bar.h - bar.softEnd, w: bar.stripe, h: bar.softEnd, color: CV_COLORS.bar, opacity: opacity / 2 });
  }

  for (const [field, icon, slot] of [["linkedin", HEADER.linkedinIcon, HEADER.linkedin], ["github", HEADER.githubIcon, HEADER.github]] as const) {
    const link = header[field];
    if (!link) continue;
    if (link.iconKey) items.push({ kind: "image", storageKey: link.iconKey, x: icon.x, y: icon.y, w: icon.size, h: icon.size, fit: "contain" });
    text(field, `header.${field}.text`, link.text, TEXT_STYLES.profileLink, slot, HEADER.rightSlotWidth, link.href || undefined);
  }
  text("location", "header.location", header.location, TEXT_STYLES.contact, HEADER.location, HEADER.rightSlotWidth);
  text("website", "header.website.text", header.website?.text, TEXT_STYLES.website, HEADER.website, HEADER.rightSlotWidth, header.website?.href || undefined);
  return items;
}

/** The height a block chain needs before its first line may start here: kept-together blocks and the next first line. */
function keptHeight(blocks: FlowBlock[], index: number): number {
  if (!blocks[index].keepWithNext) return blocks[index].lines[0].box;
  let height = blocks[index].lines.reduce((sum, line) => sum + line.box, 0);
  let current = index;
  while (blocks[current].keepWithNext && current + 1 < blocks.length) {
    const next = blocks[current + 1];
    height += Math.max(blocks[current].after, next.before);
    if (!next.keepWithNext) {
      height += next.lines[0].box;
      break;
    }
    height += next.lines.reduce((sum, line) => sum + line.box, 0);
    current += 1;
  }
  return height;
}

export function layoutCv(content: CvContent, measurer: CvMeasurer): CvLayout {
  const measure = memoMeasure(measurer);
  const headerTooWide: CvHeaderField[] = [];
  const rowsTooWide: CvFit["rowsTooWide"] = [];
  const hits: CvHit[] = [];
  const pages: CvPageItems[] = [{ items: headerItems(content, measure, headerTooWide, hits) }];
  const blocks = content.sections.flatMap((section, index) => sectionBlocks(section, index, measure, rowsTooWide));

  let page = 0;
  let y = FLOW_TOP;
  let prevAfter = 0;
  let pageTop = false;
  let lastBottom = FLOW_TOP;
  let firstOverflow: FlowBlock | null = null;
  let linesOver = 0;
  const lineHits = new Map<string, CvHit>();

  blocks.forEach((block, blockIndex) => {
    block.lines.forEach((line, lineIndex) => {
      let gap = lineIndex === 0 && !pageTop ? Math.max(prevAfter, block.before) : 0;
      const need = lineIndex === 0 ? keptHeight(blocks, blockIndex) : line.box;
      if (y + gap + need > PAGE_BOTTOM + EPSILON && !pageTop) {
        page += 1;
        pages.push({ items: [] });
        y = MARGIN_TOP;
        gap = 0;
        pageTop = true;
      }
      y += gap;
      const top = y;
      const baseline = top + line.baselineOffset;
      for (const text of line.texts) {
        const item: CvTextItem = { ...text, baseline };
        pages[page].items.push(item);
        if (item.field) {
          const key = `${page}|${item.field}`;
          const hit = lineHits.get(key);
          const x1 = item.x + item.width;
          if (hit) {
            hit.x0 = Math.min(hit.x0, item.x);
            hit.x1 = Math.max(hit.x1, x1);
            hit.y0 = Math.min(hit.y0, top);
            hit.y1 = Math.max(hit.y1, top + line.box);
          } else {
            const created = { page, x0: item.x, y0: top, x1, y1: top + line.box, field: item.field };
            lineHits.set(key, created);
            hits.push(created);
          }
        }
      }
      for (const underline of line.underlines) {
        pages[page].items.push({ kind: "rect", x: underline.x, y: baseline + UNDERLINE.offset, w: underline.w, h: UNDERLINE.thickness, color: CV_COLORS.link, opacity: 1 });
      }
      y += line.box;
      pageTop = false;
      if (page === 0) lastBottom = y;
      if (page >= TARGET_PAGES) {
        linesOver += 1;
        firstOverflow ??= block;
      }
    });
    prevAfter = block.after;
  });

  const missingGlyphs: string[] = [];
  for (const item of pages.flatMap((entry) => entry.items)) {
    if (item.kind !== "text") continue;
    for (const char of item.text) {
      if (char === " " || char === "\u00A0" || missingGlyphs.includes(char)) continue;
      if (!measurer.hasGlyph(item.face, char.codePointAt(0)!)) missingGlyphs.push(char);
    }
  }

  const fits = pages.length <= TARGET_PAGES;
  const roomPt = fits ? Math.max(0, PAGE_BOTTOM - lastBottom) : 0;
  const overflow: CvFit["overflow"] = firstOverflow
    ? { sectionId: (firstOverflow as FlowBlock).sectionId, sectionTitle: (firstOverflow as FlowBlock).sectionTitle, linesOver }
    : null;
  return {
    pages,
    hits,
    fit: {
      pages: pages.length,
      targetPages: TARGET_PAGES,
      fits,
      roomPt,
      roomLines: Math.floor((roomPt + EPSILON) / BODY_LINE_BOX),
      overflow,
      headerTooWide,
      rowsTooWide,
      missingGlyphs,
    },
  };
}
