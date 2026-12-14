"use client";

import { useId, useRef, useState } from "react";
import { ImagePlus, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { SimpleSelect } from "@/components/ui/select";
import { CV_LIMITS, type CvBlockType } from "@/lib/cv-content";
import { cvFieldId, newSection, type CvEditContent } from "@/lib/cv-edit";
import type { CvLanguage } from "@/lib/cv-versions";
import { CV_ICON_TYPES, CV_PHOTO_TYPES } from "@/components/career/cv-pdf/assets";
import { CvField, ListLimit, useCvForm } from "./cv-form-kit";
import { CvSectionEditor } from "./cv-section-editor";

/** A picture of the header as the form shows it: its loaded `data:` URL, and an upload in progress or its error. */
export type CvPictureState = { url: string | null; uploading: boolean; error: string | null };
export type CvProfile = "linkedin" | "github";

/** The whole form in print order: the header, every section, then Add section. */
export function CvEditorForm({
  content,
  language,
  photo,
  onPhoto,
  icons,
  onIcon,
  defaultIcons,
}: {
  content: CvEditContent;
  language: CvLanguage;
  photo: CvPictureState;
  onPhoto: (file: File | null) => void;
  icons: Record<CvProfile, CvPictureState>;
  onIcon: (field: CvProfile, file: File | null) => void;
  defaultIcons: Record<CvProfile, string | null>;
}) {
  const api = useCvForm();
  const { t, dispatch } = api;
  const ids = useId();
  const header = content.header;
  const fileInput = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<CvBlockType>("experience");
  const sectionIds = content.sections.map((section) => section.id);

  return (
    <div className="space-y-5">
      <fieldset className="min-w-0 space-y-3 rounded-lg border border-border bg-surface p-3 sm:p-4">
        <legend className="px-1 text-sm font-semibold">{t.header}</legend>

        <div className="space-y-1.5">
          <p className="text-xs font-medium text-foreground-muted" id={`${ids}-photo`}>{t.photo}</p>
          <div className="flex flex-wrap items-center gap-3">
            {photo.url ? (
              // A data: URL of the owner's own photo; next/image adds nothing for it.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photo.url} alt={t.photoAlt} className="size-20 rounded-md border border-border object-cover" />
            ) : (
              <div className="flex size-20 items-center justify-center rounded-md border border-dashed border-border-strong bg-surface-inset text-foreground-subtle" aria-hidden>
                <ImagePlus className="size-5" />
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <input
                ref={fileInput}
                type="file"
                accept={CV_PHOTO_TYPES.join(",")}
                className="sr-only"
                tabIndex={-1}
                aria-hidden
                onChange={(event) => {
                  const file = event.target.files?.[0] ?? null;
                  event.target.value = "";
                  if (file) onPhoto(file);
                }}
              />
              <Button id={cvFieldId("header.photo")} type="button" variant="outline" size="sm" disabled={photo.uploading} aria-describedby={`${ids}-photo-hint`} onClick={() => fileInput.current?.click()}>
                <ImagePlus aria-hidden />
                {header.photo ? t.changePhoto : t.addPhoto}
              </Button>
              {header.photo && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={photo.uploading}
                  onClick={() => {
                    onPhoto(null);
                    // This button goes away, so focus stays on the photo's other button.
                    api.focusLater(cvFieldId("header.photo"));
                  }}
                >
                  <Trash2 aria-hidden />
                  {t.removePhoto}
                </Button>
              )}
            </div>
          </div>
          {photo.uploading && <p role="status" className="text-xs text-foreground-muted">{t.photoUploading}</p>}
          {photo.error && <p role="alert" className="text-xs text-destructive">{photo.error}</p>}
          <p id={`${ids}-photo-hint`} className="text-xs text-foreground-muted">{t.photoHint}</p>
        </div>

        <CvField path="header.name" label={t.name} value={header.name} maxLength={CV_LIMITS.name} autoComplete="name" onValue={(value) => dispatch({ type: "setHeaderText", field: "name", value })} />
        <div className="grid gap-3 sm:grid-cols-2">
          {([0, 1] as const).map((index) => (
            <CvField key={index} path={`header.headline.${index}`} label={t.headline(index + 1)} value={header.headline[index] ?? ""} maxLength={CV_LIMITS.headline} onValue={(value) => dispatch({ type: "setHeadline", index, value })} />
          ))}
          <CvField path="header.email.text" label={t.email} type="email" inputMode="email" autoComplete="email" value={header.email?.text ?? ""} maxLength={CV_LIMITS.emailAddress} onValue={(value) => dispatch({ type: "setEmail", value: value.trim() })} />
          <CvField path="header.phone" label={t.phone} type="tel" inputMode="tel" autoComplete="tel" value={header.phone} maxLength={CV_LIMITS.phone} onValue={(value) => dispatch({ type: "setHeaderText", field: "phone", value })} />
          <CvField path="header.location" label={t.location} value={header.location} maxLength={CV_LIMITS.location} onValue={(value) => dispatch({ type: "setHeaderText", field: "location", value })} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <CvField path="header.website.text" label={t.linkText(t.website)} value={header.website?.text ?? ""} maxLength={CV_LIMITS.linkText} onValue={(value) => dispatch({ type: "setLink", field: "website", part: "text", value })} />
          <CvField path="header.website.href" label={t.linkAddress(t.website)} type="url" inputMode="url" value={header.website?.href ?? ""} maxLength={CV_LIMITS.linkHref} onValue={(value) => dispatch({ type: "setLink", field: "website", part: "href", value: value.trim() })} />
        </div>
        {(["linkedin", "github"] as const).map((field) => {
          const link = header[field];
          const what = t[field];
          if (!link) {
            return (
              <Button
                key={field}
                id={`cv-add-${field}`}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  dispatch({ type: "setProfile", field, on: true, iconKey: defaultIcons[field] });
                  api.focusLater(cvFieldId(`header.${field}.text`));
                }}
              >
                <Plus aria-hidden />
                {t.addProfile(what)}
              </Button>
            );
          }
          return (
            <div key={field} className="space-y-3">
              {/* The icon first, as the CV prints it before the link; Remove icon and Remove profile stay apart. */}
              <ProfileIcon field={field} iconKey={link.iconKey} state={icons[field]} onIcon={onIcon} />
              <div className="grid gap-3 sm:grid-cols-2">
                <CvField path={`header.${field}.text`} label={t.linkText(what)} value={link.text} maxLength={CV_LIMITS.linkText} onValue={(value) => dispatch({ type: "setLink", field, part: "text", value })} />
                <CvField path={`header.${field}.href`} label={t.linkAddress(what)} type="url" inputMode="url" value={link.href} maxLength={CV_LIMITS.linkHref} onValue={(value) => dispatch({ type: "setLink", field, part: "href", value: value.trim() })} />
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="-ml-2"
                // The profile stays while its icon uploads, so the upload never lands on a profile added again.
                disabled={icons[field].uploading}
                onClick={() => {
                  // The icon goes with the profile, and so does an upload error shown under it.
                  onIcon(field, null);
                  dispatch({ type: "setProfile", field, on: false, iconKey: null });
                  api.focusLater(`cv-add-${field}`);
                }}
              >
                <Trash2 aria-hidden />
                {t.removeProfile(what)}
              </Button>
            </div>
          );
        })}
      </fieldset>

      <div className="space-y-3">
        <h3 className="text-sm font-semibold">{t.sections}</h3>
        {content.sections.map((section, index) => (
          <CvSectionEditor key={section.id} section={section} index={index} count={content.sections.length} sectionIds={sectionIds} />
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-2 rounded-lg border border-dashed border-border-strong p-3 sm:p-4">
        <div className="min-w-[12rem] flex-1 space-y-1.5">
          <Label htmlFor={`${ids}-kind`}>{t.sectionKind}</Label>
          <SimpleSelect
            id={`${ids}-kind`}
            value={kind}
            onValueChange={(value) => setKind(value as CvBlockType)}
            options={(["paragraph", "experience", "education", "skills"] as const).map((value) => ({ value, label: t.sectionKinds[value] }))}
            className="text-base md:text-[13px]"
          />
        </div>
        <Button
          id="cv-add-section"
          type="button"
          variant="outline"
          disabled={content.sections.length >= CV_LIMITS.sections}
          onClick={() => {
            const section = newSection(kind, language);
            dispatch({ type: "addSection", section });
            api.announce(t.added(section.title ?? t.untitledSection));
            api.focusLater(cvFieldId(`sections.${content.sections.length}.title`));
          }}
        >
          <Plus aria-hidden />
          {t.addSection}
        </Button>
        <div className="basis-full empty:hidden">
          <ListLimit path="sections" count={content.sections.length} max={CV_LIMITS.sections} text={t.limits.sections(CV_LIMITS.sections)} />
        </div>
      </div>
    </div>
  );
}

/**
 * The icon printed before a LinkedIn or GitHub link: a preview on white, as on the CV page, with Upload or Change and
 * Remove. The repository ships no logos, so the owner uploads his own.
 */
function ProfileIcon({ field, iconKey, state, onIcon }: { field: CvProfile; iconKey: string | null; state: CvPictureState; onIcon: (field: CvProfile, file: File | null) => void }) {
  const { t, focusLater } = useCvForm();
  const ids = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const of = t.iconOf[field];
  const buttonId = `cv-icon-${field}`;
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-foreground-muted">{t.icon(of)}</p>
      <div className="flex items-center gap-3">
        {iconKey && state.url ? (
          // A data: URL of the owner's own icon; next/image adds nothing for it.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={state.url} alt={t.iconAlt(of)} className="size-11 shrink-0 rounded-md border border-border bg-white object-contain p-2 md:size-9 md:p-1.5" />
        ) : (
          <div className="flex size-11 shrink-0 items-center justify-center rounded-md border border-dashed border-border-strong bg-surface-inset text-foreground-subtle md:size-9" aria-hidden>
            <ImagePlus className="size-4" />
          </div>
        )}
        <div className="flex min-w-0 flex-wrap gap-2">
          <input
            ref={fileInput}
            type="file"
            accept={CV_ICON_TYPES.join(",")}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            data-testid={`cv-icon-file-${field}`}
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null;
              event.target.value = "";
              if (file) onIcon(field, file);
            }}
          />
          <Button id={buttonId} type="button" variant="outline" size="sm" disabled={state.uploading} aria-describedby={`${ids}-hint`} onClick={() => fileInput.current?.click()}>
            <ImagePlus aria-hidden />
            {iconKey ? t.changeIcon(of) : t.uploadIcon(of)}
          </Button>
          {iconKey && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={state.uploading}
              onClick={() => {
                onIcon(field, null);
                focusLater(buttonId);
              }}
            >
              <Trash2 aria-hidden />
              {t.removeIcon(of)}
            </Button>
          )}
        </div>
      </div>
      {state.uploading && <p role="status" className="text-xs text-foreground-muted">{t.iconUploading}</p>}
      {state.error && <p role="alert" className="text-xs text-destructive">{state.error}</p>}
      <p id={`${ids}-hint`} className="text-xs text-foreground-muted">{iconKey ? t.iconHint : `${t.iconNone} ${t.iconHint}`}</p>
    </div>
  );
}
