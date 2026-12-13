"use client";

import { useCallback, useReducer } from "react";
import type { Deck } from "@/lib/text-carousels/model";

/** How many steps Undo can go back. */
const LIMIT = 100;
/** Edits of the same kind closer together than this are one step, so typing a sentence is undone at once. */
const MERGE_MS = 1_200;

type History = { past: Deck[]; present: Deck; future: Deck[]; key: string | null; at: number };
type Action =
  | { type: "change"; update: (deck: Deck) => Deck; key: string | null; at: number }
  | { type: "undo" }
  | { type: "redo" };

export function historyReducer(state: History, action: Action): History {
  if (action.type === "undo") {
    const previous = state.past[state.past.length - 1];
    if (!previous) return state;
    return { past: state.past.slice(0, -1), present: previous, future: [state.present, ...state.future], key: null, at: 0 };
  }
  if (action.type === "redo") {
    const [next, ...future] = state.future;
    if (!next) return state;
    return { past: [...state.past, state.present].slice(-LIMIT), present: next, future, key: null, at: 0 };
  }
  const next = action.update(state.present);
  if (next === state.present) return state;
  const merge = action.key !== null && action.key === state.key && action.at - state.at < MERGE_MS;
  return { past: merge ? state.past : [...state.past, state.present].slice(-LIMIT), present: next, future: [], key: action.key, at: action.at };
}

export type DeckHistory = {
  deck: Deck;
  /** Changes the deck as one Undo step; edits with the same `key` in quick succession merge into one step. */
  change: (update: (deck: Deck) => Deck, key?: string) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  /** The deck Undo would bring back and the one Redo would, so the editor can tell what a step changes. */
  undoDeck: Deck | null;
  redoDeck: Deck | null;
};

export function useDeckHistory(initial: Deck): DeckHistory {
  const [state, dispatch] = useReducer(historyReducer, initial, (deck): History => ({ past: [], present: deck, future: [], key: null, at: 0 }));
  const change = useCallback((update: (deck: Deck) => Deck, key?: string) => dispatch({ type: "change", update, key: key ?? null, at: Date.now() }), []);
  const undo = useCallback(() => dispatch({ type: "undo" }), []);
  const redo = useCallback(() => dispatch({ type: "redo" }), []);
  const undoDeck = state.past[state.past.length - 1] ?? null;
  const redoDeck = state.future[0] ?? null;
  return { deck: state.present, change, undo, redo, canUndo: undoDeck !== null, canRedo: redoDeck !== null, undoDeck, redoDeck };
}
