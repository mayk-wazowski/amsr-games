import { startTreatment, go } from '../app/gameStore.js';
import { canStream } from '../services/admin.js';

/** Starts a Live round: a packed nose and a few spots to begin with, then viewers add the rest. */
export function startLive(customer) {
  if (!canStream()) return go('freeplay'); // visitors don't get the stream controls
  return startTreatment({ ...customer, intro: null, quotes: null, sandbox: true, customCases: true, live: true, freeplay: { packedNose: 1, juicyPimple: 3, blackhead: 1, whitehead: 1 } }, 'sandbox');
}
