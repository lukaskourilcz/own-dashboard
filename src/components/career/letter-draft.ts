import { useMemo, useSyncExternalStore } from "react";
import type { LetterLanguage } from "@/lib/cover-letters";
import { isOfferTrack, type OfferTrack } from "@/lib/jobs/tracks";

/**
 * An unfinished letter, kept in this browser tab's sessionStorage only: a section switch remounts the panel and the
 * shell has no navigation guard, so without this the text would be lost silently. It is never sent anywhere.
 * Saving or discarding the letter clears it.
 */

export type LetterForm = {
  title: string;
  company: string;
  role: string;
  language: LetterLanguage;
  offerId: string;
  sentOn: string;
  tags: string;
  body: string;
  /** Set for a universal letter: its track. Its language is fixed, and it has no company, offer or sent date. */
  universalTrack: OfferTrack | null;
};

export type ComposerDraft = {
  kind: "compose";
  offerId: string | null;
  company: string;
  role: string;
  language: LetterLanguage;
  paragraphs: string[];
};

export type EditorDraft = { kind: "edit"; letterId: string | null; form: LetterForm };

export type LetterDraft = ComposerDraft | EditorDraft;

const KEY = "od.coverLetterDraft";

const isLanguage = (value: unknown): value is LetterLanguage => value === "en" || value === "cs";
const isText = (value: unknown): value is string => typeof value === "string";

export function readDraft(): LetterDraft | null {
  return parseDraft(readRaw());
}

function readRaw(): string | null {
  try {
    return globalThis.sessionStorage?.getItem(KEY) ?? null;
  } catch {
    return null;
  }
}

export function parseDraft(raw: string | null): LetterDraft | null {
  try {
    const parsed = JSON.parse(raw ?? "null") as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== "object") return null;
    if (parsed.kind === "compose" && Array.isArray(parsed.paragraphs) && parsed.paragraphs.every(isText) && isLanguage(parsed.language)
      && isText(parsed.company) && isText(parsed.role) && (parsed.offerId === null || isText(parsed.offerId))) {
      return parsed as ComposerDraft;
    }
    const form = parsed.form as Record<string, unknown> | undefined;
    if (parsed.kind === "edit" && form && isLanguage(form.language)
      && ["title", "company", "role", "offerId", "sentOn", "tags", "body"].every((key) => isText(form[key]))
      // A draft from before universal letters has no track.
      && (form.universalTrack === undefined || form.universalTrack === null || isOfferTrack(form.universalTrack))
      && (parsed.letterId === null || isText(parsed.letterId))) {
      const draft = parsed as EditorDraft;
      return { ...draft, form: { ...draft.form, universalTrack: draft.form.universalTrack ?? null } };
    }
  } catch {
    // A broken or foreign value is no draft.
  }
  return null;
}

export function writeDraft(draft: LetterDraft): void {
  try {
    globalThis.sessionStorage?.setItem(KEY, JSON.stringify(draft));
  } catch {
    // Storage full or blocked: the letter stays on screen, only the safety copy is missing.
  }
}

export function clearDraft(): void {
  try {
    globalThis.sessionStorage?.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
  for (const listener of listeners) listener();
}

// Only clearing notifies: writes happen while the composer or editor is on screen, where no notice is shown.
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** The stored draft, read after hydration (the server has none). */
export function useStoredDraft(): LetterDraft | null {
  const raw = useSyncExternalStore(subscribe, readRaw, () => null);
  return useMemo(() => parseDraft(raw), [raw]);
}

/** Whether a draft holds anything worth keeping. */
export function draftHasContent(draft: LetterDraft | null): boolean {
  if (!draft) return false;
  if (draft.kind === "compose") return draft.paragraphs.some((paragraph) => paragraph.trim());
  return [draft.form.title, draft.form.body, draft.form.company, draft.form.role].some((value) => value.trim());
}
