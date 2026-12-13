"use client";

import { useId, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SimpleSelect } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { useLang } from "@/lib/i18n";
import { devJobs } from "@/lib/i18n/sections/dev-jobs";
import { pragueToday } from "@/lib/jobs/offers";
import { isGoogleLetterUrl } from "@/lib/jobs/pipeline";
import { qk } from "@/lib/queries/keys";
import { createClient } from "@/lib/supabase/client";
import type { JobApplication, SavedJobPosition, Updater } from "@/lib/types";

type LetterChoice = "drive" | "stored" | "none";

/**
 * Mark a saved offer as applied. One call to `record_job_application` writes the application and its first history
 * event and deletes the saved row in the same transaction; the offer's id is the request id, so a second click or a
 * retry after a lost answer cannot record it twice.
 */
export function MarkAppliedDialog({
  offer,
  onClose,
  onSaved,
  setApplications,
  setSavedPositions,
}: {
  offer: SavedJobPosition;
  onClose: () => void;
  /** Runs right before the dialog closes after a successful save, so the list can move focus to the next offer. */
  onSaved: () => void;
  setApplications: Updater<JobApplication[]>;
  setSavedPositions: Updater<SavedJobPosition[]>;
}) {
  const { lang } = useLang();
  const t = devJobs[lang];
  const toast = useToast();
  const qc = useQueryClient();
  const ids = useId();
  const [today] = useState(() => pragueToday());
  const hasStoredLetter = !!offer.cover_letter?.trim();
  const [date, setDate] = useState(today);
  const [letter, setLetter] = useState<LetterChoice>("drive");
  const [link, setLink] = useState(offer.cover_letter_url ?? "");
  const [note, setNote] = useState("");
  const [attempted, setAttempted] = useState(false);
  // A ref, not state: the dialog unmounts in the same render that would show a saved state.
  const saved = useRef(false);

  const dateInvalid = !/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today;
  const linkInvalid = letter === "drive" && (!link.trim() || !isGoogleLetterUrl(link.trim()));

  const save = useMutation({
    mutationFn: async () => {
      const payload: Record<string, string | null> = {
        title: offer.title,
        company: offer.company,
        url: offer.url,
        listing_id: offer.listing_id,
        source: offer.source,
        location: offer.location,
        applied_on: date,
        notes: note.trim(),
      };
      // The RPC keeps the letter saved with the offer when the payload has no `cover_letter` key.
      if (letter === "drive") payload.cover_letter_url = link.trim();
      if (letter === "none") payload.cover_letter = "";
      const { data, error } = await createClient().rpc("record_job_application", {
        p_request_id: offer.id,
        p_saved_id: offer.id,
        p_payload: payload,
      });
      if (error || !data || Array.isArray(data)) throw error ?? new Error("no-data");
      return data as JobApplication;
    },
    onSuccess: (row) => {
      saved.current = true;
      setApplications((rows) => [row, ...rows.filter((item) => item.id !== row.id)]);
      setSavedPositions((rows) => rows.filter((item) => item.id !== offer.id));
      void qc.invalidateQueries({ queryKey: qk.savedJobPositions });
      void qc.invalidateQueries({ queryKey: qk.jobApplications });
      void qc.invalidateQueries({ queryKey: qk.jobApplicationEvents });
      toast.ok(t.applySaved);
      onSaved();
      onClose();
    },
  });

  const options = [
    { value: "drive", label: t.letterDrive },
    ...(hasStoredLetter ? [{ value: "stored", label: t.letterStored }] : []),
    { value: "none", label: t.letterNone },
  ];

  return (
    <Dialog open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <DialogContent
        className="max-w-lg"
        onCloseAutoFocus={(event) => {
          // The row is gone after a save; the list moves focus to the next offer instead of the lost button.
          if (saved.current) event.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle>{t.applyTitle}</DialogTitle>
          <DialogDescription className="break-words">{t.applyDescription(offer.title, offer.company)}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            setAttempted(true);
            if (dateInvalid || linkInvalid || save.isPending) return;
            save.mutate();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor={`${ids}-date`}>{t.applyDate}</Label>
            <Input
              id={`${ids}-date`}
              type="date"
              required
              max={today}
              value={date}
              onChange={(event) => setDate(event.target.value)}
              aria-invalid={attempted && dateInvalid}
              aria-describedby={attempted && dateInvalid ? `${ids}-date-error` : undefined}
              className="text-base md:text-[13px]"
            />
            {attempted && dateInvalid && <p id={`${ids}-date-error`} className="text-xs text-destructive">{t.dateInvalid}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${ids}-letter`}>{t.applyLetter}</Label>
            <SimpleSelect
              id={`${ids}-letter`}
              value={letter}
              onValueChange={(value) => setLetter(value as LetterChoice)}
              options={options}
              className="text-base md:text-[13px]"
            />
          </div>
          {letter === "drive" && (
            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-link`}>{t.driveLink}</Label>
              <Input
                id={`${ids}-link`}
                type="url"
                inputMode="url"
                autoComplete="off"
                placeholder="https://docs.google.com/document/d/…"
                value={link}
                onChange={(event) => setLink(event.target.value)}
                aria-invalid={attempted && linkInvalid}
                aria-describedby={attempted && linkInvalid ? `${ids}-link-error` : undefined}
                className="text-base md:text-[13px]"
              />
              {attempted && linkInvalid && <p id={`${ids}-link-error`} className="text-xs text-destructive">{t.driveLinkInvalid}</p>}
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor={`${ids}-note`}>{t.applyNote}</Label>
            <Textarea
              id={`${ids}-note`}
              rows={3}
              maxLength={2000}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className="text-base md:text-sm"
            />
          </div>
          {save.isError && <p role="alert" className="text-sm text-destructive">{t.applyFailed}</p>}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="ghost" onClick={onClose} disabled={save.isPending}>{t.cancel}</Button>
            <Button type="submit" disabled={save.isPending}>{save.isPending ? t.saving : t.save}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
