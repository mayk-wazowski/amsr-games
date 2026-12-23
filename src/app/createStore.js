import { useSyncExternalStore } from 'react';

/** Tiny external store: getState / setState / subscribe + a React hook with selector. */
export function createStore(initial) {
  let state = initial;
  const listeners = new Set();
  const getState = () => state;
  const setState = (patch) => {
    const next = typeof patch === 'function' ? patch(state) : patch;
    state = { ...state, ...next };
    listeners.forEach((l) => l(state));
  };
  const subscribe = (l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  };
  const useStore = (selector = (s) => s) => useSyncExternalStore(subscribe, () => selector(state), () => selector(state));
  return { getState, setState, subscribe, useStore };
}
