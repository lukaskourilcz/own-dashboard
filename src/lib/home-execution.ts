import type { BacklogItem } from "@/lib/backlog";
import type { JobApplication, SavedJobPosition } from "@/lib/types";
import { unansweredOffers } from "@/lib/jobs/offers";

/** The same newest-first ordering as Backlog, with finished work removed first. */
export function homeBacklog(items: readonly BacklogItem[]): BacklogItem[] {
  return items.filter((item) => item.status !== "done" && item.status !== "dropped")
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id)).slice(0, 5);
}

/**
 * Home's five offers: the first five of Dev jobs, in the same order (best chance first). Never an applied or
 * dismissed offer, including aliases and pruned listing IDs.
 */
export function homeApplications(positions: readonly SavedJobPosition[], applications: readonly JobApplication[]): SavedJobPosition[] {
  return unansweredOffers(positions, applications).slice(0, 5);
}
