import { describe, expect, it } from "vitest";
import { historyReducer } from "@/components/text-carousels/use-deck-history";
import { createDeck } from "@/lib/text-carousels/deck";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import type { Deck } from "@/lib/text-carousels/model";

const start = createDeck({ text: "Jedna věta.", title: "T", subtitle: "" }, metricsMeasureFor).deck;
const initial = { past: [], present: start, future: [], key: null, at: 0 };
const withCaption = (caption: string) => (deck: Deck) => ({ ...deck, caption });

describe("carousel undo history", () => {
  it("undoes and redoes changes", () => {
    let state = historyReducer(initial, { type: "change", update: withCaption("a"), key: null, at: 1_000 });
    state = historyReducer(state, { type: "change", update: withCaption("b"), key: null, at: 1_100 });
    expect(state.present.caption).toBe("b");
    state = historyReducer(state, { type: "undo" });
    expect(state.present.caption).toBe("a");
    state = historyReducer(state, { type: "undo" });
    expect(state.present).toBe(start);
    expect(historyReducer(state, { type: "undo" })).toBe(state);
    state = historyReducer(state, { type: "redo" });
    expect(state.present.caption).toBe("a");
  });

  it("merges quick edits of the same kind into one step", () => {
    let state = historyReducer(initial, { type: "change", update: withCaption("A"), key: "caption", at: 1_000 });
    state = historyReducer(state, { type: "change", update: withCaption("Ah"), key: "caption", at: 1_300 });
    state = historyReducer(state, { type: "change", update: withCaption("Ahoj"), key: "caption", at: 1_600 });
    expect(state.past).toHaveLength(1);
    state = historyReducer(state, { type: "change", update: withCaption("Ahoj!"), key: "caption", at: 5_000 });
    expect(state.past).toHaveLength(2);
    expect(historyReducer(state, { type: "undo" }).present.caption).toBe("Ahoj");
  });

  it("drops the redo steps after a new change and ignores changes that change nothing", () => {
    let state = historyReducer(initial, { type: "change", update: withCaption("a"), key: null, at: 1 });
    state = historyReducer(state, { type: "undo" });
    state = historyReducer(state, { type: "change", update: withCaption("c"), key: null, at: 2 });
    expect(state.future).toEqual([]);
    expect(historyReducer(state, { type: "change", update: (deck) => deck, key: null, at: 3 })).toBe(state);
  });
});
