"use client";

import { Component, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { Download, ExternalLink, FileText, Pencil, Plus } from "lucide-react";
import { CvVersionDialog, type CvDialogStart } from "@/components/career/cv-version-dialog";
import { useCvVersions } from "@/components/career/use-career-library";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useConfirmation } from "@/components/ui/confirmation-dialog";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { PageHeader } from "@/components/ui/page-header";
import { useToast } from "@/components/ui/toast";
import { cvFileName, readCvContent } from "@/lib/cv-content";
import { useLang } from "@/lib/i18n";
import { cvStrings } from "@/lib/i18n/sections/cv";
import { cvEditorStrings, listWords } from "@/lib/i18n/sections/cv-editor";
import { CV_LANGUAGES, cvEditUrl, groupCvByRole, unusedSettingsCvLinks, type CvLanguage, type CvRole, type CvVersion } from "@/lib/cv-versions";
import { useCvLinks } from "@/lib/use-prefs";

function EditorLoading() {
  const { lang } = useLang();
  const t = cvEditorStrings[lang];
  return (
    <Dialog open>
      <DialogContent className="max-w-sm" showClose={false} aria-describedby={undefined}>
        <DialogTitle className="sr-only">{t.loadingEditor}</DialogTitle>
        <p role="status" className="text-sm text-foreground-muted">{t.loadingEditor}</p>
      </DialogContent>
    </Dialog>
  );
}

// The editor and its PDF engine load only when a CV opens.
const CvEditorDialog = dynamic(() => import("@/components/career/cv-editor/cv-editor-dialog"), { ssr: false, loading: () => <EditorLoading /> });

/** A failed chunk load shows a message with Try again instead of breaking the section. */
class EditorBoundary extends Component<{ children: ReactNode; fallback: (retry: () => void) => ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback(() => this.setState({ failed: false })) : this.props.children;
  }
}

/**
 * CV (owner request, 13 December 2026; editor 14 December 2026): one card per role with its English and Czech
 * versions side by side. Open edits a version in the CV editor; Download PDF makes the PDF in this browser from the
 * saved content. A Google Docs link is only a reference; no Google API is called.
 */
export function CvPanel({ isPreview = false }: { isPreview?: boolean }) {
  const { lang } = useLang();
  const t = cvStrings[lang];
  const te = cvEditorStrings[lang];
  const toast = useToast();
  const confirm = useConfirmation();
  const { versions, loading, failed, refetch, save, create, saveContent, remove } = useCvVersions(isPreview);
  const settingsLinks = useCvLinks();
  const [dialog, setDialog] = useState<CvDialogStart | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [preparing, setPreparing] = useState<string | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const roles = useMemo(() => groupCvByRole(versions), [versions]);
  const oldLinks = useMemo(() => unusedSettingsCvLinks({ en: settingsLinks.en, cs: settingsLinks.cs }, versions), [settingsLinks.en, settingsLinks.cs, versions]);
  const editingVersion = editing ? versions.find((version) => version.id === editing) ?? null : null;

  function remember() {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
  function returnFocus() {
    // Radix returns focus to the trigger, but a trigger can be gone after a save (the empty state, a new card).
    requestAnimationFrame(() => { if (opener.current?.isConnected) opener.current.focus(); });
  }

  function openDialog(start: CvDialogStart) {
    remember();
    setDialog(start);
  }
  function openEditor(version: CvVersion) {
    remember();
    setEditing(version.id);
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

  async function download(version: CvVersion) {
    const read = version.content == null ? null : readCvContent(version.content);
    if (!read?.ok || preparing) return;
    setPreparing(version.id);
    try {
      const [{ downloadCvPdf }, { loadCvAssets, missingCvAssets }] = await Promise.all([import("@/components/career/cv-pdf/render"), import("@/components/career/cv-pdf/assets")]);
      const { assets, missing } = await loadCvAssets(read.content, isPreview);
      // A PDF with an empty photo box is never made without asking; pressing Download PDF again retries the load.
      const absent = missingCvAssets(read.content, missing);
      if (absent.length > 0) {
        const anyway = await confirm({
          title: te.assetsMissingTitle,
          description: te.assetsMissing(listWords(absent.map((kind) => te.assetName[kind]), te.and)),
          confirmLabel: te.downloadAnyway,
          cancelLabel: t.cancel,
        });
        if (!anyway) return;
      }
      await downloadCvPdf({ content: read.content, assets, language: version.language, role: version.role }, cvFileName(version.role, version.language));
    } catch {
      toast.err(t.pdfFailed);
    } finally {
      setPreparing(null);
    }
  }

  const addButton = (
    <Button onClick={() => openDialog({})}>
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
            <Button variant="outline" size="sm" onClick={() => openDialog({ language: link.language, link: link.url })}>{t.addAsVersion}</Button>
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
              <CvRoleCard
                key={group.key}
                group={group}
                preparing={preparing}
                onAdd={(language) => openDialog({ role: group.role, language })}
                onOpen={openEditor}
                onDownload={(version) => void download(version)}
                onDetails={(version) => openDialog({ version })}
                onRemove={(version) => void confirmRemove(version)}
              />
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
          onCreate={async (input) => {
            const row = await create(input);
            toast.ok(t.saved);
            // A version with content opens in the editor at once; a link from Settings waits for its first Edit.
            if (input.content !== null) setEditing(row.id);
          }}
          onClose={() => {
            setDialog(null);
            returnFocus();
          }}
        />
      )}
      {editingVersion && (
        <EditorBoundary
          key={editingVersion.id}
          fallback={(retry) => (
            <Dialog open onOpenChange={(open) => { if (!open) { setEditing(null); returnFocus(); } }}>
              <DialogContent className="max-w-sm">
                <DialogTitle>{t.title}</DialogTitle>
                <DialogDescription>{te.editorFailed}</DialogDescription>
                <Button variant="outline" size="sm" className="mt-4" onClick={retry}>{te.retry}</Button>
              </DialogContent>
            </Dialog>
          )}
        >
          <CvEditorDialog
            version={editingVersion}
            versions={versions}
            isPreview={isPreview}
            saveContent={saveContent}
            create={create}
            reload={async (id) => {
              if (isPreview) return versions.find((version) => version.id === id) ?? null;
              const result = await refetch();
              return result.data?.find((version) => version.id === id) ?? null;
            }}
            onClose={() => {
              setEditing(null);
              returnFocus();
            }}
          />
        </EditorBoundary>
      )}
    </div>
  );
}

type CardState = "readable" | "linkOnly" | "unreadable";
const cardState = (version: CvVersion): CardState => (version.content == null ? "linkOnly" : readCvContent(version.content).ok ? "readable" : "unreadable");

function CvRoleCard({
  group,
  preparing,
  onAdd,
  onOpen,
  onDownload,
  onDetails,
  onRemove,
}: {
  group: CvRole;
  preparing: string | null;
  onAdd: (language: CvLanguage) => void;
  onOpen: (version: CvVersion) => void;
  onDownload: (version: CvVersion) => void;
  onDetails: (version: CvVersion) => void;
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
          const state = version ? cardState(version) : null;
          const docsUrl = version ? cvEditUrl(version.doc_url) : null;
          const busy = !!version && preparing === version.id;
          return (
            <section key={language} aria-label={`${group.role}, ${languageName}`} className="min-w-0 space-y-2.5 px-4 py-3.5 sm:px-[18px]" data-testid={`cv-${language}`}>
              <p className="text-xs font-semibold uppercase tracking-wide text-foreground-muted">{languageName}</p>
              {version ? (
                <>
                  {state === "linkOnly" ? (
                    <div className="space-y-1">
                      <p className="text-sm font-medium">{t.noContent}</p>
                      <p className="text-xs text-foreground-muted">{t.noContentHint}</p>
                    </div>
                  ) : state === "unreadable" ? (
                    <p role="note" className="text-sm text-foreground-muted">{t.unreadable}</p>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    {state === "linkOnly" ? (
                      <Button variant="subtle" size="sm" onClick={() => onOpen(version)} aria-label={t.startLabel(group.role, languageName)}>
                        <Pencil aria-hidden />
                        {t.start}
                      </Button>
                    ) : (
                      <>
                        <Button variant="subtle" size="sm" onClick={() => onOpen(version)} aria-label={t.openLabel(group.role, languageName)}>
                          <FileText aria-hidden />
                          {t.open}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => onDownload(version)}
                          disabled={state !== "readable" || (!!preparing && !busy) || busy}
                          aria-busy={busy || undefined}
                          aria-label={busy ? undefined : t.pdfLabel(group.role, languageName)}
                        >
                          <Download aria-hidden />
                          {busy ? t.pdfPreparing : t.pdf}
                        </Button>
                      </>
                    )}
                  </div>
                  {docsUrl && (
                    <a
                      href={docsUrl}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={t.docsReferenceLabel(group.role, languageName)}
                      className="focus-ring inline-flex min-h-11 items-center gap-1 rounded-sm text-xs text-foreground-muted underline-offset-4 hover:text-foreground hover:underline md:min-h-0"
                    >
                      {t.docsReference}
                      <ExternalLink className="size-3" aria-hidden />
                    </a>
                  )}
                  {version.note && <p className="break-words text-xs text-foreground-muted">{version.note}</p>}
                  <div className="flex flex-wrap gap-1">
                    <Button variant="ghost" size="sm" className="-ml-2" onClick={() => onDetails(version)} aria-label={t.detailsLabel(group.role, languageName)}>{t.details}</Button>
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
