"use client";

import { useId } from "react";
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { SimpleSelect } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useLang } from "@/lib/i18n";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { BODY_FONTS, FONT_NAMES, TITLE_FONTS, type BodyFont, type TitleFont } from "@/lib/text-carousels/fonts";
import { ALIGNS, BAND_POSITIONS, LINE_HEIGHT_MAX, LINE_HEIGHT_MIN, TITLE_SIZE_MAX, TITLE_SIZE_MIN, type Align, type CoverSlide, type CoverStyle, type TextStyle } from "@/lib/text-carousels/model";
import { cn } from "@/lib/utils";

type Strings = (typeof textCarousels)["en"];

export const TEXT_SWATCHES = ["#ffffff", "#f5efe6", "#111111", "#f2c48d", "#ffe14d"];
export const BAND_SWATCHES = ["#1d1b29", "#000000", "#ffffff", "#f5efe6", "#3b2370", "#114c46", "#6e1d1a"];
export const MARK_SWATCHES = ["#ffe14d", "#f2c48d", "#ff9f8f", "#a6e8dc", "#d6bcff", "#ffffff"];
const ALIGN_ICONS: Record<Align, LucideIcon> = { justify: AlignJustify, left: AlignLeft, center: AlignCenter, right: AlignRight };

export function Legend({ children }: { children: React.ReactNode }) {
  return <legend className="mb-1 text-xs font-medium text-foreground-muted">{children}</legend>;
}

/** A colour: a row of swatches and the system colour picker for any other. */
export function ColorField({ legend, value, onChange, swatches, extra }: {
  legend: string;
  value: string | null;
  onChange: (color: string) => void;
  swatches: string[];
  extra?: React.ReactNode;
}) {
  const { lang } = useLang();
  const t = textCarousels[lang].style;
  const id = useId();
  return (
    <fieldset>
      <Legend>{legend}</Legend>
      <div className="flex flex-wrap items-center gap-1">
        {extra}
        {swatches.map((color) => (
          <button
            key={color}
            type="button"
            aria-pressed={value?.toLowerCase() === color}
            aria-label={t.swatch(color)}
            title={color}
            onClick={() => onChange(color)}
            className={cn("flex size-11 items-center justify-center rounded-md border-2 focus-ring md:size-7", value?.toLowerCase() === color ? "border-primary" : "border-border")}
          >
            <span aria-hidden="true" className="size-5 rounded-sm border border-black/10 md:size-4" style={{ backgroundColor: color }} />
          </button>
        ))}
        <label htmlFor={id} className="relative flex size-11 cursor-pointer items-center justify-center rounded-md border-2 border-dashed border-border focus-within:ring-2 focus-within:ring-ring md:size-7" title={t.custom}>
          <span className="sr-only">{t.custom}</span>
          <span aria-hidden="true" className="size-5 rounded-sm md:size-4" style={{ background: value && !swatches.includes(value.toLowerCase()) ? value : "conic-gradient(red, yellow, lime, aqua, blue, magenta, red)" }} />
          <input id={id} type="color" value={value ?? "#ffffff"} onChange={(event) => onChange(event.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
        </label>
      </div>
    </fieldset>
  );
}

export function Choice<T extends string>({ legend, options, value, onChange, labels, icons }: {
  legend: string;
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
  labels: Record<T, string>;
  icons?: Record<T, LucideIcon>;
}) {
  return (
    <fieldset>
      <Legend>{legend}</Legend>
      <div className="flex flex-wrap gap-1">
        {options.map((option) => {
          const Icon: LucideIcon | undefined = icons?.[option];
          return (
            <Button
              key={option}
              type="button"
              variant={value === option ? "default" : "outline"}
              size={Icon ? "icon-sm" : "sm"}
              aria-pressed={value === option}
              aria-label={Icon ? labels[option] : undefined}
              title={Icon ? labels[option] : undefined}
              onClick={() => onChange(option)}
            >
              {Icon ? <Icon aria-hidden="true" /> : labels[option]}
            </Button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function RangeField({ label, value, min, max, step, onChange, display, help, name, disabled }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  display: string;
  /** A line under the slider that says what it changes. */
  help?: string;
  /** The slider's accessible name when several share one label; it should start with the label. */
  name?: string;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <Label htmlFor={id}>{label}</Label>
        <span className="text-xs tabular-nums text-foreground-muted">{display}</span>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} disabled={disabled} aria-label={name} aria-valuetext={display} aria-describedby={help ? `${id}-help` : undefined} onChange={(event) => onChange(Number(event.target.value))} className="w-full accent-primary disabled:cursor-not-allowed disabled:opacity-50" />
      {help && <p id={`${id}-help`} className="text-xs text-foreground-muted">{help}</p>}
    </div>
  );
}

export function SwitchField({ label, checked, onChange, help }: { label: string; checked: boolean; onChange: (checked: boolean) => void; help?: string }) {
  const id = useId();
  return (
    <div className="flex items-start gap-2">
      <Switch id={id} checked={checked} onCheckedChange={onChange} aria-describedby={help ? `${id}-help` : undefined} className="mt-0.5" />
      <div>
        <Label htmlFor={id}>{label}</Label>
        {help && <p id={`${id}-help`} className="text-xs text-foreground-muted">{help}</p>}
      </div>
    </div>
  );
}

function FontField<T extends string>({ label, value, fonts, onChange }: { label: string; value: T; fonts: readonly T[]; onChange: (font: T) => void }) {
  const id = useId();
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <SimpleSelect id={id} value={value} onValueChange={(font) => onChange(font as T)} options={fonts.map((font) => ({ value: font, label: FONT_NAMES[font as BodyFont | TitleFont] }))} />
    </div>
  );
}

/** The look of text slides: used for one slide's own look and for the carousel's default look. */
export function TextStyleControls({ value, onChange, markFallback, t }: {
  value: TextStyle;
  onChange: (change: Partial<TextStyle>, key: string) => void;
  /** The highlight colour when none is chosen: the front layer of the title shadow. */
  markFallback: string;
  t: Strings;
}) {
  const s = t.style;
  return (
    <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
      <FontField label={s.font} value={value.bodyFont} fonts={BODY_FONTS} onChange={(bodyFont) => onChange({ bodyFont }, "font")} />
      <Choice legend={s.align} options={ALIGNS} value={value.align} onChange={(align) => onChange({ align }, "align")} labels={s.aligns} icons={ALIGN_ICONS} />
      <RangeField label={s.lineHeight} value={value.lineHeight} min={LINE_HEIGHT_MIN} max={LINE_HEIGHT_MAX} step={0.02} display={value.lineHeight.toFixed(2)} onChange={(lineHeight) => onChange({ lineHeight }, "lineHeight")} />
      <SwitchField label={s.uppercase} checked={value.uppercase} onChange={(uppercase) => onChange({ uppercase }, "uppercase")} />
      <ColorField legend={s.textColor} value={value.textColor} swatches={TEXT_SWATCHES} onChange={(textColor) => onChange({ textColor }, "textColor")} />
      <ColorField
        legend={s.markColor}
        value={value.markColor}
        swatches={MARK_SWATCHES}
        onChange={(markColor) => onChange({ markColor }, "markColor")}
        extra={
          <Button type="button" variant={value.markColor === null ? "default" : "outline"} size="sm" aria-pressed={value.markColor === null} onClick={() => onChange({ markColor: null }, "markColor")}>
            <span aria-hidden="true" className="size-3 rounded-sm" style={{ backgroundColor: markFallback }} />{s.markFollows}
          </Button>
        }
      />
      <Choice legend={s.markStyle} options={["text", "box"] as const} value={value.markStyle} onChange={(markStyle) => onChange({ markStyle }, "markStyle")} labels={s.markStyles} />
      <Choice legend={s.quoteColor} options={["text", "mark"] as const} value={value.quoteColor} onChange={(quoteColor) => onChange({ quoteColor }, "quoteColor")} labels={s.quoteColors} />
      <ColorField legend={s.bandColor} value={value.bandColor} swatches={BAND_SWATCHES} onChange={(bandColor) => onChange({ bandColor }, "bandColor")} />
      <RangeField label={s.bandOpacity} value={Math.round(value.bandOpacity * 100)} min={0} max={100} step={1} display={s.percent(Math.round(value.bandOpacity * 100))} onChange={(percent) => onChange({ bandOpacity: percent / 100 }, "bandOpacity")} />
    </div>
  );
}

/** The cover's own look: title face, size, colours, band place and opacity, capitals. */
export function CoverStyleControls({ slide, look, onSlide, onStyle, t }: {
  slide: CoverSlide;
  look: CoverStyle;
  onSlide: (change: Partial<CoverSlide>, key: string) => void;
  onStyle: (change: Partial<CoverStyle>, key: string) => void;
  t: Strings;
}) {
  const s = t.style;
  const size = slide.titleSize ?? null;
  return (
    <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
      <FontField label={s.titleFont} value={look.titleFont} fonts={TITLE_FONTS} onChange={(titleFont) => onStyle({ titleFont }, "titleFont")} />
      <SwitchField label={s.uppercase} checked={look.uppercase} onChange={(uppercase) => onStyle({ uppercase }, "uppercase")} />
      <div className="space-y-2">
        <Choice legend={s.titleSize} options={["auto", "fixed"] as const} value={size === null ? "auto" : "fixed"} labels={{ auto: s.titleSizeAuto, fixed: size === null ? "px" : `${size} px` }} onChange={(mode) => onSlide({ titleSize: mode === "auto" ? null : 160 }, "titleSize")} />
        {size !== null && <RangeField label={s.titleSize} value={size} min={TITLE_SIZE_MIN} max={TITLE_SIZE_MAX} step={2} display={`${size} px`} onChange={(titleSize) => onSlide({ titleSize }, "titleSize")} />}
      </div>
      <Choice legend={s.bandPosition} options={BAND_POSITIONS} value={slide.band ?? "bottom"} labels={t.editor.bands} onChange={(band) => onSlide({ band }, "band")} />
      <ColorField legend={s.titleColor} value={look.textColor} swatches={TEXT_SWATCHES} onChange={(textColor) => onStyle({ textColor }, "textColor")} />
      <ColorField legend={s.bandColor} value={look.bandColor} swatches={BAND_SWATCHES} onChange={(bandColor) => onStyle({ bandColor }, "bandColor")} />
      <RangeField label={s.bandOpacity} value={Math.round(look.bandOpacity * 100)} min={0} max={100} step={1} display={s.percent(Math.round(look.bandOpacity * 100))} help={s.coverBandHelp} onChange={(percent) => onStyle({ bandOpacity: percent / 100 }, "bandOpacity")} />
    </div>
  );
}

/**
 * How much the cover's band and subtitle box cover the photo, next to the cover's text: one slider for both, the
 * same value as on the Look tab, and a button that lets the cover follow the carousel again.
 */
export function CoverBandOpacity({ slide, look, carousel, onStyle, t }: {
  slide: CoverSlide;
  look: CoverStyle;
  /** The carousel's band opacity, which the cover has until it gets its own. */
  carousel: number;
  /** An opacity of `undefined` clears the cover's own. */
  onStyle: (change: Partial<CoverStyle>, key: string) => void;
  t: Strings;
}) {
  const s = t.style;
  const percent = Math.round(look.bandOpacity * 100);
  return (
    <div className="space-y-1" data-testid="cover-band-opacity">
      <RangeField label={s.bandOpacity} value={percent} min={0} max={100} step={1} display={s.percent(percent)} help={s.coverBandHelp} onChange={(next) => onStyle({ bandOpacity: next / 100 }, "bandOpacity")} />
      {/* Off while the cover follows the carousel. It stays where it is once pressed, so focus does not fall to the page. */}
      <Button type="button" variant="ghost" size="sm" className="-ml-2" disabled={slide.style?.bandOpacity === undefined} onClick={() => onStyle({ bandOpacity: undefined }, "bandOpacityReset")}>
        {s.coverBandFollow(Math.round(carousel * 100))}
      </Button>
    </div>
  );
}
