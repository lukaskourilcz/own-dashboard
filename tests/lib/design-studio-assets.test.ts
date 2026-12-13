import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FONT_METRICS } from '@/lib/carousel-studio/font-metrics.generated';
import { allFaces } from '@/lib/text-carousels/fonts';

/** The editor draws with the same font and brand files the renderer verifies, byte for byte. */
const sha = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
describe('Design Studio browser assets', () => {
  it('match the pinned renderer fonts and devShark pictures', () => {
    for (const [copy, source] of [
      ['public/design-studio/fonts/manrope-700.ttf', 'templates/marketing/fonts/manrope/manrope-700.ttf'],
      ['public/design-studio/fonts/manrope-800.ttf', 'templates/marketing/fonts/manrope/manrope-800.ttf'],
      ['public/design-studio/fonts/jetbrains-mono-400.ttf', 'templates/marketing/fonts/jetbrains-mono/jetbrains-mono-400.ttf'],
      // Text carousels draw with the carousel engine's Figtree (SIL OFL 1.1).
      ['public/design-studio/fonts/figtree-600.ttf', 'templates/carousel-studio/fonts/figtree/figtree-600.ttf'],
      ['public/design-studio/fonts/figtree-800.ttf', 'templates/carousel-studio/fonts/figtree/figtree-800.ttf'],
      ['public/design-studio/fonts/figtree-900.ttf', 'templates/carousel-studio/fonts/figtree/figtree-900.ttf'],
      ['public/design-studio/fonts/Figtree-OFL.txt', 'templates/carousel-studio/fonts/figtree/OFL.txt'],
      ['public/design-studio/devshark/devshark-fin-clean-green.svg', 'templates/marketing/devshark/devshark-fin-clean-green.svg'],
      ['public/design-studio/devshark/devshark-fin-clean-ink.svg', 'templates/marketing/devshark/devshark-fin-clean-ink.svg'],
      ['public/design-studio/devshark/devshark-logo-horizontal-white.svg', 'templates/marketing/devshark/devshark-logo-horizontal-white.svg'],
      ['public/design-studio/devshark/devshark-logo-horizontal-green.svg', 'templates/marketing/devshark/logo.svg'],
    ]) expect(sha(copy!), copy).toBe(sha(source!));
  });
  it('ship every text carousel face as a copy of the engine font, with its licence and widths', () => {
    const faces = allFaces();
    expect(faces.length).toBeGreaterThan(10);
    for (const face of faces) {
      const copy = `public${face.url}`;
      expect(sha(copy), copy).toBe(sha(`templates/carousel-studio/fonts/${face.family}/${face.family}-${face.weight}.ttf`));
      expect(FONT_METRICS[`${face.family}-${face.weight}`], `${face.family}-${face.weight} metrics`).toBeDefined();
      if (face.family !== 'figtree') {
        expect(sha(`public/design-studio/fonts/text-carousels/${face.family}-OFL.txt`)).toBe(sha(`templates/carousel-studio/fonts/${face.family}/OFL.txt`));
      }
    }
  });
});
