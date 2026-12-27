// Ear Perfect's sounds: mostly Pore Perfect's pops, pulls and squelches, plus a few of its own (sounds.js, made by audio/generate_ear_sounds.py).
import EAR from './sounds.js';
import { makeFx } from '../fx.js';

export const fx = makeFx('ear', EAR, [
  'pop', 'pop_small', 'pop_juicy', 'pop_giant', 'wet_tail', 'strand_pull', 'strand_long', 'stretch_loop', 'stretch_bit', 'squelch', 'squeeze', 'gunk_ooze',
  'strip_peel_loop', 'peel_bit', 'strip_peel', 'strip_rip', 'tissue_loop', 'tissue_touch', 'swab_roll', 'squeeze_loop', 'squeeze_bit', 'pore_tick', 'pore_suck', 'dropper_squeeze', 'hair_slip', 'tweezer_click', 'vacuum_loop', 'vacuum_slurp',
  'count_milestone', 'sparkle', 'stage_complete', 'treatment_complete', 'star_1', 'star_2', 'star_3', 'coin', 'ui_click', 'ui_confirm', 'tool_select', 'glove_snap',
]);
