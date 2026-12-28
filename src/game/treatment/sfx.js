// Sound bridge for the treatment layer. Talks to AUDIO's AudioManager through
// import.meta.glob, so the layer works (silently) before the audio module lands.
// Each cue lists candidate sound ids, best first; the first id that exists in
// sounds.js is used. Calls never throw.

const audioMod = Object.values(import.meta.glob('../audio/AudioManager.js', { eager: true }))[0] || null;
const soundsMod = Object.values(import.meta.glob('../audio/sounds.js', { eager: true }))[0] || null;

const audio = audioMod?.audio || audioMod?.default || null;
const SOUNDS = soundsMod?.SOUNDS || soundsMod?.default || null;

function soundIds() {
  if (!SOUNDS) return null;
  if (Array.isArray(SOUNDS)) return new Set(SOUNDS.map((s) => (typeof s === 'string' ? s : s?.id)).filter(Boolean));
  return new Set(Object.keys(SOUNDS));
}
const IDS = soundIds();

// cue -> candidate ids
const CUES = {
  hover: ['ui_hover', 'hover'],
  select: ['tool_select', 'tool_pickup'],
  invalid: ['ui_error', 'invalid'],
  mistake: ['mistake', 'ui_error'],
  press: ['squeeze', 'press', 'squelch'],
  holdLoop: ['squeeze_loop'],
  stretchLoop: ['stretch_loop', 'squeeze_loop'],
  squish: ['squelch', 'squeeze'],
  pop: ['pop', 'pop_small'],
  popJuicy: ['pop_juicy', 'extract_complete', 'pop'],
  popGiant: ['pop_giant', 'extract_complete', 'pop'],
  popBig: ['extract_complete', 'pop'],
  pearl: ['pop_small', 'pop'],
  hairPull: ['hair_pull', 'pop_small'],
  holeClosed: ['hole_close', 'sparkle'],
  blemishDone: ['success_chime', 'chime', 'sparkle'],
  vacuumStart: ['vacuum_start'],
  vacuumLoop: ['vacuum_loop'],
  vacuumStop: ['vacuum_stop'],
  suckPop: ['vacuum_slurp', 'pop_small'],
  poreTick: ['pore_tick', 'pop_small'],
  brushLoop: ['brush_loop'],
  brushStroke: ['brush_stroke'],
  scrubDone: ['sparkle', 'success_chime'],
  towelPlace: ['towel_press'],
  towelPat: ['towel_press', 'dab'],
  towelLift: ['towel_lift', 'towel_wring'],
  steam: ['steam'],
  latherLoop: ['foam_loop'],
  lather: ['foam_lather', 'foam_wipe'],
  rinse: ['splash', 'rinse_loop'],
  pump: ['pump'],
  serumDrop: ['drip', 'dab'],
  serumSpread: ['cream_rub', 'dab'],
  sparkle: ['sparkle', 'chime'],
  stageDone: ['stage_complete', 'success_chime'],
  wince: ['react_wince'],
  relief: ['react_relief', 'react_content'],
  happy: ['react_happy', 'react_approve'],
  ouch: ['react_ouch', 'react_wince'],
  annoyed: ['react_annoyed', 'react_ouch', 'react_wince'],
  // newer tools (AUDIO adds the real ids; these fall back to close sounds)
  swabPress: ['swab_press', 'squeeze', 'press'],
  swabRoll: ['swab_roll', 'squelch'],
  stripPlace: ['strip_press', 'towel_press', 'dab'],
  stripGrab: ['strip_grab', 'tool_tap', 'dab'],
  stripPeelLoop: ['strip_peel_loop'],
  waxRip: ['wax_rip', 'strip_rip'],
  stripRip: ['strip_rip', 'strip_peel', 'extract_complete'],
  maskDab: ['mask_brush', 'cream_rub', 'dab'],
  maskLoop: ['mask_loop', 'foam_loop'],
  maskWipe: ['mask_wipe', 'foam_wipe', 'dab'],
  maskWipeLoop: ['mask_wipe_loop', 'brush_loop'],
  patchStick: ['patch_apply', 'dab'],
  patchGrab: ['patch_grab', 'tool_tap', 'dab'],
  patchPeel: ['patch_peel', 'strip_peel', 'pop_small'],
  tweezerGrab: ['tweezer_click', 'tool_pickup'],
  tweezerPluck: ['tweezer_pluck', 'hair_pull', 'pop_small'],
  tweezerSlip: ['hair_slip', 'ui_error'],
  // blood, packed pores and the tissue
  bloodBead: ['blood_bead', 'gunk_ooze'],
  strandPull: ['strand_pull', 'pore_tick'],
  strandLong: ['strand_long', 'hair_pull'],
  plugTug: ['plug_tug', 'stretch_bit'],
  plugSnap: ['plug_snap', 'strand_pull'],
  plugSoft: ['plug_soft', 'strand_pull'],
  skinPrick: ['pore_tick', 'pop_small'],
  cystCut: ['cyst_cut', 'peel_bit'],
  cystOpen: ['cyst_open', 'pop_juicy'],
  ooze: ['gunk_ooze', 'squelch'],
  sacSlide: ['sac_slide', 'stretch_bit'],
  sacOut: ['sac_out', 'pop_giant'],
  bladeTouch: ['blade_touch', 'dab'],
  scrapeLoop: ['scrape_loop', 'mask_wipe_loop', 'brush_loop'],
  scoopPop: ['scoop_pop', 'strand_pull'],
  coldDab: ['cold_dab', 'dab'],
  coldLoop: ['cold_loop', 'tissue_loop'],
  poreClose: ['pore_close', 'pore_tick'],
  hairTug: ['hair_tug', 'stretch_bit'],
  hairPluck: ['hair_pluck', 'hair_pull'],
  poreSuck: ['pore_suck', 'pore_tick'],
  vacuumEmpty: ['vacuum_empty', 'squelch'],
  stripHaul: ['strip_haul', 'strip_peel'],
  tissueTouch: ['tissue_touch', 'dab'],
  tissueLoop: ['tissue_loop', 'skin_rub_loop'],
  tissueLift: ['tissue_lift', 'towel_lift'],
  milestone: ['count_milestone', 'sparkle'],
};

// Customer voices: AUDIO names voiced takes <id>_<voice>, e.g. react_wince_f1.
const VOICED = new Set(['wince', 'relief', 'happy', 'ouch', 'annoyed']);
let voice = null;
const voicedResolved = {};
function resolveVoiced(cue) {
  const key = `${cue}|${voice}`;
  if (key in voicedResolved) return voicedResolved[key];
  let id = null;
  if (IDS && voice) {
    const kinds = [voice, voice[0]];
    for (const c of CUES[cue] || [cue]) {
      for (const v of kinds) if (IDS.has(`${c}_${v}`)) { id = `${c}_${v}`; break; }
      if (id) break;
    }
    // any take of the same voice kind (f or m) beats a take in the other voice
    if (!id) {
      for (const c of CUES[cue] || [cue]) {
        for (const k of IDS) if (k.startsWith(`${c}_${voice[0]}`)) { id = k; break; }
        if (id) break;
      }
    }
  }
  voicedResolved[key] = id;
  return id;
}

const resolved = {};
function resolve(cue) {
  if (cue in resolved) return resolved[cue];
  const list = CUES[cue] || [cue];
  let id = null;
  if (!IDS) id = list[0];
  else {
    id = list.find((c) => IDS.has(c)) || null;
    if (!id) {
      // loose match: an id that contains the candidate word ("sfx_pop_01")
      for (const c of list) {
        for (const k of IDS) {
          if (k.toLowerCase().includes(c.toLowerCase())) { id = k; break; }
        }
        if (id) break;
      }
    }
  }
  resolved[cue] = id;
  return id;
}

const last = {};
const follows = {};
let muted = false;
let preloading = false;

export const sfx = {
  available: !!audio,
  setMuted(v) { muted = !!v; },
  /** 'f1', 'f2', 'm1', 'm2'...: picks the customer's voice set. */
  setVoice(v) { voice = v || null; },
  /** Where the hand is across the picture, -1 left .. 1 right: touch sounds lean to that ear. */
  setSide(x) { audio?.setSide?.(x); },
  unlock() { try { audio?.unlock?.(); } catch { /* optional */ } },
  /**
   * Loads every tool sound ahead of its first use, a few at a time. Browsers only allow sound
   * after a tap or key press, so this waits for that. Safe to call more than once.
   */
  preloadTools() {
    if (!audio?.preload || preloading) return;
    preloading = true;
    audio.prepare?.();
    const run = async () => {
      const ids = [...new Set(Object.keys(CUES).filter((c) => !VOICED.has(c)).map(resolve).filter(Boolean))];
      for (let i = 0; i < ids.length; i += 3) await audio.preload(ids.slice(i, i + 3));
    };
    const go = () => run().catch(() => { /* sounds still load on first use */ });
    if (audio.isUnlocked || !audio.subscribe) { go(); return; }
    const off = audio.subscribe(() => { if (audio.isUnlocked) { off(); go(); } });
  },
  /** Play a cue. `gap` is the minimum ms between two plays of the same cue. */
  play(cue, { volume = 1, rate = 1, gap = 40 } = {}) {
    if (!audio || muted) return;
    const now = performance.now();
    if (last[cue] && now - last[cue] < gap) return;
    const id = (VOICED.has(cue) && voice && resolveVoiced(cue)) || resolve(cue);
    if (!id) return;
    last[cue] = now;
    try { audio.play(id, { volume, rate, variation: true }); } catch { /* optional */ }
  },
  loop(cue, opts) {
    if (!audio || muted) return null;
    const id = resolve(cue);
    if (!id) return null;
    try { return audio.loop?.(id, opts) ?? true; } catch { return null; }
  },
  /**
   * A sound that follows the hand (pulling, peeling): call it every frame with how hard it goes, 0..1.
   * One smooth loop that swells and fades, where many short sounds cut each other off and stutter.
   */
  follow(cue, level, rate = 1) {
    if (!audio?.setLoop) return;
    const id = resolve(cue);
    if (!id) return;
    const v = Math.max(0, Math.min(1, level));
    const f = (follows[cue] ||= { on: false, sent: 0, quiet: 0 });
    if (muted || (!f.on && v < 0.03)) return;
    const now = performance.now();
    if (v >= 0.03) f.quiet = now;
    try {
      if (!f.on) { audio.loop(id, { volume: 0, rate, fadeIn: 0.02 }); f.on = true; }
      if (now - f.quiet > 700) { audio.stopLoop(id, { fadeOut: 0.15 }); f.on = false; return; }
      if (now - f.sent > 30) { f.sent = now; audio.setLoop(id, { volume: v, rate, ramp: 0.12 }); }
    } catch { /* optional */ }
  },
  unfollow(cue) {
    if (!follows[cue]?.on) return;
    follows[cue].on = false;
    try { audio.stopLoop(resolve(cue), { fadeOut: 0.12 }); } catch { /* optional */ }
  },
  /** The music steps back for a moment so a pop is always heard. */
  makeWay(amount = 0.45, seconds = 0.5) {
    try { audio?.duck?.('music', amount, seconds); } catch { /* optional */ }
  },
  stopLoop(cue) {
    if (!audio) return;
    const id = resolve(cue);
    if (!id) return;
    try { audio.stopLoop?.(id); } catch { /* optional */ }
  },
};

export function haptic(ms = 12) {
  try { if (navigator.vibrate) navigator.vibrate(ms); } catch { /* optional */ }
}
