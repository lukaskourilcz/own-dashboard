"use client";

import { useMemo, useRef, useState } from "react";
import { Download, ExternalLink, Plus } from "lucide-react";
import { CvVersionDialog, type CvDialogStart } from "@/components/career/cv-version-dialog";
import { useCvVersions } from "@/components/career/use-career-library";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useConfirmation } from "@/components/ui/confirmation-dialog";
import { PageHeader } from "@/components/ui/page-header";
import { useToast } from "@/components/ui/toast";
import { useLang } from "@/lib/i18n";
import { cvStrings } from "@/lib/i18n/sections/cv";
import { CV_LANGUAGES, cvEditUrl, cvPdfUrl, groupCvByRole, unusedSettingsCvLinks, type CvLanguage, type CvRole, type CvVersion } from "@/lib/cv-versions";
import { useCvLinks } from "@/lib/use-prefs";

/**
 * CV (owner request, 13 December 2026): one card per role with its English and Czech Google Docs copies side by
 * side. Open and Download PDF are plain links to Google Docs under the owner's own sign-in; no Google API is called.
 */
export function CvPanel({ isPreview = false }: { isPreview?: boolean }) {
  const { lang } = useLang();
  const t = cvStrings[lang];
  const toast = useToast();
  const confirm = useConfirmation();
  const { versions, loading, failed, refetch, save, remove } = useCvVersions(isPreview);
  const settingsLinks = useCvLinks();
  const [dialog, setDialog] = useState<CvDialogStart | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const roles = useMemo(() => groupCvByRole(versions), [versions]);
  const oldLinks = useMemo(() => unusedSettingsCvLinks({ en: settingsLinks.en, cs: settingsLinks.cs }, versions), [settingsLinks.en, settingsLinks.cs, versions]);

  function open(start: CvDialogStart) {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setDialog(start);
  }

  async function confirmRemove(version: CvVersion) {
    const ok = await confirm({ title: t.removeTitle, description: t.removeBody, confirmLabel: t.remove, cancelLabel: t.cancel, destructive: true });
    if (!ok) return;
    try {
      await remove(version.id);
      toast.ok(t.removed);
    } catch {
      toast.err(t.removeFailed);
    }
  }

  const addButton = (
    <Button onClick={() => open({})}>
      <Plus aria-hidden />
      {t.add}
    </Button>
  );

  return (
    <div className="min-w-0">
      <PageHeader title={t.title} description={t.description} action={!loading && !failed && versions.length > 0 ? addButton : undefined} />
      <div className="space-y-4">
        {oldLinks.map((link) => (
          <Card key={link.language} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-[18px]">
            <p className="text-sm">{t.settingsNotice[link.language]}</p>
            <Button variant="outline" size="sm" onClick={() => open({ language: link.language, link: link.url })}>{t.addAsVersion}</Button>
          </Card>
        ))}
        {loading ? (
          <Card className="px-4 py-6 sm:px-[18px]"><p role="status" className="text-sm text-foreground-muted">{t.loading}</p></Card>
        ) : failed ? (
          <Card role="alert" className="flex flex-wrap items-center gap-3 px-4 py-6 text-sm sm:px-[18px]">
            <span>{t.loadFailed}</span>
            <Button variant="outline" size="sm" onClick={() => void refetch()}>{t.retry}</Button>
          </Card>
        ) : roles.length === 0 ? (
          <Card className="space-y-3 px-4 py-6 sm:px-[18px]" data-testid="cv-empty">
            <p className="max-w-prose text-sm text-foreground-muted">{t.empty}</p>
            {addButton}
          </Card>
        ) : (
          <>
            {roles.map((group) => (
              <CvRoleCard key={group.key} group={group} onAdd={(language) => open({ role: group.role, language })} onEdit={(version) => open({ version })} onRemove={(version) => void confirmRemove(version)} />
            ))}
            <p className="text-xs text-foreground-muted">{t.pdfNote}</p>
          </>
        )}
      </div>
      {dialog && (
        <CvVersionDialog
          start={dialog}
          versions={versions}
          onSave={async (input, id) => {
            await save(input, id);
            toast.ok(t.saved);
          }}
          onClose={() => {
            setDialog(null);
            // Radix returns focus to the trigger, but the trigger of "Add a CV" in the empty state is gone after a save.
            requestAnimationFrame(() => { if (opener.current?.isConnected) opener.current.focus(); });
          }}
        />
      )}
    </div>
  );
}

function CvRoleCard({
  group,
  onAdd,
  onEdit,
  onRemove,
}: {
  group: CvRole;
  onAdd: (language: CvLanguage) => void;
  onEdit: (version: CvVersion) => void;
  onRemove: (version: CvVersion) => void;
}) {
  const { lang } = useLang();
  const t = cvStrings[lang];
  return (
    <Card data-testid="cv-role">
      <h2 className="break-words border-b border-border px-4 py-3 text-sm font-semibold sm:px-[18px]">{group.role}</h2>
      <div className="grid divide-y divide-border sm:grid-cols-2 sm:divide-x sm:divide-y-0">
        {CV_LANGUAGES.map((language) => {
          const version = group.versions[language];
          const languageName = t.languageNames[language];
          return (
            <section key={language} aria-label={`${group.role}, ${languageName}`} className="min-w-0 space-y-2.5 px-4 py-3.5 sm:px-[18px]" data-testid={`cv-${language}`}>
              <p className="text-xs font-semibold uppercase tracking-wide text-foreground-muted">{languageName}</p>
              {version ? (
                <>
                  <div className="flex flex-wrap gap-2">
                    <Button asChild variant="outline" size="sm">
                      <a href={cvEditUrl(version.doc_url) ?? version.doc_url} target="_blank" rel="noreferrer" aria-label={t.openLabel(group.role, languageName)}>
                        <ExternalLink aria-hidden />
                        {t.open}
                      </a>
                    </Button>
                    <Button asChild variant="outline" size="sm">
                      <a href={cvPdfUrl(version.doc_url) ?? version.doc_url} target="_blank" rel="noreferrer" aria-label={t.pdfLabel(group.role, languageName)}>
                        <Download aria-hidden />
                        {t.pdf}
                      </a>
                    </Button>
                  </div>
                  {version.note && <p className="break-words text-xs text-foreground-muted">{version.note}</p>}
                  <div className="flex flex-wrap gap-1">
                    <Button variant="ghost" size="sm" className="-ml-2" onClick={() => onEdit(version)} aria-label={t.editLabel(group.role, languageName)}>{t.edit}</Button>
                    <Button variant="ghost" size="sm" onClick={() => onRemove(version)} aria-label={t.removeLabel(group.role, languageName)}>{t.remove}</Button>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-sm text-foreground-muted">{t.missing[language]}</p>
                  <Button variant="outline" size="sm" onClick={() => onAdd(language)} aria-label={t.addLanguageLabel(group.role, language)}>
                    <Plus aria-hidden />
                    {t.addLanguage[language]}
                  </Button>
                </>
              )}
            </section>
          );
        })}
      </div>
    </Card>
  );
}
