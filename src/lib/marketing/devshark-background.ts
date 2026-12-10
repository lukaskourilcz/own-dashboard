/**
 * The ground of a devShark post (owner request, 10 December 2026): black, white or green, the three grounds of the
 * brand kit (`templates/marketing/devshark/derived-layout.json`: `dark`, `light`, `green`). Every slide of a post
 * shares it. Instagram posts rotate through the grounds in publish order so the profile grid mixes all three.
 * Browser-safe: the deck schema, the planner and the tests share it.
 */
export const DEVSHARK_BACKGROUNDS = ['dark', 'light', 'green'] as const;
export type DevsharkBackground = (typeof DEVSHARK_BACKGROUNDS)[number];
export const isDevsharkBackground = (value: unknown): value is DevsharkBackground => (DEVSHARK_BACKGROUNDS as readonly unknown[]).includes(value);

/**
 * Nine posts fill three rows of the profile grid, each row shifted by one ground, so the grounds run as diagonals.
 * A post never shares its ground with the post before it (its neighbour in the row) nor with the third post before
 * it (its neighbour in the column), wherever the newest post sits in the grid. Each ground appears three times.
 */
export const DEVSHARK_BACKGROUND_CYCLE: readonly DevsharkBackground[] = ['dark', 'light', 'green', 'light', 'green', 'dark', 'green', 'dark', 'light'];

/**
 * The ground of the next Instagram post, given the grounds of the posts before it in publish order (oldest first).
 * Three earlier grounds that sit somewhere in the cycle continue it. Anything else (no posts yet, or older posts made
 * before the rotation) takes a ground that differs from the last and the third last post, and from the second last
 * when it can, which leads back into the cycle within a few posts.
 */
export function devsharkNextBackground(previous: readonly DevsharkBackground[]): DevsharkBackground {
  const cycle = DEVSHARK_BACKGROUND_CYCLE;
  const [third, second, last] = [previous.at(-3), previous.at(-2), previous.at(-1)];
  if (third && second && last) {
    const at = cycle.findIndex((ground, index) => ground === third && cycle[(index + 1) % cycle.length] === second && cycle[(index + 2) % cycle.length] === last);
    if (at >= 0) return cycle[(at + 3) % cycle.length]!;
  }
  const free = DEVSHARK_BACKGROUNDS.filter((ground) => ground !== last && ground !== third);
  return free.find((ground) => ground !== second) ?? free[0]!;
}
