import { describe, expect, it } from "vitest";
import {
  applicationNoteFromOffer,
  companyLogoSources,
  dismissedOffers,
  formatScorePercent,
  isPlaceholderFavicon,
  offerNote,
  offerScore,
  parseNotesScore,
  pragueToday,
  unansweredOffers,
} from "@/lib/jobs/offers";
import type { JobApplication, SavedJobPosition } from "@/lib/types";

const offer = (id: string, patch: Partial<SavedJobPosition> = {}): SavedJobPosition => ({
  id, user_id: "owner", listing_id: null, title: `Role ${id}`, company: `Company ${id}`, url: `https://jobs.example/${id}`,
  source: null, location: null, description: null, cover_letter: "", notes: null, saved_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-01T10:00:00Z", ...patch,
});
const application = (patch: Partial<JobApplication>): JobApplication => ({
  id: "application", user_id: "owner", listing_id: null, title: "Role", company: null, url: null, source: null, location: null,
  cover_letter: "", status: "applied", applied_on: "2026-12-01", notes: null, created_at: "2026-12-01", updated_at: "2026-12-01", ...patch,
});

describe("Dev jobs score", () => {
  it("reads only the exact NN% match. prefix from 0 to 100", () => {
    expect(parseNotesScore("86% match. Lead with the booking product.")).toBe(86);
    expect(parseNotesScore("0% match.")).toBe(0);
    expect(parseNotesScore("100% match. Perfect.")).toBe(100);
    for (const notes of ["101% match.", "86 % match.", "match 86%", "86% match", "Strong technical match, 80%.", "", null, undefined])
      expect(parseNotesScore(notes), String(notes)).toBeNull();
  });

  it("prefers the column and falls back to the notes", () => {
    expect(offerScore({ match_score: 70, notes: "86% match." })).toBe(70);
    expect(offerScore({ match_score: null, notes: "86% match." })).toBe(86);
    expect(offerScore({ notes: "86% match." })).toBe(86);
    expect(offerScore({ match_score: 0, notes: "86% match." })).toBe(0);
    expect(offerScore({ match_score: null, notes: "No score here." })).toBeNull();
    expect(offerScore({ match_score: 140, notes: null })).toBeNull();
  });

  it("strips the score sentence from the agent note", () => {
    expect(offerNote("86% match. Lead with payments.")).toBe("Lead with payments.");
    expect(offerNote("86% match.")).toBe("");
    expect(offerNote("Verify the contract form.")).toBe("Verify the contract form.");
    expect(offerNote(null)).toBe("");
  });

  it("formats the percent the way each language writes it", () => {
    expect(formatScorePercent(86, "en")).toBe("86%");
    expect(formatScorePercent(86, "cs")).toBe("86 %");
  });
});

describe("unanswered offers", () => {
  it("drops dismissed, applied (by alias URL, by company and title, by listing), unsafe and duplicate rows", () => {
    const rows = [
      offer("keep"),
      offer("dismissed", { dismissed_at: "2026-12-02T00:00:00Z" }),
      offer("by-url", { url: "https://www.jobs.example/by-url/?utm_source=x" }),
      offer("by-name", { company: "Example Studio s.r.o.", title: "Frontend Engineer" }),
      offer("by-listing", { listing_id: "listing-1" }),
      offer("unsafe", { url: "javascript:alert(1)" }),
      offer("empty", { url: "" }),
      offer("copy", { url: "https://jobs.example/keep?ref=feed", saved_at: "2026-11-01T00:00:00Z" }),
    ];
    const apps = [
      application({ url: "https://jobs.example/by-url", status: "rejected" }),
      application({ company: "Example Studio", title: "Frontend engineer" }),
      application({ listing_id: "listing-1" }),
    ];
    expect(unansweredOffers(rows, apps).map((row) => row.id)).toEqual(["keep"]);
  });

  it("counts an application to the same company written with its web domain", () => {
    const rows = [offer("domain", { company: "Northwind", title: "Frontend Engineer" }), offer("other-role", { company: "Northwind", title: "Data Engineer" })];
    expect(unansweredOffers(rows, [application({ company: "Northwind.cz", title: "Frontend Engineer" })]).map((row) => row.id)).toEqual(["other-role"]);
  });

  it("sorts by score, rows without a score last, then newest, then id", () => {
    const rows = [
      offer("none-new", { saved_at: "2026-12-10T00:00:00Z" }),
      offer("low", { match_score: 60 }),
      offer("notes-high", { notes: "90% match. From the notes." }),
      offer("column-high", { match_score: 90, saved_at: "2026-12-05T00:00:00Z" }),
      offer("none-old", { saved_at: "2026-11-10T00:00:00Z" }),
      offer("b-tie", { match_score: 75 }),
      offer("a-tie", { match_score: 75 }),
    ];
    expect(unansweredOffers(rows, []).map((row) => row.id)).toEqual(["column-high", "notes-high", "a-tie", "b-tie", "low", "none-new", "none-old"]);
  });

  it("keeps the best scored copy of the same posting", () => {
    const rows = [offer("plain", { url: "https://jobs.example/x" }), offer("scored", { url: "https://jobs.example/x/", match_score: 80 })];
    expect(unansweredOffers(rows, []).map((row) => row.id)).toEqual(["scored"]);
  });

  it("lists dismissed offers with the latest dismissal first and leaves out applied ones", () => {
    const rows = [
      offer("old", { dismissed_at: "2026-12-01T00:00:00Z" }),
      offer("new", { dismissed_at: "2026-12-09T00:00:00Z" }),
      offer("open"),
      offer("applied", { dismissed_at: "2026-12-10T00:00:00Z", url: "https://jobs.example/applied" }),
    ];
    expect(dismissedOffers(rows, [application({ url: "https://jobs.example/applied" })]).map((row) => row.id)).toEqual(["new", "old"]);
  });
});

describe("company logo sources", () => {
  it("uses the stored logo first, then the favicon of the company website, never the job ad", () => {
    expect(companyLogoSources({ logo_url: "https://cdn.example/logo.png", company_website: "https://www.example.com/about" })).toEqual([
      "https://cdn.example/logo.png",
      "https://www.google.com/s2/favicons?domain=example.com&sz=64",
    ]);
    expect(companyLogoSources({ company_website: "http://example.org" })).toEqual(["https://www.google.com/s2/favicons?domain=example.org&sz=64"]);
    expect(companyLogoSources({})).toEqual([]);
  });

  it("rejects logos that are not https or an inline image, and websites that are not http(s)", () => {
    expect(companyLogoSources({ logo_url: "javascript:alert(1)" })).toEqual([]);
    expect(companyLogoSources({ logo_url: "http://cdn.example/logo.png" })).toEqual([]);
    expect(companyLogoSources({ logo_url: "data:image/svg+xml,<svg/>" })).toEqual(["data:image/svg+xml,<svg/>"]);
    expect(companyLogoSources({ company_website: "ftp://example.com" })).toEqual([]);
    expect(companyLogoSources({ company_website: "example.com" })).toEqual([]);
  });

  it("treats a 16 px answer of the favicon service as no icon, and keeps stored logos of any size", () => {
    expect(isPlaceholderFavicon("https://www.google.com/s2/favicons?domain=example.com&sz=64", 16)).toBe(true);
    expect(isPlaceholderFavicon("https://www.google.com/s2/favicons?domain=example.com&sz=64", 64)).toBe(false);
    expect(isPlaceholderFavicon("https://cdn.example/logo.png", 16)).toBe(false);
  });
});

describe("the note Mark as applied starts from", () => {
  it("keeps notes that already start with the score sentence", () => {
    expect(applicationNoteFromOffer({ match_score: 90, notes: "74% match. Lead with the design system work." })).toBe("74% match. Lead with the design system work.");
    expect(applicationNoteFromOffer({ match_score: null, notes: "74% match." })).toBe("74% match.");
  });

  it("puts a score that lives only in match_score in front of the notes", () => {
    expect(applicationNoteFromOffer({ match_score: 60, notes: "Lead with the booking product." })).toBe("60% match. Lead with the booking product.");
    expect(applicationNoteFromOffer({ match_score: 88, notes: null })).toBe("88% match.");
    expect(applicationNoteFromOffer({ match_score: 0, notes: "  " })).toBe("0% match.");
  });

  it("leaves the notes alone without a valid score", () => {
    expect(applicationNoteFromOffer({ match_score: null, notes: "Strong match, 80%." })).toBe("Strong match, 80%.");
    expect(applicationNoteFromOffer({ match_score: 120, notes: null })).toBe("");
  });
});

describe("the latest day an application can be sent on", () => {
  it("is today in Prague, also between midnight and the UTC day change", () => {
    expect(pragueToday(new Date("2026-12-13T23:30:00Z"))).toBe("2026-12-14");
    expect(pragueToday(new Date("2026-12-13T10:00:00Z"))).toBe("2026-12-13");
    // Summer time: 01:30 in Prague is 23:30 UTC the day before.
    expect(pragueToday(new Date("2026-07-01T23:30:00Z"))).toBe("2026-07-02");
    expect(pragueToday(new Date("2026-07-01T21:30:00Z"))).toBe("2026-07-01");
  });
});
