import { createClient } from "@/lib/supabase/client";

/** Every plan has fewer than 200 tasks; the limit only bounds the read. */
export const GROWTH_CHECK_READ_LIMIT = 500;

/** The ids of the tasks the owner ticked off. Own-only RLS decides what is visible. */
export async function fetchGrowthChecks(): Promise<string[]> {
  const { data, error } = await createClient().from("growth_plan_checks").select("task_id").limit(GROWTH_CHECK_READ_LIMIT);
  if (error) throw error;
  return (data ?? []).map((row) => String(row.task_id));
}

/** A tick is a row; unticking deletes it. Ticking twice is harmless. */
export async function setGrowthCheck(taskId: string, done: boolean): Promise<void> {
  const table = createClient().from("growth_plan_checks");
  const { error } = done ? await table.upsert({ task_id: taskId }, { onConflict: "user_id,task_id", ignoreDuplicates: true }) : await table.delete().eq("task_id", taskId);
  if (error) throw error;
}
