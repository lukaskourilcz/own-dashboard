"use client";

import { useState } from "react";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader, SectionLabel } from "@/components/ui/page-header";
import { EntityBadge } from "@/components/ui/status-badge";
import { GrowthTaskList } from "@/components/growth/growth-task-list";
import { growthToday } from "@/components/growth/growth-today";
import { useGrowthChecks } from "@/components/growth/use-growth-checks";
import { GROWTH_PLAN_END, GROWTH_PLAN_IDS, GROWTH_PLAN_START, GROWTH_PLANS, growthMissedTasks, growthPlanWeeks, growthProgress, growthTasksForDate, type GrowthPlanId } from "@/lib/growth-plans";
import { parseDateOnly } from "@/lib/date-keys";
import { useDateLocale, useLang } from "@/lib/i18n";
import { growth as strings } from "@/lib/i18n/sections/growth";
import { cn } from "@/lib/utils";

/**
 * The two 21-day growth plans (owner request, 10 December 2026): what each should show, its targets, the decision
 * table for 31 December and every day's tasks to tick off. Home shows the same tasks for today.
 */
export function GrowthPlansPanel({ isPreview = false }: { isPreview?: boolean }) {
  const { lang } = useLang();
  const t = strings[lang];
  const locale = useDateLocale();
  const [planId, setPlanId] = useState<GrowthPlanId>("threads");
  const checks = useGrowthChecks(isPreview);
  const today = growthToday(isPreview);
  const plan = GROWTH_PLANS[planId];
  const progress = growthProgress(planId, checks.done, today);
  const missed = growthMissedTasks(checks.done, today).filter((task) => task.plan === planId);
  const dayLabel = (date: string) => format(parseDateOnly(date), "EEEEEE d. M.", { locale });

  return (
    <section data-testid="growth-plans-panel" className="space-y-4">
      <PageHeader title={t.title} description={t.description} />
      <div role="group" aria-label={t.planPicker} className="flex flex-wrap gap-2">
        {GROWTH_PLAN_IDS.map((id) => {
          const own = growthProgress(id, checks.done, today);
          return (
            <Button key={id} variant={id === planId ? "default" : "outline"} size="sm" aria-pressed={id === planId} onClick={() => setPlanId(id)}>
              {GROWTH_PLANS[id].name[lang]}<span className="tabular-nums">{own.done}/{own.total}</span>
            </Button>
          );
        })}
      </div>

      {checks.pending ? <p role="status" className="text-sm">{t.loading}</p>
        : checks.error ? <div role="alert" className="space-y-2 text-sm"><p>{t.unavailable}</p><Button variant="outline" size="sm" onClick={() => void checks.refetch()}>{t.retry}</Button></div>
        : <>
          {checks.failed && <p role="alert" className="text-sm text-destructive">{t.saveFailed}</p>}
          <Card>
            <CardHeader><CardTitle>{plan.name[lang]}</CardTitle></CardHeader>
            <CardContent className="space-y-4 text-sm">
              <p>{plan.summary[lang]}</p>
              <p className="tabular-nums text-foreground-muted">
                {today < GROWTH_PLAN_START ? t.beforeStart : t.dueOf(progress.dueDone, progress.due)}{today > GROWTH_PLAN_END ? ` ${t.afterEnd}` : ""}
              </p>
              <div className="grid gap-4 lg:grid-cols-2">
                <div>
                  <SectionLabel>{t.questions}</SectionLabel>
                  <ol className="mt-2 list-decimal space-y-1 pl-5">{plan.questions.map((question) => <li key={question.en}>{question[lang]}</li>)}</ol>
                </div>
                <div>
                  <SectionLabel>{t.targets}</SectionLabel>
                  <dl className="mt-2 space-y-1">{plan.targets.map((target) => <div key={target.label.en} className="flex flex-wrap justify-between gap-x-4"><dt className="text-foreground-muted">{target.label[lang]}</dt><dd className="font-medium">{target.value[lang]}</dd></div>)}</dl>
                </div>
              </div>
              <div>
                <SectionLabel>{t.decisions}</SectionLabel>
                <div className="mt-2 overflow-x-auto focus-ring" role="region" aria-label={t.decisions} tabIndex={0}>
                  <table className="w-full min-w-[32rem] text-left text-sm">
                    <thead><tr className="border-b border-border text-xs text-foreground-muted"><th scope="col" className="py-1.5 pr-4 font-medium">{t.result}</th><th scope="col" className="py-1.5 font-medium">{t.next}</th></tr></thead>
                    <tbody>{plan.decisions.map((row) => <tr key={row.result.en} className="border-b border-border last:border-0"><td className="py-1.5 pr-4 align-top">{row.result[lang]}</td><td className="py-1.5 align-top">{row.next[lang]}</td></tr>)}</tbody>
                  </table>
                </div>
              </div>
              <p className="text-xs text-foreground-muted">{t.source}: <code>{plan.doc}</code></p>
            </CardContent>
          </Card>

          {missed.length > 0 && (
            <Card data-testid="growth-missed" className="overflow-hidden p-0">
              <CardHeader className="border-b border-border"><CardTitle>{t.missedTitle}<span className="text-xs font-normal tabular-nums text-foreground-muted">{missed.length}</span></CardTitle></CardHeader>
              <GrowthTaskList tasks={missed} done={checks.done} onToggle={checks.toggle} label={t.missedTitle} showPlan={false} showDate={dayLabel} />
            </Card>
          )}

          {growthPlanWeeks().map((week, index) => (
            <div key={week[0]} className="space-y-3">
              <SectionLabel>{t.week(index + 1)}</SectionLabel>
              {week.map((date) => {
                const tasks = growthTasksForDate(date, planId);
                if (tasks.length === 0) return null;
                const finished = tasks.filter((task) => checks.done.has(task.id)).length;
                const isToday = date === today;
                return (
                  <Card key={date} data-testid="growth-day" className={cn("overflow-hidden p-0", isToday && "border-primary")}>
                    <details open={date >= today}>
                      <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm font-semibold focus-ring">
                        <span>{dayLabel(date)}{isToday && <EntityBadge className="ml-2">{t.today}</EntityBadge>}</span>
                        <span className="text-xs font-normal tabular-nums text-foreground-muted">{t.doneOf(finished, tasks.length)}</span>
                      </summary>
                      <div className="border-t border-border">
                        <GrowthTaskList tasks={tasks} done={checks.done} onToggle={checks.toggle} label={`${t.taskList}, ${dayLabel(date)}`} showPlan={false} />
                      </div>
                    </details>
                  </Card>
                );
              })}
            </div>
          ))}
        </>}
    </section>
  );
}
