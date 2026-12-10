import { describe, expect, it } from "vitest";
import { careerDocumentRows, careerDocumentSummary, letterKind } from "@/lib/jobs/documents";
import type { JobApplication, SavedJobPosition } from "@/lib/types";

function app(over: Partial<JobApplication>): JobApplication {
  return {
    id: "a1", user_id: "u1", listing_id: null, title: "Frontend Engineer", company: "Acme",
    url: "https://example.com/job", source: null, location: null, cover_letter: "", status: "applied",
    applied_on: "2026-12-01", notes: null, created_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-01T10:00:00Z",
    ...over,
  };
}

function saved(over: Partial<SavedJobPosition>): SavedJobPosition {
  return {
    id: "s1", user_id: "u1", listing_id: null, title: "React Developer", company: "Beta",
    url: "https://example.com/saved", source: null, location: null, description: null, cover_letter: "",
    notes: null, saved_at: "2026-12-05T08:00:00Z", updated_at: "2026-12-05T08:00:00Z",
    ...over,
  };
}

const DOC = "https://docs.google.com/document/d/abc123/edit";

describe("letterKind", () => {
  it("prefers a Google document over stored text", () => {
    expect(letterKind({ cover_letter: "Dear team", cover_letter_url: DOC })).toBe("drive");
  });
  it("falls back to the stored text", () => {
    expect(letterKind({ cover_letter: "Dear team", cover_letter_url: null })).toBe("text");
  });
  it("ignores a link that is not a Google document", () => {
    expect(letterKind({ cover_letter: "", cover_letter_url: "https://example.com/letter" })).toBe("missing");
    expect(letterKind({ cover_letter: "Dear team", cover_letter_url: "https://example.com/letter" })).toBe("text");
  });
  it("treats blank values as missing", () => {
    expect(letterKind({ cover_letter: "  ", cover_letter_url: " " })).toBe("missing");
  });
});

describe("careerDocumentRows", () => {
  it("lists sent applications newest first, then prepared letters", () => {
    const rows = careerDocumentRows(
      [app({ id: "old", applied_on: "2026-11-20" }), app({ id: "new", applied_on: "2026-12-09", cover_letter_url: DOC })],
      [saved({ id: "draft", cover_letter: "Hello" })],
    );
    expect(rows.map((row) => [row.id, row.stage, row.letter])).toEqual([
      ["new", "sent", "drive"],
      ["old", "sent", "missing"],
      ["draft", "prepared", "text"],
    ]);
    expect(rows[0].letterUrl).toBe(DOC);
    expect(rows[1].letterUrl).toBeNull();
  });
  it("keeps a sent application without a letter but drops a saved position without one", () => {
    const rows = careerDocumentRows([app({})], [saved({})]);
    expect(rows).toHaveLength(1);
    expect(rows[0].stage).toBe("sent");
  });
  it("shows an empty company as an empty string", () => {
    expect(careerDocumentRows([app({ company: null })])[0].company).toBe("");
  });
});

describe("careerDocumentSummary", () => {
  it("counts each kind of letter", () => {
    const rows = careerDocumentRows([
      app({ id: "1", cover_letter_url: DOC }),
      app({ id: "2", cover_letter: "Text" }),
      app({ id: "3" }),
      app({ id: "4" }),
    ]);
    expect(careerDocumentSummary(rows)).toEqual({ total: 4, drive: 1, text: 1, missing: 2 });
  });
});
