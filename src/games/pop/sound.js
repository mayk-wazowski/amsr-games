// Pop Perfect's sounds. A small player of its own: the big one in game/audio loads every
// Pore Perfect sound, and this game only needs these few. The mute switch and the volume are shared.
const BASE = `${import.meta.env.BASE_URL || '/'}assets/audio/`;
const MUTE_KEY = 'porePerfect.audio.v1';
const list = (name, n) => Array.from({ length: n }, (_, i) => `${name}_${String(i + 1).padStart(2, '0')}`);
// its own copies: bubble wrap should stay dry and round while Pore Perfect's pops get wetter
const CLIPS = {
  pop: list('pop/pop', 12),
  small: list('pop/pop_small', 8),
  jelly: list('pop/squelch', 4),
  squeeze: list('pop/squeeze', 3),
  peel: list('pop/strip_peel', 3),
  glitter: list('ui/sparkle', 3),
  done: list('ui/success_chime', 3),
  toy: ['ui/star_1_01'],
};
const MAX_VOICES = 14;
const LATE = 350; // ms: a sound asked for before it was loaded still plays when it is ready this soon

let ctx = null;
let out = null;
const FULL = 0.85; // the volume a new player has in every game: Pop Perfect plays as loud as it was made there
let muted = readMuted();
let volume = readVolume();
let voices = [];
const buffers = {};
const last = {};
const waiting = {}; // id -> { at, opts }: asked for while loading, or while the browser was still starting the sound
let inAd = false;

function readMuted() {
  try {
    return !!JSON.parse(localStorage.getItem(MUTE_KEY))?.muted;
  } catch {
    return false;
  }
}

function readVolume() {
  try {
    const v = JSON.parse(localStorage.getItem(MUTE_KEY))?.master;
    return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : FULL;
  } catch {
    return FULL;
  }
}

const loud = () => (muted ? 0 : volume / FULL);
function keep(patch) {
  if (out) out.gain.value = loud();
  try {
    localStorage.setItem(MUTE_KEY, JSON.stringify({ ...(JSON.parse(localStorage.getItem(MUTE_KEY)) || {}), ...patch }));
  } catch {
    /* optional */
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
  out.gain.value = loud();
  out.connect(limit);
  const get = (id, f) =>
    fetch(`${BASE}${f}.mp3`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
      .then((b) => ctx.decodeAudioData(b))
      .then((b) => {
        buffers[id].push(b);
        playWaiting();
      })
      .catch(() => {}); // sound is optional
  // one of each first, the pop itself before all others, then the variations
  const order = Object.keys(CLIPS);
  order.forEach((id) => (buffers[id] = []));
  get('pop', CLIPS.pop[0])
    .then(() => Promise.all(order.map((id) => (id === 'pop' ? get(id, CLIPS.pop[1]) : get(id, CLIPS[id][0])))))
    .then(() => order.forEach((id) => CLIPS[id].slice(id === 'pop' ? 2 : 1).forEach((f) => get(id, f))));
}

function playWaiting() {
  if (!ctx || ctx.state !== 'running') return;
  for (const [id, w] of Object.entries(waiting)) {
    if (!buffers[id]?.length) continue;
    delete waiting[id];
    if (performance.now() - w.at < LATE) play(id, w.opts);
  }
}

function play(id, opts = {}) {
  if (muted || !ctx || inAd) return;
  const { rate = 1, volume = 1, pan = 0, jitter = 0.07 } = opts;
  const clips = buffers[id];
  if (!clips?.length || ctx.state !== 'running') {
    waiting[id] = { at: performance.now(), opts };
    return;
  }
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
window.addEventListener('asmr-ad', (e) => {
  inAd = e.detail.on;
  if (inAd) sound.pause();
  else if (ctx) sound.unlock();
});

export const sound = {
  load,
  play,
  /** Browsers only allow sound after a touch or key. */
  unlock: () => {
    load();
    if (ctx && !inAd && ctx.state !== 'running') return ctx.resume().then(playWaiting).catch(() => {});
    return Promise.resolve();
  },
  pause: () => ctx?.suspend().catch(() => {}),
  isMuted: () => muted,
  toggleMute: () => {
    muted = !muted;
    keep({ muted });
    return muted;
  },
  volume: () => volume,
  setVolume: (v) => {
    volume = Math.max(0, Math.min(1, v));
    keep({ master: volume });
  },
};
