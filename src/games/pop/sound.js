// Pop Perfect's sounds. A small player of its own: the big one in game/audio loads every
// Pore Perfect sound, and this game only needs these few. The mute switch is shared.
const BASE = `${import.meta.env.BASE_URL || '/'}assets/audio/`;
const MUTE_KEY = 'porePerfect.audio.v1';
const list = (name, n) => Array.from({ length: n }, (_, i) => `${name}_${String(i + 1).padStart(2, '0')}`);
const CLIPS = {
  pop: list('asmr/pop', 12),
  small: list('asmr/pop_small', 8),
  jelly: list('asmr/squelch', 4),
  squeeze: list('asmr/squeeze', 3),
  peel: list('asmr/strip_peel', 3),
  glitter: list('ui/sparkle', 3),
  done: list('ui/success_chime', 3),
  toy: ['ui/star_1_01'],
};
const MAX_VOICES = 14;

let ctx = null;
let out = null;
let muted = readMuted();
let voices = [];
const buffers = {};
const last = {};

function readMuted() {
  try {
    return !!JSON.parse(localStorage.getItem(MUTE_KEY))?.muted;
  } catch {
    return false;
  }
}

function load() {
  if (ctx) return;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  try {
    ctx = new Ctx({ latencyHint: 'interactive' });
  } catch {
    return;
  }
  const limit = ctx.createDynamicsCompressor(); // fast slides stack many pops
  limit.threshold.value = -10;
  limit.connect(ctx.destination);
  out = ctx.createGain();
  out.gain.value = muted ? 0 : 1;
  out.connect(limit);
  for (const [id, files] of Object.entries(CLIPS)) {
    buffers[id] = [];
    files.forEach((f) =>
      fetch(`${BASE}${f}.mp3`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
        .then((b) => ctx.decodeAudioData(b))
        .then((b) => buffers[id].push(b))
        .catch(() => {}) // sound is optional
    );
  }
}

function play(id, { rate = 1, volume = 1, pan = 0, jitter = 0.07 } = {}) {
  if (muted || !ctx || ctx.state !== 'running') return;
  const clips = buffers[id];
  if (!clips?.length) return;
  let i = Math.floor(Math.random() * clips.length);
  if (i === last[id]) i = (i + 1) % clips.length; // never the same pop twice in a row
  last[id] = i;
  if (voices.length >= MAX_VOICES) voices.shift().stop();
  const src = ctx.createBufferSource();
  src.buffer = clips[i];
  src.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * jitter);
  const gain = ctx.createGain();
  gain.gain.value = volume * (0.85 + Math.random() * 0.3);
  let end = gain;
  if (ctx.createStereoPanner) {
    end = ctx.createStereoPanner();
    end.pan.value = pan;
    gain.connect(end);
  }
  src.connect(gain);
  end.connect(out);
  src.onended = () => {
    voices = voices.filter((v) => v !== src);
    end.disconnect();
  };
  voices.push(src);
  src.start();
}

// quiet while a full-screen ad plays
window.addEventListener('asmr-ad', (e) => (e.detail.on ? sound.pause() : sound.unlock()));

export const sound = {
  load,
  play,
  /** Browsers only allow sound after a touch or key. */
  unlock: () => {
    load();
    if (ctx && ctx.state !== 'running') return ctx.resume().catch(() => {});
    return Promise.resolve();
  },
  pause: () => ctx?.suspend().catch(() => {}),
  isMuted: () => muted,
  toggleMute: () => {
    muted = !muted;
    if (out) out.gain.value = muted ? 0 : 1;
    try {
      const all = JSON.parse(localStorage.getItem(MUTE_KEY)) || {};
      localStorage.setItem(MUTE_KEY, JSON.stringify({ ...all, muted }));
    } catch {
      /* optional */
    }
    return muted;
  },
};
