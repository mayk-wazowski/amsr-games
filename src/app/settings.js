import { createStore } from './createStore.js';
import { audio, usingFallbackAudio } from './modules.js';
import { PHONE } from './device.js';
import { STREAM, getPrefs, goreChosen, setPrefs } from '../extras/prefs.js';

const KEY = 'poreperfect.settings.v1';

export const guessQuality = () => {
  if (typeof window === 'undefined') return 'medium';
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || window.matchMedia?.('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency || 4;
  // an iPhone tells every page that it has few cores, however fast it is
  if (mobile) return cores >= 8 || /iPhone|iPad/i.test(navigator.userAgent) ? 'medium' : 'low';
  return cores >= 8 ? 'high' : 'medium';
};

export const AUDIO_CATEGORIES = [
  { id: 'asmr', label: 'ASMR treatment' },
  { id: 'tools', label: 'Tool sounds' },
  { id: 'cleaning', label: 'Cleaning' },
  { id: 'water', label: 'Water & towel' },
  { id: 'reactions', label: 'Customer reactions' },
  { id: 'ambience', label: 'Spa ambience' },
  { id: 'music', label: 'Music' },
  { id: 'ui', label: 'Interface' },
];

const defaults = () => ({
  graphics: 'auto', // 'auto' picks low / medium / high from the frame rate
  master: 0.85,
  volumes: { asmr: 0.9, tools: 0.8, cleaning: 0.8, water: 0.75, reactions: 0.7, ambience: 0.45, music: 0.35, ui: 0.6 },
  muted: false,
  musicOn: true,
  hud: 'full', // 'full' | 'minimal'
  showHints: true,
  blood: true, // a bead of blood after some pops
  autoTool: false, // true: pressing a case picks the right tool by itself. Off, the tool only changes when the player picks one
  touchLens: true, // close-up bubble above the finger on touch screens
  cameraSpeed: 1,
  reduceMotion: false,
  showFps: false,
  version: 3,
});

const load = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!saved) return defaults();
    const d = defaults();
    if (!(saved.version >= 3)) delete saved.autoTool; // it was on for everybody before; now it is a choice
    return { ...d, ...saved, version: d.version, volumes: { ...d.volumes, ...(saved.volumes || {}) } };
  } catch {
    return defaults();
  }
};

export const settingsStore = createStore(load());
export const useSettings = settingsStore.useStore;

export function applyAudioSettings(s = settingsStore.getState()) {
  // The real AudioManager keeps and saves its own volumes; only drive the stand-in.
  if (!usingFallbackAudio) return;
  try {
    // Raw slider values: the AudioManager applies master itself.
    for (const c of AUDIO_CATEGORIES) audio.setVolume(c.id, s.volumes[c.id] ?? 1);
    if (typeof audio.setMasterVolume === 'function') audio.setMasterVolume(s.master);
    else audio.setVolume('master', s.master);
    if (typeof audio.setMusicEnabled === 'function') audio.setMusicEnabled(!!s.musicOn);
    audio.mute(!!s.muted);
  } catch {
    /* optional */
  }
}

export function updateSettings(patch) {
  if ('blood' in patch && !STREAM && getPrefs().lessGore !== (patch.blood === false)) setPrefs({ lessGore: patch.blood === false });
  settingsStore.setState(patch);
  const s = settingsStore.getState();
  try {
    let keep = s;
    if (!STREAM && !('blood' in patch)) {
      const was = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (typeof was?.blood === 'boolean') keep = { ...s, blood: was.blood }; // the stream's own switch stays as it is
    }
    localStorage.setItem(KEY, JSON.stringify(keep));
  } catch {
    /* storage may be full or blocked */
  }
  applyAudioSettings(s);
}

export function resetSettings() {
  updateSettings(defaults());
}

// Switching quality never rebuilds the scene: only the pixel ratio, shadow map size and
// extra room furniture change, so it applies at once. Shadows stay on in every preset
// so no shader has to recompile. High is tuned to hold 60 fps on a typical MacBook.
export const QUALITY = {
  low: { dpr: [0.7, 1], shadows: true, envRes: 128, physicalSkin: false, antialias: true, shadowMapSize: 512, furniture: false },
  // (on a phone the face stands closer, so with fewer dots the skin is as sharp as before and the work stays the same)
  medium: { dpr: [1, PHONE ? 1.25 : 1.4], shadows: true, envRes: 128, physicalSkin: true, antialias: true, shadowMapSize: 1024, furniture: true },
  high: { dpr: [1, 1.75], shadows: true, envRes: 128, physicalSkin: true, antialias: true, shadowMapSize: 1024, furniture: true },
};
export const QUALITY_STEPS = ['low', 'medium', 'high'];

// Less gore is one choice for all games, so what was chosen in another game counts here too. A stream keeps the streamer's own switch.
if (!STREAM && typeof window !== 'undefined') {
  if (goreChosen()) settingsStore.setState({ blood: !getPrefs().lessGore });
  else if (settingsStore.getState().blood === false) setPrefs({ lessGore: true }); // switched off before there was one for all games
}
