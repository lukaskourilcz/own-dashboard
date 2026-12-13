import type { Pixels } from "./palette";

/**
 * A product photo's plain backdrop taken away, so a book photographed on white paper stands on the closing slide's
 * background with a soft see-through shadow (owner request, 13 December 2026). Pure: RGBA pixels in, RGBA pixels
 * out, so the tests run it on pictures drawn by code. The browser runs it once, while a cover is prepared.
 */

type Rgb = [number, number, number];

export type Backdrop = {
  /** The backdrop's colour: the median of the picture's border. */
  color: Rgb;
  /** How much of the border lies close to that colour, from 0 to 1. */
  share: number;
};

export type Cutout = Pixels & {
  data: Uint8ClampedArray<ArrayBuffer>;
  /** Where the kept part sat in the picture, in its pixels. */
  crop: { x: number; y: number; width: number; height: number };
};

/** A plain backdrop: at least this share of the border lies close to the border's median colour. */
export const BACKDROP_SHARE = 0.9;
/** How close a border pixel must be to the median colour (RGB distance) to count as backdrop. */
const BORDER_NEAR = 20;
/**
 * The most a backdrop's channels may differ from each other: white, grey or black paper. A coloured border is
 * more often the cover's own design than a backdrop, so it is not offered for removal.
 */
const NEUTRAL_SPREAD = 32;
/** How thick the border is that the backdrop is read from, in pixels. */
const BORDER = 2;

/** A pixel within this RGB distance of the backdrop is backdrop, whatever its neighbours. */
const NEAR = 24;
/** A shadow is the backdrop made darker: at least this share of its brightness, with almost no colour of its own. */
const SHADOW_DARKEST = 0.45;
const SHADOW_COLOUR = 14;
/**
 * The fill steps to a neighbour only when no channel changes by more than this. A soft shadow changes slowly from
 * pixel to pixel; the edge of the book is a sudden step, so a near-white page block behind that edge stays.
 */
const STEP = 14;
/** Below this darkness against the backdrop a pixel is clear; twice as dark keeps its full shadow. */
const CLEAR = 0.04;
/** Too little was taken away to be worth it, or too little was left: the picture stays as it is. */
const TAKEN_MIN = 0.01;
const LEFT_MIN = 0.01;

function at(pixels: Pixels, index: number): Rgb {
  return [pixels.data[index * 4], pixels.data[index * 4 + 1], pixels.data[index * 4 + 2]];
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/** The indexes of the pixels in the outer BORDER rows and columns. */
function borderIndexes(width: number, height: number): number[] {
  const indexes: number[] = [];
  const band = Math.min(BORDER, Math.floor(width / 2), Math.floor(height / 2));
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (x < band || y < band || x >= width - band || y >= height - band) indexes.push(y * width + x);
    }
  }
  return indexes;
}

/**
 * The plain backdrop the picture stands on, or null when it has none. A picture with see-through parts at its
 * border has been cut out already; a full-bleed cover has a varied border.
 */
export function detectBackdrop(pixels: Pixels): Backdrop | null {
  const { width, height, data } = pixels;
  if (width < 8 || height < 8 || data.length < width * height * 4) return null;
  const border = borderIndexes(width, height);
  const opaque = border.filter((index) => data[index * 4 + 3] >= 250);
  if (opaque.length < border.length * BACKDROP_SHARE) return null;
  const colors = opaque.map((index) => at(pixels, index));
  const color: Rgb = [median(colors.map((c) => c[0])), median(colors.map((c) => c[1])), median(colors.map((c) => c[2]))];
  if (Math.max(...color) - Math.min(...color) > NEUTRAL_SPREAD) return null;
  const near = colors.filter((c) => Math.hypot(c[0] - color[0], c[1] - color[1], c[2] - color[2]) <= BORDER_NEAR).length;
  const share = near / border.length;
  return share >= BACKDROP_SHARE ? { color, share } : null;
}

/** Whether a pixel looks like the backdrop: close to its colour, or the same colour in shadow. */
function backdropLike(p: Rgb, b: Rgb): boolean {
  if (Math.hypot(p[0] - b[0], p[1] - b[1], p[2] - b[2]) <= NEAR) return true;
  const own = b[0] * b[0] + b[1] * b[1] + b[2] * b[2];
  if (own === 0) return false;
  const share = (p[0] * b[0] + p[1] * b[1] + p[2] * b[2]) / own;
  if (share < SHADOW_DARKEST || share > 1.15) return false;
  return Math.hypot(p[0] - share * b[0], p[1] - share * b[1], p[2] - share * b[2]) <= SHADOW_COLOUR;
}

/**
 * Colour to alpha: how much darker than the backdrop a pixel is, and the colour of that darker part. A grey shadow
 * on white paper comes out as black at a low opacity, a pixel half book and half paper as the book's colour at
 * half opacity. Only darkening counts: paper a little brighter than its median is still paper, so it is clear.
 */
function unmix(p: Rgb, b: Rgb): { alpha: number; color: Rgb } {
  let alpha = 0;
  for (let channel = 0; channel < 3; channel += 1) {
    if (b[channel] > 0) alpha = Math.max(alpha, (b[channel] - p[channel]) / b[channel]);
  }
  if (alpha <= 0) return { alpha: 0, color: [0, 0, 0] };
  alpha = Math.min(1, alpha);
  const color = p.map((value, channel) => Math.min(255, Math.max(0, (value - b[channel] * (1 - alpha)) / alpha))) as Rgb;
  return { alpha, color };
}

/**
 * The picture with its backdrop taken away. From the border inwards every pixel that looks like the backdrop and
 * is reached in small steps is filled. Inside that fill the backdrop becomes see-through and a shadow on it a
 * see-through dark shadow; a pixel the fill never reached keeps its full colour, however light. The cut edge is
 * softened over about two pixels, and the result is cropped to what is left plus a margin, across which any
 * shadow fades out. Null when the fill took almost nothing or left almost nothing: the picture then stays as it is.
 */
export function removeBackdrop(pixels: Pixels, backdrop: Backdrop): Cutout | null {
  const { width, height, data } = pixels;
  const count = width * height;
  if (width < 8 || height < 8 || data.length < count * 4) return null;
  const b = backdrop.color;
  const filled = new Uint8Array(count);
  const queue = new Int32Array(count);
  let head = 0;
  let tail = 0;
  for (const index of borderIndexes(width, height)) {
    if (!filled[index] && backdropLike(at(pixels, index), b)) {
      filled[index] = 1;
      queue[tail++] = index;
    }
  }
  while (head < tail) {
    const index = queue[head++];
    const x = index % width;
    const here = index * 4;
    const neighbours = [x > 0 ? index - 1 : -1, x < width - 1 ? index + 1 : -1, index - width, index + width];
    for (const next of neighbours) {
      if (next < 0 || next >= count || filled[next]) continue;
      const there = next * 4;
      if (Math.abs(data[there] - data[here]) > STEP || Math.abs(data[there + 1] - data[here + 1]) > STEP || Math.abs(data[there + 2] - data[here + 2]) > STEP) continue;
      if (!backdropLike(at(pixels, next), b)) continue;
      filled[next] = 1;
      queue[tail++] = next;
    }
  }
  if (tail < count * TAKEN_MIN) return null;

  const out = new Uint8ClampedArray(data.length);
  out.set(data);
  // The edge: the two rows of pixels the fill did not take next to it (1 touches the fill, 2 touches 1). They are
  // part book, part backdrop, and hold the light rim and the coloured fringe a lens leaves on a white backdrop.
  const edge = new Uint8Array(count);
  const touches = (x: number, y: number, test: (index: number) => boolean) =>
    (x > 0 && test(y * width + x - 1)) || (x < width - 1 && test(y * width + x + 1)) || (y > 0 && test((y - 1) * width + x)) || (y < height - 1 && test((y + 1) * width + x));
  for (let index = 0; index < count; index += 1) {
    const x = index % width;
    const y = (index - x) / width;
    if (!filled[index] && touches(x, y, (near) => filled[near] === 1)) edge[index] = 1;
  }
  for (let index = 0; index < count; index += 1) {
    const x = index % width;
    const y = (index - x) / width;
    if (!filled[index] && !edge[index] && touches(x, y, (near) => edge[near] === 1)) edge[index] = 2;
  }
  const alpha = new Float32Array(count);
  for (let index = 0; index < count; index += 1) {
    const own = data[index * 4 + 3] / 255;
    if (!filled[index] && !edge[index]) {
      alpha[index] = own;
      continue;
    }
    const { alpha: part, color: unmixed } = unmix(at(pixels, index), b);
    const x = index % width;
    const y = (index - x) / width;
    let color: Rgb = unmixed;
    if (edge[index]) {
      // An edge pixel keeps only as much as is darker than the paper, in the colour of the book beside it, so
      // neither a light rim nor a coloured fringe of the lens stays around the book.
      const sum: Rgb = [0, 0, 0];
      let cells = 0;
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const near = ny * width + nx;
          if (filled[near] || edge[near]) continue;
          sum[0] += data[near * 4];
          sum[1] += data[near * 4 + 1];
          sum[2] += data[near * 4 + 2];
          cells += 1;
        }
      }
      if (cells) color = [sum[0] / cells, sum[1] / cells, sum[2] / cells];
    }
    // In the fill a pixel is backdrop or its shadow: a grey shadow comes out black at the opacity of its
    // darkness. Faint differences in the paper are noise, not shadow: they become fully clear. The inner edge row
    // keeps at least half, so the book's outline stays firm.
    const kept = filled[index] ? part * Math.min(1, Math.max(0, (part - CLEAR) / CLEAR)) : edge[index] === 2 ? (1 + part) / 2 : part;
    alpha[index] = kept * own;
    out[index * 4] = color[0];
    out[index * 4 + 1] = color[1];
    out[index * 4 + 2] = color[2];
  }

  // Softens the cut: within two pixels of the edge, each pixel moves halfway to the lowest of its own opacity
  // and the mean of its 3 × 3 neighbourhood. Only opacity goes down, so the shadow stays as it was.
  const soft = new Float32Array(alpha);
  const band = new Uint8Array(count);
  for (let index = 0; index < count; index += 1) {
    if (!edge[index]) continue;
    const x = index % width;
    const y = (index - x) / width;
    for (let dy = -2; dy <= 2; dy += 1) {
      for (let dx = -2; dx <= 2; dx += 1) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < width && ny < height) band[ny * width + nx] = 1;
      }
    }
  }
  for (let index = 0; index < count; index += 1) {
    if (!band[index]) continue;
    const x = index % width;
    const y = (index - x) / width;
    let sum = 0;
    let cells = 0;
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        sum += alpha[ny * width + nx];
        cells += 1;
      }
    }
    soft[index] = Math.min(alpha[index], sum / cells) * 0.5 + alpha[index] * 0.5;
  }

  // The kept part is what is at least half opaque: the book, without the faint shadow around it.
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  let solid = 0;
  for (let index = 0; index < count; index += 1) {
    if (soft[index] < 0.5) continue;
    solid += 1;
    const x = index % width;
    const y = (index - x) / width;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  if (solid < count * LEFT_MIN || right < left) return null;
  const margin = Math.max(4, Math.round(0.02 * Math.max(right - left + 1, bottom - top + 1)));
  const crop = {
    x: Math.max(0, left - margin),
    y: Math.max(0, top - margin),
    width: Math.min(width, right + margin + 1) - Math.max(0, left - margin),
    height: Math.min(height, bottom + margin + 1) - Math.max(0, top - margin),
  };
  const result = new Uint8ClampedArray(crop.width * crop.height * 4);
  for (let y = 0; y < crop.height; y += 1) {
    const sourceY = crop.y + y;
    for (let x = 0; x < crop.width; x += 1) {
      const sourceX = crop.x + x;
      const from = sourceY * width + sourceX;
      const to = (y * crop.width + x) * 4;
      // A shadow beyond the book fades out across the margin, so the crop leaves no straight edge in it.
      const outside = Math.max(left - sourceX, sourceX - right, top - sourceY, sourceY - bottom, 0);
      const fade = Math.max(0, 1 - outside / margin);
      result[to] = out[from * 4];
      result[to + 1] = out[from * 4 + 1];
      result[to + 2] = out[from * 4 + 2];
      result[to + 3] = Math.round(soft[from] * fade * 255);
    }
  }
  return { data: result, width: crop.width, height: crop.height, crop };
}
