"use client";

import { useId } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { CREATIVE_MODE_LIST } from "@/lib/text-carousels/creative-modes";
import { BODY_WEIGHTS, cssFamily, type BodyFont } from "@/lib/text-carousels/fonts";
import { LOOK_PRESETS, lookMarkColor, lookMatches, ownLookCount, type LookPreset, type LookScope } from "@/lib/text-carousels/looks";
import { DEFAULT_DECK_STYLE, type CreativeMode, type Deck } from "@/lib/text-carousels/model";
import { cn } from "@/lib/utils";
import { Legend } from "./style-controls";

type Strings = (typeof textCarousels)["en"];

/** Stands in for the photo behind the band: a mid grey that light and dark bands both show against. */
const GROUND = "#8a8a90";
const SERIF: ReadonlySet<BodyFont> = new Set<BodyFont>(["literata", "source-serif-4"]);

/**
 * A look in small, drawn in CSS: the band at its opacity over the ground, "Aa" in the body face and text colour,
 * and one highlighted word. A face is loaded only once a carousel uses it; until then the tile shows the system
 * serif or sans in its place.
 */
function Tile({ preset }: { preset: LookPreset }) {
  const style = { ...DEFAULT_DECK_STYLE, ...preset.style };
  const mark = lookMarkColor(preset);
  const boxed = style.markStyle === "box";
  return (
    <span aria-hidden="true" className="relative block h-[90px] w-[72px] overflow-hidden rounded" style={{ backgroundColor: GROUND }}>
      <span className="absolute inset-x-0 top-1/2 h-14 -translate-y-1/2" style={{ backgroundColor: style.bandColor, opacity: style.bandOpacity }} />
      <span
        className="absolute inset-x-0 top-1/2 flex h-14 -translate-y-1/2 flex-col justify-center gap-1.5 px-2"
        style={{
          color: style.textColor,
          fontFamily: `"${cssFamily(style.bodyFont)}", ${SERIF.has(style.bodyFont) ? "serif" : "sans-serif"}`,
          fontWeight: BODY_WEIGHTS[style.bodyFont].regular,
          textAlign: style.align === "justify" ? "left" : style.align,
          textTransform: style.uppercase ? "uppercase" : undefined,
        }}
      >
        <span className="text-[22px] leading-none">Aa</span>
        <span className="text-[10px] leading-none">
          <span className={boxed ? "rounded-[2px] px-1 py-0.5" : undefined} style={boxed ? { backgroundColor: mark, color: style.bandColor } : { color: mark }}>text</span>
        </span>
      </span>
    </span>
  );
}

/**
 * The ready-made looks as tiles. A click gives the whole carousel that look; the tile of the look the carousel
 * has now is pressed. Slides with their own look keep it, which the line under the tiles says.
 */
export function LookPresets({ deck, onApply, onApplyCreativeMode, onResetOwn, t }: {
  deck: Deck;
  /** Gives the carousel the look, as one Undo step: `change((current) => applyLook(current, preset))`. */
  onApply: (preset: LookPreset) => void;
  /** Applies one of the 3 creative carousel design modes (Photo Story, Editorial Collage, Studio Bold). */
  onApplyCreativeMode?: (mode: CreativeMode) => void;
  /** When given, a button lets the slides with their own look follow the carousel again. */
  onResetOwn?: () => void;
  t: Strings;
}) {
  const l = t.looks;
  const own = ownLookCount(deck);
  return (
    <div className="space-y-4">
      {onApplyCreativeMode && (
        <fieldset data-testid="carousel-creative-modes">
          <Legend>
            <span className="inline-flex items-center gap-1">
              <Sparkles className="size-3" aria-hidden="true" />
              {t.create.creativeMode}
            </span>
          </Legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {CREATIVE_MODE_LIST.map((mode) => {
              const active = deck.creativeMode === mode.id;
              const copy = t.create.creativeModes[mode.id];
              return (
                <button
                  key={mode.id}
                  type="button"
                  data-creative-mode={mode.id}
                  aria-pressed={active}
                  onClick={() => onApplyCreativeMode(mode.id)}
                  className={cn(
                    "focus-ring flex flex-col items-start gap-1.5 rounded-lg border p-2.5 text-left transition-colors",
                    active
                      ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                      : "border-border bg-surface hover:border-border-strong",
                  )}
                >
                  <div
                    aria-hidden="true"
                    className="flex h-7 w-full items-end rounded p-1"
                    style={{ backgroundColor: mode.swatches.bg }}
                  >
                    <span
                      className="h-2.5 w-3/4 rounded-xs"
                      style={{ backgroundColor: mode.swatches.card, borderLeft: `3px solid ${mode.swatches.accent}` }}
                    />
                  </div>
                  <span className="text-xs font-semibold text-foreground">{copy.name}</span>
                  <span className="line-clamp-2 text-[11px] leading-snug text-foreground-muted">{copy.hint}</span>
                </button>
              );
            })}
          </div>
        </fieldset>
      )}
      <fieldset data-testid="carousel-looks">
        <Legend>{l.title}</Legend>
      <div className="flex flex-wrap gap-1">
        {LOOK_PRESETS.map((preset) => {
          const active = lookMatches(deck, preset);
          return (
            <button
              key={preset.id}
              type="button"
              data-look={preset.id}
              aria-pressed={active}
              onClick={() => onApply(preset)}
              className={cn(
                "flex flex-col items-center gap-1 rounded-md border-2 p-1 text-[11px] font-medium leading-tight transition-colors focus-ring",
                active ? "border-primary text-foreground" : "border-transparent text-foreground-muted hover:border-border-strong hover:text-foreground",
              )}
            >
              <Tile preset={preset} />
              {l.names[preset.id]}
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 text-xs text-foreground-muted">{l.help}</p>
      {/* The button stays where it is once pressed, so focus does not fall to the page. */}
      {(own > 0 || onResetOwn) && (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          {own > 0 && <p className="text-xs text-foreground-muted">{l.ownKept(own)}</p>}
          {onResetOwn && <Button type="button" variant="outline" size="sm" disabled={own === 0} onClick={onResetOwn}>{l.resetOwn}</Button>}
        </div>
      )}
      </fieldset>
    </div>
  );
}

const SCOPES: readonly LookScope[] = ["slide", "selected", "all"];

/** Chooses how far the controls of the Look tab reach: this slide, this slide and the ticked ones, or every text slide. */
export function LookScopeSwitch({ value, onChange, selected, t }: {
  value: LookScope;
  onChange: (scope: LookScope) => void;
  /** How many slides are ticked; with none, "selected" cannot be chosen. */
  selected: number;
  t: Strings;
}) {
  const l = t.looks;
  const id = useId();
  const labels: Record<LookScope, string> = { slide: l.scopes.slide, selected: l.scopes.selected(selected), all: l.scopes.all };
  return (
    <fieldset data-testid="carousel-look-scope" aria-describedby={`${id}-help`}>
      <Legend>{l.scope}</Legend>
      <div className="flex flex-wrap gap-1">
        {SCOPES.map((scope) => (
          <Button
            key={scope}
            type="button"
            variant={value === scope ? "default" : "outline"}
            size="sm"
            aria-pressed={value === scope}
            disabled={scope === "selected" && selected === 0 && value !== "selected"}
            onClick={() => onChange(scope)}
          >
            {labels[scope]}
          </Button>
        ))}
      </div>
      <p id={`${id}-help`} className="mt-1 text-xs text-foreground-muted">{l.scopeHelp[value]}</p>
    </fieldset>
  );
}
