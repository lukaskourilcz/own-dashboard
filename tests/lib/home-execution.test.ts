import { describe, expect, it } from "vitest";
import { homeApplications, homeBacklog } from "@/lib/home-execution";
import { PREVIEW_BACKLOG } from "@/components/panels/backlog-panel";
import type { JobApplication, SavedJobPosition } from "@/lib/types";

const position = (id: string, patch: Partial<SavedJobPosition> = {}): SavedJobPosition => ({ id, user_id: "owner", listing_id: null, title: id, company: "Company", url: `https://jobs.example/${id}`, source: null, location: null, description: null, cover_letter: "", notes: null, saved_at: "2026-11-10", updated_at: "2026-11-10", ...patch });
const application = (patch: Partial<JobApplication>): JobApplication => ({ id: "application", user_id: "owner", listing_id: null, title: "Role", company: null, url: null, source: null, location: null, cover_letter: "", status: "applied", applied_on: "2026-11-10", notes: null, created_at: "2026-11-10", updated_at: "2026-11-10", ...patch });

describe("Home execution queues", () => {
  it("shows the first five unfinished tasks in the stable Backlog order", () => {
    const rows = Array.from({ length: 8 }, (_, i) => ({ ...PREVIEW_BACKLOG[0], id: String(i), created_at: `2026-11-${String(i + 1).padStart(2, "0")}`, status: i === 7 ? "done" as const : i === 6 ? "dropped" as const : "open" as const }));
    expect(homeBacklog(rows).map(x => x.id)).toEqual(["5", "4", "3", "2", "1"]);
    expect(rows).toHaveLength(8);
  });
  it("excludes applied roles by canonical URL and listing ID, including closed applications", () => {
    const rows = [position("a", { url: "https://www.jobs.example/a/?utm_source=ig" }), position("b", { listing_id: "listing" }), position("c")];
    expect(homeApplications(rows, [application({ url: "https://jobs.example/a", status: "rejected" }), application({ listing_id: "listing" })]).map(x => x.id)).toEqual(["c"]);
  });
  it("follows Dev jobs order: best chance first, unscored last, newest first among equals, aliases once, five at most", () => {
    const rows = [
      position("unscored-new", { saved_at: "2026-11-12" }),
      position("notes-74", { notes: "74% match. Strong React overlap." }),
      position("column-88", { match_score: 88 }),
      position("copy", { url: "https://jobs.example/column-88?ref=saved", match_score: 60 }),
      position("dismissed", { match_score: 99, dismissed_at: "2026-11-11T08:00:00Z" }),
      ...Array.from({ length: 4 }, (_, i) => position(`old-${i}`)),
    ];
    expect(homeApplications(rows, []).map((x) => x.id)).toEqual(["column-88", "notes-74", "unscored-new", "old-0", "old-1"]);
  });
  it("never shows a dismissed offer, even the best one", () => {
    expect(homeApplications([position("best", { match_score: 95, dismissed_at: "2026-11-11T08:00:00Z" }), position("next", { match_score: 40 })], []).map((x) => x.id)).toEqual(["next"]);
  });
  it("does not expose unsafe or empty application destinations", () => {
    expect(homeApplications([position("a", { url: "javascript:alert(1)" }), position("b", { url: "" })], [])).toEqual([]);
  });
});
