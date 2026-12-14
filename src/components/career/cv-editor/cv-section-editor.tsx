"use client";

import type { KeyboardEvent } from "react";
import { ChevronDown, ChevronRight, ChevronUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CV_LIMITS, type CvBlockType, type CvEducationEntry } from "@/lib/cv-content";
import { cvFieldId, newBlock, newId, sectionKind, type CvEditExperience, type CvEditSection, type CvEditSkills } from "@/lib/cv-edit";
import { AddButton, CvField, focusAfterMove, focusAfterRemove, ItemControls, ListLimit, useCvForm } from "./cv-form-kit";

const BLOCK_KINDS: readonly CvBlockType[] = ["paragraph", "experience", "education", "skills"];

/** One section of the CV: its heading, its entries in print order, and the buttons that add more. */
export function CvSectionEditor({ section, index, count, sectionIds }: { section: CvEditSection; index: number; count: number; sectionIds: readonly string[] }) {
  const api = useCvForm();
  const { t, dispatch } = api;
  const base = `sections.${index}`;
  const name = section.title?.trim() || t.untitledSection;
  const kind = sectionKind(section);
  const addId = `cv-add-${section.id}`;
  const idBase = `cv-sec-${section.id}`;

  function addBlock(blockKind: CvBlockType) {
    const block = newBlock(blockKind);
    const path = `${base}.blocks.${section.blocks.length}`;
    dispatch({ type: "addBlock", sectionId: section.id, block });
    const label = blockKind === "experience" ? t.newJob : blockKind === "education" ? t.newSchool : blockKind === "skills" ? t.skillGroup(1) : t.paragraph(section.blocks.filter((entry) => entry.type === "paragraph").length + 1);
    api.announce(t.added(label));
    if (blockKind === "experience" || blockKind === "education") api.toggle(block.id, true);
    const first = blockKind === "experience" ? "organisation" : blockKind === "education" ? "title" : blockKind === "skills" ? "groups.0.label" : "text";
    api.focusLater(cvFieldId(`${path}.${first}`));
  }

  async function removeSection() {
    const ok = await api.confirm({ title: t.removeSectionTitle, description: t.removeSectionBody, confirmLabel: t.remove, cancelLabel: t.cancel, destructive: true });
    if (!ok) return;
    dispatch({ type: "removeSection", sectionId: section.id });
    api.announce(t.removed(name));
    const next = sectionIds[index + 1] ?? sectionIds[index - 1];
    api.focusLater(next ? `cv-sec-${next}-remove` : "cv-add-section");
  }

  const addLabels: Record<CvBlockType, string> = { paragraph: t.addParagraph, experience: t.addJob, education: t.addSchool, skills: t.addSkillGroup };
  // A skills section adds groups inside its block; every other kind adds entries of its own kind.
  const kinds = kind === null ? BLOCK_KINDS : kind === "skills" ? [] : [kind];
  const full = section.blocks.length >= CV_LIMITS.blocks;

  return (
    <fieldset className="min-w-0 space-y-3 rounded-lg border border-border bg-surface p-3 sm:p-4" data-testid="cv-section">
      <legend className="px-1 text-sm font-semibold break-words">{name}</legend>
      <div className="flex items-start gap-1">
        <CvField
          className="flex-1"
          path={`${base}.title`}
          label={t.heading}
          hint={t.headingHint}
          value={section.title ?? ""}
          maxLength={CV_LIMITS.sectionTitle}
          onValue={(value) => dispatch({ type: "setSectionTitle", sectionId: section.id, value })}
        />
        <div className="mt-[1.625rem] flex shrink-0">
          <Button
            id={`${idBase}-up`}
            type="button"
            variant="ghost"
            size="sm"
            disabled={index === 0}
            onClick={() => {
              dispatch({ type: "moveSection", sectionId: section.id, delta: -1 });
              api.announce(t.moved(name, index, count));
              focusAfterMove(api, idBase, index, -1, count);
            }}
            aria-label={t.moveSectionUp(name)}
          >
            <ChevronUp aria-hidden />
          </Button>
          <Button
            id={`${idBase}-down`}
            type="button"
            variant="ghost"
            size="sm"
            disabled={index >= count - 1}
            onClick={() => {
              dispatch({ type: "moveSection", sectionId: section.id, delta: 1 });
              api.announce(t.moved(name, index + 2, count));
              focusAfterMove(api, idBase, index, 1, count);
            }}
            aria-label={t.moveSectionDown(name)}
          >
            <ChevronDown aria-hidden />
          </Button>
          <Button id={`${idBase}-remove`} type="button" variant="ghost" size="sm" onClick={() => void removeSection()} aria-label={t.removeSection(name)}>
            <Trash2 aria-hidden />
          </Button>
        </div>
      </div>

      {section.blocks.map((block, blockIndex) => {
        const path = `${base}.blocks.${blockIndex}`;
        const siblings = { index: blockIndex, count: section.blocks.length, ids: section.blocks.map((entry) => `cv-block-${entry.id}`), addId };
        if (block.type === "paragraph") {
          const number = section.blocks.slice(0, blockIndex + 1).filter((entry) => entry.type === "paragraph").length;
          return (
            <div key={block.id} className="flex items-start gap-1">
              <CvField
                className="flex-1"
                path={`${path}.text`}
                label={t.paragraph(number)}
                hint={t.linkSyntax}
                value={block.text}
                multiline
                rows={4}
                maxLength={CV_LIMITS.paragraph}
                onValue={(text) => dispatch({ type: "updateBlock", blockId: block.id, patch: { text } })}
              />
              <BlockControls blockId={block.id} name={t.paragraph(number)} hasText={!!block.text.trim()} {...siblings} className="mt-5" />
            </div>
          );
        }
        if (block.type === "experience") return <JobEditor key={block.id} job={block} path={path} siblings={siblings} />;
        if (block.type === "education") return <SchoolEditor key={block.id} school={block} path={path} siblings={siblings} />;
        return <SkillsEditor key={block.id} skills={block} path={path} />;
      })}

      {kinds.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {kinds.map((blockKind, position) => (
            <AddButton key={blockKind} id={position === 0 ? addId : undefined} onClick={() => addBlock(blockKind)} disabled={full}>
              <Plus aria-hidden />
              {addLabels[blockKind]}
            </AddButton>
          ))}
        </div>
      )}
      <ListLimit path={`${base}.blocks`} count={section.blocks.length} max={CV_LIMITS.blocks} text={t.limits.blocks(CV_LIMITS.blocks)} />
    </fieldset>
  );
}

type Siblings = { index: number; count: number; ids: string[]; addId: string };

function BlockControls({ blockId, name, hasText, index, count, ids, addId, className }: Siblings & { blockId: string; name: string; hasText: boolean; className?: string }) {
  const api = useCvForm();
  const { t, dispatch } = api;
  const idBase = `cv-block-${blockId}`;
  return (
    <ItemControls
      idBase={idBase}
      name={name}
      index={index}
      count={count}
      className={className}
      onMove={(delta) => {
        dispatch({ type: "moveBlock", blockId, delta });
        api.announce(t.moved(name, index + 1 + delta, count));
        focusAfterMove(api, idBase, index, delta, count);
      }}
      onRemove={async () => {
        if (hasText) {
          const ok = await api.confirm({ title: t.removeEntryTitle, description: t.removeEntryBody, confirmLabel: t.remove, cancelLabel: t.cancel, destructive: true });
          if (!ok) return;
        }
        dispatch({ type: "removeBlock", blockId });
        api.announce(t.removed(name));
        focusAfterRemove(api, ids, index, addId);
      }}
    />
  );
}

/** A collapsed row that names the entry; its fields show when it is expanded. */
function Disclosure({ blockId, summary, children, controls }: { blockId: string; summary: string; children: React.ReactNode; controls: React.ReactNode }) {
  const { expanded, toggle, t } = useCvForm();
  const open = expanded.has(blockId);
  const panelId = `cv-panel-${blockId}`;
  return (
    <div className="min-w-0 rounded-md border border-border bg-surface-elevated" data-testid="cv-entry">
      <div className="flex items-center gap-1 pr-1">
        <button
          type="button"
          className="focus-ring flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md px-3 py-2 text-left text-sm font-medium md:min-h-9"
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={t.expand(summary)}
          onClick={() => toggle(blockId)}
        >
          {open ? <ChevronDown className="size-4 shrink-0 text-foreground-muted" aria-hidden /> : <ChevronRight className="size-4 shrink-0 text-foreground-muted" aria-hidden />}
          <span className="min-w-0 break-words">{summary}</span>
        </button>
        {controls}
      </div>
      <div id={panelId} hidden={!open} className="space-y-3 border-t border-border px-3 pb-3 pt-3">
        {open && children}
      </div>
    </div>
  );
}

function JobEditor({ job, path, siblings }: { job: CvEditExperience; path: string; siblings: Siblings }) {
  const api = useCvForm();
  const { t, dispatch } = api;
  const head = [job.organisation.trim() && `${job.organisation.trim()}:`, job.role.trim()].filter(Boolean).join(" ");
  const summary = [head, job.dates.trim()].filter(Boolean).join(" · ") || t.newJob;
  const update = (patch: Partial<Pick<CvEditExperience, "organisation" | "role" | "location" | "dates">>) => dispatch({ type: "updateBlock", blockId: job.id, patch });
  const addBulletId = `cv-add-bullet-${job.id}`;
  const bulletIds = job.bullets.map((bullet) => `cv-bullet-${bullet.key}`);

  function addBullet(after: number) {
    if (job.bullets.length >= CV_LIMITS.bullets) {
      api.announce(t.limits.bullets(CV_LIMITS.bullets));
      return;
    }
    const bullet = { key: newId("b"), text: "" };
    dispatch({ type: "addBullet", blockId: job.id, after, bullet });
    const position = Math.min(after + 1, job.bullets.length);
    api.announce(t.added(t.bullet(position + 1)));
    api.focusLater(cvFieldId(`${path}.bullets.${position}`));
  }

  function bulletKeys(event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>, index: number, key: string, text: string) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter" && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      addBullet(index);
    } else if (event.key === "Backspace" && text === "") {
      event.preventDefault();
      dispatch({ type: "removeBullet", blockId: job.id, key });
      api.announce(t.removed(t.bullet(index + 1)));
      api.focusLater(cvFieldId(index > 0 ? `${path}.bullets.${index - 1}` : `${path}.dates`), { end: true });
    }
  }

  return (
    <Disclosure blockId={job.id} summary={summary} controls={<BlockControls blockId={job.id} name={summary} hasText={!!(head || job.dates.trim() || job.bullets.some((bullet) => bullet.text.trim()))} {...siblings} />}>
      <div className="grid gap-3 sm:grid-cols-2">
        <CvField path={`${path}.organisation`} label={t.job.organisation} value={job.organisation} maxLength={CV_LIMITS.jobField} onValue={(organisation) => update({ organisation })} />
        <CvField path={`${path}.role`} label={t.job.role} value={job.role} maxLength={CV_LIMITS.jobField} onValue={(role) => update({ role })} />
        <CvField path={`${path}.location`} label={t.job.location} value={job.location} maxLength={CV_LIMITS.jobField} onValue={(location) => update({ location })} />
        <CvField path={`${path}.dates`} label={t.job.dates} hint={t.job.datesHint} value={job.dates} maxLength={CV_LIMITS.dates} onValue={(dates) => update({ dates })} />
      </div>
      <fieldset className="min-w-0 space-y-2">
        <legend className="mb-1 text-xs font-semibold text-foreground">{t.bullets}</legend>
        <p className="text-xs text-foreground-muted">{t.bulletKeys}</p>
        {job.bullets.map((bullet, index) => (
          <div key={bullet.key} className="flex items-start gap-1" data-testid="cv-bullet">
            <CvField
              className="flex-1"
              path={`${path}.bullets.${index}`}
              label={t.bullet(index + 1)}
              value={bullet.text}
              multiline
              maxLength={CV_LIMITS.bullet}
              onValue={(text) => dispatch({ type: "updateBullet", blockId: job.id, key: bullet.key, text: text.replace(/\n+/g, " ") })}
              onKeyDown={(event) => bulletKeys(event, index, bullet.key, bullet.text)}
            />
            <ItemControls
              idBase={`cv-bullet-${bullet.key}`}
              name={t.bullet(index + 1)}
              index={index}
              count={job.bullets.length}
              className="mt-5"
              onMove={(delta) => {
                dispatch({ type: "moveBullet", blockId: job.id, key: bullet.key, delta });
                api.announce(t.moved(t.bullet(index + 1), index + 1 + delta, job.bullets.length));
                focusAfterMove(api, `cv-bullet-${bullet.key}`, index, delta, job.bullets.length);
              }}
              onRemove={() => {
                dispatch({ type: "removeBullet", blockId: job.id, key: bullet.key });
                api.announce(t.removed(t.bullet(index + 1)));
                focusAfterRemove(api, bulletIds, index, addBulletId);
              }}
            />
          </div>
        ))}
        <AddButton id={addBulletId} onClick={() => addBullet(job.bullets.length - 1)} disabled={job.bullets.length >= CV_LIMITS.bullets}>
          <Plus aria-hidden />
          {t.addBullet}
        </AddButton>
        <ListLimit path={`${path}.bullets`} count={job.bullets.length} max={CV_LIMITS.bullets} text={t.limits.bullets(CV_LIMITS.bullets)} />
      </fieldset>
    </Disclosure>
  );
}

function SchoolEditor({ school, path, siblings }: { school: CvEducationEntry; path: string; siblings: Siblings }) {
  const { t, dispatch } = useCvForm();
  const summary = [school.title.trim(), school.dates.trim()].filter(Boolean).join(" · ") || t.newSchool;
  const update = (patch: Partial<Pick<CvEducationEntry, "title" | "dates" | "description">>) => dispatch({ type: "updateBlock", blockId: school.id, patch });
  return (
    <Disclosure blockId={school.id} summary={summary} controls={<BlockControls blockId={school.id} name={summary} hasText={!!(school.title.trim() || school.dates.trim() || school.description.trim())} {...siblings} />}>
      <CvField path={`${path}.title`} label={t.school.title} hint={t.school.titleHint} value={school.title} maxLength={CV_LIMITS.schoolTitle} onValue={(title) => update({ title })} />
      <CvField path={`${path}.dates`} label={t.school.dates} hint={t.job.datesHint} value={school.dates} maxLength={CV_LIMITS.dates} onValue={(dates) => update({ dates })} />
      <CvField path={`${path}.description`} label={t.school.description} value={school.description} maxLength={CV_LIMITS.schoolDescription} onValue={(description) => update({ description })} />
    </Disclosure>
  );
}

function SkillsEditor({ skills, path }: { skills: CvEditSkills; path: string }) {
  const api = useCvForm();
  const { t, dispatch } = api;
  const addId = `cv-add-group-${skills.id}`;
  const ids = skills.groups.map((group) => `cv-group-${group.key}`);
  return (
    <div className="space-y-3">
      {skills.groups.map((group, index) => {
        const name = group.label.trim() || t.skillGroup(index + 1);
        return (
          <div key={group.key} className="flex items-start gap-1 rounded-md border border-border bg-surface-elevated p-3" data-testid="cv-skill-group">
            <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
              <CvField path={`${path}.groups.${index}.label`} label={t.skillLabel} value={group.label} maxLength={CV_LIMITS.skillLabel} onValue={(label) => dispatch({ type: "updateGroup", blockId: skills.id, key: group.key, patch: { label } })} />
              <CvField
                path={`${path}.groups.${index}.items`}
                label={t.skillItems}
                hint={index === 0 ? t.skillItemsHint : undefined}
                value={group.items}
                multiline
                maxLength={CV_LIMITS.skillItems}
                onValue={(items) => dispatch({ type: "updateGroup", blockId: skills.id, key: group.key, patch: { items: items.replace(/\n+/g, " ") } })}
              />
            </div>
            <ItemControls
              idBase={`cv-group-${group.key}`}
              name={name}
              index={index}
              count={skills.groups.length}
              className="mt-5"
              onMove={(delta) => {
                dispatch({ type: "moveGroup", blockId: skills.id, key: group.key, delta });
                api.announce(t.moved(name, index + 1 + delta, skills.groups.length));
                focusAfterMove(api, `cv-group-${group.key}`, index, delta, skills.groups.length);
              }}
              onRemove={async () => {
                if (group.label.trim() || group.items.trim()) {
                  const ok = await api.confirm({ title: t.removeEntryTitle, description: t.removeEntryBody, confirmLabel: t.remove, cancelLabel: t.cancel, destructive: true });
                  if (!ok) return;
                }
                dispatch({ type: "removeGroup", blockId: skills.id, key: group.key });
                api.announce(t.removed(name));
                focusAfterRemove(api, ids, index, addId);
              }}
            />
          </div>
        );
      })}
      <AddButton
        id={addId}
        disabled={skills.groups.length >= CV_LIMITS.skillGroups}
        onClick={() => {
          dispatch({ type: "addGroup", blockId: skills.id, group: { key: newId("g"), label: "", items: "" } });
          api.announce(t.added(t.skillGroup(skills.groups.length + 1)));
          api.focusLater(cvFieldId(`${path}.groups.${skills.groups.length}.label`));
        }}
      >
        <Plus aria-hidden />
        {t.addSkillGroup}
      </AddButton>
      <ListLimit path={`${path}.groups`} count={skills.groups.length} max={CV_LIMITS.skillGroups} text={t.limits.skillGroups(CV_LIMITS.skillGroups)} />
    </div>
  );
}
