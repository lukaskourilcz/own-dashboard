"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { EntityBadge } from "@/components/ui/status-badge";
import type { GrowthTask } from "@/lib/growth-plans";
import { useLang } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const PLAN_SHORT = { threads: "Threads", devshark: "devShark" } as const;

/** One day's tasks in working order. The whole row is the label of its checkbox. */
export function GrowthTaskList({ tasks, done, onToggle, label, showPlan = true, showDate }: {
  tasks: readonly GrowthTask[]; done: ReadonlySet<string>; onToggle: (id: string, next: boolean) => void; label: string;
  showPlan?: boolean; showDate?: (date: string) => string;
}) {
  const { lang } = useLang();
  return (
    <ul className="divide-y divide-border" aria-label={label}>
      {tasks.map((task) => {
        const checked = done.has(task.id);
        const inputId = `growth-${task.id}`;
        return (
          <li key={task.id} data-testid="growth-task" className="flex items-start gap-3 px-4 py-3">
            <Checkbox id={inputId} className="mt-0.5" checked={checked} onCheckedChange={(next) => onToggle(task.id, next === true)} />
            <label htmlFor={inputId} className="min-w-0 flex-1 cursor-pointer">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {showDate && <span className="text-xs tabular-nums text-foreground-muted">{showDate(task.date)}</span>}
                {task.time && <span className="text-xs tabular-nums text-foreground-muted">{task.time}</span>}
                <span className={cn("text-sm font-medium", checked && "text-foreground-muted line-through")}>{task.title[lang]}</span>
                {showPlan && <EntityBadge>{PLAN_SHORT[task.plan]}</EntityBadge>}
              </span>
              {task.detail && <span className="mt-0.5 block text-xs text-foreground-muted">{task.detail[lang]}</span>}
            </label>
          </li>
        );
      })}
    </ul>
  );
}
