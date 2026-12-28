// The plug sliders of Freeplay, kept on this device.
import { createStore } from './createStore.js';
import { readJson, writeJson } from '../services/storage.js';
import { PLUG_DEFAULTS, cleanPlugs } from '../game/data/plugs.js';

const KEY = 'poreperfect.plugs.v1';
export const plugStore = createStore(cleanPlugs(readJson(KEY)));
export const usePlugs = plugStore.useStore;

export function setPlugs(patch) {
  const next = cleanPlugs({ ...plugStore.getState(), ...patch });
  plugStore.setState(next);
  writeJson(KEY, next);
}
export const resetPlugs = () => setPlugs(PLUG_DEFAULTS);
