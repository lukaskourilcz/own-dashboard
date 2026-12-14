import { useCallback, useSyncExternalStore } from "react";
import { DEFAULT_TRACK, isOfferTrack, type OfferTrack } from "@/lib/jobs/tracks";

/**
 * The Dev jobs track the owner looked at last, remembered on this device (localStorage). It starts on Fullstack, and
 * a private window or blocked storage only forgets the choice.
 */

const KEY = "od.devJobsTrack";
const listeners = new Set<() => void>();
// Used only when storage refuses the write, so the choice still holds on this page.
let memory: OfferTrack | null = null;

export function readTrackChoice(): OfferTrack {
  try {
    const value = globalThis.localStorage?.getItem(KEY);
    return isOfferTrack(value) ? value : DEFAULT_TRACK;
  } catch {
    return DEFAULT_TRACK;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function writeTrackChoice(track: OfferTrack): void {
  memory = null;
  try {
    globalThis.localStorage?.setItem(KEY, track);
  } catch {
    // Private mode or full storage: the choice holds until the page reloads.
    memory = track;
  }
  for (const listener of listeners) listener();
}

const snapshot = () => memory ?? readTrackChoice();

/** The chosen track and its setter. The server and the first render use Fullstack. */
export function useTrackChoice(): [OfferTrack, (track: OfferTrack) => void] {
  const track = useSyncExternalStore(subscribe, snapshot, () => DEFAULT_TRACK);
  const set = useCallback((next: OfferTrack) => writeTrackChoice(next), []);
  return [track, set];
}
