import { beforeEach, describe, expect, it, vi } from "vitest";

// The only network edge is the Supabase client on `cover_letters`. Synthetic letters only.
type Read = { columns: string; filters: [string, unknown][] };
const reads: Read[] = [];
let rows: Record<string, unknown>[] = [];

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    from: () => ({
      select: (columns: string) => {
        const read: Read = { columns, filters: [] };
        reads.push(read);
        const chain: Record<string, unknown> = {};
        chain.eq = (column: string, value: unknown) => { read.filters.push([column, value]); return chain; };
        chain.in = (column: string, value: unknown) => { read.filters.push([`in:${column}`, value]); return chain; };
        chain.order = () => chain;
        chain.limit = () => chain;
        chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve({
          data: rows.filter((row) => read.filters.every(([column, value]) => (column.startsWith("in:")
            ? (value as unknown[]).includes(row[column.slice(3)])
            : row[column] === value))),
          error: null,
        }).then(resolve);
        return chain;
      },
    }),
  }),
}));

import { parseDraft } from "@/components/career/letter-draft";
import {
  fetchCoverLetters,
  fetchLettersForOffer,
  isUniversalLetter,
  lettersForOffer,
  libraryLetterSource,
  offerLetterChoices,
  paragraphGroups,
  universalLetters,
  type CoverLetter,
} from "@/lib/cover-letters";
import { previewCoverLetters } from "@/lib/demo/career-letters-demo";
import { OFFER_TRACKS } from "@/lib/jobs/tracks";

const letter = (fields: Partial<CoverLetter> & Pick<CoverLetter, "id">): CoverLetter => ({
  title: "Letter", company: "", role: "", language: "en", body: "Text", saved_position_id: null, sent_on: null, tags: [],
  created_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-01T10:00:00Z", ...fields,
});
const AI_EN = letter({ id: "u-ai-en", universal_track: "ai", body: "Hello {company} team,\n\nI build agents." });
const AI_CS = letter({ id: "u-ai-cs", universal_track: "ai", language: "cs", body: "Dobrý den,\n\nstavím agenty pro {firma}." });
const FRONTEND_EN = letter({ id: "u-fe-en", universal_track: "frontend" });
const LINKED = letter({ id: "linked", company: "Lumen Labs", saved_position_id: "offer-ai", updated_at: "2026-12-05T10:00:00Z" });
const SAME = letter({ id: "same", company: "Lumen Labs s.r.o.", updated_at: "2026-12-04T10:00:00Z" });
const AI_OFFER = { id: "offer-ai", company: "Lumen Labs", title: "AI Product Engineer", track: null };

beforeEach(() => {
  reads.length = 0;
  rows = [];
});

describe("universal letters", () => {
  it("tells a universal letter from a written one", () => {
    expect(isUniversalLetter(AI_EN)).toBe(true);
    expect(isUniversalLetter(LINKED)).toBe(false);
    expect(isUniversalLetter({ universal_track: null })).toBe(false);
    expect(isUniversalLetter({ universal_track: "backend" as never })).toBe(false);
  });

  it("lists one track's letters with the preferred language first", () => {
    const letters = [FRONTEND_EN, AI_EN, AI_CS, LINKED];
    expect(universalLetters(letters, "ai", "cs").map((item) => item.id)).toEqual(["u-ai-cs", "u-ai-en"]);
    expect(universalLetters(letters, "ai", "en").map((item) => item.id)).toEqual(["u-ai-en", "u-ai-cs"]);
    // Without a preference, Czech comes before English the way the names sort.
    expect(universalLetters(letters, "ai").map((item) => item.id)).toEqual(["u-ai-cs", "u-ai-en"]);
    expect(universalLetters(letters, "fullstack")).toEqual([]);
  });

  it("offers the track's universal letters before the offer's letters, and keeps them out of the company match", () => {
    const letters = [SAME, FRONTEND_EN, LINKED, AI_EN, AI_CS];
    // AI Product Engineer is an AI offer by its title.
    expect(offerLetterChoices(letters, AI_OFFER).map((item) => item.id)).toEqual(["u-ai-cs", "u-ai-en", "linked", "same"]);
    // A track set by hand wins over the title.
    expect(offerLetterChoices(letters, { ...AI_OFFER, track: "frontend" }).map((item) => item.id)).toEqual(["u-fe-en", "linked", "same"]);
    // A universal letter has no company, so even an offer without one never gets it as a company letter.
    expect(lettersForOffer([AI_EN, { ...AI_EN, id: "u-linked", saved_position_id: "offer-ai" }], AI_OFFER)).toEqual([]);
  });

  it("puts the chosen source first in the composer, ahead of a closer role", () => {
    const sources = [
      libraryLetterSource(letter({ id: "close", role: "AI Product Engineer", updated_at: "2026-12-10T10:00:00Z" })),
      libraryLetterSource(AI_EN),
    ];
    expect(paragraphGroups(sources, "en", "AI Product Engineer").map((group) => group.key)).toEqual(["letter:close", "letter:u-ai-en"]);
    expect(paragraphGroups(sources, "en", "AI Product Engineer", "letter:u-ai-en").map((group) => group.key)).toEqual(["letter:u-ai-en", "letter:close"]);
    // A first key in another language changes nothing.
    expect(paragraphGroups(sources, "en", "AI Product Engineer", "letter:u-ai-cs").map((group) => group.key)).toEqual(["letter:close", "letter:u-ai-en"]);
  });
});

describe("reading universal letters", () => {
  it("reads the universal track with every letter", async () => {
    rows = [AI_EN, LINKED];
    const letters = await fetchCoverLetters();
    expect(reads[0].columns.split(",")).toContain("universal_track");
    expect(letters.find((item) => item.id === "u-ai-en")?.universal_track).toBe("ai");
  });

  it("reads the offer's universal letters by its track, next to its own and its company's letters", async () => {
    rows = [AI_EN, AI_CS, FRONTEND_EN, LINKED, SAME];
    const letters = await fetchLettersForOffer(AI_OFFER);
    expect(reads.some((read) => read.filters.some(([column, value]) => column === "universal_track" && value === "ai"))).toBe(true);
    expect(letters.map((item) => item.id)).toEqual(["u-ai-cs", "u-ai-en", "linked", "same"]);
  });
});

describe("universal letter drafts", () => {
  const form = { title: "Universal letter: AI, EN", company: "", role: "", language: "en", offerId: "none", sentOn: "", tags: "", body: "Hi" };

  it("keeps the track of a universal draft and reads an older draft as a written letter", () => {
    expect(parseDraft(JSON.stringify({ kind: "edit", letterId: null, form: { ...form, universalTrack: "ai" } }))).toMatchObject({ form: { universalTrack: "ai" } });
    expect(parseDraft(JSON.stringify({ kind: "edit", letterId: null, form }))).toMatchObject({ form: { universalTrack: null } });
    expect(parseDraft(JSON.stringify({ kind: "edit", letterId: "l1", form: { ...form, universalTrack: null } }))).toMatchObject({ letterId: "l1", form: { universalTrack: null } });
  });

  it("drops a draft with an unknown track", () => {
    expect(parseDraft(JSON.stringify({ kind: "edit", letterId: null, form: { ...form, universalTrack: "backend" } }))).toBeNull();
    expect(parseDraft(JSON.stringify({ kind: "edit", letterId: null, form: { ...form, universalTrack: 3 } }))).toBeNull();
  });
});

describe("preview universal letters", () => {
  it("has one synthetic letter per track and language, unsent, with placeholders and no company", () => {
    const universal = previewCoverLetters.filter(isUniversalLetter);
    expect(universal).toHaveLength(6);
    for (const track of OFFER_TRACKS) {
      expect(universal.filter((item) => item.universal_track === track).map((item) => item.language).sort()).toEqual(["cs", "en"]);
    }
    for (const item of universal) {
      expect(item).toMatchObject({ company: "", role: "", sent_on: null, saved_position_id: null });
      expect(item.body).toMatch(item.language === "en" ? /\{company\}[\s\S]*\{role\}/ : /\{firma\}[\s\S]*\{pozice\}/);
      expect(item.body).toContain("Alex Preview");
    }
    expect(new Set(previewCoverLetters.map((item) => item.id)).size).toBe(previewCoverLetters.length);
  });
});
