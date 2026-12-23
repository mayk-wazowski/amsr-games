import { startTreatment } from '../app/gameStore.js';

/** Starts a Live round: a few spots to begin with, then viewers add the rest. */
export function startLive(customer) {
  startTreatment({ ...customer, intro: null, quotes: null, sandbox: true, customCases: true, live: true, freeplay: { juicyPimple: 4, blackhead: 3, whitehead: 1 } }, 'sandbox');
}
