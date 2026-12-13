/**
 * One recording 2D canvas context for every drawing test. It draws nothing and writes down each call with the state
 * at that moment. `save` and `restore` keep a real stack, as a browser does, so a test can prove that nothing one op
 * sets (opacity, composite mode, filter, shadow, clip, transform) leaks into the next.
 *
 * Gradients are recorded objects. Like a browser, `addColorStop` throws on an offset outside 0 to 1 or a colour it
 * cannot read, and `createRadialGradient` throws on a negative radius. `filter` exists on the context only with
 * `{ filter: true }`, so a test can take both the filter path and the Safari path; `roundRect` exists unless
 * `{ roundRect: false }`.
 */

/** The current transform as [a, b, c, d, e, f], in the order `setTransform` takes them. */
export type Transform = [number, number, number, number, number, number];

export type ContextState = {
  globalAlpha: number;
  fillStyle: unknown;
  strokeStyle: unknown;
  globalCompositeOperation: string;
  filter: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
  shadowColor: string;
  font: string;
  lineWidth: number;
  transform: Transform;
  /** Whether a clip is set: `clip` was called since the last `save` it is restored to. */
  clipped: boolean;
  /** Anything else the code under test set, such as `textAlign` or `lineCap`. */
  [other: string]: unknown;
};

export type Call = { name: string; args: unknown[]; state: ContextState };

export type RecordedGradient = { kind: "linear" | "radial"; args: number[]; stops: Array<[number, string]>; addColorStop: (offset: number, color: string) => void };

const IDENTITY: Transform = [1, 0, 0, 1, 0, 0];
const COLOR = /^(#[0-9a-f]{6}|rgba\(\d{1,3}, \d{1,3}, \d{1,3}, \d+(\.\d+)?\))$/i;

function fresh(): ContextState {
  return {
    globalAlpha: 1,
    fillStyle: "#000000",
    strokeStyle: "#000000",
    globalCompositeOperation: "source-over",
    filter: "none",
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    shadowColor: "rgba(0, 0, 0, 0)",
    font: "10px sans-serif",
    lineWidth: 1,
    transform: [...IDENTITY],
    clipped: false,
  };
}

/** a × b for two transforms, as `transform(...)` applies b after a. */
function multiply([a1, b1, c1, d1, e1, f1]: Transform, [a2, b2, c2, d2, e2, f2]: Transform): Transform {
  return [a1 * a2 + c1 * b2, b1 * a2 + d1 * b2, a1 * c2 + c1 * d2, b1 * c2 + d1 * d2, a1 * e2 + c1 * f2 + e1, b1 * e2 + d1 * f2 + f1];
}

export function recordingContext(options: { filter?: boolean; roundRect?: boolean } = {}): { context: CanvasRenderingContext2D; calls: Call[] } {
  const calls: Call[] = [];
  let state = fresh();
  const stack: ContextState[] = [];
  const snapshot = (): ContextState => ({ ...state, transform: [...state.transform] });
  const record = (name: string, args: unknown[]) => calls.push({ name, args, state: snapshot() });
  const apply = (by: Transform) => {
    state.transform = multiply(state.transform, by);
  };
  const gradient = (kind: RecordedGradient["kind"], args: number[]): RecordedGradient => {
    const stops: Array<[number, string]> = [];
    return {
      kind,
      args,
      stops,
      addColorStop: (offset, color) => {
        if (!(offset >= 0 && offset <= 1)) throw new RangeError(`offset ${offset}`);
        if (!COLOR.test(color)) throw new SyntaxError(`colour ${color}`);
        stops.push([offset, color]);
      },
    };
  };

  const methods: Record<string, (...args: never[]) => unknown> = {
    save: () => {
      record("save", []);
      stack.push(snapshot());
    },
    restore: () => {
      record("restore", []);
      state = stack.pop() ?? state;
    },
    clip: (...args: unknown[]) => {
      record("clip", args);
      state.clipped = true;
    },
    setTransform: (a: number, b: number, c: number, d: number, e: number, f: number) => {
      record("setTransform", [a, b, c, d, e, f]);
      state.transform = [a, b, c, d, e, f];
    },
    resetTransform: () => {
      record("resetTransform", []);
      state.transform = [...IDENTITY];
    },
    transform: (a: number, b: number, c: number, d: number, e: number, f: number) => {
      record("transform", [a, b, c, d, e, f]);
      apply([a, b, c, d, e, f]);
    },
    translate: (x: number, y: number) => {
      record("translate", [x, y]);
      apply([1, 0, 0, 1, x, y]);
    },
    rotate: (angle: number) => {
      record("rotate", [angle]);
      apply([Math.cos(angle), Math.sin(angle), -Math.sin(angle), Math.cos(angle), 0, 0]);
    },
    scale: (x: number, y: number) => {
      record("scale", [x, y]);
      apply([x, 0, 0, y, 0, 0]);
    },
    getTransform: () => {
      const [a, b, c, d, e, f] = state.transform;
      return { a, b, c, d, e, f };
    },
    createLinearGradient: (...args: number[]) => {
      record("createLinearGradient", args);
      return gradient("linear", args);
    },
    createRadialGradient: (...args: number[]) => {
      record("createRadialGradient", args);
      if (args[2] < 0 || args[5] < 0) throw new RangeError("negative radius");
      return gradient("radial", args);
    },
  };

  const absent = (name: string) => (name === "filter" && !options.filter) || (name === "roundRect" && options.roundRect === false);
  const context = new Proxy(methods, {
    has: (_target, name) => typeof name === "string" && !absent(name),
    get: (_target, name) => {
      if (typeof name !== "string" || absent(name)) return undefined;
      if (name in methods) return methods[name];
      if (name in state) return state[name];
      return (...args: unknown[]) => {
        record(name, args);
      };
    },
    set: (_target, name, value: unknown) => {
      if (typeof name === "string") state[name] = value;
      return true;
    },
  });
  return { context: context as unknown as CanvasRenderingContext2D, calls };
}

/** The calls with one of the given names, in order. */
export function named(calls: Call[], ...names: string[]): Call[] {
  return calls.filter((call) => names.includes(call.name));
}
