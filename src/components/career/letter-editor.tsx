"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { writeDraft, type LetterForm } from "@/components/career/letter-draft";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SimpleSelect } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useLang } from "@/lib/i18n";
import { coverLetters as strings } from "@/lib/i18n/sections/cover-letters";
import { devJobs } from "@/lib/i18n/sections/dev-jobs";
import {
  COVER_LETTER_FIELD_MAX,
  letterTitle,
  parseTags,
  validateLetterForm,
  type CoverLetter,
  type CoverLetterInput,
  type LetterLanguage,
} from "@/lib/cover-letters";
import { pragueToday } from "@/lib/jobs/offers";
import { isOfferTrack, type OfferTrack } from "@/lib/jobs/tracks";
import type { SavedJobPosition } from "@/lib/types";

const NO_OFFER = "none";

export function emptyLetterForm(language: LetterLanguage): LetterForm {
  return { title: "", company: "", role: "", language, offerId: NO_OFFER, sentOn: "", tags: "", body: "", universalTrack: null };
}

/** A new universal letter: the track and language are set, the title is filled in and the text is empty. */
export function universalLetterForm(track: OfferTrack, language: LetterLanguage, title: string): LetterForm {
  return { ...emptyLetterForm(language), title, universalTrack: track };
}

export function letterToForm(letter: CoverLetter): LetterForm {
  return {
    title: letter.title, company: letter.company, role: letter.role, language: letter.language,
    offerId: letter.saved_position_id ?? NO_OFFER, sentOn: letter.sent_on ?? "", tags: letter.tags.join(", "), body: letter.body,
    universalTrack: isOfferTrack(letter.universal_track) ? letter.universal_track : null,
  };
}

/**
 * Add a letter by pasting it, or edit one: title, company, role, language, the offer it is for, the day it was sent,
 * tags and the text. A universal letter keeps its track and language and has no company, role, offer or sent date.
 * Every change is kept as this tab's draft until it is saved or discarded.
 */
export function LetterEditor({
  letter,
  initialForm,
  offers,
  onSave,
  onSaved,
  onCancel,
  restored = false,
  onTouched,
}: {
  /** The letter being edited; absent when adding. */
  letter?: CoverLetter;
  /** A restored draft, else the letter's fields or an empty form. */
  initialForm: LetterForm;
  /** Offers the letter can be for: the unanswered ones, plus the one it already points to. */
  offers: readonly SavedJobPosition[];
  onSave: (input: CoverLetterInput, id?: string) => Promise<CoverLetter>;
  onSaved: (letter: CoverLetter) => void;
  /** `dirty` tells the panel to ask before throwing the text away. */
  onCancel: (dirty: boolean) => void;
  /** The form came from an unsaved draft, so leaving asks first even before a change. */
  restored?: boolean;
  /** The first change: from now on this form is the tab's draft. */
  onTouched?: () => void;
}) {
  const { lang } = useLang();
  const t = strings[lang];
  const ids = useId();
  const [form, setForm] = useState<LetterForm>(initialForm);
  const [titleTouched, setTitleTouched] = useState(!!initialForm.title.trim());
  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [today] = useState(() => pragueToday());
  const dirty = useRef(restored);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { headingRef.current?.focus(); }, []);

  const track = form.universalTrack;
  const trackName = track ? devJobs[lang].tracks[track] : "";
  const errors = validateLetterForm(form, today);
  const show = (key: keyof typeof errors) => attempted && !!errors[key];

  function update(patch: Partial<LetterForm>) {
    if (!dirty.current) onTouched?.();
    dirty.current = true;
    setForm((current) => {
      const next = { ...current, ...patch };
      // Until the owner writes his own title, it follows the company and role.
      if (!titleTouched && !("title" in patch) && ("company" in patch || "role" in patch)) next.title = letterTitle(next.company, next.role);
      writeDraft({ kind: "edit", letterId: letter?.id ?? null, form: next });
      return next;
    });
  }

  async function submit() {
    setAttempted(true);
    setFailed(false);
    if (Object.keys(errors).length > 0 || saving) return;
    setSaving(true);
    try {
      const saved = await onSave({
        title: form.title.trim(),
        // A universal letter names no company or role, is for no offer and is never sent.
        company: track ? "" : form.company.trim(),
        role: track ? "" : form.role.trim(),
        language: form.language,
        body: form.body.trim(),
        saved_position_id: track || form.offerId === NO_OFFER ? null : form.offerId,
        sent_on: track ? null : form.sentOn || null,
        tags: parseTags(form.tags),
        universal_track: track,
      }, letter?.id);
      onSaved(saved);
    } catch {
      setFailed(true);
      setSaving(false);
    }
  }

  const offerOptions = [
    { value: NO_OFFER, label: t.offerNone },
    ...offers.map((offer) => ({ value: offer.id, label: letterTitle(offer.company ?? "", offer.title) })),
  ];
  const error = (key: keyof typeof errors, text: string) =>
    show(key) ? <p id={`${ids}-${key}-error`} className="text-xs text-destructive">{text}</p> : null;
  const described = (key: keyof typeof errors, hint?: string) => (show(key) ? `${ids}-${key}-error` : hint);
  const inputClass = "text-base md:text-[13px]";

  return (
    <section className="min-w-0 space-y-4">
      <div className="flex flex-col items-start gap-2">
        <Button variant="ghost" size="sm" className="-ml-2" onClick={() => onCancel(dirty.current)}>
          <ArrowLeft aria-hidden />
          {t.back}
        </Button>
        <h2 ref={headingRef} tabIndex={-1} className="text-base font-semibold outline-none">
          {track
            ? (letter ? t.universalEditTitle : t.universalAddTitle)(trackName, t.languageInline[form.language])
            : letter ? t.editTitle : t.addTitle}
        </h2>
        {track && <p className="text-sm text-foreground-muted">{t.universalNote(trackName, t.languageInline[form.language])}</p>}
      </div>
      <Card className="px-4 py-4 sm:px-[18px]">
        <form
          noValidate
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor={`${ids}-title`}>{t.fieldTitle}</Label>
              <Input
                id={`${ids}-title`}
                value={form.title}
                onChange={(event) => { setTitleTouched(true); update({ title: event.target.value }); }}
                aria-invalid={show("title")}
                aria-describedby={described("title")}
                className={inputClass}
              />
              {error("title", errors.title === "long" ? t.titleLong : t.titleMissing)}
            </div>
            {/* A universal letter has no company, role, offer or sent date, and its language is fixed. */}
            {!track && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor={`${ids}-company`}>{t.fieldCompany}</Label>
                  <Input id={`${ids}-company`} maxLength={COVER_LETTER_FIELD_MAX} value={form.company} onChange={(event) => update({ company: event.target.value })} className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`${ids}-role`}>{t.fieldRole}</Label>
                  <Input id={`${ids}-role`} maxLength={COVER_LETTER_FIELD_MAX} value={form.role} onChange={(event) => update({ role: event.target.value })} className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`${ids}-language`}>{t.fieldLanguage}</Label>
                  <SimpleSelect
                    id={`${ids}-language`}
                    value={form.language}
                    onValueChange={(value) => update({ language: value as LetterLanguage })}
                    options={(["en", "cs"] as const).map((value) => ({ value, label: t.languageNames[value] }))}
                    className={inputClass}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`${ids}-offer`}>{t.fieldOffer}</Label>
                  <SimpleSelect id={`${ids}-offer`} value={form.offerId} onValueChange={(value) => update({ offerId: value })} options={offerOptions} className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`${ids}-sent`}>{t.fieldSentOn}</Label>
                  <Input
                    id={`${ids}-sent`}
                    type="date"
                    max={today}
                    value={form.sentOn}
                    onChange={(event) => update({ sentOn: event.target.value })}
                    aria-invalid={show("sentOn")}
                    aria-describedby={described("sentOn")}
                    className={inputClass}
                  />
                  {error("sentOn", t.dateFuture)}
                </div>
              </>
            )}
            <div className={track ? "space-y-1.5 sm:col-span-2" : "space-y-1.5"}>
              <Label htmlFor={`${ids}-tags`}>{t.fieldTags}</Label>
              <Input
                id={`${ids}-tags`}
                value={form.tags}
                onChange={(event) => update({ tags: event.target.value })}
                aria-invalid={show("tags")}
                aria-describedby={described("tags")}
                className={inputClass}
              />
              {error("tags", t.tagsTooMany)}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${ids}-body`}>{t.fieldBody}</Label>
            <Textarea
              id={`${ids}-body`}
              rows={14}
              value={form.body}
              onChange={(event) => update({ body: event.target.value })}
              aria-invalid={show("body")}
              aria-describedby={described("body", `${ids}-body-hint`)}
              className="resize-y text-base leading-relaxed md:text-sm"
            />
            {show("body") ? error("body", errors.body === "long" ? t.bodyLong : t.bodyMissing) : <p id={`${ids}-body-hint`} className="text-xs text-foreground-muted">{track ? t.universalBodyHint : t.bodyHint}</p>}
          </div>
          {failed && <p role="alert" className="text-sm text-destructive">{t.saveFailed}</p>}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="ghost" onClick={() => onCancel(dirty.current)} disabled={saving}>{t.cancel}</Button>
            <Button type="submit" disabled={saving}>{saving ? t.saving : t.save}</Button>
          </div>
        </form>
      </Card>
    </section>
  );
}
