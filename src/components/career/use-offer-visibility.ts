"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/components/ui/toast";
import { useLang } from "@/lib/i18n";
import { devJobs } from "@/lib/i18n/sections/dev-jobs";
import type { OfferTrack } from "@/lib/jobs/tracks";
import { qk } from "@/lib/queries/keys";
import { createClient } from "@/lib/supabase/client";
import type { SavedJobPosition, Updater } from "@/lib/types";

/**
 * Dismiss or restore a saved offer. Dismissing only sets `dismissed_at`; the row stays, so an agent that saves the
 * same link again does not bring it back, and Restore under More undoes it. Nothing is deleted.
 */
export function useOfferVisibility(setSavedPositions: Updater<SavedJobPosition[]>) {
  const { lang } = useLang();
  const t = devJobs[lang];
  const toast = useToast();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ offer, dismiss }: { offer: SavedJobPosition; dismiss: boolean }) => {
      const dismissedAt = dismiss ? new Date().toISOString() : null;
      const { error } = await createClient()
        .from("saved_job_positions")
        .update({ dismissed_at: dismissedAt })
        .eq("id", offer.id);
      if (error) throw error;
      return { id: offer.id, dismissedAt };
    },
    onSuccess: ({ id, dismissedAt }, { dismiss }) => {
      setSavedPositions((rows) => rows.map((row) => (row.id === id ? { ...row, dismissed_at: dismissedAt } : row)));
      void qc.invalidateQueries({ queryKey: qk.savedJobPositions });
      toast.ok(dismiss ? t.dismissed : t.restored);
    },
    onError: (_error, { dismiss }) => toast.err(dismiss ? t.dismissFailed : t.restoreFailed),
  });
}

/**
 * Move a saved offer to another track. Only `track` changes; the offer then shows under its new track in Dev jobs.
 * The caller says where it went.
 */
export function useOfferTrack(setSavedPositions: Updater<SavedJobPosition[]>) {
  const { lang } = useLang();
  const t = devJobs[lang];
  const toast = useToast();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ offer, track }: { offer: SavedJobPosition; track: OfferTrack }) => {
      const { error } = await createClient().from("saved_job_positions").update({ track }).eq("id", offer.id);
      if (error) throw error;
      return { id: offer.id, track };
    },
    onSuccess: ({ id, track }) => {
      setSavedPositions((rows) => rows.map((row) => (row.id === id ? { ...row, track } : row)));
      void qc.invalidateQueries({ queryKey: qk.savedJobPositions });
    },
    onError: () => toast.err(t.trackFailed),
  });
}
