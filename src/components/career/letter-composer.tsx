"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowUp, Plus, X } from "lucide-react";
import { writeDraft, type ComposerDraft } from "@/components/career/letter-draft";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SimpleSelect } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { useLang } from "@/lib/i18n";
import { coverLetters as strings } from "@/lib/i18n/sections/cover-letters";
import { devJobs } from "@/lib/i18n/sections/dev-jobs";
import {
  COVER_LETTER_BODY_MAX,
  countWords,
  fillPlaceholders,
  guessLetterLanguage,
  isUniversalLetter,
  joinParagraphs,
  knownCompanies,
  letterTitle,
  libraryLetterSource,
  matchesSearch,
  otherCompanyMentions,
  paragraphGroups,
  paragraphKey,
  storedLetters,
  templatize,
  unfilledPlaceholders,
  type CoverLetter,
  type CoverLetterInput,
  type LetterLanguage,
  type SourceGroup,
  type SourceParagraph,
} from "@/lib/cover-letters";
import { portfolioParagraphs } from "@/lib/jobs/letter-helper";
import { formatOfferDate, offerNote } from "@/lib/jobs/offers";
import { offerTrack, titleTrack } from "@/lib/jobs/tracks";
import type { JobApplication, SavedJobPosition } from "@/lib/types";
import { cn } from "@/lib/utils";

const OTHER = "other";

type Paragraph = { id: number; text: string };

// Paragraph ids only need to be unique on this page; they key the list and find the moved paragraph again.
let paragraphSeq = 0;
const make = (text: string): Paragraph => ({ id: ++paragraphSeq, text });

/** The composer's starting point for an offer (or none), before anything is written. */
export function composerStart(offer: SavedJobPosition | null, fallback: LetterLanguage): ComposerDraft {
  return {
    kind: "compose",
    offerId: offer?.id ?? null,
    company: "",
    role: "",
    language: (offer && guessLetterLanguage(offer.description ?? "")) || fallback,
    paragraphs: [],
  };
}

/**
 * Compose a new letter from the owner's own letters (owner request, 13 December 2026), without any model call: pick
 * the offer, take paragraphs from earlier letters in the same language, order and edit them, copy or save the result.
 * An old letter's company and role become placeholders filled from the target, and a check names any other company
 * the text still mentions. The universal letter of the target's track and the letter's language comes first.
 */
export function LetterComposer({
  offers,
  allOffers,
  letters,
  applications,
  initial,
  restored = false,
  onSave,
  onSaved,
  onCancel,
  onTouched,
}: {
  /** Offers not applied for yet, in Dev jobs order. */
  offers: readonly SavedJobPosition[];
  /** Every saved offer, for the letters stored with them and the company check. */
  allOffers: readonly SavedJobPosition[];
  letters: readonly CoverLetter[];
  applications: readonly JobApplication[];
  initial: ComposerDraft;
  restored?: boolean;
  onSave: (input: CoverLetterInput) => Promise<CoverLetter>;
  onSaved: (letter: CoverLetter) => void;
  onCancel: (dirty: boolean) => void;
  /** The first change: from now on this letter is the tab's draft. */
  onTouched?: () => void;
}) {
  const { lang } = useLang();
  const t = strings[lang];
  const toast = useToast();
  const ids = useId();

  const initialOffer = initial.offerId ? offers.find((offer) => offer.id === initial.offerId) ?? allOffers.find((offer) => offer.id === initial.offerId) ?? null : null;
  const [targetId, setTargetId] = useState<string>(initialOffer?.id ?? OTHER);
  const [company, setCompany] = useState(initial.company);
  const [role, setRole] = useState(initial.role);
  const [language, setLanguage] = useState<LetterLanguage>(initial.language);
  const [languageTouched, setLanguageTouched] = useState(restored);
  const [paragraphs, setParagraphs] = useState<Paragraph[]>(() => initial.paragraphs.map(make));
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const [added, setAdded] = useState<ReadonlySet<string>>(() => new Set());
  const [announcement, setAnnouncement] = useState("");
  const [saving, setSaving] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const dirty = useRef(restored);
  const pendingFocus = useRef<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const letterRef = useRef<HTMLDivElement>(null);

  useEffect(() => { headingRef.current?.focus(); }, []);
  useEffect(() => {
    if (!pendingFocus.current) return;
    letterRef.current?.querySelector<HTMLElement>(pendingFocus.current)?.focus();
    pendingFocus.current = null;
  }, [paragraphs]);

  // The offer list can lose the target (applied meanwhile); the composer keeps the row it started with.
  const targetOffer = targetId === OTHER ? null : offers.find((offer) => offer.id === targetId) ?? allOffers.find((offer) => offer.id === targetId) ?? null;
  const target = targetOffer ? { company: targetOffer.company ?? "", role: targetOffer.title } : { company, role };
  const note = targetOffer ? offerNote(targetOffer.notes) : "";

  // Persist after every change the owner made, so a section switch does not lose the letter.
  useEffect(() => {
    if (!dirty.current) return;
    writeDraft({ kind: "compose", offerId: targetOffer?.id ?? null, company, role, language, paragraphs: paragraphs.map((paragraph) => paragraph.text) });
  }, [targetOffer?.id, company, role, language, paragraphs]);

  const libraryBodies = useMemo(() => new Set(letters.map((letter) => paragraphKey(letter.body))), [letters]);
  // The track of the offer, or of the typed role for another company.
  const track = targetOffer ? offerTrack(targetOffer) : titleTrack(role);
  const groups = useMemo(() => {
    const tracks = devJobs[lang].tracks;
    const sources = [
      // A universal letter shows as "Universal: AI".
      ...letters.map((letter) => (isUniversalLetter(letter) && letter.universal_track
        ? { ...libraryLetterSource(letter), title: t.universalShort(tracks[letter.universal_track]) }
        : libraryLetterSource(letter))),
      // A text already added to the letters shows once, as the letter.
      ...storedLetters(applications, allOffers, lang).filter((stored) => !libraryBodies.has(paragraphKey(stored.body))),
    ];
    const universal = letters.find((letter) => letter.universal_track === track && letter.language === language);
    return paragraphGroups(sources, language, target.role, universal ? `letter:${universal.id}` : undefined);
  }, [letters, applications, allOffers, lang, t, libraryBodies, language, target.role, track]);
  const portfolio = useMemo(() => portfolioParagraphs(language, targetOffer?.description ?? ""), [language, targetOffer?.description]);
  const companies = useMemo(() => knownCompanies(letters, applications, allOffers), [letters, applications, allOffers]);

  const searching = query.trim().length > 0;
  const visibleGroups = groups
    .map((group) => ({ ...group, shown: searching ? group.paragraphs.filter((paragraph) => matchesSearch(query, [paragraph.text])) : group.paragraphs }))
    .filter((group) => !searching || group.shown.length > 0);
  const visiblePortfolio = searching ? portfolio.filter((item) => matchesSearch(query, [item.text, item.label])) : portfolio;
  const isOpen = (key: string, index: number) => searching || (open.has(key) ? true : open.has(`closed:${key}`) ? false : index === 0);
  // The portfolio opens by itself only when there is no letter in this language yet.
  const portfolioOpen = searching || open.has("portfolio") || (groups.length === 0 && !open.has("closed:portfolio"));

  const texts = paragraphs.map((paragraph) => paragraph.text);
  const result = joinParagraphs(texts.map((text) => fillPlaceholders(text, target)));
  const missing = unfilledPlaceholders(result);
  const others = otherCompanyMentions(texts, companies, target.company, language);
  const tooLong = result.length > COVER_LETTER_BODY_MAX;

  function touch() {
    if (!dirty.current) onTouched?.();
    dirty.current = true;
  }

  // Placeholders in the paragraphs are filled once the company or role is known: on choosing an offer, or on leaving
  // the typed field (not per keystroke, which would fill them with the first letter). The copy and save fill them too.
  function fillAll(values: { company: string; role: string }) {
    setParagraphs((current) => current.map((paragraph) => ({ ...paragraph, text: fillPlaceholders(paragraph.text, values) })));
  }

  function chooseTarget(next: string) {
    touch();
    setTargetId(next);
    const offer = next === OTHER ? null : offers.find((item) => item.id === next) ?? null;
    if (offer) {
      fillAll({ company: offer.company ?? "", role: offer.title });
      if (!languageTouched) setLanguage(guessLetterLanguage(offer.description ?? "") ?? lang);
    }
  }

  function append(items: string[]) {
    if (items.length === 0) return;
    touch();
    setParagraphs((current) => [...current, ...items.map(make)]);
    setAnnouncement(t.appended(items.length));
  }

  const fromLetter = (group: SourceGroup, paragraph: SourceParagraph) =>
    fillPlaceholders(templatize(paragraph.text, { company: group.company, role: group.role }, language), target);

  function addParagraph(group: SourceGroup, paragraph: SourceParagraph) {
    setAdded((current) => new Set(current).add(`${group.key}:${paragraph.number}`));
    append([fromLetter(group, paragraph)]);
  }

  function takeWhole(group: SourceGroup) {
    setAdded((current) => {
      const next = new Set(current);
      for (const paragraph of group.all) next.add(`${group.key}:${paragraph.number}`);
      return next;
    });
    append(group.all.map((paragraph) => fromLetter(group, paragraph)));
  }

  function move(index: number, delta: -1 | 1) {
    const to = index + delta;
    if (to < 0 || to >= paragraphs.length) return;
    touch();
    const moving = paragraphs[index];
    setParagraphs((current) => {
      const next = [...current];
      [next[index], next[to]] = [next[to], next[index]];
      return next;
    });
    // Keep focus on the same control of the moved paragraph; at the edge, on the other direction.
    const edge = (delta === -1 && to === 0) || (delta === 1 && to === paragraphs.length - 1);
    pendingFocus.current = `[data-paragraph="${moving.id}"] [data-move="${edge ? (delta === -1 ? "down" : "up") : delta === -1 ? "up" : "down"}"]`;
    setAnnouncement(t.moved(to + 1));
  }

  function remove(index: number) {
    touch();
    const following = paragraphs[index + 1] ?? paragraphs[index - 1];
    setParagraphs((current) => current.filter((_, position) => position !== index));
    pendingFocus.current = following ? `[data-paragraph="${following.id}"] textarea` : "[data-add-empty]";
    setAnnouncement(t.removed(index + 1));
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(result);
      toast.ok(t.copyDone);
    } catch {
      toast.err(t.copyFailed);
    }
  }

  async function save() {
    setAttempted(true);
    if (!result.trim() || tooLong || saving) return;
    setSaving(true);
    try {
      const letter = await onSave({
        // Without company and role, the day keeps the title apart from the other letters.
        title: letterTitle(target.company, target.role) || t.untitledLetter(new Intl.DateTimeFormat(lang === "cs" ? "cs-CZ" : "en-GB", {
          day: "numeric", month: lang === "cs" ? "numeric" : "short", year: "numeric", timeZone: "Europe/Prague",
        }).format(new Date())),
        company: target.company.trim(),
        role: target.role.trim(),
        language,
        body: result,
        saved_position_id: targetOffer?.id ?? null,
        sent_on: null,
        tags: [],
        universal_track: null,
      });
      onSaved(letter);
    } catch {
      toast.err(t.saveFailed);
      setSaving(false);
    }
  }

  const targetOptions = [
    ...offers.map((offer) => ({ value: offer.id, label: letterTitle(offer.company ?? "", offer.title) })),
    ...(targetOffer && !offers.some((offer) => offer.id === targetOffer.id) ? [{ value: targetOffer.id, label: letterTitle(targetOffer.company ?? "", targetOffer.title) }] : []),
    { value: OTHER, label: t.targetOther },
  ];
  const inputClass = "text-base md:text-[13px]";

  return (
    <section className="min-w-0 space-y-4" aria-labelledby={`${ids}-heading`}>
      <div className="flex flex-col items-start gap-2">
        <Button variant="ghost" size="sm" className="-ml-2" onClick={() => onCancel(dirty.current)}>
          <ArrowLeft aria-hidden />
          {t.composeCancel}
        </Button>
        <h2 id={`${ids}-heading`} ref={headingRef} tabIndex={-1} className="text-base font-semibold outline-none">{t.composeTitle}</h2>
        <p className="text-sm text-foreground-muted">{t.composeHint}</p>
      </div>
      <p className="sr-only" role="status" aria-live="polite">{announcement}</p>
      <div className="grid min-w-0 gap-4 lg:grid-cols-2 lg:items-start">
        <div className="min-w-0 space-y-4">
          <Card className="space-y-3 px-4 py-4 sm:px-[18px]">
            <h3 className="text-sm font-semibold">{t.stepTarget}</h3>
            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-target`}>{t.target}</Label>
              <SimpleSelect id={`${ids}-target`} value={targetId} onValueChange={chooseTarget} options={targetOptions} className={inputClass} />
            </div>
            {targetId === OTHER && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor={`${ids}-company`}>{t.targetCompany}</Label>
                  <Input id={`${ids}-company`} value={company} onChange={(event) => { touch(); setCompany(event.target.value); }} onBlur={() => fillAll({ company, role })} className={inputClass} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`${ids}-role`}>{t.targetRole}</Label>
                  <Input id={`${ids}-role`} value={role} onChange={(event) => { touch(); setRole(event.target.value); }} onBlur={() => fillAll({ company, role })} className={inputClass} />
                </div>
              </div>
            )}
            {note && (
              <div className="border-l-2 border-border-strong pl-3">
                <p className="text-xs font-medium text-foreground-muted">{t.offerNote}</p>
                <p className="mt-0.5 whitespace-pre-wrap break-words text-sm">{note}</p>
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-language`}>{t.targetLanguage}</Label>
              <SimpleSelect
                id={`${ids}-language`}
                value={language}
                onValueChange={(value) => { touch(); setLanguageTouched(true); setLanguage(value as LetterLanguage); }}
                options={(["en", "cs"] as const).map((value) => ({ value, label: t.languageNames[value] }))}
                className={inputClass}
              />
            </div>
          </Card>

          <Card className="space-y-3 px-4 py-4 sm:px-[18px]">
            <h3 className="text-sm font-semibold">{t.stepParagraphs}</h3>
            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-search`}>{t.searchParagraphs}</Label>
              <Input id={`${ids}-search`} type="search" value={query} onChange={(event) => setQuery(event.target.value)} className={inputClass} />
            </div>
            {groups.length === 0 && <p className="text-sm text-foreground-muted">{t.noParagraphs[language]}</p>}
            {searching && visibleGroups.length === 0 && visiblePortfolio.length === 0 && <p className="text-sm text-foreground-muted">{t.noMatch}</p>}
            <ul className="divide-y divide-border rounded-md border border-border">
              {visibleGroups.map((group, index) => {
                const expanded = isOpen(group.key, index);
                const panelId = `${ids}-group-${index}`;
                const meta = [group.date ? formatOfferDate(group.date, lang) : null, group.kind === "application" ? t.kindApplication : group.kind === "offer" ? t.kindOffer : null].filter(Boolean).join(" · ");
                return (
                  <li key={group.key} className="min-w-0" data-testid="composer-group">
                    <div className="flex flex-wrap items-center gap-2 px-3 py-2">
                      <button
                        type="button"
                        aria-expanded={expanded}
                        aria-controls={panelId}
                        onClick={() => setOpen((current) => {
                          const next = new Set(current);
                          next.delete(group.key);
                          next.delete(`closed:${group.key}`);
                          next.add(expanded ? `closed:${group.key}` : group.key);
                          return next;
                        })}
                        className="focus-ring flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-sm text-left md:min-h-8"
                      >
                        <span aria-hidden className={cn("text-foreground-subtle transition-transform motion-reduce:transition-none", expanded && "rotate-90")}>›</span>
                        <span className="min-w-0">
                          <span className="block break-words text-sm font-medium">{group.title}</span>
                          {meta && <span className="block text-xs text-foreground-muted">{meta}</span>}
                        </span>
                      </button>
                      <Button variant="outline" size="sm" onClick={() => takeWhole(group)} aria-label={t.useWholeLabel(group.title)}>{t.useWhole}</Button>
                    </div>
                    {expanded && (
                      <ul id={panelId} className="space-y-2 px-3 pb-3">
                        {group.shown.map((paragraph) => {
                          const done = added.has(`${group.key}:${paragraph.number}`);
                          return (
                            <li key={paragraph.number} className="flex flex-col gap-2 rounded-md bg-surface-inset px-3 py-2 sm:flex-row sm:items-start">
                              <div className="min-w-0 flex-1">
                                <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{paragraph.text}</p>
                                {paragraph.count > 1 && <p className="mt-1 text-xs text-foreground-muted">{t.inLetters(paragraph.count)}</p>}
                              </div>
                              <Button variant={done ? "ghost" : "outline"} size="sm" className="self-start" onClick={() => addParagraph(group, paragraph)} aria-label={t.addParagraphLabel(paragraph.number, group.title)}>
                                {done ? t.addedParagraph : t.addParagraph}
                              </Button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </li>
                );
              })}
              {visiblePortfolio.length > 0 && (
                <PortfolioGroup
                  items={visiblePortfolio}
                  expanded={portfolioOpen}
                  onToggle={() => setOpen((current) => {
                    const next = new Set(current);
                    next.delete("portfolio");
                    next.delete("closed:portfolio");
                    next.add(portfolioOpen ? "closed:portfolio" : "portfolio");
                    return next;
                  })}
                  onAdd={(text) => append([fillPlaceholders(text, target)])}
                />
              )}
            </ul>
          </Card>
        </div>

        {/* On wide screens the letter stays in view while paragraphs are picked further down. */}
        <Card className="min-w-0 space-y-3 px-4 py-4 sm:px-[18px] lg:sticky lg:top-4 lg:max-h-[calc(100dvh-8rem)] lg:overflow-y-auto">
          <h3 className="text-sm font-semibold">{t.stepLetter}</h3>
          <div ref={letterRef} className="space-y-3">
            {paragraphs.length === 0 && <p className="text-sm text-foreground-muted">{t.letterEmpty}</p>}
            <ol className="space-y-3">
              {paragraphs.map((paragraph, index) => (
                <li key={paragraph.id} data-paragraph={paragraph.id} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor={`${ids}-p-${paragraph.id}`}>{t.paragraph(index + 1)}</Label>
                    <div className="flex items-center gap-0.5">
                      <Button type="button" variant="ghost" size="icon-sm" data-move="up" disabled={index === 0} onClick={() => move(index, -1)} aria-label={t.moveUpLabel(index + 1)} title={t.moveUp}><ArrowUp aria-hidden /></Button>
                      <Button type="button" variant="ghost" size="icon-sm" data-move="down" disabled={index === paragraphs.length - 1} onClick={() => move(index, 1)} aria-label={t.moveDownLabel(index + 1)} title={t.moveDown}><ArrowDown aria-hidden /></Button>
                      <Button type="button" variant="ghost" size="icon-sm" onClick={() => remove(index)} aria-label={t.removeLabel(index + 1)} title={t.remove}><X aria-hidden /></Button>
                    </div>
                  </div>
                  <Textarea
                    id={`${ids}-p-${paragraph.id}`}
                    value={paragraph.text}
                    rows={Math.min(10, Math.max(3, Math.ceil(paragraph.text.length / 70)))}
                    onChange={(event) => {
                      touch();
                      const text = event.target.value;
                      setParagraphs((current) => current.map((item) => (item.id === paragraph.id ? { ...item, text } : item)));
                    }}
                    className="resize-y text-base leading-relaxed md:text-sm"
                  />
                </li>
              ))}
            </ol>
            <Button type="button" variant="outline" size="sm" data-add-empty onClick={() => { append([""]); pendingFocus.current = "li:last-child textarea"; }}>
              <Plus aria-hidden />
              {t.addEmpty}
            </Button>
          </div>
          <p className="text-xs text-foreground-muted">
            <span className="tabular-nums">{t.words(countWords(result))}</span> · {t.placeholderHint}
          </p>
          <div role="status" aria-live="polite" className="space-y-1">
            {missing.length > 0 && paragraphs.length > 0 && <p className="text-sm text-warning">{t.placeholdersMissing}</p>}
            {others.map((hit) => <p key={hit.name} className="text-sm text-warning">{t.otherCompany(hit.name, hit.paragraph)}</p>)}
            {attempted && !result.trim() && <p className="text-sm text-destructive">{t.bodyMissing}</p>}
            {tooLong && <p className="text-sm text-destructive">{t.bodyLong}</p>}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
            <Button type="button" variant="outline" disabled={!result.trim()} onClick={() => void copy()}>{t.copyLetter}</Button>
            <Button type="button" disabled={saving} onClick={() => void save()}>{saving ? t.saving : t.saveLetter}</Button>
          </div>
        </Card>
      </div>
    </section>
  );
}

function PortfolioGroup({
  items,
  expanded,
  onToggle,
  onAdd,
}: {
  items: { id: string; label: string; text: string }[];
  expanded: boolean;
  onToggle: () => void;
  onAdd: (text: string) => void;
}) {
  const { lang } = useLang();
  const t = strings[lang];
  const panelId = useId();
  const [added, setAdded] = useState<ReadonlySet<string>>(() => new Set());
  return (
    <li className="min-w-0" data-testid="composer-portfolio">
      <div className="px-3 py-2">
        <button type="button" aria-expanded={expanded} aria-controls={panelId} onClick={onToggle} className="focus-ring flex min-h-11 w-full items-center gap-2 rounded-sm text-left md:min-h-8">
          <span aria-hidden className={cn("text-foreground-subtle transition-transform motion-reduce:transition-none", expanded && "rotate-90")}>›</span>
          <span className="text-sm font-medium">{t.portfolio}</span>
        </button>
      </div>
      {expanded && (
        <ul id={panelId} className="space-y-2 px-3 pb-3">
          {items.map((item, index) => (
            <li key={item.id} className="flex flex-col gap-2 rounded-md bg-surface-inset px-3 py-2 sm:flex-row sm:items-start">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-foreground-muted">{item.label}</p>
                <p className="mt-0.5 break-words text-sm leading-relaxed">{item.text}</p>
              </div>
              <Button
                variant={added.has(item.id) ? "ghost" : "outline"}
                size="sm"
                className="self-start"
                onClick={() => { setAdded((current) => new Set(current).add(item.id)); onAdd(item.text); }}
                aria-label={t.addParagraphLabel(index + 1, t.portfolio)}
              >
                {added.has(item.id) ? t.addedParagraph : t.addParagraph}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
