"use client";

import { useId, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SimpleSelect } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { useLang } from "@/lib/i18n";
import { coverLetters as letterStrings } from "@/lib/i18n/sections/cover-letters";
import { devJobs } from "@/lib/i18n/sections/dev-jobs";
import {
  fetchLettersForOffer,
  fillPlaceholders,
  guessLetterLanguage,
  isUniversalLetter,
  markLetterSent,
  offerLetterChoices,
  unfilledPlaceholders,
  type CoverLetter,
} from "@/lib/cover-letters";
import { previewCoverLetters } from "@/lib/demo/career-letters-demo";
import { applicationNoteFromOffer, formatOfferDate, pragueToday } from "@/lib/jobs/offers";
import { isGoogleLetterUrl } from "@/lib/jobs/pipeline";
import { offerTrack } from "@/lib/jobs/tracks";
import { qk } from "@/lib/queries/keys";
import { createClient } from "@/lib/supabase/client";
import type { JobApplication, SavedJobPosition, Updater } from "@/lib/types";

/** "drive", "stored", "none", or `letter:<id>` for a letter from Cover letters. */
type LetterChoice = string;

/**
 * Mark a saved offer as applied. One call to `record_job_application` writes the application and its first history
 * event and deletes the saved row in the same transaction; the offer's id is the request id, so a second click or a
 * retry after a lost answer cannot record it twice. The universal letter of the offer's track and the letters from
 * Cover letters are offered first; once the application is saved, a chosen letter from Cover letters is marked as
 * sent on the same day, unless it was sent before. A universal letter is never marked as sent.
 */
export function MarkAppliedDialog({
  offer,
  onClose,
  onSaved,
  setApplications,
  setSavedPositions,
  isPreview = false,
}: {
  offer: SavedJobPosition;
  onClose: () => void;
  /** Runs right before the dialog closes after a successful save, so the list can move focus to the next offer. */
  onSaved: () => void;
  setApplications: Updater<JobApplication[]>;
  setSavedPositions: Updater<SavedJobPosition[]>;
  isPreview?: boolean;
}) {
  const { lang } = useLang();
  const t = devJobs[lang];
  const toast = useToast();
  const qc = useQueryClient();
  const ids = useId();
  const [today] = useState(() => pragueToday());
  const hasStoredLetter = !!offer.cover_letter?.trim();
  const [date, setDate] = useState(today);
  const track = offerTrack(offer);
  // The letters for this offer, read when the dialog opens: the universal letters of its track, then the ones linked
  // to it or to the same company (at most 20).
  const library = useQuery({
    queryKey: [...qk.coverLettersForOffer, offer.id, track],
    queryFn: () => (isPreview
      ? offerLetterChoices(qc.getQueryData<CoverLetter[]>(qk.coverLetters) ?? previewCoverLetters, offer)
      : fetchLettersForOffer(offer)),
    staleTime: 0,
    retry: false,
  });
  // The universal letter in the offer's language (guessed from its description) comes first.
  const offerLanguage = guessLetterLanguage(offer.description ?? "") ?? lang;
  const universal = (library.data ?? []).filter(isUniversalLetter)
    .sort((a, b) => Number(b.language === offerLanguage) - Number(a.language === offerLanguage));
  const libraryLetters = [...universal, ...(library.data ?? []).filter((item) => !isUniversalLetter(item))];
  // Until the owner picks one, the default is the newest letter written for this offer, else the offer's Drive
  // letter, else the letter saved with the offer, else the universal letter, else Drive. A letter for the same
  // company may be for another role, so it is listed but never preselected.
  const [picked, setPicked] = useState<LetterChoice | null>(null);
  const linkedLetter = libraryLetters.find((item) => item.saved_position_id === offer.id && !isUniversalLetter(item));
  const letter = picked ?? (linkedLetter ? `letter:${linkedLetter.id}`
    : offer.cover_letter_url?.trim() ? "drive"
      : hasStoredLetter ? "stored"
        : universal[0] ? `letter:${universal[0].id}` : "drive");
  const chosenLetter = letter.startsWith("letter:") ? libraryLetters.find((item) => `letter:${item.id}` === letter) : undefined;
  // An offer saved without a company cannot fill {company} or {firma}: the dialog asks for it, and the application
  // gets it too. Save waits until no placeholder is left.
  const offerCompany = offer.company?.trim() ?? "";
  const asksCompany = !offerCompany && !!chosenLetter && /\{(?:company|firma)\}/i.test(chosenLetter.body);
  const [typedCompany, setTypedCompany] = useState("");
  const company = asksCompany ? typedCompany.trim() : offerCompany;
  const letterText = chosenLetter ? fillPlaceholders(chosenLetter.body, { company, role: offer.title }) : "";
  const placeholdersLeft = chosenLetter ? unfilledPlaceholders(letterText) : [];
  const companyRef = useRef<HTMLInputElement>(null);
  const [link, setLink] = useState(offer.cover_letter_url ?? "");
  // The save deletes the saved row, so its score and notes start the application's note.
  const [note, setNote] = useState(() => applicationNoteFromOffer(offer));
  const [attempted, setAttempted] = useState(false);
  // A ref, not state: the dialog unmounts in the same render that would show a saved state.
  const saved = useRef(false);
  // The dialog has no Radix trigger to return focus to, so it remembers the button that opened it.
  const [opener] = useState(() => (typeof document !== "undefined" && document.activeElement instanceof HTMLElement ? document.activeElement : null));

  const dateInvalid = !/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today;
  const linkInvalid = letter === "drive" && (!link.trim() || !isGoogleLetterUrl(link.trim()));

  const save = useMutation({
    mutationFn: async () => {
      const payload: Record<string, string | null> = {
        title: offer.title,
        company: asksCompany ? company : offer.company,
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
      // A saved letter can still hold {company} or {pozice}; the application gets them filled from the offer.
      if (chosenLetter) payload.cover_letter = letterText;
      const { data, error } = await createClient().rpc("record_job_application", {
        p_request_id: offer.id,
        p_saved_id: offer.id,
        p_payload: payload,
      });
      if (error || !data || Array.isArray(data)) throw error ?? new Error("no-data");
      // The application stands either way; a failed second write only leaves the letter unmarked. A universal letter
      // stays unsent: it goes out filled in, but it is the template for the next offer.
      let letterMarked = true;
      if (chosenLetter && !isUniversalLetter(chosenLetter)) {
        try {
          if (isPreview) {
            qc.setQueryData<CoverLetter[]>(qk.coverLetters, (rows = previewCoverLetters) =>
              rows.map((item) => (item.id === chosenLetter.id ? { ...item, sent_on: item.sent_on ?? date, saved_position_id: item.saved_position_id === offer.id ? null : item.saved_position_id } : item)));
          } else {
            await markLetterSent(chosenLetter.id, date);
          }
        } catch {
          letterMarked = false;
        }
      }
      return { row: data as JobApplication, letterMarked };
    },
    onSuccess: ({ row, letterMarked }) => {
      saved.current = true;
      setApplications((rows) => [row, ...rows.filter((item) => item.id !== row.id)]);
      setSavedPositions((rows) => rows.filter((item) => item.id !== offer.id));
      void qc.invalidateQueries({ queryKey: qk.savedJobPositions });
      void qc.invalidateQueries({ queryKey: qk.jobApplications });
      void qc.invalidateQueries({ queryKey: qk.jobApplicationEvents });
      // The saved row is gone, so its letters lost their link (the database sets it to null).
      void qc.invalidateQueries({ queryKey: qk.coverLetters });
      if (letterMarked) toast.ok(t.applySaved);
      else toast.err(t.applyPartial);
      onSaved();
      onClose();
    },
  });

  const options = [
    ...libraryLetters.map((item) => ({
      value: `letter:${item.id}`,
      label: item.universal_track
        ? t.universalLetter(letterStrings[lang].universalShort(t.tracks[item.universal_track]), letterStrings[lang].languageBadge[item.language])
        : t.libraryLetter(item.title, letterStrings[lang].languageBadge[item.language], formatOfferDate(item.updated_at, lang)),
    })),
    { value: "drive", label: t.letterDrive },
    ...(hasStoredLetter ? [{ value: "stored", label: t.letterStored }] : []),
    { value: "none", label: t.letterNone },
  ];

  return (
    <Dialog open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <DialogContent
        className="max-w-lg"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          // The row is gone after a save; the list moves focus to the next offer instead of the lost button.
          if (!saved.current && opener?.isConnected) opener.focus();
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
            if (placeholdersLeft.length > 0) companyRef.current?.focus();
            if (dateInvalid || linkInvalid || placeholdersLeft.length > 0 || save.isPending) return;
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
              // Remount when the letters arrive: the closed select does not show a label for an option added later.
              key={`letters-${libraryLetters.length}`}
              id={`${ids}-letter`}
              value={letter}
              onValueChange={setPicked}
              options={options}
              aria-describedby={placeholdersLeft.length > 0 ? `${ids}-placeholders` : undefined}
              className="text-base md:text-[13px]"
            />
            {placeholdersLeft.length > 0 && (
              <p id={`${ids}-placeholders`} className="text-xs text-destructive">{t.placeholdersLeft(placeholdersLeft.join(", "))}</p>
            )}
          </div>
          {asksCompany && (
            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-company`}>{t.applyCompany}</Label>
              <Input
                ref={companyRef}
                id={`${ids}-company`}
                autoComplete="organization"
                maxLength={200}
                value={typedCompany}
                onChange={(event) => setTypedCompany(event.target.value)}
                aria-invalid={attempted && placeholdersLeft.length > 0}
                aria-describedby={placeholdersLeft.length > 0 ? `${ids}-placeholders` : undefined}
                className="text-base md:text-[13px]"
              />
            </div>
          )}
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
                onChange={(event) => {
                  setLink(event.target.value);
                  // Typing a link is a choice: a letter list that arrives later must not switch it away.
                  if (picked === null) setPicked("drive");
                }}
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
