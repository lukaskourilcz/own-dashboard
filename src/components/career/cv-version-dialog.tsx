"use client";

import { useId, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SimpleSelect } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { readCvContent, type CvContent } from "@/lib/cv-content";
import { copyCvContent, emptyCvContent } from "@/lib/cv-edit";
import { useLang } from "@/lib/i18n";
import { cvStrings } from "@/lib/i18n/sections/cv";
import {
  CV_LANGUAGES,
  CV_NOTE_MAX,
  CV_ROLE_MAX,
  foldRole,
  groupCvByRole,
  isDuplicateCvError,
  nextSortOrder,
  normalizeDocUrl,
  validateCvForm,
  type CvCreateInput,
  type CvInput,
  type CvLanguage,
  type CvVersion,
} from "@/lib/cv-versions";

export type CvDialogStart = { version?: CvVersion; role?: string; language?: CvLanguage; link?: string };

/**
 * Add a CV version or change its details: the role, its language, an optional Google Docs link as a reference and a
 * note. A new version starts from the empty template or a copy of another version and opens in the editor. A link
 * from Settings still becomes a version without content, which the editor starts later.
 */
export function CvVersionDialog({
  start,
  versions,
  onSave,
  onCreate,
  onClose,
}: {
  start: CvDialogStart;
  versions: readonly CvVersion[];
  onSave: (input: CvInput, id: string) => Promise<unknown>;
  onCreate: (input: CvCreateInput) => Promise<unknown>;
  onClose: () => void;
}) {
  const { lang } = useLang();
  const t = cvStrings[lang];
  const ids = useId();
  const editing = start.version;
  const [role, setRole] = useState(editing?.role ?? start.role ?? "");
  const [language, setLanguage] = useState<CvLanguage>(editing?.language ?? start.language ?? lang);
  const [link, setLink] = useState(editing?.doc_url ?? start.link ?? "");
  const [note, setNote] = useState(editing?.note ?? "");
  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<"duplicate" | "other" | null>(null);

  // Readable versions a new one can copy, the same role first.
  const sources = useMemo(() => {
    const own = foldRole(start.role ?? "");
    return versions
      .flatMap((version) => {
        const read = version.content == null ? null : readCvContent(version.content);
        return read?.ok ? [{ version, content: read.content }] : [];
      })
      .sort((a, b) => Number(foldRole(b.version.role) === own) - Number(foldRole(a.version.role) === own));
  }, [versions, start.role]);
  const offersContent = !editing && !start.link;
  // A row without content holds only its link, so the link stays until the CV has content.
  const linkRequired = editing ? editing.content == null : !offersContent;
  const [choice, setChoice] = useState(() => {
    const other = start.role ? sources.find((source) => foldRole(source.version.role) === foldRole(start.role!)) : undefined;
    return other ? other.version.id : "empty";
  });

  const errors = validateCvForm({ role, language, link, note, linkRequired }, versions, editing?.id);
  const roles = groupCvByRole(versions).map((group) => group.role);
  const show = (key: keyof typeof errors) => attempted && !!errors[key];
  const duplicate = (attempted && errors.duplicate) || (failed === "duplicate" ? language : null);

  async function submit() {
    setAttempted(true);
    setFailed(null);
    if (Object.keys(errors).length > 0 || saving) return;
    const docUrl = link.trim() ? normalizeDocUrl(link) : null;
    const sameRole = editing && foldRole(editing.role) === foldRole(role);
    const input: CvInput = {
      role: role.trim(),
      language,
      doc_url: docUrl,
      note: note.trim(),
      sort_order: sameRole ? editing.sort_order : nextSortOrder(versions.filter((version) => version.id !== editing?.id), role),
    };
    setSaving(true);
    try {
      if (editing) {
        await onSave(input, editing.id);
      } else {
        const source = sources.find((entry) => entry.version.id === choice);
        const content: CvContent | null = !offersContent ? null : source ? copyCvContent(source.content) : emptyCvContent(language);
        await onCreate({ ...input, content });
      }
      onClose();
    } catch (error) {
      setFailed(isDuplicateCvError(error) ? "duplicate" : "other");
    } finally {
      setSaving(false);
    }
  }

  const describedBy = (key: string, hint?: string) => [show(key as keyof typeof errors) ? `${ids}-${key}-error` : null, hint].filter(Boolean).join(" ") || undefined;
  const submitLabel = saving ? t.saving : offersContent ? t.create : t.save;

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent
        className="max-w-lg"
        onOpenAutoFocus={(event) => {
          // With the role already known (a missing language, an old Settings link), what is left is further down.
          if (!start.role || start.version) return;
          event.preventDefault();
          document.getElementById(start.link ? `${ids}-note` : `${ids}-content-0`)?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{editing ? t.detailsTitle : t.addTitle}</DialogTitle>
          <DialogDescription>{t.description}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor={`${ids}-role`}>{t.role}</Label>
            <Input
              id={`${ids}-role`}
              list={`${ids}-roles`}
              autoComplete="off"
              maxLength={CV_ROLE_MAX + 20}
              value={role}
              onChange={(event) => setRole(event.target.value)}
              aria-invalid={show("role")}
              aria-describedby={describedBy("role", `${ids}-role-hint`)}
              className="text-base md:text-[13px]"
            />
            <datalist id={`${ids}-roles`}>
              {roles.map((name) => <option key={name} value={name} />)}
            </datalist>
            {show("role")
              ? <p id={`${ids}-role-error`} className="text-xs text-destructive">{errors.role === "long" ? t.roleLong : t.roleMissing}</p>
              : <p id={`${ids}-role-hint`} className="text-xs text-foreground-muted">{t.roleHint}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${ids}-language`}>{t.language}</Label>
            <SimpleSelect
              id={`${ids}-language`}
              value={language}
              onValueChange={(value) => setLanguage(value as CvLanguage)}
              options={CV_LANGUAGES.map((value) => ({ value, label: t.languageNames[value] }))}
              aria-describedby={duplicate ? `${ids}-duplicate-error` : undefined}
              className="text-base md:text-[13px]"
            />
            {duplicate && <p id={`${ids}-duplicate-error`} className="text-xs text-destructive">{t.duplicate[duplicate]}</p>}
          </div>
          {offersContent && (
            <fieldset className="space-y-2">
              <legend className="mb-1.5 text-xs font-medium text-foreground-muted">{t.contentLegend}</legend>
              {[{ id: "empty", label: t.contentEmpty, hint: t.contentEmptyHint as string | null }, ...sources.map((source) => ({ id: source.version.id, label: t.contentCopy(source.version.role, t.languageBadge[source.version.language]), hint: null }))].map((option, index) => (
                <label key={option.id} htmlFor={`${ids}-content-${index}`} className="flex cursor-pointer items-start gap-3 rounded-md border border-border bg-surface px-3 py-2.5 has-[:checked]:border-primary/50 has-[:checked]:bg-surface-selected">
                  <input
                    id={`${ids}-content-${index}`}
                    type="radio"
                    name={`${ids}-content`}
                    value={option.id}
                    checked={choice === option.id}
                    onChange={() => setChoice(option.id)}
                    className="mt-0.5 size-4 accent-[var(--color-primary)]"
                  />
                  <span className="min-w-0 space-y-0.5">
                    <span className="block text-sm font-medium break-words">{option.label}</span>
                    {option.hint && <span className="block text-xs text-foreground-muted">{option.hint}</span>}
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          <div className="space-y-1.5">
            <Label htmlFor={`${ids}-link`}>{linkRequired ? t.linkRequired : t.link}</Label>
            <Input
              id={`${ids}-link`}
              type="url"
              inputMode="url"
              autoComplete="off"
              placeholder="https://docs.google.com/document/d/…"
              value={link}
              onChange={(event) => setLink(event.target.value)}
              aria-invalid={show("link")}
              aria-describedby={describedBy("link", `${ids}-link-hint`)}
              className="text-base md:text-[13px]"
            />
            {show("link") && <p id={`${ids}-link-error`} className="text-xs text-destructive">{errors.link === "missing" ? t.linkMissing : t.linkInvalid}</p>}
            <p id={`${ids}-link-hint`} className="text-xs text-foreground-muted">{t.linkHint}</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${ids}-note`}>{t.note}</Label>
            <Textarea
              id={`${ids}-note`}
              rows={2}
              maxLength={CV_NOTE_MAX}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              aria-invalid={show("note")}
              aria-describedby={describedBy("note")}
              className="text-base md:text-sm"
            />
            {show("note") && <p id={`${ids}-note-error`} className="text-xs text-destructive">{t.noteLong}</p>}
          </div>
          {failed === "other" && <p role="alert" className="text-sm text-destructive">{t.saveFailed}</p>}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>{t.cancel}</Button>
            <Button type="submit" disabled={saving}>{submitLabel}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
