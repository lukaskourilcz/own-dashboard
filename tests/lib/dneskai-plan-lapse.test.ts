import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { DNESKAI_TOPIC_MAX_LAPSES, dneskaiSlotLapse } = await import("@/lib/marketing/dneskai-plan");

const now = new Date("2026-12-02T18:00:00.000Z"); // 19:00 in Prague
const slot = (date: string, local_time: string, kind: "news" | "education" = "education") => ({ date, local_time, kind });
const topic = (status: string, evidence: Record<string, unknown> | null = null) => ({ status, evidence });

describe("a plan slot without a post is given up (2 December 2026)", () => {
  it("keeps a slot that is still ahead and whose topic is on its way", () => {
    expect(dneskaiSlotLapse(slot("2026-12-03", "08:00"), topic("approved"), null, now)).toEqual({ release: false });
    expect(dneskaiSlotLapse(slot("2026-12-02", "21:00"), topic("briefed", { bridgeCode: "media-pending" }), null, now)).toEqual({ release: false });
  });
  it("plans an education topic again when its slot passed, and expires news with its day", () => {
    expect(dneskaiSlotLapse(slot("2026-12-02", "12:30"), topic("enriching"), null, now)).toEqual({ release: true, code: "plan-slot-lapsed", topic: "replan" });
    expect(dneskaiSlotLapse(slot("2026-11-20", "08:00", "news"), topic("approved"), null, now)).toEqual({ release: true, code: "plan-slot-lapsed", topic: "expire" });
  });
  it("gives a slot up ahead of time when the brief can never be built or the job failed", () => {
    expect(dneskaiSlotLapse(slot("2026-12-04", "12:30"), topic("enriching", { bridgeCode: "brief-target-date-passed" }), null, now)).toEqual({ release: true, code: "brief-target-date-passed", topic: "replan" });
    expect(dneskaiSlotLapse(slot("2026-12-04", "12:30"), topic("briefed"), "copy-validation-failed", now)).toEqual({ release: true, code: "copy-validation-failed", topic: "replan" });
  });
  it("sets a topic aside when another day cannot help, or after its last try", () => {
    expect(dneskaiSlotLapse(slot("2026-12-04", "12:30"), topic("briefed"), "media-photo-missing", now)).toMatchObject({ topic: "reject" });
    expect(dneskaiSlotLapse(slot("2026-12-04", "12:30"), topic("approved", { bridgeCode: "topic-source-unreadable" }), null, now)).toMatchObject({ topic: "reject" });
    expect(dneskaiSlotLapse(slot("2026-12-01", "12:30"), topic("approved", { lapses: DNESKAI_TOPIC_MAX_LAPSES - 1 }), null, now)).toMatchObject({ topic: "reject" });
  });
  it("never touches a topic that already has its post or left the queue", () => {
    for (const status of ["generated", "rejected", "expired", "proposed"]) expect(dneskaiSlotLapse(slot("2026-11-20", "08:00"), topic(status), null, now)).toEqual({ release: false });
  });
});
