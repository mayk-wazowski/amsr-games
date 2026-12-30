import { safeStorage } from '../services/storage.js';
import { Boss } from './boss.js';
import { Clips } from './clips.js';
import { Vote } from './vote.js';

let boss = null;
/** The one boss of this stream (boss.js). */
export const theBoss = () => (boss ||= new Boss(safeStorage));
let clips = null;
/** The moments of this stream to cut out later (clips.js). */
export const theClips = () => (clips ||= new Clips(safeStorage));
let vote = null;
/** The one chat vote of this stream (vote.js). */
export const theVote = () => (vote ||= new Vote(safeStorage));
