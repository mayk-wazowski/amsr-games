import { startTreatment, go } from '../app/gameStore.js';
import { canStream } from '../services/admin.js';

/** Starts a Live round: a few spots to begin with, then viewers add the rest. */
export function startLive(customer) {
  if (!canStream()) return go('freeplay'); // visitors don't get the stream controls
  return startTreatment({ ...customer, intro: null, quotes: null, sandbox: true, customCases: true, live: true, freeplay: { juicyPimple: 4, blackhead: 3, whitehead: 1 } }, 'sandbox');
}
