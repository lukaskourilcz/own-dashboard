import {
  CV_DEFAULT_HEADINGS,
  CV_SCHEMA_VERSION,
  type CvBlock,
  type CvBlockType,
  type CvContent,
  type CvEducationEntry,
  type CvExperienceEntry,
  type CvHeader,
  type CvParagraph,
  type CvSection,
  type CvSkillGroup,
  type CvSkills,
  readCvContent,
} from "@/lib/cv-content";
import type { CvLanguage } from "@/lib/cv-versions";

/**
 * The CV editor's working copy and its pure changes. Bullets and skill groups carry a `key`, so React keys and focus
 * survive moving and removing; `fromEditContent` drops the keys again. Every change goes through `cvReducer`.
 */

export type CvEditBullet = { key: string; text: string };
export type CvEditGroup = CvSkillGroup & { key: string };
export type CvEditExperience = Omit<CvExperienceEntry, "bullets"> & { bullets: CvEditBullet[] };
export type CvEditSkills = Omit<CvSkills, "groups"> & { groups: CvEditGroup[] };
export type CvEditBlock = CvParagraph | CvEditExperience | CvEducationEntry | CvEditSkills;
export type CvEditSection = Omit<CvSection, "blocks"> & { blocks: CvEditBlock[] };
export type CvEditContent = { schemaVersion: typeof CV_SCHEMA_VERSION; header: CvHeader; sections: CvEditSection[] };

/** `${prefix}-` plus 8 random base-36 characters. */
export function newId(prefix: string): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(8));
  return `${prefix}-${[...bytes].map((byte) => (byte % 36).toString(36)).join("")}`;
}

export function toEditContent(content: CvContent): CvEditContent {
  return {
    schemaVersion: content.schemaVersion,
    header: structuredClone(content.header),
    sections: content.sections.map((section) => ({
      ...structuredClone(section),
      blocks: section.blocks.map((block): CvEditBlock => {
        if (block.type === "experience") return { ...structuredClone(block), bullets: block.bullets.map((text) => ({ key: newId("b"), text })) };
        if (block.type === "skills") return { ...structuredClone(block), groups: block.groups.map((group) => ({ ...group, key: newId("g") })) };
        return structuredClone(block);
      }),
    })),
  };
}

export function fromEditContent(edit: CvEditContent): CvContent {
  return {
    schemaVersion: edit.schemaVersion,
    header: structuredClone(edit.header),
    sections: edit.sections.map((section) => {
      const out: CvSection = { id: section.id, title: section.title, blocks: section.blocks.map(fromEditBlock) };
      if (section.style) out.style = { ...section.style };
      return out;
    }),
  };
}

function fromEditBlock(block: CvEditBlock): CvBlock {
  if (block.type === "experience") return { ...block, bullets: block.bullets.map((bullet) => bullet.text) };
  if (block.type === "skills") {
    const out: CvSkills = { type: "skills", id: block.id, groups: block.groups.map(({ label, items }) => ({ label, items })) };
    if (block.style) out.style = { ...block.style };
    return out;
  }
  return { ...block };
}

/** The kind of a section: the type of its first block, or null when it has none. */
export const sectionKind = (section: { blocks: { type: CvBlockType }[] }): CvBlockType | null => section.blocks[0]?.type ?? null;

export function newBlock(kind: CvBlockType): CvEditBlock {
  switch (kind) {
    case "paragraph":
      return { type: "paragraph", id: newId("p"), text: "" };
    case "experience":
      return { type: "experience", id: newId("job"), organisation: "", role: "", location: "", dates: "", bullets: [{ key: newId("b"), text: "" }] };
    case "education":
      return { type: "education", id: newId("school"), title: "", dates: "", description: "" };
    case "skills":
      return { type: "skills", id: newId("skills"), groups: [{ key: newId("g"), label: "", items: "" }] };
  }
}

/** A new section with one empty block and the default heading in the version's language (Text: no heading). */
export function newSection(kind: CvBlockType, language: CvLanguage): CvEditSection {
  const headings = CV_DEFAULT_HEADINGS[language];
  const section: CvEditSection = { id: newId("s"), title: kind === "paragraph" ? null : headings[kind], blocks: [newBlock(kind)] };
  // All of the owner's CVs set their experience heading 1.1 lines high.
  if (kind === "experience") section.style = { titleLineHeight: 1.1 };
  return section;
}

/** The empty template: header fields empty, then text, experience, education and skills. */
export function emptyCvContent(language: CvLanguage): CvContent {
  return fromEditContent({
    schemaVersion: CV_SCHEMA_VERSION,
    header: { name: "", headline: [], photo: null, email: null, phone: "", location: "", website: null, linkedin: null, github: null },
    sections: (["paragraph", "experience", "education", "skills"] as const).map((kind) => newSection(kind, language)),
  });
}

/** Ids only need to be unique inside one document, so a copy keeps them. */
export const copyCvContent = (content: CvContent): CvContent => structuredClone(content);

/**
 * What an input stores: NFC, without the control and invisible characters validation refuses, tabs as spaces and,
 * outside paragraphs, line breaks as spaces. Typing or pasting from Google Docs therefore never makes a field invalid.
 */
export function normalizeTyped(text: string, options: { multiline?: boolean } = {}): string {
  let out = text.normalize("NFC").replace(/\r\n?/g, "\n").replace(/\t/g, " ");
  out = out.replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2060-\u2064\uFEFF]/g, (char) => (char === "\u2028" || char === "\u2029" ? "\n" : ""));
  if (!options.multiline) out = out.replace(/\n+/g, " ");
  return out;
}

/** The icon another readable version already uses for this profile, so a new CV gets the owner's icon without an upload. */
export function profileIconKey(contents: readonly unknown[], field: "linkedin" | "github"): string | null {
  for (const raw of contents) {
    const read = readCvContent(raw);
    const key = read.ok ? read.content.header[field]?.iconKey : null;
    if (key) return key;
  }
  return null;
}

/** JSON with sorted keys: stored jsonb comes back with its keys in another order than the editor writes them. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.keys(item).sort().map((key) => [key, (item as Record<string, unknown>)[key]]))
      : item);
}

/** Same printed CV, whatever the key order. Used for the "Unsaved changes" flag. */
export const contentEquals = (a: CvContent, b: CvContent): boolean => canonicalJson(a) === canonicalJson(b);

export type CvHeaderTextField = "name" | "phone" | "location";
export type CvLinkField = "website" | "linkedin" | "github";

export type CvAction =
  | { type: "setHeaderText"; field: CvHeaderTextField; value: string }
  | { type: "setHeadline"; index: 0 | 1; value: string }
  | { type: "setEmail"; value: string }
  | { type: "setLink"; field: CvLinkField; part: "text" | "href"; value: string }
  | { type: "setProfile"; field: "linkedin" | "github"; on: boolean; iconKey: string | null }
  | { type: "setProfileIcon"; field: "linkedin" | "github"; key: string | null }
  | { type: "setPhoto"; key: string | null }
  | { type: "setSectionTitle"; sectionId: string; value: string }
  | { type: "moveSection"; sectionId: string; delta: -1 | 1 }
  | { type: "removeSection"; sectionId: string }
  | { type: "addSection"; section: CvEditSection }
  | { type: "addBlock"; sectionId: string; block: CvEditBlock }
  | { type: "updateBlock"; blockId: string; patch: Partial<Omit<CvEducationEntry, "type" | "id">> | Partial<Omit<CvEditExperience, "type" | "id" | "bullets">> | { text: string } }
  | { type: "moveBlock"; blockId: string; delta: -1 | 1 }
  | { type: "removeBlock"; blockId: string }
  | { type: "addBullet"; blockId: string; after: number; bullet: CvEditBullet }
  | { type: "updateBullet"; blockId: string; key: string; text: string }
  | { type: "moveBullet"; blockId: string; key: string; delta: -1 | 1 }
  | { type: "removeBullet"; blockId: string; key: string }
  | { type: "addGroup"; blockId: string; group: CvEditGroup }
  | { type: "updateGroup"; blockId: string; key: string; patch: Partial<CvSkillGroup> }
  | { type: "moveGroup"; blockId: string; key: string; delta: -1 | 1 }
  | { type: "removeGroup"; blockId: string; key: string }
  | { type: "replaceAll"; content: CvEditContent };

function move<T>(items: readonly T[], index: number, delta: number): T[] {
  const target = index + delta;
  if (index < 0 || target < 0 || target >= items.length) return [...items];
  const next = [...items];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

function mapBlock(state: CvEditContent, blockId: string, change: (block: CvEditBlock) => CvEditBlock): CvEditContent {
  return {
    ...state,
    sections: state.sections.map((section) =>
      section.blocks.some((block) => block.id === blockId)
        ? { ...section, blocks: section.blocks.map((block) => (block.id === blockId ? change(block) : block)) }
        : section),
  };
}

const mapSection = (state: CvEditContent, sectionId: string, change: (section: CvEditSection) => CvEditSection): CvEditContent => ({
  ...state,
  sections: state.sections.map((section) => (section.id === sectionId ? change(section) : section)),
});

const linkOrNull = <T extends { text: string; href: string }>(link: T): T | null => (link.text || link.href ? link : null);

export function cvReducer(state: CvEditContent, action: CvAction): CvEditContent {
  const header = state.header;
  switch (action.type) {
    case "setHeaderText":
      return { ...state, header: { ...header, [action.field]: action.value } };
    case "setHeadline": {
      const headline = [...header.headline];
      while (headline.length < action.index) headline.push("");
      headline[action.index] = action.value;
      // Trailing empty lines are not kept, so an untouched second line stays absent.
      while (headline.length > 0 && headline[headline.length - 1] === "") headline.pop();
      return { ...state, header: { ...header, headline } };
    }
    case "setEmail":
      return { ...state, header: { ...header, email: action.value ? { text: action.value, href: `mailto:${action.value}` } : null } };
    case "setLink": {
      if (action.field === "website") {
        const current = header.website ?? { text: "", href: "" };
        return { ...state, header: { ...header, website: linkOrNull({ ...current, [action.part]: action.value }) } };
      }
      const current = header[action.field];
      if (!current) return state;
      return { ...state, header: { ...header, [action.field]: { ...current, [action.part]: action.value } } };
    }
    case "setProfile":
      return { ...state, header: { ...header, [action.field]: action.on ? { text: "", href: "", iconKey: action.iconKey } : null } };
    case "setProfileIcon": {
      // A profile that is off has no icon to change.
      const current = header[action.field];
      if (!current) return state;
      return { ...state, header: { ...header, [action.field]: { ...current, iconKey: action.key } } };
    }
    case "setPhoto":
      return { ...state, header: { ...header, photo: action.key ? { storageKey: action.key } : null } };
    case "setSectionTitle":
      return mapSection(state, action.sectionId, (section) => ({ ...section, title: action.value === "" ? null : action.value }));
    case "moveSection":
      return { ...state, sections: move(state.sections, state.sections.findIndex((section) => section.id === action.sectionId), action.delta) };
    case "removeSection":
      return { ...state, sections: state.sections.filter((section) => section.id !== action.sectionId) };
    case "addSection":
      return { ...state, sections: [...state.sections, action.section] };
    case "addBlock":
      return mapSection(state, action.sectionId, (section) => ({ ...section, blocks: [...section.blocks, action.block] }));
    case "updateBlock":
      return mapBlock(state, action.blockId, (block) => ({ ...block, ...action.patch }) as CvEditBlock);
    case "moveBlock":
      return {
        ...state,
        sections: state.sections.map((section) => {
          const index = section.blocks.findIndex((block) => block.id === action.blockId);
          return index < 0 ? section : { ...section, blocks: move(section.blocks, index, action.delta) };
        }),
      };
    case "removeBlock":
      return { ...state, sections: state.sections.map((section) => ({ ...section, blocks: section.blocks.filter((block) => block.id !== action.blockId) })) };
    case "addBullet":
      return mapBlock(state, action.blockId, (block) => {
        if (block.type !== "experience") return block;
        const bullets = [...block.bullets];
        bullets.splice(Math.min(Math.max(action.after + 1, 0), bullets.length), 0, action.bullet);
        return { ...block, bullets };
      });
    case "updateBullet":
      return mapBlock(state, action.blockId, (block) =>
        block.type === "experience" ? { ...block, bullets: block.bullets.map((bullet) => (bullet.key === action.key ? { ...bullet, text: action.text } : bullet)) } : block);
    case "moveBullet":
      return mapBlock(state, action.blockId, (block) =>
        block.type === "experience" ? { ...block, bullets: move(block.bullets, block.bullets.findIndex((bullet) => bullet.key === action.key), action.delta) } : block);
    case "removeBullet":
      return mapBlock(state, action.blockId, (block) =>
        block.type === "experience" ? { ...block, bullets: block.bullets.filter((bullet) => bullet.key !== action.key) } : block);
    case "addGroup":
      return mapBlock(state, action.blockId, (block) => (block.type === "skills" ? { ...block, groups: [...block.groups, action.group] } : block));
    case "updateGroup":
      return mapBlock(state, action.blockId, (block) =>
        block.type === "skills" ? { ...block, groups: block.groups.map((group) => (group.key === action.key ? { ...group, ...action.patch } : group)) } : block);
    case "moveGroup":
      return mapBlock(state, action.blockId, (block) =>
        block.type === "skills" ? { ...block, groups: move(block.groups, block.groups.findIndex((group) => group.key === action.key), action.delta) } : block);
    case "removeGroup":
      return mapBlock(state, action.blockId, (block) =>
        block.type === "skills" ? { ...block, groups: block.groups.filter((group) => group.key !== action.key) } : block);
    case "replaceAll":
      return action.content;
  }
}

/** The DOM id of the input for a content path such as `sections.2.blocks.0.bullets.3`. */
export const cvFieldId = (path: string) => `cv-field-${path.replace(/\./g, "-")}`;
