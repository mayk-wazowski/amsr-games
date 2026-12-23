// Ear Perfect's sounds: its own set plus the shared ones, placed in the left or right headphone.
import { audio, SOUNDS } from '../../game/audio/AudioManager.js';

const files = (id, n) => Array.from({ length: n }, (_, i) => `ear/${id}_0${i + 1}`);
Object.assign(SOUNDS, {
  // Pick rubbing along the edge of the wax.
  ear_scrape: { category: 'asmr', files: files('ear_scrape', 8), loop: false, preload: true, maxVoices: 2, rateJitter: 0.09, minInterval: 130 },
  // Dry wax cracking away from the wall.
  ear_crackle: { category: 'asmr', files: files('ear_crackle', 6), loop: false, preload: true, maxVoices: 2, rateJitter: 0.07, minInterval: 90 },
  // One small crumb coming off.
  ear_crumb: { category: 'asmr', files: files('ear_crumb', 6), loop: false, preload: true, maxVoices: 3, rateJitter: 0.08, minInterval: 40 },
  // A softening drop landing deep in the ear.
  ear_drop: { category: 'asmr', files: files('ear_drop', 5), loop: false, preload: true, maxVoices: 3, rateJitter: 0.08, minInterval: 40 },
  // A big soft brush gliding past.
  ear_brush: { category: 'asmr', files: files('ear_brush', 7), loop: false, preload: true, maxVoices: 3, rateJitter: 0.07, minInterval: 260 },
  // Sticky threads letting go during a slow pull.
  ear_peel: { category: 'asmr', files: files('ear_peel', 6), loop: false, preload: true, maxVoices: 2, rateJitter: 0.06, minInterval: 200 },
  // Drops fizzing in the wax.
  ear_fizz: { category: 'asmr', files: files('ear_fizz', 4), loop: false, preload: true, maxVoices: 2, rateJitter: 0.06, minInterval: 200 },
  // A tuning fork humming when the ear is clean.
  ear_hum: { category: 'asmr', files: files('ear_hum', 2), loop: false, preload: true, maxVoices: 1, rateJitter: 0.01 },
  // The plug coming free.
  ear_plug_pop: { category: 'asmr', files: files('ear_plug_pop', 4), loop: false, preload: true, maxVoices: 1, rateJitter: 0.03 },
});

const USED = [
  'ear_brush', 'ear_peel', 'ear_fizz', 'ear_hum',
  'ear_scrape', 'ear_crackle', 'ear_crumb', 'ear_drop', 'ear_plug_pop', 'dropper_squeeze', 'foam_lather', 'squelch', 'gunk_ooze', 'squeeze_loop', 'hair_slip',
  'pop_small', 'extract_complete', 'tweezer_click', 'vacuum_loop', 'vacuum_slurp', 'rinse_loop', 'swab_roll', 'sparkle', 'success_chime', 'stage_complete',
  'treatment_complete', 'star_1', 'star_2', 'star_3', 'coin', 'ui_click', 'ui_confirm', 'tool_select', 'glove_snap',
];

const safe = (f) => {
  try {
    return f();
  } catch {
    return null; // sound is optional
  }
};

export const fx = {
  play: (id, opts) => safe(() => audio.play(id, opts)),
  loop: (key, id, opts) => safe(() => audio.loop(id, { ...opts, key: `ear-${key}` })),
  stop: (key) => safe(() => audio.isLooping(`ear-${key}`) && audio.stopLoop(`ear-${key}`)),
  react: (mood, voice, opts) => safe(() => audio.react(mood, voice, opts)),
  unlock: () => Promise.resolve(safe(() => audio.unlock())).then(() => safe(() => audio.preload(USED))),
  music: (id) => safe(() => audio.playMusic(id)),
  ambience: (id) => safe(() => audio.playAmbience(id)),
  quiet: () => safe(() => audio.stopAll({ includeMusic: true })),
  toggleMute: () => safe(() => audio.toggleMute()),
  isMuted: () => !!safe(() => audio.getSettings().muted),
};
