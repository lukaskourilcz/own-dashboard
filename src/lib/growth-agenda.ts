import { GROWTH_PLAN_END, GROWTH_PLAN_IDS, GROWTH_PLAN_START, GROWTH_PLANS, growthMissedTasks, growthProgress, growthTasksForDate, isGrowthPlanDay, type GrowthPlanId, type GrowthProgress, type GrowthTask, type Lang } from "@/lib/growth-plans";

/**
 * The growth plans' agenda for one Prague day, as Muse reads it to remind the owner (owner request, 10 December 2026:
 * "propojení s Muse, která mě bude každý den upozorňovat"). Pure: the caller passes the ticks and the date.
 */
export type GrowthAgendaTask = { id: string; date: string; plan: GrowthPlanId; account: string; time: string | null; title: string; detail: string | null; done: boolean };
export type GrowthAgenda = {
  date: string;
  timezone: "Europe/Prague";
  plan: { start: string; end: string; status: "upcoming" | "active" | "finished"; day: number | null; days: number };
  /** The tasks of `date`; before the plans start, the tasks of their first day. */
  tasks: GrowthAgendaTask[];
  tasksDate: string | null;
  /** Unticked tasks from days before `date`, oldest first, at most `MISSED_LIMIT`. */
  missed: GrowthAgendaTask[];
  missedCount: number;
  progress: Record<GrowthPlanId, GrowthProgress>;
  /** A ready message in the requested language, so a reminder can be sent as it is. */
  message: string;
  dashboardUrl: string;
};

export const GROWTH_AGENDA_MISSED_LIMIT = 20;
const DAYS = 21;

const dayNumber = (date: string) => Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${GROWTH_PLAN_START}T00:00:00Z`)) / 86_400_000) + 1;
const formatDate = (date: string, lang: Lang, weekday: boolean) => new Intl.DateTimeFormat(lang === "cs" ? "cs-CZ" : "en-GB", { ...(weekday ? { weekday: "long" as const } : {}), day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
const longDate = (date: string, lang: Lang) => formatDate(date, lang, true);
const shortDate = (date: string, lang: Lang) => formatDate(date, lang, false);

function agendaTask(task: GrowthTask, done: ReadonlySet<string>, lang: Lang): GrowthAgendaTask {
  return { id: task.id, date: task.date, plan: task.plan, account: GROWTH_PLANS[task.plan].account, time: task.time, title: task.title[lang], detail: task.detail?.[lang] ?? null, done: done.has(task.id) };
}

const COPY = {
  cs: {
    plan: { threads: "Threads", devshark: "devShark" } as Record<GrowthPlanId, string>,
    upcoming: (date: string) => `Plány růstu začínají ${date}. Úkoly na první den:`,
    today: (day: number, date: string) => `Plány růstu, den ${day} z ${DAYS} (${date}). Dnes:`,
    finished: "Plány růstu skončily 31. prosince.",
    allDone: "Všechno na dnešek je odškrtnuté.",
    open: (open: number, total: number) => `Hotovo ${total - open} z ${total}.`,
    missed: (count: number) => `Z dřívějška zbývá odškrtnout ${count} ${count === 1 ? "úkol" : count < 5 ? "úkoly" : "úkolů"}, nejstarší: `,
    tick: (url: string) => `Odškrtnout: ${url}`,
  },
  en: {
    plan: { threads: "Threads", devshark: "devShark" } as Record<GrowthPlanId, string>,
    upcoming: (date: string) => `The growth plans start on ${date}. Tasks for the first day:`,
    today: (day: number, date: string) => `Growth plans, day ${day} of ${DAYS} (${date}). Today:`,
    finished: "The growth plans ended on 31 December.",
    allDone: "Everything for today is ticked.",
    open: (open: number, total: number) => `${total - open} of ${total} done.`,
    missed: (count: number) => `${count} ${count === 1 ? "task" : "tasks"} from earlier days still unticked, oldest: `,
    tick: (url: string) => `Tick them off: ${url}`,
  },
};

export function growthAgenda({ done, date, lang = "cs", dashboardUrl }: { done: ReadonlySet<string>; date: string; lang?: Lang; dashboardUrl: string }): GrowthAgenda {
  const status = date < GROWTH_PLAN_START ? "upcoming" : date > GROWTH_PLAN_END ? "finished" : "active";
  const tasksDate = status === "upcoming" ? GROWTH_PLAN_START : isGrowthPlanDay(date) ? date : null;
  const tasks = tasksDate ? growthTasksForDate(tasksDate).map((task) => agendaTask(task, done, lang)) : [];
  const missedAll = status === "upcoming" ? [] : growthMissedTasks(done, date > GROWTH_PLAN_END ? "9999-12-31" : date);
  const missed = missedAll.slice(0, GROWTH_AGENDA_MISSED_LIMIT).map((task) => agendaTask(task, done, lang));
  const progress = Object.fromEntries(GROWTH_PLAN_IDS.map((plan) => [plan, growthProgress(plan, done, date)])) as Record<GrowthPlanId, GrowthProgress>;
  const copy = COPY[lang];
  const line = (task: GrowthAgendaTask) => `${task.done ? "✓" : "•"} ${task.time ? `${task.time} ` : ""}${copy.plan[task.plan]}: ${task.title}`;
  const lines: string[] = [];
  if (status === "finished") lines.push(copy.finished);
  else {
    lines.push(status === "upcoming" ? copy.upcoming(shortDate(GROWTH_PLAN_START, lang)) : copy.today(dayNumber(date), longDate(date, lang)));
    lines.push(...tasks.map(line));
    const open = tasks.filter((task) => !task.done).length;
    if (status === "active" && tasks.length) lines.push(open ? copy.open(open, tasks.length) : copy.allDone);
  }
  if (missedAll.length) lines.push(`${copy.missed(missedAll.length)}${shortDate(missedAll[0]!.date, lang)}, ${missedAll[0]!.title[lang]}`);
  if (tasks.some((task) => !task.done) || missedAll.length) lines.push(copy.tick(dashboardUrl));
  return {
    date,
    timezone: "Europe/Prague",
    plan: { start: GROWTH_PLAN_START, end: GROWTH_PLAN_END, status, day: status === "active" ? dayNumber(date) : null, days: DAYS },
    tasks,
    tasksDate,
    missed,
    missedCount: missedAll.length,
    progress,
    message: lines.join("\n"),
    dashboardUrl,
  };
}
