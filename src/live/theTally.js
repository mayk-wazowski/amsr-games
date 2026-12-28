import { safeStorage } from '../services/storage.js';
import { Tally } from './tally.js';

let tally = null;
/** The one count of this stream (tally.js). */
export const theTally = () => (tally ||= new Tally(safeStorage));
