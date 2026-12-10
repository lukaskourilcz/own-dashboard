import { describe, expect, it } from 'vitest';
import { DEVSHARK_BACKGROUND_CYCLE, DEVSHARK_BACKGROUNDS, devsharkNextBackground, type DevsharkBackground } from '@/lib/marketing/devshark-background';

const run = (start: readonly DevsharkBackground[], posts: number) => {
  const grounds = [...start];
  for (let post = 0; post < posts; post += 1) grounds.push(devsharkNextBackground(grounds));
  return grounds.slice(start.length);
};

/** The devShark ground rotation (owner request, 10 December 2026): black, white and green mixed across the grid. */
describe('devShark background rotation', () => {
  it('starts black, white, green and then follows the nine-post cycle', () => {
    expect(run([], 18)).toEqual([...DEVSHARK_BACKGROUND_CYCLE, ...DEVSHARK_BACKGROUND_CYCLE]);
  });

  it('uses each ground three times in nine posts', () => {
    for (const ground of DEVSHARK_BACKGROUNDS) expect(DEVSHARK_BACKGROUND_CYCLE.filter((value) => value === ground)).toHaveLength(3);
  });

  it('never repeats the ground of the post before it or of the post above it in the three-column grid', () => {
    const grounds = run([], 90);
    for (let post = 1; post < grounds.length; post += 1) expect(grounds[post], `post ${post}`).not.toBe(grounds[post - 1]);
    for (let post = 3; post < grounds.length; post += 1) expect(grounds[post], `post ${post}`).not.toBe(grounds[post - 3]);
  });

  it('leaves a run of white posts with black, then green, and joins the cycle', () => {
    const grounds = run(['light', 'light', 'light'], 12);
    expect(grounds.slice(0, 9)).toEqual(['dark', 'green', 'dark', 'light', 'dark', 'light', 'green', 'light', 'green']);
    expect(grounds.slice(9)).toEqual(['dark', 'green', 'dark']);
  });

  it('keeps both rules from every possible history of three posts', () => {
    for (const a of DEVSHARK_BACKGROUNDS) for (const b of DEVSHARK_BACKGROUNDS) for (const c of DEVSHARK_BACKGROUNDS) {
      const all = [a, b, c, ...run([a, b, c], 30)];
      for (let post = 3; post < all.length; post += 1) {
        expect(all[post], `${a} ${b} ${c} post ${post}`).not.toBe(all[post - 1]);
        expect(all[post], `${a} ${b} ${c} post ${post}`).not.toBe(all[post - 3]);
      }
      // Within nine posts the history is forgotten and the cycle runs.
      expect(`${DEVSHARK_BACKGROUND_CYCLE.join(' ')} `.repeat(3)).toContain(all.slice(-9).join(' '));
    }
  });
});
