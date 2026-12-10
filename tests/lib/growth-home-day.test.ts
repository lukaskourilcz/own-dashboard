import { describe, expect, it } from "vitest";
import { growthHomeDay } from "@/components/growth/growth-today";

describe("which growth plan day Home shows", () => {
  it("shows the first day's tasks before the plans start, marked as upcoming", () => {
    expect(growthHomeDay(false, "2026-12-10")).toEqual({ date: "2026-12-11", upcoming: true });
    expect(growthHomeDay(false, "2026-12-01")).toEqual({ date: "2026-12-11", upcoming: true });
  });

  it("shows today on a plan day and nothing after the plans end", () => {
    expect(growthHomeDay(false, "2026-12-11")).toEqual({ date: "2026-12-11", upcoming: false });
    expect(growthHomeDay(false, "2026-12-31")).toEqual({ date: "2026-12-31", upcoming: false });
    expect(growthHomeDay(false, "2027-01-01")).toBeNull();
  });
});
