// Tiny external store so CORE's HUD can read live treatment state without
// prop drilling: const s = useTreatmentState(); s.stage, s.done, s.total,
// s.progress, s.hover {name, tool, hint}, s.hint, s.mistakes.
import { useSyncExternalStore } from 'react';

let state = { ready: false, stage: null, tool: null, done: 0, total: 0, progress: 0, hover: null, hint: null, mistakes: 0 };
const subs = new Set();

export const treatmentStore = {
  get: () => state,
  set(patch) {
    const next = { ...state, ...patch };
    // only notify when something a HUD shows has changed
    const keys = Object.keys(patch);
    if (keys.every((k) => sameish(state[k], next[k]))) return;
    state = next;
    subs.forEach((f) => f());
  },
  subscribe(f) {
    subs.add(f);
    return () => subs.delete(f);
  },
};

function sameish(a, b) {
  if (a === b) return true;
  if (a && b && typeof a === 'object') return a.id === b.id && a.name === b.name;
  return false;
}

export function useTreatmentState() {
  return useSyncExternalStore(treatmentStore.subscribe, treatmentStore.get, treatmentStore.get);
}

/** The UV lamp's switch: the treatment screen sets it, UVLight.js reads it every frame. */
export const uvLamp = { on: false };
