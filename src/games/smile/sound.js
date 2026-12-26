// Smile Perfect's sounds: its own set (sounds.js, made by audio/generate_smile_sounds.py) plus the shared ones.
import SMILE from './sounds.js';
import { makeFx } from '../fx.js';

export const fx = makeFx('smile', SMILE, [
  'stretch_loop', 'stretch_bit', 'foam_lather', 'squelch', 'wet_tail', 'tweezer_click', 'vacuum_slurp',
  'count_milestone', 'sparkle', 'stage_complete', 'treatment_complete', 'star_1', 'star_2', 'star_3', 'coin', 'ui_click', 'ui_confirm', 'tool_select', 'glove_snap',
]);
