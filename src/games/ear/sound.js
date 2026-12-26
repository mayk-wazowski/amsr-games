// Ear Perfect's sounds: its own set (sounds.js, made by audio/generate_ear_sounds.py) plus the shared ones.
import EAR from './sounds.js';
import { makeFx } from '../fx.js';

export const fx = makeFx('ear', EAR, [
  'stretch_loop', 'stretch_bit', 'dropper_squeeze', 'squelch', 'gunk_ooze', 'wet_tail', 'hair_slip', 'tweezer_click', 'vacuum_loop', 'vacuum_slurp', 'pore_suck',
  'count_milestone', 'sparkle', 'stage_complete', 'treatment_complete', 'star_1', 'star_2', 'star_3', 'coin', 'ui_click', 'ui_confirm', 'tool_select', 'glove_snap',
]);
