import { createStore } from './createStore.js';
import { progress, auth, sfx, CUSTOMERS } from './modules.js';
import { screenAllowed } from '../services/admin.js';

// the random case mix is optional: without it a round uses the customer's own conditions
const caseMix = Object.values(import.meta.glob('../game/data/caseMix.js', { eager: true }))[0] || {};
const spreadCounts = caseMix.spreadCounts || (() => []);
const randomConditions = caseMix.randomConditions || ((c) => c?.conditions || []);
const newRoundSeed = caseMix.newRoundSeed || (() => (Math.random() * 0xffffffff) >>> 0);

export const gameStore = createStore({
  screen: 'loading', // the game opens straight into a round (see App.jsx)
  prevScreen: null,
  mode: 'campaign', // campaign | free | sandbox | daily
  customer: null,
  profile: null,
  session: null,
  result: null,
  toasts: [],
  character: { root: null, ready: false, isPlaceholder: true, error: null },
  toolsReady: false, // every tool's shaders, textures and sounds are prepared (see ToolWarmup)
  snapshots: { before: null, after: null },
  previewTheme: null,
  stageRoom: null, // the room that goes with the look of the stream page (src/live/looks.js)
  previewDecorations: null,
  menuOrbit: true,
  graphicsLost: false, // the browser dropped the 3D picture
  characterFor: null, // the customer that face was picked for
  characterId: null, // face picked for the current customer (null = their suggested face)
  menuCustomerId: CUSTOMERS[0]?.id || null, // whose face the 3D room shows outside a round
});

export const useGame = gameStore.useStore;
const set = gameStore.setState;
const get = gameStore.getState;

let toastId = 0;
export function toast(text, kind = 'info', ms = 2600) {
  const id = ++toastId;
  set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, kind }] }));
  setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), ms);
}

export function go(screen) {
  if (!screenAllowed(screen)) screen = 'freeplay'; // visitors have only Freeplay
  if (screen === get().screen) return;
  sfx(['ui_open', 'ui_click']);
  set((s) => ({ prevScreen: s.screen, screen, previewTheme: null, previewDecorations: null }));
}

export function back() {
  go(get().prevScreen && get().prevScreen !== 'loading' ? get().prevScreen : 'menu');
}

export async function refreshProfile() {
  try {
    const profile = await progress.loadProfile();
    set({ profile });
    return profile;
  } catch (e) {
    console.warn('[profile] load failed', e);
    return get().profile;
  }
}

export async function refreshSession() {
  try {
    const session = await auth.getSession();
    set({ session: session || null });
  } catch {
    set({ session: null });
  }
}

export function setCharacter(patch) {
  set((s) => ({ character: { ...s.character, ...patch } }));
}

export function startTreatment(customer, mode = get().mode) {
  if (mode !== 'sandbox' && !screenAllowed('select')) return go('freeplay'); // the other modes are the admin's
  const sameCustomer = get().customer?.id === customer?.id || get().characterFor === customer?.id;
  // every round: a fresh random mix of cases in random spots (Freeplay keeps the player's own numbers)
  if (customer?.freeplay) {
    const roundSeed = customer.fixedSeed ?? newRoundSeed(); // (the daily customer is the same for everybody)
    customer = { ...customer, roundSeed, conditions: customer.story?.where || spreadCounts(customer.freeplay, roundSeed) };
  } else if (customer && !customer.customCases) {
    const roundSeed = newRoundSeed();
    customer = { ...customer, roundSeed, conditions: randomConditions(customer, roundSeed) };
  }
  set({ customer, characterId: sameCustomer ? get().characterId : null, mode, result: null, snapshots: { before: null, after: null }, prevScreen: get().screen, screen: 'treatment' });
  return undefined;
}

export function setSnapshot(which, dataUrl) {
  set((s) => ({ snapshots: { ...s.snapshots, [which]: dataUrl } }));
}

export function showResults(result) {
  set({ result, prevScreen: 'treatment', screen: 'results' });
}

export const levelProgress = (profile) => {
  if (!profile) return { level: 1, frac: 0 };
  const level = profile.level || 1;
  if (profile.levelProgress?.ratio != null) return { level, frac: profile.levelProgress.ratio };
  if (profile.xpForNext && profile.xpIntoLevel != null) return { level, frac: Math.min(1, profile.xpIntoLevel / profile.xpForNext) };
  // matches the fallback curve: level = 1 + floor(sqrt(xp/50))
  const lo = 50 * (level - 1) ** 2;
  const hi = 50 * level ** 2;
  return { level, frac: Math.max(0, Math.min(1, ((profile.xp || 0) - lo) / (hi - lo || 1))) };
};
