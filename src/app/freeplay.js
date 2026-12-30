// Starting a Freeplay round. Pore Perfect opens straight into one, with the last setup on this device.
import { gameStore, startTreatment } from './gameStore.js';
import { CUSTOMERS } from './modules.js';
import { loadCharacters, suggestedCharacter } from '../game/character/characters.js';
import { FREEPLAY_KINDS, FREEPLAY_MAX, randomCounts } from '../game/data/caseMix.js';
import { readJson, writeJson } from '../services/storage.js';
import { plugStore } from './plugs.js';

const KEY = 'poreperfect.freeplay.v1';
const NOSE_KEY = 'poreperfect.freeplay.nose.v1';
const FACE_KEY = 'poreperfect.freeplay.face.v1';
export const FREEPLAY_CUSTOMER = CUSTOMERS[0];

/** The last setup on this device, or a medium mix the first time. */
export function loadCounts() {
  const saved = readJson(KEY);
  const clean = {};
  let sum = 0;
  for (const k of FREEPLAY_KINDS) {
    const n = Math.max(0, Math.min(k.max, Math.floor(Number(saved?.[k.type])) || 0, FREEPLAY_MAX - sum));
    if (n) clean[k.type] = n;
    sum += n;
  }
  if (!sum) return { ...randomCounts(12), packedNose: 1 };
  // a setup from before the packed nose existed gets one, once
  if (!readJson(NOSE_KEY)) {
    writeJson(NOSE_KEY, true);
    if (!clean.packedNose && sum < FREEPLAY_MAX) clean.packedNose = 1;
  }
  return clean;
}
export const saveCounts = (counts) => writeJson(KEY, counts);

/** Call before the first round, so the face picked last time loads at once. */
export function rememberFace() {
  const id = readJson(FACE_KEY);
  if (typeof id === 'string') gameStore.setState({ characterFor: FREEPLAY_CUSTOMER.id, characterId: id });
}

/** A customer with a story brought a face of their own: the player's pick is back for the player's own round. */
export function forgetStoryFace() {
  if (!gameStore.getState().customer?.tale) return;
  const id = readJson(FACE_KEY);
  gameStore.setState({ characterFor: typeof id === 'string' ? FREEPLAY_CUSTOMER.id : null, characterId: typeof id === 'string' ? id : null, customer: null });
}

/** watch: the game plays by itself. No timer, no coins. */
export async function startFreeplay({ watch = false, counts = loadCounts() } = {}) {
  forgetStoryFace(); // a story's customer is not the player's own choice of face
  const base = FREEPLAY_CUSTOMER;
  const [list, usual] = await Promise.all([loadCharacters(), suggestedCharacter(base.id)]).catch(() => [[], null]);
  const { characterId, characterFor, customer } = gameStore.getState();
  const picked = characterFor === base.id || customer?.id === base.id ? characterId : null;
  // the customer carries the chosen face's own name and picture
  const face = list.find((c) => c.id === picked) || list.find((c) => c.id === usual);
  if (picked) writeJson(FACE_KEY, picked);
  startTreatment(
    { ...base, ...(face ? { name: face.name, portrait: face.portrait || base.portrait } : {}), intro: null, quotes: null, sandbox: true, customCases: true, freeplay: counts, plugs: plugStore.getState(), watch },
    'sandbox'
  );
}
