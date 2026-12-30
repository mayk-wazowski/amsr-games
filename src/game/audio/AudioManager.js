/**
 * Pore Perfect audio manager (Web Audio API).
 *
 *   import { audio } from '../audio/AudioManager.js';
 *   audio.play('pop');                         // random variation + slight pitch change
 *   audio.play('coin', { volume: 0.6, rate: 1.1 });
 *   audio.loop('vacuum_loop');                 // idempotent: safe to call every render
 *   audio.setLoop('vacuum_loop', { volume: 0.4 + suction * 0.6, rate: 0.9 + suction * 0.2 });
 *   audio.stopLoop('vacuum_loop');
 *   audio.playMusic('music_lofi');  audio.playAmbience('amb_treatment');
 *   audio.setVolume('music', 0.4);  audio.mute(true);  audio.setMusicEnabled(false);
 *
 * Categories (each has its own volume): asmr, tools, cleaning, water, reactions, ambience, music, ui.
 * Two things sounds.js can ask for:
 *   layers  a second sound laid under this one, picked anew each time, so no two pops are the same.
 *   bits    small one-shots played over a loop. They come faster the harder the loop is driven (setLoop's volume),
 *           so a pull or a peel sticks and slips with the hand.
 *   crowd   how much it steps back when many play at once (0.45 unless given); tiny ones step back less.
 * audio.setSide(-1..1) says where on the screen the hand is; touch sounds lean a little to that ear.
 * Real recordings go in ./recordings.js (add them with generator/add_recordings.py).
 *
 * Sound ids and per-sound hints live in ./sounds.js. Files are in public/assets/audio/.
 */
import { SOUNDS, CATEGORIES } from './sounds.js';
import { RECORDINGS } from './recordings.js';

const STORAGE_KEY = 'porePerfect.audio.v1';

export const DEFAULT_SETTINGS = Object.freeze({
  master: 0.85,
  muted: false,
  musicEnabled: true,
  pauseWhenHidden: true,
  mix: 'normal', // 'normal' | 'soft' (quieter, warmer, gentler peaks: good for relaxing or late-night play)
  volumes: {
    asmr: 1.0,
    tools: 0.9,
    cleaning: 0.9,
    water: 0.9,
    reactions: 0.9,
    ambience: 0.7,
    music: 0.55,
    ui: 0.75,
  },
});

/** Mix presets. 'soft' rounds off the top end, evens out peaks and pulls back bright UI and reward sounds. */
export const MIX_PRESETS = Object.freeze({
  normal: { level: 1, treble: 0, threshold: -6, ratio: 12, cats: {} },
  soft: { level: 0.72, treble: -7, threshold: -22, ratio: 3, cats: { ui: 0.6, music: 0.8, asmr: 0.85, tools: 0.9, reactions: 0.85 } },
});

const PHONE = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
const AT_ONCE = PHONE ? 4 : 16; // sounds that download side by side ahead of time
const GLOBAL_MAX_VOICES = 40;
const CATEGORY_MAX_VOICES = { asmr: 18, tools: 12, cleaning: 5, water: 6, reactions: 1, ambience: 4, music: 4, ui: 6 };
const TOUCH = new Set(['asmr', 'tools', 'cleaning']); // these follow the hand from ear to ear
const SIDE_AMOUNT = 0.32;
const BUSY_VOICES = 9; // with this many sounds going, the extra layers are left out
const CROWD_WINDOW = 0.35; // seconds: pops this close together share the loudness, so a crowd never gets harsh
const DEFAULT_MAX_LATENCY = 0.15; // seconds: a one-shot that isn't loaded by then is dropped (keeps sync with visuals)

const isBrowser = typeof window !== 'undefined';
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const clamp01 = (v) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
// Sliders feel even when gain follows a squared curve.
const sliderToGain = (v) => clamp01(v) ** 2;

function audioBaseUrl() {
  let base = './';
  try {
    base = import.meta.env.BASE_URL || './';
  } catch {
    /* not running under Vite */
  }
  if (!base.endsWith('/')) base += '/';
  return `${base}assets/audio/`;
}

function pickExtension() {
  if (!isBrowser) return 'mp3';
  try {
    const el = document.createElement('audio');
    if (el.canPlayType && el.canPlayType('audio/ogg; codecs="vorbis"')) return 'ogg';
  } catch {
    /* ignore */
  }
  return 'mp3';
}

function loadSettings() {
  const s = structuredCloneSafe(DEFAULT_SETTINGS);
  if (!isBrowser) return s;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) mergeSettings(s, JSON.parse(raw));
  } catch {
    /* private mode or bad JSON: use defaults */
  }
  return s;
}

function structuredCloneSafe(o) {
  return JSON.parse(JSON.stringify(o));
}

function mergeSettings(target, src) {
  if (!src || typeof src !== 'object') return target;
  if (src.master != null) target.master = clamp01(src.master);
  if (src.muted != null) target.muted = !!src.muted;
  if (src.musicEnabled != null) target.musicEnabled = !!src.musicEnabled;
  if (src.pauseWhenHidden != null) target.pauseWhenHidden = !!src.pauseWhenHidden;
  if (src.mix && MIX_PRESETS[src.mix]) target.mix = src.mix;
  if (src.volumes && typeof src.volumes === 'object') {
    for (const c of CATEGORIES) if (src.volumes[c] != null) target.volumes[c] = clamp01(src.volumes[c]);
  }
  return target;
}

// Recordings of real sounds, when there are any, join or replace the made ones.
for (const [id, rec] of Object.entries(RECORDINGS)) {
  if (!SOUNDS[id] || !rec?.files?.length) continue;
  SOUNDS[id].files = rec.mode === 'mix' ? [...SOUNDS[id].files, ...rec.files] : [...rec.files];
}

const between = (r) => r[0] + Math.random() * (r[1] - r[0]);

/** Seconds of silence before a one-shot starts. MP3 adds some, and a pop must land with the picture. */
function headSilence(buffer) {
  const n = Math.min(buffer.length, Math.floor(buffer.sampleRate * 0.08));
  let a = n;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c);
    let i = 0;
    while (i < a && Math.abs(d[i]) < 1e-3) i++;
    a = i;
  }
  return a >= n ? 0 : Math.max(0, a / buffer.sampleRate - 0.0005);
}

/** Finds where real audio starts/ends so MP3 encoder padding never causes a gap in loops. */
function loopBounds(buffer) {
  const data = buffer.getChannelData(0);
  const th = 1e-5;
  let a = 0;
  let b = data.length - 1;
  while (a < b && Math.abs(data[a]) < th) a++;
  while (b > a && Math.abs(data[b]) < th) b--;
  // Only trim real padding (MP3 adds ~1-2k samples of silence); never trim musical content.
  const maxTrim = Math.floor(buffer.sampleRate * 0.06);
  if (a > maxTrim) a = 0;
  if (data.length - 1 - b > maxTrim) b = data.length - 1;
  return { start: a / buffer.sampleRate, end: (b + 1) / buffer.sampleRate };
}

class AudioManager {
  constructor() {
    this.ctx = null;
    this.ext = pickExtension();
    this.base = audioBaseUrl();
    this.settings = loadSettings();
    this.unlocked = false;

    this._waiting = [];
    this._loading = 0;
    this._buffers = new Map(); // file -> Promise<AudioBuffer|null>
    this._ready = new Map(); // file -> AudioBuffer (decoded)
    this._bounds = new WeakMap();
    this._voices = []; // active one-shots
    this._lastPlay = new Map();
    this._bags = new Map(); // id -> takes still to be played before any repeats
    this._lastVariant = new Map();
    this._heads = new WeakMap();
    this._side = 0;
    this._loops = new Map(); // key -> loop record
    this._music = null; // { id, key }
    this._ambience = null;
    this._listeners = new Set();
    this._warned = new Set();
    this._saveTimer = null;
    this._catNodes = {};

    if (isBrowser) this._installUnlock();
  }

  // ------------------------------------------------------------------ setup
  /** Opens the sound system while the game loads: doing it at the first sound makes the round hiccup. */
  prepare() {
    this._ensureContext();
  }

  _ensureContext() {
    if (this.ctx || !isBrowser) return this.ctx;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      this.ctx = new Ctx({ latencyHint: 'interactive' });
    } catch {
      this.ctx = new Ctx();
    }
    const ctx = this.ctx;
    // Safety limiter so stacked sounds never clip (useful when recording / streaming).
    this._limiter = ctx.createDynamicsCompressor();
    this._limiter.knee.value = 6;
    this._limiter.attack.value = 0.002;
    this._limiter.release.value = 0.2;
    this._master = ctx.createGain();
    this._treble = ctx.createBiquadFilter();
    this._treble.type = 'highshelf';
    this._treble.frequency.value = 4500;
    this._master.connect(this._treble);
    this._treble.connect(this._limiter);
    // Pops are over before a limiter can react, so the last stage rounds off anything near full scale.
    // Below 0.8 it changes nothing. The curve covers -2 to 2, hence the half before it.
    const half = ctx.createGain();
    half.gain.value = 0.5;
    const round = ctx.createWaveShaper();
    round.curve = Float32Array.from({ length: 4097 }, (_, i) => {
      const x = (i / 2048 - 1) * 2;
      const a = Math.abs(x);
      return Math.sign(x) * (a <= 0.8 ? a : 0.8 + 0.17 * Math.tanh((a - 0.8) / 0.17));
    });
    this._limiter.connect(half);
    half.connect(round);
    round.connect(ctx.destination);
    for (const c of CATEGORIES) {
      const vol = ctx.createGain();
      const duck = ctx.createGain();
      vol.connect(duck);
      duck.connect(this._master);
      this._catNodes[c] = { vol, duck };
    }
    this._applyGains(true);
    return ctx;
  }

  _installUnlock() {
    // quiet while a full-screen ad plays
    window.addEventListener('asmr-ad', (e) => {
      this._inAd = !!e.detail.on;
      if (!this.ctx || !this.unlocked) return;
      (this._inAd ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
    });
    // Coming back to the page, a phone may refuse to start the sound again until the next touch,
    // and a phone call can stop it at any time. So every touch checks.
    const wake = () => {
      if (this.ctx && this.unlocked && !this._inAd && this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    };
    ['pointerdown', 'touchend', 'keydown'].forEach((e) => window.addEventListener(e, wake, { capture: true, passive: true }));
    const events = ['pointerdown', 'touchend', 'keydown', 'click'];
    const handler = () => {
      this.unlock().then((ok) => {
        if (ok) events.forEach((e) => window.removeEventListener(e, handler, true));
      });
    };
    events.forEach((e) => window.addEventListener(e, handler, true));
    window.addEventListener('pagehide', () => this._saveTimer && this._save()); // a change made just before leaving counts
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx || !this.unlocked) return;
      if (document.hidden && this.settings.pauseWhenHidden) this.ctx.suspend().catch(() => {});
      else if (!document.hidden && !this._inAd) this.ctx.resume().catch(() => {});
    });
  }

  /**
   * Starts audio. Browsers only allow this after a user gesture; it's also called automatically
   * on the first pointer/key press, so calling it yourself is optional. Resolves true when running.
   */
  async unlock() {
    const ctx = this._ensureContext();
    if (!ctx) return false;
    try {
      if (ctx.state !== 'running') await ctx.resume();
      // iOS needs a sound started inside the gesture.
      const b = ctx.createBuffer(1, 1, ctx.sampleRate);
      const s = ctx.createBufferSource();
      s.buffer = b;
      s.connect(ctx.destination);
      s.start(0);
    } catch {
      /* ignore */
    }
    const running = ctx.state === 'running';
    if (running && !this.unlocked) {
      this.unlocked = true;
      this._emit();
      this._startPendingLoops();
      this.preload();
    }
    return running;
  }

  /** Where the hand is across the screen, -1 left .. 1 right. */
  setSide(x) {
    this._side = Number.isFinite(x) ? Math.max(-1, Math.min(1, x)) : 0;
  }

  get isUnlocked() {
    return this.unlocked;
  }

  // --------------------------------------------------------------- loading
  _url(file, ext = this.ext) {
    return `${this.base}${file}.${ext}`;
  }

  _decode(arrayBuffer) {
    return new Promise((resolve, reject) => {
      const p = this.ctx.decodeAudioData(arrayBuffer, resolve, reject);
      if (p && typeof p.then === 'function') p.then(resolve, reject);
    });
  }

  _loadFile(file) {
    if (this._buffers.has(file)) return this._buffers.get(file);
    const ctx = this._ensureContext();
    if (!ctx) return Promise.resolve(null);
    const attempt = async (ext) => {
      const res = await fetch(this._url(file, ext));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return this._decode(await res.arrayBuffer());
    };
    const p = attempt(this.ext)
      .catch(() => (this.ext === 'ogg' ? attempt('mp3') : Promise.reject(new Error('decode failed'))))
      .then((buf) => {
        this._ready.set(file, buf);
        return buf;
      })
      .catch((err) => {
        this._warnOnce(`load:${file}`, `[audio] could not load ${file}: ${err.message}`);
        // the line may have been down for a moment: the next time it is asked for again, or it would stay silent for good
        setTimeout(() => this._buffers.delete(file), 5000);
        return null;
      });
    this._buffers.set(file, p);
    return p;
  }

  /** Waits its turn: hundreds of sounds at once would hold up the face and the tools on a slow line. */
  _loadSoon(file) {
    if (this._buffers.has(file)) return this._buffers.get(file);
    return new Promise((done) => {
      this._waiting.push([file, done]);
      this._loadNext();
    });
  }

  _loadNext() {
    while (this._loading < AT_ONCE && this._waiting.length) {
      const [file, done] = this._waiting.shift();
      this._loading += 1;
      this._loadFile(file).then((buf) => {
        this._loading -= 1;
        done(buf);
        this._loadNext();
      });
    }
  }

  /** Loads sounds ahead of time. No argument = every sound marked preload in sounds.js. */
  preload(ids) {
    const list = ids || Object.keys(SOUNDS).filter((id) => SOUNDS[id].preload);
    const files = [];
    for (const id of list) {
      const def = SOUNDS[id];
      if (def) files.push(...def.files);
    }
    return Promise.all(files.map((f) => this._loadSoon(f)));
  }

  // ------------------------------------------------------------- one-shots
  /**
   * Plays a sound. Options:
   *   volume (0..1+, default 1), rate (playback speed/pitch, default 1),
   *   variation (default true: random variant + small pitch/volume change),
   *   variant (force a variant index), pan (-1..1), delay (seconds),
   *   force (ignore minInterval), interrupt (reactions: cut the current one),
   *   maxLatency (seconds to wait for loading before dropping, default 0.15).
   * Returns a handle { id, stop(fade), setVolume(v), setRate(r) } or null when skipped.
   */
  play(id, opts = {}) {
    const def = SOUNDS[id];
    if (!def) {
      this._warnOnce(`id:${id}`, `[audio] unknown sound id "${id}"`);
      return null;
    }
    if (def.loop) return this.loop(id, opts);
    const ctx = this._ensureContext();
    if (!ctx || !this.unlocked || this.settings.muted) return null;
    const cat = def.category;
    if (this._categoryGain(cat) <= 0) return null;

    const t = now();
    const last = this._lastPlay.get(id) || 0;
    if (!opts.force && def.minInterval && t - last < def.minInterval) return null;

    if (cat === 'reactions' && !opts.interrupt && this._voices.some((v) => v.category === 'reactions' && !v.done)) {
      return null;
    }
    this._lastPlay.set(id, t);

    const variation = opts.variation !== false;
    if (def.layers && variation) this._playLayers(def.layers, opts);
    let file = this._pickFile(id, def, variation, opts.variant);
    // still loading: another take that is there beats silence
    if (variation && opts.variant == null && !this._ready.get(file)) {
      const there = def.files.find((f) => this._ready.get(f));
      if (there) {
        this._loadFile(file); // for the next time, or the same take would play for ever
        file = there;
      }
    }
    const handle = this._makeHandle(id, cat);
    const requestedAt = ctx.currentTime;
    const maxLatency = opts.maxLatency ?? DEFAULT_MAX_LATENCY;

    const start = (buffer) => {
      if (!buffer || handle._cancelled) return;
      const late = ctx.currentTime - requestedAt;
      if (late > maxLatency) return;
      this._startVoice(handle, buffer, def, opts, variation);
    };
    const ready = this._ready.get(file);
    if (ready) start(ready);
    else this._loadFile(file).then(start);
    return handle;
  }

  /**
   * Customer reaction in a character's voice. mood: relief | content | approve | happy | wince | breath | ouch | annoyed.
   * voice: 'f1' (younger feminine), 'f2' (older feminine), 'm1' (younger masculine), 'm2' (older masculine).
   * Falls back to the plain react_<mood> sound. Only one reaction plays at a time unless opts.interrupt.
   */
  react(mood, voice, opts = {}) {
    const id = voice && SOUNDS[`react_${mood}_${voice}`] ? `react_${mood}_${voice}` : `react_${mood}`;
    if (!SOUNDS[id]) return this._warnOnce(`react:${mood}`, `[audio] no reaction "${mood}"`);
    // pain reactions cut through whatever the customer was doing
    const interrupt = opts.interrupt ?? (mood === 'ouch' || mood === 'annoyed');
    const h = this.play(id, { ...opts, interrupt });
    if (h && (mood === 'ouch' || mood === 'annoyed')) this.duck('music', 0.4, 0.7);
    return h;
  }

  _pickFile(id, def, variation, forced) {
    const files = def.files;
    if (!files.length) return null;
    if (Number.isInteger(forced)) return files[((forced % files.length) + files.length) % files.length];
    if (!variation || files.length === 1) return files[0];
    const last = this._lastVariant.get(id);
    // a shuffled bag: every take is heard once before any comes back
    let bag = this._bags.get(id);
    if (!bag?.length) {
      bag = files.map((_, k) => k);
      for (let k = bag.length - 1; k > 0; k--) {
        const j = Math.floor(Math.random() * (k + 1));
        [bag[k], bag[j]] = [bag[j], bag[k]];
      }
      if (bag[bag.length - 1] === last) bag.unshift(bag.pop());
      this._bags.set(id, bag);
    }
    const i = bag.pop();
    this._lastVariant.set(id, i);
    return files[i];
  }

  _playLayers(layers, opts) {
    if (this._voices.filter((v) => !v.done && !v.stopping).length >= BUSY_VOICES) return;
    for (const l of layers) {
      if (Math.random() > (l.chance ?? 1)) continue;
      this.play(l.id, { volume: (opts.volume ?? 1) * between(l.volume), rate: (opts.rate ?? 1) * between(l.rate), delay: (opts.delay || 0) + between(l.delay), pan: opts.pan, extra: true, force: true });
    }
  }

  _makeHandle(id, category) {
    const handle = {
      id,
      category,
      _cancelled: false,
      _voice: null,
      stop: (fade = 0.04) => {
        handle._cancelled = true;
        if (handle._voice) this._stopVoice(handle._voice, fade);
      },
      setVolume: (v, ramp = 0.05) => {
        const vc = handle._voice;
        if (vc && this.ctx) vc.gain.gain.setTargetAtTime(Math.max(0, v) * vc.baseVolume, this.ctx.currentTime, ramp / 3);
      },
      setRate: (r, ramp = 0.05) => {
        const vc = handle._voice;
        if (vc && this.ctx) vc.src.playbackRate.setTargetAtTime(Math.max(0.05, r) * vc.baseRate, this.ctx.currentTime, ramp / 3);
      },
      get playing() {
        return !!handle._voice && !handle._voice.done;
      },
    };
    return handle;
  }

  _startVoice(handle, buffer, def, opts, variation) {
    const ctx = this.ctx;
    const cat = def.category;
    this._enforceVoiceLimits(handle.id, cat, def.maxVoices || 4, opts.interrupt);
    const touch = TOUCH.has(cat);
    // several at once share the loudness instead of piling up
    const crowd = touch && !opts.extra ? this._voices.filter((v) => !v.done && !v.stopping && !v.extra && TOUCH.has(v.category) && ctx.currentTime - v.startedAt < CROWD_WINDOW).length : 0;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const jitter = variation ? opts.rateJitter ?? def.rateJitter ?? 0.02 : 0;
    const baseRate = (opts.rate ?? 1) * (1 + (Math.random() * 2 - 1) * jitter);
    src.playbackRate.value = baseRate;

    const gain = ctx.createGain();
    const volJitter = variation ? 1 + (Math.random() * 2 - 1) * 0.06 : 1;
    const baseVolume = ((def.volume ?? 1) * volJitter) / Math.sqrt(1 + (def.crowd ?? 0.45) * crowd);
    gain.gain.value = Math.max(0, opts.volume ?? 1) * baseVolume;

    let tail = gain;
    src.connect(gain);
    const pan = opts.pan ?? (touch ? this._side * SIDE_AMOUNT + (variation ? (Math.random() - 0.5) * 0.16 : 0) : 0);
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      gain.connect(p);
      tail = p;
    }
    tail.connect(this._catNodes[cat].vol);

    let head = this._heads.get(buffer);
    if (head === undefined) {
      head = headSilence(buffer);
      this._heads.set(buffer, head);
    }
    const startedAt = ctx.currentTime + Math.max(0, opts.delay || 0);
    const voice = { id: handle.id, category: cat, src, gain, baseRate, baseVolume, startedAt, length: Math.max(0.02, (buffer.duration - head) / baseRate), extra: !!opts.extra, done: false };
    src.onended = () => {
      voice.done = true;
      try {
        tail.disconnect();
      } catch {
        /* already gone */
      }
      this._voices = this._voices.filter((v) => v !== voice);
    };
    src.start(startedAt, head);
    handle._voice = voice;
    this._voices.push(voice);
  }

  _enforceVoiceLimits(id, cat, perSound, interrupt) {
    const alive = () => this._voices.filter((v) => !v.done && !v.stopping);
    // Out of room: an extra layer goes first, then whichever sound is nearest its end, so a pop is never cut at its start.
    const t = this.ctx.currentTime;
    const left = (v) => 1 - (t - v.startedAt) / v.length - (v.extra ? 1 : 0);
    const stealOldest = (pred) => {
      const list = alive().filter(pred).sort((a, b) => left(a) - left(b));
      if (list.length) this._stopVoice(list[0], 0.06);
    };
    while (alive().filter((v) => v.id === id).length >= perSound) stealOldest((v) => v.id === id);
    const catMax = CATEGORY_MAX_VOICES[cat] ?? 6;
    while (alive().filter((v) => v.category === cat).length >= catMax) stealOldest((v) => v.category === cat);
    while (alive().length >= GLOBAL_MAX_VOICES) stealOldest(() => true);
    if (interrupt && cat === 'reactions') alive().filter((v) => v.category === cat).forEach((v) => this._stopVoice(v, 0.08));
  }

  _stopVoice(voice, fade = 0.04) {
    if (!voice || voice.done || voice.stopping || !this.ctx) return;
    voice.stopping = true;
    const t = this.ctx.currentTime;
    try {
      voice.gain.gain.cancelScheduledValues(t);
      voice.gain.gain.setValueAtTime(voice.gain.gain.value, t);
      voice.gain.gain.linearRampToValueAtTime(0, t + Math.max(0.005, fade));
      voice.src.stop(t + Math.max(0.005, fade) + 0.01);
    } catch {
      /* already stopped */
    }
  }

  // ----------------------------------------------------------------- loops
  /**
   * Starts a looping sound (idempotent: calling again just updates volume/rate).
   * Options: key (to run two copies), volume, rate, pan (-1..1), fadeIn (s, default 0.15), bits (true: a loop with its own key plays its small one-shots too).
   * Loops requested before audio is unlocked start automatically once it is.
   */
  loop(id, opts = {}) {
    const def = SOUNDS[id];
    if (!def) {
      this._warnOnce(`id:${id}`, `[audio] unknown sound id "${id}"`);
      return null;
    }
    const key = opts.key || id;
    const existing = this._loops.get(key);
    if (existing && !existing.stopping) {
      this.setLoop(key, { volume: opts.volume, rate: opts.rate, pan: opts.pan });
      return existing.handle;
    }
    const rec = {
      key,
      id,
      def,
      volume: opts.volume ?? 1,
      rate: opts.rate ?? 1,
      pan: opts.pan ?? null,
      panner: null,
      fadeIn: opts.fadeIn ?? 0.15,
      src: null,
      gain: null,
      stopping: false,
      started: false,
    };
    rec.handle = {
      id,
      key,
      stop: (fade) => this.stopLoop(key, { fadeOut: fade }),
      setVolume: (v, ramp) => this.setLoop(key, { volume: v, ramp }),
      setRate: (r, ramp) => this.setLoop(key, { rate: r, ramp }),
      get playing() {
        return rec.started && !rec.stopping;
      },
    };
    if (def.bits && (key === id || opts.bits)) rec.bits = { at: now(), due: Math.random() };
    this._loops.set(key, rec);
    if (this.unlocked) this._startLoop(rec);
    return rec.handle;
  }

  _startLoop(rec) {
    const ctx = this._ensureContext();
    if (!ctx || rec.started || rec.stopping) return;
    rec.started = true;
    const file = this._pickFile(rec.id, rec.def, false);
    this._loadFile(file).then((buffer) => {
      if (rec.stopping || this._loops.get(rec.key) !== rec) return;
      if (!buffer) {
        // the download failed: it is asked for again as long as this sound is still wanted
        rec.started = false;
        setTimeout(() => this._loops.get(rec.key) === rec && this._startLoop(rec), 6000);
        return;
      }
      let b = this._bounds.get(buffer);
      if (!b) {
        b = loopBounds(buffer);
        this._bounds.set(buffer, b);
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.loopStart = b.start;
      src.loopEnd = b.end;
      src.playbackRate.value = rec.rate;
      const gain = ctx.createGain();
      const target = Math.max(0, rec.volume) * (rec.def.volume ?? 1);
      gain.gain.setValueAtTime(0, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(target, ctx.currentTime + Math.max(0.01, rec.fadeIn));
      src.connect(gain);
      let tail = gain;
      if (rec.pan != null && ctx.createStereoPanner) {
        const p = ctx.createStereoPanner();
        p.pan.value = Math.max(-1, Math.min(1, rec.pan));
        gain.connect(p);
        tail = p;
        rec.panner = p;
      }
      tail.connect(this._catNodes[rec.def.category].vol);
      // long loops (music/ambience) start at a random point so repeated visits feel fresh
      const offset = buffer.duration > 15 && rec.def.category !== 'music' ? Math.random() * (b.end - b.start) : 0;
      src.start(ctx.currentTime, b.start + offset);
      rec.src = src;
      rec.gain = gain;
    });
  }

  _startPendingLoops() {
    for (const rec of this._loops.values()) {
      if (rec.stopping || rec.started) continue;
      if (rec.def.category === 'music' && !this.settings.musicEnabled) continue;
      this._startLoop(rec);
    }
  }

  /** Changes a running loop smoothly, e.g. vacuum strength: setLoop('vacuum_loop', { volume, rate }). */
  setLoop(key, { volume, rate, pan, ramp = 0.08 } = {}) {
    const rec = this._loops.get(key);
    if (!rec) return;
    if (volume != null) rec.volume = volume;
    if (rate != null) rec.rate = rate;
    if (pan != null && rec.pan != null) rec.pan = Math.max(-1, Math.min(1, pan));
    if (rec.bits && volume != null) this._playBits(rec);
    if (!this.ctx || !rec.gain) return;
    const t = this.ctx.currentTime;
    if (volume != null) rec.gain.gain.setTargetAtTime(Math.max(0, volume) * (rec.def.volume ?? 1), t, ramp / 3);
    if (rate != null) rec.src.playbackRate.setTargetAtTime(Math.max(0.05, rate), t, ramp / 3);
    if (pan != null && rec.panner) rec.panner.pan.setTargetAtTime(rec.pan, t, ramp / 2);
  }

  /** The small slips over a loop. Called as the hand moves; the harder it goes, the sooner the next one is due. */
  _playBits(rec) {
    const { bits, def, volume, rate } = rec;
    const t = now();
    const dt = Math.min(0.12, (t - bits.at) / 1000); // after a pause it starts afresh instead of catching up
    bits.at = t;
    const push = clamp01(volume);
    if (push < 0.04) return;
    const b = def.bits;
    bits.due -= dt * (b.rate[0] + (b.rate[1] - b.rate[0]) * push);
    if (bits.due > 0) return;
    bits.due = 0.35 + Math.random() * 1.3; // uneven, as real glue is
    this.play(b.id, { volume: (b.volume[0] + (b.volume[1] - b.volume[0]) * push) * (0.7 + Math.random() * 0.45), rate, pan: rec.pan == null ? undefined : Math.max(-1, Math.min(1, rec.pan + (Math.random() - 0.5) * 0.3)), extra: true });
  }

  stopLoop(key, { fadeOut = 0.25 } = {}) {
    const rec = this._loops.get(key);
    if (!rec || rec.stopping) return;
    rec.stopping = true;
    this._loops.delete(key);
    if (!this.ctx || !rec.src) return;
    const t = this.ctx.currentTime;
    const f = Math.max(0.01, fadeOut ?? 0.25);
    try {
      rec.gain.gain.cancelScheduledValues(t);
      rec.gain.gain.setValueAtTime(rec.gain.gain.value, t);
      rec.gain.gain.linearRampToValueAtTime(0, t + f);
      rec.src.stop(t + f + 0.02);
    } catch {
      /* ignore */
    }
  }

  isLooping(key) {
    const rec = this._loops.get(key);
    return !!rec && !rec.stopping;
  }

  // ------------------------------------------------------ music & ambience
  /** Plays a music track with a crossfade. Remembers the choice even when music is turned off. */
  playMusic(id, { fade = 1.5, volume = 1 } = {}) {
    if (!SOUNDS[id]) return this._warnOnce(`id:${id}`, `[audio] unknown music id "${id}"`);
    if (this._music && this._music.id === id && this.isLooping(this._music.key)) return;
    if (this._music) this.stopLoop(this._music.key, { fadeOut: fade });
    const key = `__music:${id}`;
    this._music = { id, key, volume };
    if (this.settings.musicEnabled) this.loop(id, { key, volume, fadeIn: fade });
    this._emit();
  }

  stopMusic({ fade = 1.0 } = {}) {
    if (this._music) this.stopLoop(this._music.key, { fadeOut: fade });
    this._music = null;
    this._emit();
  }

  get currentMusic() {
    return this._music ? this._music.id : null;
  }

  playAmbience(id, { fade = 2.0, volume = 1 } = {}) {
    if (!SOUNDS[id]) return this._warnOnce(`id:${id}`, `[audio] unknown ambience id "${id}"`);
    if (this._ambience && this._ambience.id === id && this.isLooping(this._ambience.key)) return;
    if (this._ambience) this.stopLoop(this._ambience.key, { fadeOut: fade });
    const key = `__amb:${id}`;
    this._ambience = { id, key };
    this.loop(id, { key, volume, fadeIn: fade });
  }

  stopAmbience({ fade = 1.5 } = {}) {
    if (this._ambience) this.stopLoop(this._ambience.key, { fadeOut: fade });
    this._ambience = null;
  }

  /** Briefly lowers a category (e.g. music while a reaction plays). */
  duck(category = 'music', amount = 0.5, seconds = 0.8) {
    const n = this._catNodes[category];
    if (!n || !this.ctx) return;
    const t = this.ctx.currentTime;
    n.duck.gain.cancelScheduledValues(t);
    n.duck.gain.setTargetAtTime(Math.max(0, 1 - amount), t, 0.05);
    n.duck.gain.setTargetAtTime(1, t + seconds, 0.25);
  }

  /** Stops all one-shots and loops in a category (or everything except music when no category). */
  stopAll({ category = null, includeMusic = false, fade = 0.2 } = {}) {
    for (const v of this._voices) if (!category || v.category === category) this._stopVoice(v, fade);
    for (const [key, rec] of [...this._loops]) {
      const isMusic = rec.def.category === 'music';
      if (category ? rec.def.category === category : includeMusic || !isMusic) {
        this.stopLoop(key, { fadeOut: fade });
        if (this._music && this._music.key === key) this._music = null;
        if (this._ambience && this._ambience.key === key) this._ambience = null;
      }
    }
  }

  // -------------------------------------------------------------- settings
  _categoryGain(cat) {
    const s = this.settings;
    if (s.muted) return 0;
    if (cat === 'music' && !s.musicEnabled) return 0;
    const mix = MIX_PRESETS[s.mix] || MIX_PRESETS.normal;
    return sliderToGain(s.volumes[cat] ?? 1) * (mix.cats[cat] ?? 1);
  }

  _applyGains(immediate = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const set = (param, v) => {
      if (immediate) param.value = v;
      else param.setTargetAtTime(v, t, 0.03);
    };
    const mix = MIX_PRESETS[this.settings.mix] || MIX_PRESETS.normal;
    set(this._master.gain, this.settings.muted ? 0 : sliderToGain(this.settings.master) * mix.level);
    set(this._treble.gain, mix.treble);
    set(this._limiter.threshold, mix.threshold);
    set(this._limiter.ratio, mix.ratio);
    for (const c of CATEGORIES) set(this._catNodes[c].vol.gain, this._categoryGain(c));
  }

  _changed() {
    this._applyGains();
    this._emit();
    if (!isBrowser) return;
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => this._save(), 250);
  }

  _save() {
    clearTimeout(this._saveTimer);
    this._saveTimer = null;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      /* storage full or blocked */
    }
  }

  /** category: one of CATEGORIES, or 'master'. value: 0..1 (slider position). */
  setVolume(category, value) {
    if (category === 'master') this.settings.master = clamp01(value);
    else if (CATEGORIES.includes(category)) this.settings.volumes[category] = clamp01(value);
    else return this._warnOnce(`cat:${category}`, `[audio] unknown category "${category}"`);
    this._changed();
  }

  /** Master volume 0..1 (same as setVolume('master', v)). */
  setMasterVolume(value) {
    this.setVolume('master', value);
  }

  getVolume(category) {
    return category === 'master' ? this.settings.master : this.settings.volumes[category];
  }

  /** Mute everything (true), unmute (false). Loops keep running silently so unmuting is seamless. */
  mute(muted = true) {
    this.settings.muted = !!muted;
    this._changed();
    if (isBrowser) this._save(); // at once: the player may leave for another game right away
  }

  toggleMute() {
    this.mute(!this.settings.muted);
    return this.settings.muted;
  }

  get muted() {
    return this.settings.muted;
  }

  setMusicEnabled(enabled) {
    this.settings.musicEnabled = !!enabled;
    if (this._music) {
      if (enabled) this.loop(this._music.id, { key: this._music.key, volume: this._music.volume, fadeIn: 1.0 });
      else this.stopLoop(this._music.key, { fadeOut: 0.6 });
    }
    this._changed();
  }

  /** 'normal' or 'soft'. Soft = quieter, warmer, gentler peaks. */
  setMix(mode) {
    if (!MIX_PRESETS[mode]) return this._warnOnce(`mix:${mode}`, `[audio] unknown mix "${mode}"`);
    this.settings.mix = mode;
    this._changed();
  }

  get mix() {
    return this.settings.mix;
  }

  setPauseWhenHidden(on) {
    this.settings.pauseWhenHidden = !!on;
    this._changed();
  }

  /** Copy of the current settings (safe to store in a profile). */
  getSettings() {
    return structuredCloneSafe(this.settings);
  }

  /** Apply settings from a saved profile; unknown keys are ignored. */
  applySettings(obj) {
    const hadMusic = this.settings.musicEnabled;
    mergeSettings(this.settings, obj);
    if (hadMusic !== this.settings.musicEnabled) this.setMusicEnabled(this.settings.musicEnabled);
    else this._changed();
  }

  resetSettings() {
    this.applySettings(DEFAULT_SETTINGS);
  }

  /** Listen for settings/unlock changes. Returns an unsubscribe function. */
  subscribe(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _emit() {
    this._version = (this._version || 0) + 1;
    for (const fn of this._listeners) {
      try {
        fn(this.settings);
      } catch (e) {
        console.error(e);
      }
    }
  }

  /** Changes whenever settings change (for React's useSyncExternalStore). */
  get version() {
    return this._version || 0;
  }

  _warnOnce(key, msg) {
    if (this._warned.has(key)) return null;
    this._warned.add(key);
    console.warn(msg);
    return null;
  }
}

export const audio = new AudioManager();
export default audio;
export { SOUNDS, CATEGORIES };
