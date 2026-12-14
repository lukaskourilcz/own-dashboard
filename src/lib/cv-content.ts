import type { CvLanguage } from "@/lib/cv-versions";

/**
 * CV content (owner request, 14 December 2026): one CV version printed on an A4 page in the layout of the owner's
 * Google Docs CV. The JSON holds only what is printed; the template (`src/lib/cv-layout/template.ts`) owns every
 * font, size, colour and position. It is stored in `cv_versions.content` and checked by `readCvContent` when it is
 * read, before every write and by the one-time import. Role and language live on the row, not in the JSON.
 */

export const CV_SCHEMA_VERSION = 1 as const;

/** Printed text and link target. They may differ (a profile address can be printed shorter than it links). */
export type CvLink = { text: string; href: string };

/** A LinkedIn or GitHub row: the link plus the icon drawn before it, a private storage key or none. */
export type CvProfileLink = CvLink & { iconKey: string | null };

export type CvHeader = {
  name: string;
  /** At most two lines; the header has two headline slots. */
  headline: string[];
  /** Key in the private `cv-assets` bucket. Drawn centred with object-fit cover into the photo box. */
  photo: { storageKey: string } | null;
  /** `href` is `mailto:` plus the address. */
  email: CvLink | null;
  phone: string;
  location: string;
  website: CvLink | null;
  linkedin: CvProfileLink | null;
  github: CvProfileLink | null;
};

/** Justified paragraph. `\n` forces a line break; the line before it is not justified. */
export type CvParagraph = { type: "paragraph"; id: string; text: string };

/** "{organisation}:  {role}   |   {location}" with the dates flush right, then the bullets. */
export type CvExperienceEntry = {
  type: "experience";
  id: string;
  organisation: string;
  role: string;
  location: string;
  /** Free text, printed as typed. */
  dates: string;
  /** One string per bullet; wrapped lines hang at 36 pt. */
  bullets: string[];
  /** Fidelity override: space after every bullet of this entry (Google Docs "space after"); omit for 0. */
  style?: { bulletSpaceAfterPt?: number };
};

/** Bold title with the dates flush right, then one light description line. */
export type CvEducationEntry = { type: "education"; id: string; title: string; dates: string; description: string };

/** Printed "**label:** items"; groups joined by " | ". */
export type CvSkillGroup = { label: string; items: string };
export type CvSkills = { type: "skills"; id: string; groups: CvSkillGroup[]; style?: { fontSizePt?: number } };

export type CvBlock = CvParagraph | CvExperienceEntry | CvEducationEntry | CvSkills;
export type CvBlockType = CvBlock["type"];
export const CV_BLOCK_TYPES: readonly CvBlockType[] = ["paragraph", "experience", "education", "skills"];

export type CvSection = {
  id: string;
  /** Printed exactly as typed. null: no heading. */
  title: string | null;
  blocks: CvBlock[];
  /** Fidelity overrides; omit for the template default (12 pt, single line box, 10 pt space before). */
  style?: { titleSizePt?: number; titleLineHeight?: number; titleSpaceBeforePt?: number };
};

export type CvContentV1 = { schemaVersion: 1; header: CvHeader; sections: CvSection[] };
/** The union grows when version 2 exists; every reader switches on schemaVersion. */
export type CvContent = CvContentV1;

/** Generic section headings of a new CV, in the version's language. Content, not UI strings. */
export const CV_DEFAULT_HEADINGS: Record<CvLanguage, Record<"experience" | "education" | "skills", string>> = {
  en: { experience: "EXPERIENCE", education: "EDUCATION", skills: "SKILLS" },
  cs: { experience: "ZKUŠENOSTI", education: "VZDĚLÁNÍ", skills: "ZNALOSTI" },
};

/** Lengths in characters (code points after NFC) and counts. A real CV stays far below every one. */
export const CV_LIMITS = {
  bytes: 100_000,
  name: 80,
  headlineLines: 2,
  headline: 80,
  phone: 40,
  location: 80,
  linkText: 120,
  linkHref: 300,
  emailAddress: 254,
  sections: 10,
  sectionTitle: 60,
  blocks: 20,
  paragraph: 2_000,
  jobField: 100,
  dates: 40,
  bullets: 12,
  bullet: 500,
  schoolTitle: 160,
  schoolDescription: 300,
  skillGroups: 15,
  skillLabel: 60,
  skillItems: 800,
} as const;

export const CV_STYLE_RANGES = {
  titleSizePt: [8, 16],
  titleLineHeight: [1, 2],
  titleSpaceBeforePt: [0, 40],
  fontSizePt: [7, 10],
  bulletSpaceAfterPt: [0, 12],
} as const;

export type CvIssueCode =
  | "type" | "unknownKey" | "version" | "size" | "tooLong" | "tooMany" | "link" | "email"
  | "inlineLink" | "id" | "duplicateId" | "storageKey" | "control" | "style";
export type CvIssue = { path: string; code: CvIssueCode; max?: number; value?: string };
export type CvReadResult = { ok: true; content: CvContent } | { ok: false; issues: CvIssue[] };

/** `[text](href)` inside body text. Any other `[` stays literal text. */
export const INLINE_LINK = /\[([^[\]\n]{1,200})\]\(([^()\s]{1,300})\)/g;
/** Characters a CV never holds: controls, zero-width and direction marks, the BOM. `\n` is checked separately. */
const REFUSED = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2060-\u2064\uFEFF]/;
const ID = /^[A-Za-z0-9_-]{1,40}$/;
/** `<owner uid>/<file uuid>.jpg|png` in the private `cv-assets` bucket. RLS enforces the owner folder. */
export const CV_STORAGE_KEY = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png)$/;
const EMAIL = /^[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>()]+$/;

export const charCount = (text: string) => [...text.normalize("NFC")].length;

/** A website or profile address: http or https with a host, and no user name or password. */
export function isWebAddress(href: string): boolean {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return false;
  }
  return (url.protocol === "https:" || url.protocol === "http:") && !!url.hostname && !url.username && !url.password;
}

/** `mailto:` followed by one plain address. */
export function isMailtoAddress(href: string): boolean {
  if (!href.startsWith("mailto:")) return false;
  const address = href.slice("mailto:".length);
  return address.length <= CV_LIMITS.emailAddress && EMAIL.test(address);
}

/** A link inside body text: http, https or mailto, and it parses. */
export function isInlineHref(href: string): boolean {
  if (href.startsWith("mailto:")) return isMailtoAddress(href);
  return isWebAddress(href);
}

/** Body text split into plain runs and links. Links with an unsafe address stay as they are written. */
export function parseInlineLinks(text: string): { text: string; href?: string }[] {
  const parts: { text: string; href?: string }[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE_LINK)) {
    const start = match.index ?? 0;
    if (!isInlineHref(match[2])) continue;
    if (start > last) parts.push({ text: text.slice(last, start) });
    parts.push({ text: match[1], href: match[2] });
    last = start + match[0].length;
  }
  if (last < text.length || parts.length === 0) parts.push({ text: text.slice(last) });
  return parts;
}

/** The PDF file name: `CV - <role> - EN.pdf` or `... - CZ.pdf`, safe on every file system. */
export function cvFileName(role: string, language: CvLanguage): string {
  const badge = language === "cs" ? "CZ" : "EN";
  const safe = [...role.replace(/[\\/:*?"<>|\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim()].slice(0, 100).join("").trim();
  return safe ? `CV - ${safe} - ${badge}.pdf` : `CV - ${badge}.pdf`;
}

type Ctx = { issues: CvIssue[]; ids: Set<string> };
type Shape = Record<string, (value: unknown, path: string, ctx: Ctx) => void>;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const join = (path: string, key: string | number) => (path ? `${path}.${key}` : String(key));

function strictObject(value: unknown, path: string, ctx: Ctx, required: Shape, optional: Shape = {}): value is Record<string, unknown> {
  if (!isObject(value)) {
    ctx.issues.push({ path, code: "type" });
    return false;
  }
  for (const key of Object.keys(value)) {
    // Own keys only: `in` would also find "constructor" or "toString" on Object.prototype and let them through.
    if (!Object.hasOwn(required, key) && !Object.hasOwn(optional, key)) ctx.issues.push({ path: join(path, key), code: "unknownKey" });
  }
  for (const [key, check] of Object.entries(required)) check(value[key], join(path, key), ctx);
  for (const [key, check] of Object.entries(optional)) if (value[key] !== undefined) check(value[key], join(path, key), ctx);
  return true;
}

const text = (max: number, options: { multiline?: boolean; inlineLinks?: boolean } = {}) => (value: unknown, path: string, ctx: Ctx) => {
  if (typeof value !== "string") {
    ctx.issues.push({ path, code: "type" });
    return;
  }
  if (REFUSED.test(value) || (!options.multiline && value.includes("\n"))) ctx.issues.push({ path, code: "control" });
  if (charCount(value) > max) ctx.issues.push({ path, code: "tooLong", max });
  if (options.inlineLinks) {
    for (const match of value.matchAll(INLINE_LINK)) {
      if (!isInlineHref(match[2])) ctx.issues.push({ path, code: "inlineLink", value: match[1] });
    }
  }
};

const nullable = (check: (value: unknown, path: string, ctx: Ctx) => void) => (value: unknown, path: string, ctx: Ctx) => {
  if (value !== null) check(value, path, ctx);
};

const list = (max: number, item: (value: unknown, path: string, ctx: Ctx) => void) => (value: unknown, path: string, ctx: Ctx) => {
  if (!Array.isArray(value)) {
    ctx.issues.push({ path, code: "type" });
    return;
  }
  if (value.length > max) ctx.issues.push({ path, code: "tooMany", max });
  value.forEach((entry, index) => item(entry, join(path, index), ctx));
};

const id = (value: unknown, path: string, ctx: Ctx) => {
  if (typeof value !== "string" || !ID.test(value)) {
    ctx.issues.push({ path, code: typeof value === "string" ? "id" : "type" });
    return;
  }
  if (ctx.ids.has(value)) ctx.issues.push({ path, code: "duplicateId" });
  ctx.ids.add(value);
};

const storageKey = (value: unknown, path: string, ctx: Ctx) => {
  if (typeof value !== "string") ctx.issues.push({ path, code: "type" });
  else if (!CV_STORAGE_KEY.test(value)) ctx.issues.push({ path, code: "storageKey" });
};

const literal = (expected: string) => (value: unknown, path: string, ctx: Ctx) => {
  if (value !== expected) ctx.issues.push({ path, code: "type" });
};

const styleNumber = ([min, max]: readonly [number, number]) => (value: unknown, path: string, ctx: Ctx) => {
  if (typeof value !== "number" || !Number.isFinite(value)) ctx.issues.push({ path, code: "type" });
  else if (value < min || value > max) ctx.issues.push({ path, code: "style" });
};

const webLink = (value: unknown, path: string, ctx: Ctx) => {
  strictObject(value, path, ctx, {
    text: text(CV_LIMITS.linkText),
    href: (href, hrefPath) => {
      if (typeof href !== "string") return ctx.issues.push({ path: hrefPath, code: "type" });
      if (charCount(href) > CV_LIMITS.linkHref) ctx.issues.push({ path: hrefPath, code: "tooLong", max: CV_LIMITS.linkHref });
      else if (!isWebAddress(href)) ctx.issues.push({ path: hrefPath, code: "link" });
    },
  });
};

const profileLink = (value: unknown, path: string, ctx: Ctx) => {
  strictObject(value, path, ctx, {
    text: text(CV_LIMITS.linkText),
    href: (href, hrefPath) => {
      if (typeof href !== "string") return ctx.issues.push({ path: hrefPath, code: "type" });
      if (charCount(href) > CV_LIMITS.linkHref) ctx.issues.push({ path: hrefPath, code: "tooLong", max: CV_LIMITS.linkHref });
      else if (!isWebAddress(href)) ctx.issues.push({ path: hrefPath, code: "link" });
    },
    iconKey: nullable(storageKey),
  });
};

const emailLink = (value: unknown, path: string, ctx: Ctx) => {
  strictObject(value, path, ctx, {
    text: text(CV_LIMITS.linkText),
    href: (href, hrefPath) => {
      if (typeof href !== "string") return ctx.issues.push({ path: hrefPath, code: "type" });
      if (!isMailtoAddress(href)) ctx.issues.push({ path: hrefPath, code: "email" });
    },
  });
};

const header: Shape = {
  name: text(CV_LIMITS.name),
  headline: list(CV_LIMITS.headlineLines, text(CV_LIMITS.headline)),
  photo: nullable((value, path, ctx) => strictObject(value, path, ctx, { storageKey })),
  email: nullable(emailLink),
  phone: text(CV_LIMITS.phone),
  location: text(CV_LIMITS.location),
  website: nullable(webLink),
  linkedin: nullable(profileLink),
  github: nullable(profileLink),
};

const block = (value: unknown, path: string, ctx: Ctx) => {
  if (!isObject(value)) return ctx.issues.push({ path, code: "type" });
  const body = { inlineLinks: true };
  switch (value.type) {
    case "paragraph":
      strictObject(value, path, ctx, { type: literal("paragraph"), id, text: text(CV_LIMITS.paragraph, { ...body, multiline: true }) });
      return;
    case "experience":
      strictObject(
        value,
        path,
        ctx,
        {
          type: literal("experience"),
          id,
          organisation: text(CV_LIMITS.jobField),
          role: text(CV_LIMITS.jobField),
          location: text(CV_LIMITS.jobField),
          dates: text(CV_LIMITS.dates),
          bullets: list(CV_LIMITS.bullets, text(CV_LIMITS.bullet, body)),
        },
        { style: (style, stylePath) => strictObject(style, stylePath, ctx, {}, { bulletSpaceAfterPt: styleNumber(CV_STYLE_RANGES.bulletSpaceAfterPt) }) },
      );
      return;
    case "education":
      strictObject(value, path, ctx, {
        type: literal("education"),
        id,
        title: text(CV_LIMITS.schoolTitle),
        dates: text(CV_LIMITS.dates),
        description: text(CV_LIMITS.schoolDescription, body),
      });
      return;
    case "skills":
      strictObject(
        value,
        path,
        ctx,
        {
          type: literal("skills"),
          id,
          groups: list(CV_LIMITS.skillGroups, (group, groupPath) =>
            strictObject(group, groupPath, ctx, { label: text(CV_LIMITS.skillLabel), items: text(CV_LIMITS.skillItems, body) })),
        },
        { style: (style, stylePath) => strictObject(style, stylePath, ctx, {}, { fontSizePt: styleNumber(CV_STYLE_RANGES.fontSizePt) }) },
      );
      return;
    default:
      ctx.issues.push({ path: join(path, "type"), code: "type" });
  }
};

const section = (value: unknown, path: string, ctx: Ctx) => {
  strictObject(
    value,
    path,
    ctx,
    { id, title: nullable(text(CV_LIMITS.sectionTitle)), blocks: list(CV_LIMITS.blocks, block) },
    {
      style: (style, stylePath) =>
        strictObject(style, stylePath, ctx, {}, {
          titleSizePt: styleNumber(CV_STYLE_RANGES.titleSizePt),
          titleLineHeight: styleNumber(CV_STYLE_RANGES.titleLineHeight),
          titleSpaceBeforePt: styleNumber(CV_STYLE_RANGES.titleSpaceBeforePt),
        }),
    },
  );
};

/**
 * Checks stored or edited CV content against version 1 and returns every problem with its path (for example
 * `sections.2.blocks.0.bullets.3`), so the editor can mark and focus the field. Unknown keys are refused, so the
 * template never meets a field it does not know.
 */
export function readCvContent(value: unknown): CvReadResult {
  let json: string | undefined;
  try {
    json = JSON.stringify(value);
  } catch {
    return { ok: false, issues: [{ path: "", code: "type" }] };
  }
  if (json === undefined || !isObject(value)) return { ok: false, issues: [{ path: "", code: "type" }] };
  if (new TextEncoder().encode(json).length > CV_LIMITS.bytes) return { ok: false, issues: [{ path: "", code: "size", max: CV_LIMITS.bytes }] };
  if (value.schemaVersion !== CV_SCHEMA_VERSION) {
    return { ok: false, issues: [{ path: "schemaVersion", code: "version", value: String(value.schemaVersion) }] };
  }
  const ctx: Ctx = { issues: [], ids: new Set() };
  strictObject(value, "", ctx, {
    schemaVersion: () => undefined,
    header: (headerValue, path) => strictObject(headerValue, path, ctx, header),
    sections: list(CV_LIMITS.sections, section),
  });
  return ctx.issues.length > 0 ? { ok: false, issues: ctx.issues } : { ok: true, content: value as CvContent };
}

/** Issues the editor marks on one field. Content with only these still has the shape of a CV. */
const FIELD_ISSUES: ReadonlySet<CvIssueCode> = new Set(["tooLong", "tooMany", "link", "email", "inlineLink", "control"]);

/**
 * Unsaved editor content: the shape of a CV, though a value may still break a rule (an empty address just after Add
 * LinkedIn, a 13th bullet). The editor marks those fields; Save and Download still need `readCvContent`.
 */
export function readCvDraftContent(value: unknown): CvContent | null {
  const read = readCvContent(value);
  if (read.ok) return read.content;
  return read.issues.every((issue) => FIELD_ISSUES.has(issue.code)) ? (value as CvContent) : null;
}
