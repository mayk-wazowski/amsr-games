// Smile Perfect's sounds: mostly Pore Perfect's pops, slips and squelches, plus a few of its own (sounds.js, made by audio/generate_smile_sounds.py).
import SMILE from './sounds.js';
import { makeFx } from '../fx.js';

export const fx = makeFx('smile', SMILE, [
  'pop_small', 'pop_juicy', 'pop_giant', 'wet_tail', 'strand_pull', 'pore_tick', 'stretch_loop', 'stretch_bit', 'squelch', 'gunk_ooze', 'squeeze_loop', 'squeeze_bit',
  'strip_peel_loop', 'peel_bit', 'tissue_loop', 'tissue_touch', 'hole_close', 'foam_lather', 'tweezer_click', 'vacuum_slurp',
  'count_milestone', 'sparkle', 'stage_complete', 'treatment_complete', 'star_1', 'star_2', 'star_3', 'coin', 'ui_click', 'ui_confirm', 'tool_select', 'glove_snap',
]);
