import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import sharp from 'sharp';
import { devsharkSlideTheme, devsharkTokens, renderDevsharkDeck, type DevsharkDeck } from '@/lib/marketing/devshark-render';

const deck: DevsharkDeck = { schemaVersion: 'devshark-deck/1', cover: 'light', slides: [
  { kind: 'cover', kicker: 'JavaScript quiz', headline: 'typeof null', body: 'One line. [[What does it return?]]' },
  { kind: 'code', headline: 'Choose an answer', code: 'typeof null' },
  { kind: 'answer', headline: 'B. "object"', body: 'Test it with [[value === null]].' },
  { kind: 'closing', headline: 'Quizzes and [[coding tasks]].' },
] };

const slidesWithoutWarnings = (slides: Array<{ warnings: unknown[] }>) => slides.every((slide) => slide.warnings.length === 0);

describe('devShark social slides', () => {
  it('keeps the space before a green phrase and glues the full stop after it', () => {
    expect(devsharkTokens('and [[coding tasks]] for you.')[0]).toEqual([
      { text: 'and', green: false }, { text: 'coding', green: true }, { text: 'tasks', green: true }, { text: 'for', green: false }, { text: 'you.', green: false }]);
    expect(devsharkTokens('Use [[an id]].')[0]!.at(-1)).toEqual({ text: '.', green: false, glue: true });
  });

  it('puts every slide of a post on the post\'s ground', () => {
    for (const cover of ['dark', 'light', 'green'] as const) expect(devsharkSlideTheme({ ...deck, cover })).toBe(cover);
  });

  it('renders 1080 x 1350 JPEGs without the corner fin or a page counter', async () => {
    const slides = await renderDevsharkDeck(deck);
    expect(slides).toHaveLength(4);
    const meta = await sharp(slides[0]!.jpeg).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['jpeg', 1080, 1350]);
    for (const slide of slides) {
      expect(slide.svg).not.toMatch(/ \/ 4</);
      // One fin only: the large one at the bottom right.
      expect(slide.svg.match(/<image /g)?.length ?? 0).toBeLessThanOrEqual(slide === slides[3] ? 2 : 1);
    }
    expect(slides[0]!.alt).toBe('typeof null. One line. What does it return?');
    // The kicker and its waterline appear on the first slide only.
    expect(slides[0]!.svg).toContain('JAVASCRIPT QUIZ');
    expect(slides[0]!.svg).toContain('<pattern');
    for (const slide of slides.slice(1)) expect(slide.svg).not.toContain('<pattern');
  }, 60_000);

  it('renders text over the fin and only warns about text off the slide (7 November 2026)', async () => {
    const long = await renderDevsharkDeck({ ...deck, slides: [{ kind: 'cover', headline: 'Long', body: 'word '.repeat(80).trim() }, deck.slides[3]!] });
    expect(long).toHaveLength(2);
    expect(long[0]!.warnings).toContainEqual({ block: 'body', code: 'outside-slide' });
    expect(slidesWithoutWarnings(await renderDevsharkDeck(deck))).toBe(true);
  }, 60_000);
});

/** WCAG relative luminance and contrast of two `#RRGGBB` colours. */
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi! + 0.05) / (lo! + 0.05); };
const GROUNDS = { dark: '#0B141B', light: '#F3F6F1', green: '#2D7A2D' } as const;
const rgb = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

describe('devShark post grounds (owner request, 10 December 2026)', () => {
  const full: DevsharkDeck = { ...deck, slides: [deck.slides[0]!, { kind: 'text', headline: 'Why it [[matters]]', body: 'A plain sentence with [[two marked]] words.' }, ...deck.slides.slice(1)] };

  it('renders every slide of a post on the black, white or green ground it was given', async () => {
    for (const cover of ['dark', 'light', 'green'] as const) {
      const slides = await renderDevsharkDeck({ ...full, cover });
      expect(slides).toHaveLength(5);
      for (const [index, slide] of slides.entries()) {
        expect(slide.svg, `${cover} slide ${index + 1}`).toContain(`<rect width="1080" height="1350" fill="${GROUNDS[cover]}"/>`);
        // The JPEG itself: three points clear of the text and the fin carry the ground's colour.
        const { data, info } = await sharp(slide.jpeg).raw().toBuffer({ resolveWithObject: true });
        for (const [x, y] of [[12, 12], [1068, 12], [12, 1338]] as const) {
          const pixel = Array.from(data.subarray((y * info.width + x) * info.channels, (y * info.width + x) * info.channels + 3));
          rgb(GROUNDS[cover]).forEach((value, channel) => expect(Math.abs(pixel[channel]! - value), `${cover} slide ${index + 1} at ${x},${y}`).toBeLessThanOrEqual(6));
        }
      }
      expect(slidesWithoutWarnings(slides)).toBe(true);
    }
  }, 120_000);

  it('keeps text and logo contrast at WCAG AA on each ground', async () => {
    for (const cover of ['dark', 'light', 'green'] as const) {
      const ground = GROUNDS[cover];
      for (const slide of await renderDevsharkDeck({ ...full, cover })) {
        const panel = /<rect [^>]*rx="16" fill="(#[0-9A-Fa-f]{6})"/.exec(slide.svg)?.[1];
        const fills = [...slide.svg.matchAll(/<(?:text|tspan)\b[^>]*?fill="(#[0-9A-Fa-f]{6})"[^>]*>/g)];
        expect(fills.length).toBeGreaterThan(0);
        for (const [tag, fill] of fills) {
          // Code sits on its own panel; everything else sits on the ground.
          const behind = tag.includes('JetBrains') ? panel! : ground;
          // Ink words marked on the green ground are display type (68 px and up on the slide): AA for large text, 3:1.
          // No dark colour reaches 4.5:1 on the brand green, and white is the plain text there.
          const needed = cover === 'green' && fill === '#132019' ? 3 : 4.5;
          expect(contrast(fill!, behind), `${cover}: ${fill} on ${behind}`).toBeGreaterThanOrEqual(needed);
        }
      }
    }
    // The logo and the fin are graphics: 3:1. White logo on black and green, the green logo on white.
    expect(contrast('#FFFFFF', GROUNDS.dark)).toBeGreaterThanOrEqual(3);
    expect(contrast('#FFFFFF', GROUNDS.green)).toBeGreaterThanOrEqual(3);
    expect(contrast('#2D7A2D', GROUNDS.light)).toBeGreaterThanOrEqual(3);
  }, 120_000);

  it('draws the green logo on a white closing slide and the white logo on black and green', async () => {
    const logo = async (cover: DevsharkDeck['cover']) => Buffer.from(/<image x="80" y="104"[^>]*xlink:href="data:image\/svg\+xml;base64,([^"]+)"/.exec((await renderDevsharkDeck({ ...deck, cover })).at(-1)!.svg)![1]!, 'base64').toString('utf8');
    expect(await logo('light')).toContain('fill="#2D7A2D"');
    expect(await logo('dark')).toContain('fill="#FFFFFF"');
    expect(await logo('green')).toContain('fill="#FFFFFF"');
  }, 60_000);
});

describe('the five devShark concepts of 7 November 2026', () => {
  it('parse and render without overflow', async () => {
    const { readFileSync } = await import('node:fs');
    const concepts = JSON.parse(readFileSync('content/devshark/concepts-2026-11-07.json', 'utf8')) as Array<{ title: string; caption: string; deck: DevsharkDeck }>;
    expect(concepts).toHaveLength(5);
    for (const concept of concepts) {
      expect(concept.caption.length).toBeLessThanOrEqual(2200);
      expect(concept.caption.match(/#[\p{L}\p{N}_]+/gu)?.length ?? 0).toBeLessThanOrEqual(10);
      expect((await renderDevsharkDeck(concept.deck)).length).toBe(concept.deck.slides.length);
    }
  }, 120_000);
});
