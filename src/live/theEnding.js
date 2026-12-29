import { Ending } from './ending.js';
import { safeStorage } from '../services/storage.js';

const forThisWindow = () => {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
};
let ending = null;
/** The one ending of this stream (ending.js). */
export const theEnding = () => (ending ||= new Ending(forThisWindow(), safeStorage));
