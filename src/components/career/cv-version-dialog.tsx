"use client";

import { useId, useState } from "react";
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SimpleSelect } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useLang } from "@/lib/i18n";
import { cvStrings } from "@/lib/i18n/sections/cv";
import {
  CV_LANGUAGES,
  CV_NOTE_MAX,
  CV_ROLE_MAX,
  cvCopyUrl,
  groupCvByRole,
  isDuplicateCvError,
  nextSortOrder,
  normalizeDocUrl,
  validateCvForm,
  type CvInput,
  type CvLanguage,
  type CvVersion,
} from "@/lib/cv-versions";

export type CvDialogStart = { version?: CvVersion; role?: string; language?: CvLanguage; link?: string };

/**
 * Add or edit one CV version: the role, its language, the Google Docs link and an optional note. When adding, the
 * existing versions are offered as Google's own "Make a copy" pages, which is how a new version starts.
 */
export function CvVersionDialog({
  start,
  versions,
  onSave,
  onClose,
}: {
  start: CvDialogStart;
  versions: readonly CvVersion[];
  onSave: (input: CvInput, id?: string) => Promise<unknown>;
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

  const errors = validateCvForm({ role, language, link, note }, versions, editing?.id);
  const roles = groupCvByRole(versions).map((group) => group.role);
  const copySources = editing ? [] : versions;
  const show = (key: keyof typeof errors) => attempted && !!errors[key];
  const duplicate = (attempted && errors.duplicate) || (failed === "duplicate" ? language : null);

  async function submit() {
    setAttempted(true);
    setFailed(null);
    if (Object.keys(errors).length > 0 || saving) return;
    const docUrl = normalizeDocUrl(link)!;
    const sameRole = editing && editing.role.trim().toLowerCase() === role.trim().toLowerCase();
    const input: CvInput = {
      role: role.trim(),
      language,
      doc_url: docUrl,
      note: note.trim(),
      sort_order: sameRole ? editing.sort_order : nextSortOrder(versions.filter((version) => version.id !== editing?.id), role),
    };
    setSaving(true);
    try {
      await onSave(input, editing?.id);
      onClose();
    } catch (error) {
      setFailed(isDuplicateCvError(error) ? "duplicate" : "other");
    } finally {
      setSaving(false);
    }
  }

  const describedBy = (key: string, hint?: string) => [show(key as keyof typeof errors) ? `${ids}-${key}-error` : null, hint].filter(Boolean).join(" ") || undefined;

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent
        className="max-w-lg"
        onOpenAutoFocus={(event) => {
          // With the role already known (a missing language, an old Settings link), the link is what is left to fill.
          if (!start.role || start.version) return;
          event.preventDefault();
          document.getElementById(start.link ? `${ids}-note` : `${ids}-link`)?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{editing ? t.editTitle : t.addTitle}</DialogTitle>
          <DialogDescription>{t.linkHint}</DialogDescription>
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
          <div className="space-y-1.5">
            <Label htmlFor={`${ids}-link`}>{t.link}</Label>
            <Input
              id={`${ids}-link`}
              type="url"
              inputMode="url"
              autoComplete="off"
              placeholder="https://docs.google.com/document/d/…"
              value={link}
              onChange={(event) => setLink(event.target.value)}
              aria-invalid={show("link")}
              aria-describedby={describedBy("link")}
              className="text-base md:text-[13px]"
            />
            {show("link") && <p id={`${ids}-link-error`} className="text-xs text-destructive">{t.linkInvalid}</p>}
          </div>
          {copySources.length > 0 && (
            <div className="space-y-1.5 rounded-md border border-border bg-surface-inset px-3 py-2.5">
              <p className="text-xs text-foreground-muted">{t.copyHint}</p>
              <ul className="flex flex-wrap gap-x-3 gap-y-1">
                {copySources.map((version) => {
                  const href = cvCopyUrl(version.doc_url);
                  if (!href) return null;
                  return (
                    <li key={version.id}>
                      <a
                        href={href}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={t.copyLinkLabel(version.role, t.languageNames[version.language])}
                        className="focus-ring inline-flex min-h-11 items-center gap-1 rounded-sm text-xs font-medium text-foreground underline-offset-4 hover:underline md:min-h-0"
                      >
                        {version.role}, {t.languageBadge[version.language]}
                        <ExternalLink className="size-3" aria-hidden />
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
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
            <Button type="submit" disabled={saving}>{saving ? t.saving : t.save}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
