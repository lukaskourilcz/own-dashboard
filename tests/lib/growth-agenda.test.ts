import { describe, expect, it } from "vitest";
import { GROWTH_AGENDA_MISSED_LIMIT, growthAgenda } from "@/lib/growth-agenda";
import { GROWTH_TASKS, growthTasksForDate } from "@/lib/growth-plans";

const url = "https://own.example/growth";
const none = new Set<string>();

describe("growth agenda for Muse's reminders", () => {
  it("before the plans start, lists the first day's tasks and nothing missed", () => {
    const agenda = growthAgenda({ done: none, date: "2026-12-10", dashboardUrl: url });
    expect(agenda.plan).toMatchObject({ status: "upcoming", day: null, start: "2026-12-11", end: "2026-12-31", days: 21 });
    expect(agenda.tasksDate).toBe("2026-12-11");
    expect(agenda.tasks.map((task) => task.id)).toEqual(growthTasksForDate("2026-12-11").map((task) => task.id));
    expect(agenda.missedCount).toBe(0);
    expect(agenda.message.split("\n")[0]).toBe("Plány růstu začínají 11. prosince. Úkoly na první den:");
    expect(agenda.message).toContain(`Odškrtnout: ${url}`);
  });

  it("on a plan day, marks ticked tasks, counts the day and says how much is done", () => {
    const today = growthTasksForDate("2026-12-15");
    const done = new Set([today[0]!.id]);
    const agenda = growthAgenda({ done, date: "2026-12-15", dashboardUrl: url });
    expect(agenda.plan).toMatchObject({ status: "active", day: 5 });
    expect(agenda.tasks.filter((task) => task.done).map((task) => task.id)).toEqual([today[0]!.id]);
    expect(agenda.tasks.every((task) => task.date === "2026-12-15" && task.title.length > 0)).toBe(true);
    expect(agenda.message.split("\n")[0]).toBe("Plány růstu, den 5 z 21 (úterý 15. prosince). Dnes:");
    expect(agenda.message).toContain(`Hotovo 1 z ${today.length}.`);
    expect(agenda.message).toMatch(/^✓ /m);
  });

  it("lists unticked tasks from earlier days, oldest first, capped, with the full count", () => {
    const agenda = growthAgenda({ done: none, date: "2026-12-20", dashboardUrl: url });
    const earlier = GROWTH_TASKS.filter((task) => task.date < "2026-12-20");
    expect(agenda.missedCount).toBe(earlier.length);
    expect(agenda.missed).toHaveLength(Math.min(GROWTH_AGENDA_MISSED_LIMIT, earlier.length));
    expect(agenda.missed[0]!.date).toBe("2026-12-11");
    expect(agenda.message).toContain(`Z dřívějška zbývá odškrtnout ${earlier.length} úkolů, nejstarší: 11. prosince`);
  });

  it("says everything is ticked and drops the link when nothing is open", () => {
    const done = new Set(GROWTH_TASKS.filter((task) => task.date <= "2026-12-12").map((task) => task.id));
    const agenda = growthAgenda({ done, date: "2026-12-12", dashboardUrl: url });
    expect(agenda.message).toContain("Všechno na dnešek je odškrtnuté.");
    expect(agenda.message).not.toContain(url);
  });

  it("after the plans end, reports them finished and keeps what was never ticked", () => {
    const agenda = growthAgenda({ done: none, date: "2027-01-02", dashboardUrl: url, lang: "en" });
    expect(agenda.plan.status).toBe("finished");
    expect(agenda.tasks).toEqual([]);
    expect(agenda.tasksDate).toBeNull();
    expect(agenda.missedCount).toBe(GROWTH_TASKS.length);
    expect(agenda.message.split("\n")[0]).toBe("The growth plans ended on 31 December.");
  });

  it("writes the tasks in English when asked", () => {
    const agenda = growthAgenda({ done: none, date: "2026-12-11", dashboardUrl: url, lang: "en" });
    expect(agenda.message.split("\n")[0]).toBe("Growth plans, day 1 of 21 (Friday 11 December). Today:");
    expect(agenda.tasks[0]!.title).toBe(growthTasksForDate("2026-12-11")[0]!.title.en);
  });
});
