"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { AlertTriangle, CheckCircle2, Copy, Download, ExternalLink, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useConfirmation } from "@/components/ui/confirmation-dialog";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SimpleSelect } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { checkCvIcon, checkCvPhoto, cvAssetKeys, loadCvAssets, missingCvAssets, uploadCvIcon, uploadCvPhoto, type CvAssetKind } from "@/components/career/cv-pdf/assets";
import type { CvAssets } from "@/components/career/cv-pdf/cv-pdf-document";
import { downloadCvPdf, prepareCvFonts, renderCvPdf } from "@/components/career/cv-pdf/render";
import { cvFileName, readCvContent, type CvContent, type CvIssue } from "@/lib/cv-content";
import { contentEquals, cvFieldId, cvReducer, emptyCvContent, fromEditContent, profileIconKey, toEditContent, type CvAction, type CvEditContent } from "@/lib/cv-edit";
import { layoutCv, type CvFit, type CvHeaderField, type CvMeasurer } from "@/lib/cv-layout/layout";
import { CV_LANGUAGES, CV_ROLE_MAX, CvSaveConflict, cvEditUrl, foldRole, isDuplicateCvError, nextSortOrder, type CvCreateInput, type CvLanguage, type CvVersion } from "@/lib/cv-versions";
import { useLang } from "@/lib/i18n";
import { cvStrings } from "@/lib/i18n/sections/cv";
import { cvEditorStrings, listWords, type CvEditorStrings } from "@/lib/i18n/sections/cv-editor";
import { cn } from "@/lib/utils";
import { CvEditorForm, type CvPictureState, type CvProfile } from "./cv-editor-form";
import { CvFormContext, fieldPathOf, issueMessage, type CvFormApi } from "./cv-form-kit";
import { CvPreview } from "./cv-preview";
import { clearCvDraft, readCvDraft, useCvDraftWriter, type CvDraft } from "./use-cv-draft";

export type CvEditorDialogProps = {
  version: CvVersion;
  versions: readonly CvVersion[];
  isPreview: boolean;
  onClose: () => void;
  saveContent: (id: string, content: CvContent, expectedUpdatedAt: string | null) => Promise<CvVersion>;
  create: (input: CvCreateInput) => Promise<CvVersion>;
  /** The version as stored now, read again after a conflict. */
  reload: (id: string) => Promise<CvVersion | null>;
};

type Alert = "fix" | "saveFailed" | "conflict" | "downloadFailed" | null;
/** An upload of the photo or an icon: running, or the error it left. */
type Upload = Omit<CvPictureState, "url">;
const IDLE: Upload = { uploading: false, error: null };

/**
 * The CV editor (owner request, 14 December 2026): the form on the left, the PDF exactly as it downloads on the right
 * (tabs on phones). Loaded lazily with its PDF engine; it saves only through the guarded `saveContent`.
 */
export default function CvEditorDialog({ version, versions, isPreview, onClose, saveContent, create, reload }: CvEditorDialogProps) {
  const { lang } = useLang();
  const t = cvEditorStrings[lang];
  const tc = cvStrings[lang];
  const toast = useToast();
  const confirm = useConfirmation();
  const ids = useId();

  const [current, setCurrent] = useState(version);
  const [initial] = useState(() => (version.content == null ? null : readCvContent(version.content)));
  const [saved, setSaved] = useState<CvContent | null>(initial?.ok ? initial.content : null);
  const [loadedAt, setLoadedAt] = useState(version.updated_at);
  const [edit, setEdit] = useState<CvEditContent | null>(() => (initial?.ok ? toEditContent(initial.content) : null));
  const [draft, setDraft] = useState<CvDraft | null>(() => {
    const found = readCvDraft(version.id);
    if (!found) return null;
    if (initial?.ok && contentEquals(found.content, initial.content)) return null;
    return initial === null || initial.ok ? found : null;
  });

  const [measurer, setMeasurer] = useState<CvMeasurer | null>(null);
  const [fontsFailed, setFontsFailed] = useState(false);
  const [fontAttempt, setFontAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    prepareCvFonts()
      .then((ready) => live && setMeasurer(ready))
      .catch(() => live && setFontsFailed(true));
    return () => {
      live = false;
    };
  }, [fontAttempt]);

  const dispatch = useCallback((action: CvAction) => setEdit((state) => (state ? cvReducer(state, action) : state)), []);
  const content = useMemo(() => (edit ? fromEditContent(edit) : null), [edit]);
  const dirty = content !== null && (saved === null || !contentEquals(content, saved));
  const read = useMemo(() => (content ? readCvContent(content) : null), [content]);
  const errors = useMemo(() => {
    const map = new Map<string, string>();
    if (read && !read.ok) for (const issue of read.issues) if (!map.has(fieldPathOf(issue.path))) map.set(fieldPathOf(issue.path), issueMessage(issue, t));
    return map;
  }, [read, t]);
  const layout = useMemo(() => (content && measurer ? layoutCv(content, measurer) : null), [content, measurer]);

  const [assets, setAssets] = useState<CvAssets>({});
  const [missing, setMissing] = useState<string[]>([]);
  const assetKey = content ? cvAssetKeys(content).join("|") : "";
  useEffect(() => {
    if (!content) return;
    let live = true;
    void loadCvAssets(content, isPreview).then((result) => {
      if (!live) return;
      setAssets(result.assets);
      setMissing(result.missing);
    });
    return () => {
      live = false;
    };
    // Only a new key needs a load; text edits keep the same images.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetKey, isPreview]);

  const renderInput = useMemo(
    () => (content ? { content, assets, language: current.language, role: current.role } : null),
    [content, assets, current.language, current.role],
  );

  useCvDraftWriter(current.id, content, dirty, loadedAt);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const [attempted, setAttempted] = useState(false);
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set());
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [announcement, setAnnouncement] = useState("");
  const [alert, setAlert] = useState<Alert>(null);
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [photo, setPhoto] = useState<Upload>(IDLE);
  const [icons, setIcons] = useState<Record<CvProfile, Upload>>({ linkedin: IDLE, github: IDLE });
  const [tab, setTab] = useState<"edit" | "preview">("edit");
  const [saveAsOpen, setSaveAsOpen] = useState(false);

  const focusLater = useCallback((id: string, options?: { end?: boolean }) => {
    requestAnimationFrame(() => {
      const element = document.getElementById(id);
      if (!element) return;
      element.focus();
      if (options?.end && (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)) element.setSelectionRange(element.value.length, element.value.length);
      element.scrollIntoView?.({ block: "nearest" });
    });
  }, []);

  const api = useMemo<CvFormApi>(() => ({
    t,
    dispatch,
    errorFor: (path) => (attempted || touched.has(path) ? errors.get(path) ?? null : null),
    touch: (path) => setTouched((before) => (before.has(path) ? before : new Set(before).add(path))),
    announce: setAnnouncement,
    confirm,
    expanded,
    toggle: (blockId, open) => setExpanded((before) => {
      const next = new Set(before);
      if (open ?? !next.has(blockId)) next.add(blockId);
      else next.delete(blockId);
      return next;
    }),
    focusLater,
  }), [t, dispatch, attempted, touched, errors, confirm, expanded, focusLater]);

  /** Shows the marked fields and moves to the first one, opening its job or school and the Edit tab. */
  function showProblems(issues: CvIssue[]) {
    setAttempted(true);
    setAlert("fix");
    const path = fieldPathOf(issues[0].path);
    const block = /^sections\.(\d+)\.blocks\.(\d+)/.exec(path);
    if (block && edit) {
      const entry = edit.sections[Number(block[1])]?.blocks[Number(block[2])];
      if (entry) setExpanded((before) => new Set(before).add(entry.id));
    }
    setTab("edit");
    focusLater(cvFieldId(path));
  }

  async function save(overwrite = false) {
    if (!content || saving) return;
    const check = readCvContent(content);
    if (!check.ok) return showProblems(check.issues);
    setSaving(true);
    setAlert(null);
    try {
      const row = await saveContent(current.id, content, overwrite ? null : loadedAt);
      setCurrent(row);
      setSaved(content);
      setLoadedAt(row.updated_at);
      clearCvDraft(row.id);
      toast.ok(t.saved);
    } catch (error) {
      setAlert(error instanceof CvSaveConflict ? "conflict" : "saveFailed");
    } finally {
      setSaving(false);
    }
  }

  async function loadSavedOne() {
    const ok = await confirm({ title: t.discardTitle, description: t.discardBody, confirmLabel: t.discard, cancelLabel: t.keepEditing, destructive: true });
    if (!ok) return;
    const row = await reload(current.id).catch(() => null);
    const stored = row?.content == null ? null : readCvContent(row.content);
    if (!row || !stored?.ok) {
      setAlert("saveFailed");
      return;
    }
    setCurrent(row);
    setSaved(stored.content);
    setLoadedAt(row.updated_at);
    setEdit(toEditContent(stored.content));
    clearCvDraft(row.id);
    setAlert(null);
  }

  async function download() {
    if (!content || downloading) return;
    const check = readCvContent(content);
    if (!check.ok) return showProblems(check.issues);
    setDownloading(true);
    setAlert(null);
    try {
      const loaded = await loadCvAssets(content, isPreview);
      // The status line and the preview follow this load, so a retry that works clears the warning.
      setAssets(loaded.assets);
      setMissing(loaded.missing);
      // A PDF with an empty photo box or icon place is never made without asking; Download PDF again retries.
      const absent = missingCvAssets(content, loaded.missing);
      if (absent.length > 0) {
        const anyway = await confirm({ title: t.assetsMissingTitle, description: t.assetsMissing(listWords(absent.map((kind) => t.assetName[kind]), t.and)), confirmLabel: t.downloadAnyway, cancelLabel: t.cancel });
        if (!anyway) return;
      }
      await downloadCvPdf({ content, assets: loaded.assets, language: current.language, role: current.role }, cvFileName(current.role, current.language));
    } catch {
      setAlert("downloadFailed");
    } finally {
      setDownloading(false);
    }
  }

  /** A new version is created from the editor's content, so it has to pass the same check as Save. */
  function openSaveAs() {
    if (!content) return;
    const check = readCvContent(content);
    if (!check.ok) return showProblems(check.issues);
    setSaveAsOpen(true);
  }

  async function changePhoto(file: File | null) {
    if (!file) {
      dispatch({ type: "setPhoto", key: null });
      return;
    }
    const problem = checkCvPhoto(file);
    if (problem) {
      setPhoto({ uploading: false, error: problem === "photo-too-big" ? t.photoTooBig : t.photoType });
      return;
    }
    setPhoto({ uploading: true, error: null });
    try {
      const key = await uploadCvPhoto(file, isPreview);
      dispatch({ type: "setPhoto", key });
      setPhoto({ uploading: false, error: null });
    } catch (error) {
      setPhoto({ uploading: false, error: error instanceof Error && error.message === "photo-unreadable" ? t.photoType : t.photoFailed });
    }
  }

  async function changeIcon(field: CvProfile, file: File | null) {
    const show = (state: Upload) => setIcons((before) => ({ ...before, [field]: state }));
    if (!file) {
      dispatch({ type: "setProfileIcon", field, key: null });
      show(IDLE);
      return;
    }
    const problem = checkCvIcon(file);
    if (problem) {
      show({ uploading: false, error: problem === "icon-too-big" ? t.iconTooBig : t.iconType });
      return;
    }
    show({ uploading: true, error: null });
    try {
      const key = await uploadCvIcon(file, isPreview);
      dispatch({ type: "setProfileIcon", field, key });
      show(IDLE);
    } catch (error) {
      show({ uploading: false, error: error instanceof Error && error.message === "icon-unreadable" ? t.iconType : t.iconFailed });
    }
  }

  async function requestClose() {
    if (saving) return;
    if (dirty) {
      const ok = await confirm({ title: t.discardTitle, description: t.discardBody, confirmLabel: t.discard, cancelLabel: t.keepEditing, destructive: true });
      if (!ok) return;
      clearCvDraft(current.id);
    }
    onClose();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "s") {
      event.preventDefault();
      if (edit && !saveAsOpen) void save();
    }
  }

  const languageName = tc.languageNames[current.language];
  const docsUrl = cvEditUrl(current.doc_url);
  const photoKey = content?.header.photo?.storageKey ?? null;
  const picture = (state: Upload, key: string | null | undefined): CvPictureState => ({ ...state, url: key ? assets[key] ?? null : null });
  const absentAssets = useMemo(() => (content ? missingCvAssets(content, missing) : []), [content, missing]);
  const defaultIcons = useMemo(() => ({ linkedin: profileIconKey(versions.map((row) => row.content), "linkedin"), github: profileIconKey(versions.map((row) => row.content), "github") }), [versions]);
  const ready = !!measurer && !!edit && !!content && !!renderInput && !!layout;
  // "Fix the marked fields" goes away by itself once nothing is left to fix.
  const shownAlert = alert === "fix" && read?.ok ? null : alert;

  const toolbar = (where: "header" | "bar") => (
    <div className={cn("flex flex-wrap items-center gap-2", where === "bar" && "w-full [&>button]:flex-1")}>
      <Button type="button" variant="outline" onClick={() => void download()} disabled={downloading || !ready} aria-busy={downloading || undefined}>
        <Download aria-hidden />
        {downloading ? t.downloading : t.download}
      </Button>
      {where === "header" && (
        <Button type="button" variant="ghost" onClick={openSaveAs} disabled={!ready || saving}>
          {t.saveAs}
        </Button>
      )}
      <Button type="button" onClick={() => void save()} disabled={saving || !ready} aria-busy={saving || undefined}>
        <Save aria-hidden />
        {saving ? t.saving : t.save}
      </Button>
    </div>
  );

  const phase = fontsFailed ? "failed" : initial && !initial.ok ? "invalid" : !edit ? "start" : ready ? "edit" : "loading";
  // Focus moves to the first useful control once it exists: Name, the first start choice, or the copy button.
  const focusedPhase = useRef<string | null>(null);
  useEffect(() => {
    if (phase === "loading" || phase === "failed" || focusedPhase.current === phase) return;
    focusedPhase.current = phase;
    if (phase === "edit") focusLater(cvFieldId("header.name"));
    else requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-cv-autofocus]")?.focus());
  }, [phase, focusLater]);

  // Starting a CV or reading one that cannot be opened needs no preview, so the dialog stays small.
  const compact = phase === "start" || phase === "invalid" || phase === "failed";

  let body: React.ReactNode;
  if (fontsFailed) {
    body = (
      <div role="alert" className="flex flex-wrap items-center gap-3 p-5 text-sm">
        <span>{t.editorFailed}</span>
        <Button type="button" variant="outline" size="sm" onClick={() => { setFontsFailed(false); setFontAttempt((value) => value + 1); }}>{t.retry}</Button>
      </div>
    );
  } else if (initial && !initial.ok) {
    body = <InvalidView raw={version.content} issues={initial.issues} t={t} onCopied={(ok) => (ok ? toast.ok(t.copied) : toast.err(t.copyFailed))} />;
  } else if (!edit) {
    body = <StartView current={current} versions={versions} t={t} tc={tc} onStart={(chosen) => setEdit(toEditContent(chosen))} />;
  } else if (!measurer || !content || !renderInput || !layout) {
    body = <p role="status" className="p-5 text-sm text-foreground-muted">{t.loadingEditor}</p>;
  } else {
    body = (
      <>
        <div role="tablist" aria-label={t.tabs} className="flex gap-1 border-b border-border px-3 py-1.5 lg:hidden" onKeyDown={(event) => {
          const next = event.key === "ArrowRight" || event.key === "End" ? "preview" : event.key === "ArrowLeft" || event.key === "Home" ? "edit" : null;
          if (!next) return;
          event.preventDefault();
          setTab(next);
          document.getElementById(`${ids}-${next}-tab`)?.focus();
        }}>
          {(["edit", "preview"] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              id={`${ids}-${value}-tab`}
              aria-controls={`${ids}-${value}-panel`}
              aria-selected={tab === value}
              tabIndex={tab === value ? 0 : -1}
              onClick={() => setTab(value)}
              className={cn("focus-ring min-h-11 flex-1 rounded px-3 text-sm font-medium md:min-h-8", tab === value ? "bg-accent text-foreground" : "text-foreground-muted hover:text-foreground")}
            >
              {value === "edit" ? t.tabEdit : t.tabPreview}
            </button>
          ))}
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] lg:grid-cols-[minmax(24rem,1fr)_minmax(0,1.2fr)]">
          <div
            role="tabpanel"
            id={`${ids}-edit-panel`}
            aria-labelledby={`${ids}-edit-tab`}
            className={cn("relative min-h-0 overflow-y-auto overscroll-contain p-3 [scroll-padding-bottom:5rem] sm:p-4 lg:block lg:[scroll-padding-bottom:1rem]", tab === "edit" ? "block" : "hidden")}
          >
            <CvFormContext.Provider value={api}>
              <CvEditorForm
                content={edit}
                language={current.language}
                photo={picture(photo, photoKey)}
                onPhoto={(file) => void changePhoto(file)}
                icons={{ linkedin: picture(icons.linkedin, edit.header.linkedin?.iconKey), github: picture(icons.github, edit.header.github?.iconKey) }}
                onIcon={(field, file) => void changeIcon(field, file)}
                defaultIcons={defaultIcons}
              />
            </CvFormContext.Provider>
            <Button type="button" variant="ghost" className="mt-4 lg:hidden" onClick={openSaveAs} disabled={saving}>
              {t.saveAs}
            </Button>
          </div>
          <div
            role="tabpanel"
            id={`${ids}-preview-panel`}
            aria-labelledby={`${ids}-preview-tab`}
            className={cn("min-h-0 min-w-0 flex-col border-border lg:flex lg:border-l", tab === "preview" ? "flex" : "hidden")}
          >
            <CvPreview input={renderInput} render={renderCvPdf} t={t} />
          </div>
        </div>
        <div className="border-t border-border bg-surface-elevated px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">{toolbar("bar")}</div>
      </>
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && void requestClose()}>
      <DialogContent
        onKeyDown={onKeyDown}
        // Without a preview the description about it would be wrong, so a compact dialog has none.
        {...(compact ? { "aria-describedby": undefined } : {})}
        onOpenAutoFocus={(event) => {
          // The dialog itself holds focus until the editor is ready; then the effect above moves it.
          event.preventDefault();
          (event.currentTarget as HTMLElement | null)?.focus();
        }}
        className={cn(
          "flex flex-col gap-0 p-0",
          compact ? "max-w-2xl" : [
          "overflow-hidden max-md:!inset-0 max-md:!h-dvh max-md:!max-h-none max-md:!w-full max-md:!max-w-none max-md:!translate-x-0 max-md:!translate-y-0 max-md:rounded-none max-md:border-0",
          "md:h-[calc(100dvh-2rem)] md:max-h-none md:w-[calc(100vw-2rem)] md:max-w-none lg:h-[calc(100dvh-3rem)] lg:w-[calc(100vw-3rem)] lg:max-w-[110rem]"],
        )}
        data-testid="cv-editor"
      >
        <div className="space-y-2 border-b border-border py-3 pr-14 pl-4 lg:pl-5">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
            <div className="min-w-0 space-y-1">
              <DialogTitle className="break-words">{t.title(current.role, languageName)}</DialogTitle>
              {!compact && <DialogDescription>{t.description}</DialogDescription>}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-foreground-muted">
                {edit && (
                  <span className="inline-flex items-center gap-1.5" data-testid="cv-save-state">
                    {dirty ? <span className="size-2 rounded-full bg-warning" aria-hidden /> : <CheckCircle2 className="size-3.5 text-success" aria-hidden />}
                    {dirty ? t.unsaved : t.allSaved}
                  </span>
                )}
                {docsUrl && (
                  <a href={docsUrl} target="_blank" rel="noreferrer" className="focus-ring inline-flex min-h-11 items-center gap-1 rounded-sm underline-offset-4 hover:text-foreground hover:underline md:min-h-0">
                    {t.docsReference}
                    <ExternalLink className="size-3" aria-hidden />
                  </a>
                )}
              </div>
            </div>
            {edit && <div className="hidden lg:block">{toolbar("header")}</div>}
          </div>
          {layout && <CvFitStatus fit={layout.fit} absent={absentAssets} t={t} />}
          {draft && !(initial && !initial.ok) && (
            <div className="flex flex-wrap items-center gap-2 rounded-md border border-information/30 bg-information-soft px-3 py-2 text-sm" role="status">
              <span className="mr-auto">{t.draftFound}</span>
              {/* The draft saves against the version it was made from, so a save made elsewhere since then is a conflict. */}
              <Button type="button" size="sm" variant="outline" onClick={() => { setEdit(toEditContent(draft.content)); setLoadedAt(draft.baseUpdatedAt); setDraft(null); }}>{t.draftContinue}</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => { clearCvDraft(current.id); setDraft(null); }}>{t.draftDiscard}</Button>
            </div>
          )}
          {shownAlert && (
            <div role="alert" className="flex flex-wrap items-center gap-2 rounded-md border border-destructive/30 bg-destructive-soft px-3 py-2 text-sm">
              <AlertTriangle className="size-4 shrink-0 text-destructive" aria-hidden />
              <span className="mr-auto">{shownAlert === "fix" ? t.fixFirst : shownAlert === "conflict" ? t.conflict : shownAlert === "downloadFailed" ? t.downloadFailed : t.saveFailed}</span>
              {shownAlert === "saveFailed" && <Button type="button" size="sm" variant="outline" onClick={() => void save()}>{t.retry}</Button>}
              {shownAlert === "conflict" && (
                <>
                  <Button type="button" size="sm" variant="outline" onClick={() => void save(true)}>{t.overwrite}</Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => void loadSavedOne()}>{t.loadSaved}</Button>
                </>
              )}
            </div>
          )}
        </div>
        <p className="sr-only" role="status" aria-live="polite" data-testid="cv-announcement">{announcement}</p>
        {body}
        {saveAsOpen && content && (
          <SaveAsDialog
            versions={versions}
            current={current}
            t={t}
            tc={tc}
            onClose={() => setSaveAsOpen(false)}
            onCreate={async (role, language) => {
              const row = await create({ role, language, doc_url: null, note: "", sort_order: nextSortOrder(versions, role), content });
              clearCvDraft(current.id);
              setCurrent(row);
              setSaved(content);
              setLoadedAt(row.updated_at);
              setDraft(null);
              toast.ok(t.created);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

const HEADER_FIELD_LABEL: Record<CvHeaderField, (t: CvEditorStrings) => string> = {
  name: (t) => t.name,
  headline1: (t) => t.headline(1),
  headline2: (t) => t.headline(2),
  email: (t) => t.email,
  phone: (t) => t.phone,
  location: (t) => t.location,
  website: (t) => t.website,
  linkedin: (t) => t.linkedin,
  github: (t) => t.github,
};

/** Whether the page fits and what would print badly, with an icon and words, never colour alone. */
function CvFitStatus({ fit, absent, t }: { fit: CvFit; absent: readonly CvAssetKind[]; t: CvEditorStrings }) {
  const warnings = [
    ...fit.headerTooWide.map((field) => t.headerTooWide(HEADER_FIELD_LABEL[field](t))),
    ...fit.rowsTooWide.map((row) => t.rowTooWide(row.name)),
    ...(fit.missingGlyphs.length > 0 ? [t.missingGlyphs(fit.missingGlyphs.join(" "))] : []),
    ...absent.map((kind) => (kind === "photo" ? t.photoMissing : t.iconMissing(t[kind]))),
  ];
  return (
    <div role="status" aria-live="polite" className="space-y-1.5 text-sm" data-testid="cv-fit">
      {fit.fits ? (
        <p className="flex items-start gap-1.5 text-foreground-muted">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
          <span>{t.fitOk} {t.fitRoom(fit.roomLines)}</span>
        </p>
      ) : (
        <p className="flex items-start gap-1.5 rounded-md border border-warning/40 bg-warning-soft px-3 py-2 text-foreground">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          <span>
            {t.overflow(fit.overflow?.sectionTitle?.trim() || t.untitledSection)} {fit.overflow ? t.overflowBy(fit.overflow.linesOver) : null}
          </span>
        </p>
      )}
      {warnings.map((text) => (
        <p key={text} className="flex items-start gap-1.5 text-foreground">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          <span className="break-words">{text}</span>
        </p>
      ))}
    </div>
  );
}

/** A version with no content yet: start from the empty template or a copy of another readable version. */
function StartView({ current, versions, t, tc, onStart }: { current: CvVersion; versions: readonly CvVersion[]; t: CvEditorStrings; tc: typeof cvStrings.en; onStart: (content: CvContent) => void }) {
  const ids = useId();
  const sources = useMemo(() => {
    const role = foldRole(current.role);
    return versions
      .filter((row) => row.id !== current.id)
      .flatMap((row) => {
        const read = row.content == null ? null : readCvContent(row.content);
        return read?.ok ? [{ row, content: read.content }] : [];
      })
      .sort((a, b) => Number(foldRole(b.row.role) === role) - Number(foldRole(a.row.role) === role));
  }, [current, versions]);
  const [choice, setChoice] = useState(() => {
    const other = sources.find((source) => foldRole(source.row.role) === foldRole(current.role));
    return other ? other.row.id : "empty";
  });
  return (
    <form
      className="max-w-xl space-y-4 overflow-y-auto p-4 sm:p-5"
      onSubmit={(event) => {
        event.preventDefault();
        const source = sources.find((entry) => entry.row.id === choice);
        onStart(source ? structuredClone(source.content) : emptyCvContent(current.language));
      }}
    >
      <fieldset className="space-y-3">
        <legend className="text-base font-semibold">{t.startTitle}</legend>
        <p className="text-sm text-foreground-muted">{t.startBody}</p>
        {[{ id: "empty", label: t.startEmpty, hint: t.startEmptyHint }, ...sources.map((source) => ({ id: source.row.id, label: t.startCopy(source.row.role, tc.languageBadge[source.row.language]), hint: null }))].map((option, index) => (
          <label key={option.id} className="flex cursor-pointer items-start gap-3 rounded-md border border-border bg-surface px-3 py-2.5 has-[:checked]:border-primary/50 has-[:checked]:bg-surface-selected">
            <input
              type="radio"
              name={`${ids}-start`}
              value={option.id}
              checked={choice === option.id}
              onChange={() => setChoice(option.id)}
              className="mt-0.5 size-4 accent-[var(--color-primary)]"
              {...(index === 0 ? { "data-cv-autofocus": true } : {})}
            />
            <span className="min-w-0 space-y-0.5">
              <span className="block text-sm font-medium break-words">{option.label}</span>
              {option.hint && <span className="block text-xs text-foreground-muted">{option.hint}</span>}
            </span>
          </label>
        ))}
      </fieldset>
      <Button type="submit">{t.startButton}</Button>
    </form>
  );
}

/** Stored content that is not a valid CV: nothing is shown or changed, only copied out. */
function InvalidView({ raw, issues, t, onCopied }: { raw: unknown; issues: CvIssue[]; t: CvEditorStrings; onCopied: (ok: boolean) => void }) {
  return (
    <div className="space-y-4 overflow-y-auto p-4 sm:p-5">
      <div className="space-y-1">
        <h3 className="text-base font-semibold">{t.invalidTitle}</h3>
        <p className="max-w-prose text-sm text-foreground-muted">{t.invalidBody}</p>
      </div>
      <div className="space-y-1.5">
        <h4 className="text-sm font-medium">{t.invalidIssues}</h4>
        <ul className="max-h-64 space-y-1 overflow-y-auto rounded-md border border-border bg-surface-inset p-3 font-mono text-xs">
          {issues.slice(0, 50).map((issue, index) => (
            <li key={index} className="break-all">{issue.path || "(root)"} {issueText(issue, t)}</li>
          ))}
        </ul>
      </div>
      <Button
        type="button"
        variant="outline"
        data-cv-autofocus
        onClick={() => {
          navigator.clipboard.writeText(JSON.stringify(raw, null, 2)).then(() => onCopied(true), () => onCopied(false));
        }}
      >
        <Copy aria-hidden />
        {t.copyStored}
      </Button>
    </div>
  );
}

function issueText(issue: CvIssue, t: CvEditorStrings): string {
  switch (issue.code) {
    case "version":
      return t.issue.version(issue.value ?? "");
    case "tooLong":
      return t.issue.tooLong(issue.max ?? 0);
    case "tooMany":
      return t.issue.tooMany(issue.max ?? 0);
    case "inlineLink":
      return t.issue.inlineLink(issue.value ?? "");
    default:
      return t.issue[issue.code];
  }
}

/** A new version from the editor's content: another role, or the same role in the other language. */
function SaveAsDialog({
  versions,
  current,
  t,
  tc,
  onClose,
  onCreate,
}: {
  versions: readonly CvVersion[];
  current: CvVersion;
  t: CvEditorStrings;
  tc: typeof cvStrings.en;
  onClose: () => void;
  onCreate: (role: string, language: CvLanguage) => Promise<void>;
}) {
  const ids = useId();
  const [role, setRole] = useState(current.role);
  const [language, setLanguage] = useState<CvLanguage>(current.language === "en" ? "cs" : "en");
  const [attempted, setAttempted] = useState(false);
  const [creating, setCreating] = useState(false);
  const [failed, setFailed] = useState<"duplicate" | "other" | null>(null);
  const roles = [...new Set(versions.map((row) => row.role.trim()))];
  const trimmed = role.trim();
  const roleError = !trimmed ? tc.roleMissing : trimmed.length > CV_ROLE_MAX ? tc.roleLong : null;
  const duplicate = !!trimmed && versions.some((row) => row.language === language && foldRole(row.role) === foldRole(trimmed));
  const createButton = useRef<HTMLButtonElement>(null);

  async function submit() {
    setAttempted(true);
    setFailed(null);
    if (roleError || duplicate || creating) return;
    setCreating(true);
    try {
      await onCreate(trimmed, language);
      onClose();
    } catch (error) {
      setFailed(isDuplicateCvError(error) ? "duplicate" : "other");
    } finally {
      setCreating(false);
    }
  }

  const showRole = attempted && !!roleError;
  const showDuplicate = (attempted && duplicate) || failed === "duplicate";
  return (
    <Dialog open onOpenChange={(open) => !open && !creating && onClose()}>
      <DialogContent className="max-w-md">
        <DialogTitle>{t.saveAsTitle}</DialogTitle>
        <DialogDescription className="mt-1">{t.saveAsHint}</DialogDescription>
        <form
          noValidate
          className="mt-4 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor={`${ids}-role`}>{tc.role}</Label>
            <Input
              id={`${ids}-role`}
              list={`${ids}-roles`}
              autoComplete="off"
              maxLength={CV_ROLE_MAX + 20}
              value={role}
              onChange={(event) => setRole(event.target.value)}
              aria-invalid={showRole || undefined}
              aria-describedby={showRole ? `${ids}-role-error` : undefined}
              className="text-base md:text-[13px]"
            />
            <datalist id={`${ids}-roles`}>{roles.map((name) => <option key={name} value={name} />)}</datalist>
            {showRole && <p id={`${ids}-role-error`} className="text-xs text-destructive">{roleError}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${ids}-language`}>{tc.language}</Label>
            <SimpleSelect
              id={`${ids}-language`}
              value={language}
              onValueChange={(value) => setLanguage(value as CvLanguage)}
              options={CV_LANGUAGES.map((value) => ({ value, label: tc.languageNames[value] }))}
              aria-describedby={showDuplicate ? `${ids}-duplicate` : undefined}
              className="text-base md:text-[13px]"
            />
            {showDuplicate && <p id={`${ids}-duplicate`} className="text-xs text-destructive">{tc.duplicate[language]}</p>}
          </div>
          {failed === "other" && <p role="alert" className="text-sm text-destructive">{t.createFailed}</p>}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="ghost" onClick={onClose} disabled={creating}>{t.cancel}</Button>
            <Button ref={createButton} type="submit" disabled={creating}>{creating ? t.creating : t.create}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
