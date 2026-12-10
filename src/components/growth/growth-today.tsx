"use client";

import { ArrowUpRight, Sprout } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { GrowthTaskList } from "@/components/growth/growth-task-list";
import { useGrowthChecks } from "@/components/growth/use-growth-checks";
import { GROWTH_PLAN_START, growthMissedTasks, growthTasksForDate, isGrowthPlanDay } from "@/lib/growth-plans";
import { todayKey } from "@/lib/date-keys";
import { useLang } from "@/lib/i18n";
import { growth as strings } from "@/lib/i18n/sections/growth";

/** /dev-preview has no real date inside the plan once it ends, so it always shows the plan's first day. */
export function growthToday(isPreview: boolean): string {
  const today = todayKey();
  return isPreview && !isGrowthPlanDay(today) ? GROWTH_PLAN_START : today;
}

/**
 * The day the Home card shows: today on a plan day, and before the plans start their first day, so the owner sees
 * what is coming (owner, 10 December 2026: the tasks were missing from Home the day before the start). Hidden after.
 */
export function growthHomeDay(isPreview: boolean, today = todayKey()): { date: string; upcoming: boolean } | null {
  if (isGrowthPlanDay(today)) return { date: today, upcoming: false };
  if (today < GROWTH_PLAN_START) return { date: GROWTH_PLAN_START, upcoming: true };
  return isPreview ? { date: growthToday(isPreview), upcoming: false } : null;
}

/** Home: what the two growth plans ask for today, in working order; before they start, their first day. */
export function GrowthToday({ isPreview = false, onOpen }: { isPreview?: boolean; onOpen: () => void }) {
  const { lang } = useLang();
  const t = strings[lang];
  const day = growthHomeDay(isPreview);
  const checks = useGrowthChecks(isPreview);
  if (!day) return null;
  const tasks = growthTasksForDate(day.date);
  const finished = tasks.filter((task) => checks.done.has(task.id)).length;
  const missed = day.upcoming || checks.pending || checks.error ? 0 : growthMissedTasks(checks.done, day.date).length;
  const title = day.upcoming ? t.upcomingTitle(day.date, todayKey()) : t.todayTitle;
  return (
    <Card data-testid="growth-today" className="min-w-0 overflow-hidden p-0">
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 border-b border-border">
        <CardTitle><Sprout className="size-4" />{title}<span className="text-xs font-normal tabular-nums text-foreground-muted">{t.doneOf(finished, tasks.length)}</span></CardTitle>
        <Button variant="ghost" size="sm" onClick={onOpen}>{t.allPlans}<ArrowUpRight className="size-3.5" /></Button>
      </CardHeader>
      {checks.pending ? <p role="status" className="p-4 text-sm">{t.loading}</p>
        : checks.error ? <div role="alert" className="space-y-2 p-4 text-sm"><p>{t.unavailable}</p><Button variant="outline" size="sm" onClick={() => void checks.refetch()}>{t.retry}</Button></div>
        : tasks.length === 0 ? <p className="p-4 text-sm text-foreground-muted">{t.todayEmpty}</p>
        : <GrowthTaskList tasks={tasks} done={checks.done} onToggle={checks.toggle} label={title} />}
      {checks.failed && <p role="alert" className="border-t border-border px-4 py-2 text-sm text-destructive">{t.saveFailed}</p>}
      {missed > 0 && <p className="border-t border-border px-4 py-2 text-xs text-foreground-muted"><button type="button" className="underline underline-offset-2 focus-ring" onClick={onOpen}>{t.missed(missed)}</button></p>}
    </Card>
  );
}
