// Smile Perfect's sounds: its own set plus the shared ones, panned to where the tool is.
import { audio, SOUNDS } from '../../game/audio/AudioManager.js';

const files = (id, n) => Array.from({ length: n }, (_, i) => `smile/${id}_0${i + 1}`);
Object.assign(SOUNDS, {
  // Steel hook rubbing over hard tartar.
  smile_scrape: { category: 'asmr', files: files('smile_scrape', 8), loop: false, preload: true, maxVoices: 2, rateJitter: 0.09, minInterval: 90 },
  // A piece cracking off.
  smile_crack: { category: 'asmr', files: files('smile_crack', 6), loop: false, preload: true, maxVoices: 3, rateJitter: 0.07, minInterval: 60 },
  // The loose chip ticking away.
  smile_chip: { category: 'asmr', files: files('smile_chip', 6), loop: false, preload: true, maxVoices: 3, rateJitter: 0.1, minInterval: 40 },
  // The biggest piece breaking free.
  smile_big_crack: { category: 'asmr', files: files('smile_big_crack', 3), loop: false, preload: true, maxVoices: 1, rateJitter: 0.03 },
  // Food slipping out from between two teeth.
  smile_pluck: { category: 'asmr', files: files('smile_pluck', 4), loop: false, preload: true, maxVoices: 2, rateJitter: 0.08 },
  // Soft bristles spinning in minty paste.
  smile_polish: { category: 'asmr', files: ['smile/smile_polish_01'], loop: true, preload: true, maxVoices: 1 },
});

const USED = [
  'smile_scrape', 'smile_crack', 'smile_chip', 'smile_big_crack', 'smile_pluck', 'smile_polish', 'foam_lather', 'squelch', 'squeeze_loop',
  'pop_small', 'extract_complete', 'tweezer_click', 'vacuum_loop', 'vacuum_slurp', 'rinse_loop', 'sparkle', 'success_chime', 'stage_complete',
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
  loop: (key, id, opts) => safe(() => audio.loop(id, { ...opts, key: `smile-${key}` })),
  stop: (key) => safe(() => audio.isLooping(`smile-${key}`) && audio.stopLoop(`smile-${key}`)),
  react: (mood, voice, opts) => safe(() => audio.react(mood, voice, opts)),
  unlock: () => Promise.resolve(safe(() => audio.unlock())).then(() => safe(() => audio.preload(USED))),
  music: (id) => safe(() => audio.playMusic(id)),
  ambience: (id) => safe(() => audio.playAmbience(id)),
  quiet: () => safe(() => audio.stopAll({ includeMusic: true })),
  toggleMute: () => safe(() => audio.toggleMute()),
  isMuted: () => !!safe(() => audio.getSettings().muted),
};
