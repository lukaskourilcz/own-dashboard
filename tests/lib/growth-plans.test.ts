import { describe, expect, it } from "vitest";
import { GROWTH_PLAN_END, GROWTH_PLAN_START, GROWTH_TASKS, growthMissedTasks, growthPlanWeeks, growthProgress, growthTasksForDate, isGrowthPlanDay } from "@/lib/growth-plans";

describe("growth plans", () => {
  it("gives every task a unique id inside the plan's 21 days", () => {
    expect(new Set(GROWTH_TASKS.map((task) => task.id)).size).toBe(GROWTH_TASKS.length);
    for (const task of GROWTH_TASKS) expect(isGrowthPlanDay(task.date)).toBe(true);
    expect(isGrowthPlanDay("2026-12-10")).toBe(false);
    expect(isGrowthPlanDay("2027-01-01")).toBe(false);
  });

  it("has a Threads post on each of the 21 days and devShark numbers on its 20 planned days", () => {
    expect(GROWTH_TASKS.filter((task) => task.plan === "threads" && task.id.endsWith(":post"))).toHaveLength(21);
    expect(GROWTH_TASKS.filter((task) => task.plan === "devshark" && task.id.endsWith(":numbers"))).toHaveLength(20);
  });

  it("splits the plan into three weeks from Friday 11 December", () => {
    const weeks = growthPlanWeeks();
    expect(weeks.map((week) => week.length)).toEqual([7, 7, 7]);
    expect(weeks[0]![0]).toBe(GROWTH_PLAN_START);
    expect(weeks[2]![6]).toBe(GROWTH_PLAN_END);
  });

  it("orders a day: one-off tasks, then by time, Threads before devShark", () => {
    const day = growthTasksForDate("2026-12-11");
    expect(day.slice(0, 3).every((task) => task.time === null)).toBe(true);
    const times = day.filter((task) => task.time).map((task) => task.time);
    expect(times).toEqual([...times].sort());
    expect(day.filter((task) => task.time === "21:30").map((task) => task.plan)).toEqual(["threads", "devshark"]);
  });

  it("asks for replies on weekdays only and for nothing but the prepared post on 25 and 26 December", () => {
    expect(growthTasksForDate("2026-12-12", "threads").some((task) => task.id.endsWith(":replies"))).toBe(false);
    expect(growthTasksForDate("2026-12-14", "threads").some((task) => task.id.endsWith(":replies"))).toBe(true);
    expect(growthTasksForDate("2026-12-25", "threads").map((task) => task.id.split(":")[2])).toEqual(["post", "numbers"]);
    expect(growthTasksForDate("2026-12-25", "devshark").map((task) => task.id.split(":")[2])).toEqual(["numbers"]);
  });

  it("counts progress against what is due and lists missed tasks oldest first", () => {
    const first = growthTasksForDate("2026-12-11", "threads");
    const done = new Set(first.map((task) => task.id));
    const progress = growthProgress("threads", done, "2026-12-11");
    expect(progress).toMatchObject({ done: first.length, dueDone: first.length, due: first.length });
    expect(growthMissedTasks(done, "2026-12-12").every((task) => task.plan === "devshark" && task.date === "2026-12-11")).toBe(true);
    expect(growthMissedTasks(new Set(), "2026-12-11")).toHaveLength(0);
  });
});
