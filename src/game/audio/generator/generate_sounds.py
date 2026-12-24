"""Render every Pore Perfect sound, normalize loudness, encode OGG + MP3, write manifest and sounds.js.

Usage (from this folder):
    python3 generate_sounds.py --out ../../../../public/assets/audio --js ../sounds.js [--only pop,drip]

Needs: numpy, scipy, pyloudnorm, ffmpeg (libvorbis + libmp3lame).
Everything is synthesized from scratch; no samples are used.
"""
import argparse
import hashlib
import json
import os
import subprocess
import sys
import tempfile
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from scipy.io import wavfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dsp import SR, Gen, loudness_momentary_max, loudness_integrated, true_peak_db, peak_limit  # noqa: E402
import recipes_sfx as S  # noqa: E402
import recipes_tonal as T  # noqa: E402
import recipes_asmr as A  # noqa: E402
import recipes_voice as VO  # noqa: E402
import recipes_pop as P  # noqa: E402
import importlib  # noqa: E402

# id, category, recipe, variants, kind, target LUFS, extra playback hints, description
# kind: 'oneshot' (target = max momentary loudness) or 'loop' (target = integrated loudness)
REGISTRY = [
    # --- ASMR extraction ---
    ("pop", "asmr", P.pop, 12, "oneshot", -17, dict(preload=True, maxVoices=3, rateJitter=0.07, minInterval=40), "Blemish pop: tight wet 'tsk', soft knock and a sticky tail."),
    ("squelch", "asmr", P.squelch, 8, "oneshot", -21, dict(preload=True, maxVoices=2, rateJitter=0.06), "Soft wet squelch after a pop or while gunk comes out."),
    ("squeeze", "asmr", P.squeeze, 6, "oneshot", -25, dict(preload=True, maxVoices=1, rateJitter=0.04), "Pressure building: rubbery creak and skin stretch (0.7-1.1 s)."),
    ("squeeze_loop", "asmr", P.squeeze_loop, 1, "loop", -25, dict(preload=True), "Held pressure loop while the player holds the extractor."),
    ("pop_small", "asmr", P.pop_small, 8, "oneshot", -20, dict(preload=True, maxVoices=3, rateJitter=0.08, minInterval=35), "Small bright pop for little bumps, milia and pearls."),
    ("pore_tick", "asmr", P.pore_tick, 8, "oneshot", -25, dict(preload=True, maxVoices=4, rateJitter=0.1, minInterval=30, _peak=-8), "Micro pop as a single pore clears (vacuum, pore strip)."),
    ("hair_pull", "asmr", P.hair_pull, 5, "oneshot", -20, dict(maxVoices=1, rateJitter=0.06), "Ingrown hair coming free: short zip and tiny snap."),
    ("extract_complete", "asmr", P.extract_complete, 5, "oneshot", -16, dict(preload=True, maxVoices=2), "Extraction finished: slurp-release then pop."),
    ("pop_juicy", "asmr", P.pop_juicy, 8, "oneshot", -15, dict(preload=True, maxVoices=3, rateJitter=0.06), "Juicy pimple bursting between the swabs, then the gush."),
    ("pop_giant", "asmr", P.pop_giant, 4, "oneshot", -13, dict(preload=True, maxVoices=2, rateJitter=0.04), "Giant pimple: a big hollow pop, a splash and a long gush."),
    ("stretch_loop", "asmr", P.stretch_loop, 1, "loop", -23, dict(preload=True), "Pulling it out: thick and sticky. Volume and rate follow the pull."),
    ("strip_rip", "asmr", P.strip_rip, 4, "oneshot", -17, dict(maxVoices=1, rateJitter=0.04), "The pore strip comes free: a quick zip and pores popping."),
    ("hole_close", "asmr", P.hole_close, 5, "oneshot", -20, dict(preload=True, maxVoices=2, rateJitter=0.05), "A hole closing under foam or serum: a soft 'mwop' with tiny bubbles."),
    # --- Tools ---
    ("tool_pickup", "tools", S.tool_pickup, 4, "oneshot", -24, dict(preload=True, maxVoices=2, rateJitter=0.04), "Lifting a steel tool from the tray."),
    ("tool_putdown", "tools", S.tool_putdown, 4, "oneshot", -22, dict(preload=True, maxVoices=2, rateJitter=0.04), "Setting a tool down on the steel tray."),
    ("tool_select", "tools", S.tool_select, 3, "oneshot", -25, dict(preload=True, maxVoices=2, rateJitter=0.03), "Small metallic ting when choosing a tool."),
    ("vacuum_loop", "tools", A.vacuum_loop, 1, "loop", -25, dict(preload=True), "Pore vacuum running: smooth airflow through the nozzle, quiet motor. Volume/rate can follow suction."),
    ("vacuum_start", "tools", A.vacuum_start, 1, "oneshot", -24, dict(preload=True, maxVoices=1), "Vacuum spinning up (play, then start vacuum_loop)."),
    ("vacuum_stop", "tools", A.vacuum_stop, 1, "oneshot", -25, dict(preload=True, maxVoices=1), "Vacuum winding down."),
    ("vacuum_slurp", "tools", P.vacuum_slurp, 8, "oneshot", -19, dict(_peak=-5, preload=True, maxVoices=2, rateJitter=0.06, minInterval=60), "Gunk sucked into the nozzle."),
    ("brush_loop", "cleaning", A.brush_loop, 1, "loop", -26, dict(preload=True), "Cleansing brush scrubbing back and forth (wet bristles)."),
    ("brush_stroke", "cleaning", A.brush_stroke, 8, "oneshot", -25, dict(maxVoices=2, rateJitter=0.08, minInterval=90), "One brush stroke (for short drags)."),
    ("pump", "tools", A.pump, 5, "oneshot", -22, dict(_peak=-5, maxVoices=1, rateJitter=0.04), "Product pump bottle press and squirt."),
    ("dab", "tools", A.dab, 10, "oneshot", -26, dict(_peak=-9, maxVoices=3, rateJitter=0.08, minInterval=50), "Fingertip dab of cream or serum."),
    ("cream_rub", "tools", A.cream_rub, 6, "oneshot", -27, dict(maxVoices=1, rateJitter=0.05), "Spreading cream or serum across the skin."),
    # --- Cleaning ---
    ("foam_loop", "cleaning", A.foam_loop, 1, "loop", -30, dict(), "Fizzing cleanser foam (tiny bubbles)."),
    ("foam_lather", "cleaning", A.foam_lather, 5, "oneshot", -24, dict(maxVoices=1, rateJitter=0.05), "Working cleanser into a lather."),
    ("foam_wipe", "cleaning", A.foam_wipe, 6, "oneshot", -25, dict(maxVoices=2, rateJitter=0.06, minInterval=80), "Wiping foam away with a soft pad."),
    # --- Water / towel / steam ---
    ("drip", "water", S.drip, 6, "oneshot", -24, dict(_peak=-5, maxVoices=3, rateJitter=0.08, minInterval=40), "Single water drop plink."),
    ("splash", "water", S.splash, 3, "oneshot", -20, dict(_peak=-3, maxVoices=1, rateJitter=0.05), "Small splash in the basin."),
    ("rinse_loop", "water", S.rinse_loop, 1, "loop", -27, dict(), "Gentle running water / rinse."),
    ("towel_press", "water", A.towel_press, 8, "oneshot", -22, dict(_peak=-4, preload=True, maxVoices=1, rateJitter=0.05), "Warm towel pressed onto the face."),
    ("towel_lift", "water", A.towel_lift, 6, "oneshot", -24, dict(maxVoices=1, rateJitter=0.05), "Lifting the warm towel away."),
    ("towel_wring", "water", A.towel_wring, 4, "oneshot", -23, dict(maxVoices=1), "Wringing out a warm towel."),
    ("steam", "water", A.steam, 4, "oneshot", -28, dict(maxVoices=1, rateJitter=0.04), "Warm steam rising off the towel."),
    ("steam_loop", "water", A.steam_loop, 1, "loop", -32, dict(), "Steady soft steam."),
    # --- v2 ASMR layers ---
    ("gunk_ooze", "asmr", P.gunk_ooze, 6, "oneshot", -24, dict(maxVoices=1, rateJitter=0.05), "Slow, subtle extrusion: viscous creep with fine sticky crackle (hold-to-extract)."),
    ("skin_tap", "asmr", A.skin_tap, 8, "oneshot", -26, dict(_peak=-7, maxVoices=3, rateJitter=0.08, minInterval=40), "Gentle fingertip tap on the skin (examining, tapping in serum)."),
    ("skin_rub", "asmr", A.skin_rub, 6, "oneshot", -27, dict(maxVoices=1, rateJitter=0.05, minInterval=120), "Slow fingertip rub across the skin."),
    ("skin_rub_loop", "asmr", A.skin_rub_loop, 1, "loop", -29, dict(), "Continuous slow massage rub (hold while massaging)."),
    ("glove_move", "tools", A.glove_move, 6, "oneshot", -28, dict(maxVoices=1, rateJitter=0.05, minInterval=300), "Nitrile glove hand moving close to the mic."),
    ("glove_snap", "tools", A.glove_snap, 3, "oneshot", -22, dict(maxVoices=1), "Glove cuff snapped on (start of treatment)."),
    ("tweezer_click", "tools", A.tweezer_click, 8, "oneshot", -27, dict(_peak=-7, maxVoices=3, rateJitter=0.06, minInterval=40), "Steel tweezer tips touching."),
    ("tool_tap", "tools", A.tool_tap, 5, "oneshot", -26, dict(maxVoices=2, rateJitter=0.05, minInterval=60), "Metal tool tapped lightly on a glass dish / tray."),
    ("cap_open", "tools", A.cap_open, 4, "oneshot", -24, dict(maxVoices=1, rateJitter=0.04), "Flip-top bottle cap opening."),
    ("cap_close", "tools", A.cap_close, 4, "oneshot", -24, dict(maxVoices=1, rateJitter=0.04), "Bottle cap snapped shut."),
    ("spray_mist", "water", A.spray_mist, 5, "oneshot", -25, dict(maxVoices=1, rateJitter=0.05), "Facial mist spray: trigger click and a soft 'pssht'."),
    ("cotton_swipe", "cleaning", A.cotton_swipe, 8, "oneshot", -26, dict(maxVoices=2, rateJitter=0.06, minInterval=90), "Cotton pad swiped across the skin."),
    ("serum_drop", "tools", A.serum_drop, 6, "oneshot", -26, dict(_peak=-8, maxVoices=2, rateJitter=0.08, minInterval=60), "Drop of serum from a glass dropper landing on skin."),
    ("dropper_squeeze", "tools", A.dropper_squeeze, 4, "oneshot", -28, dict(maxVoices=1, rateJitter=0.05), "Squeezing the dropper's rubber bulb."),
    ("towel_pat", "water", A.towel_pat, 5, "oneshot", -23, dict(maxVoices=1, rateJitter=0.05), "Two or three gentle towel pats on the cheeks."),
    # --- v2 new tools ---
    ("tweezer_pluck", "tools", P.tweezer_pluck, 6, "oneshot", -20, dict(maxVoices=1, rateJitter=0.06), "Tweezers: grip, short pull, hair comes free with a tiny snap."),
    ("hair_slip", "tools", A.hair_slip, 5, "oneshot", -27, dict(maxVoices=1, rateJitter=0.06, minInterval=120), "Tweezers slip off the hair (missed grip)."),
    ("strip_press", "tools", A.strip_press, 5, "oneshot", -25, dict(maxVoices=1, rateJitter=0.05), "Pore strip pressed on: smooth fingers and soft adhesive grip."),
    ("strip_peel", "asmr", P.strip_peel, 6, "oneshot", -22, dict(maxVoices=1, rateJitter=0.04), "Pore strip peeled off: sticky crackle with little pore pops (1-1.6 s)."),
    ("strip_peel_loop", "asmr", P.strip_peel_loop, 1, "loop", -22, dict(), "Pore strip peel while dragging; tie volume/rate to drag speed."),
    ("swab_press", "tools", P.swab_press, 6, "oneshot", -25, dict(maxVoices=2, rateJitter=0.06, minInterval=80), "Cotton swab pressed on the skin: soft compress and tiny squish."),
    ("swab_roll", "tools", P.swab_roll, 5, "oneshot", -23, dict(maxVoices=1, rateJitter=0.06, minInterval=120), "Cotton swab rolled across the skin."),
    ("mask_brush", "cleaning", A.mask_brush, 6, "oneshot", -24, dict(maxVoices=1, rateJitter=0.05, minInterval=150), "Brushing on thick clay mask: dense, creamy, squishy stroke."),
    ("mask_wipe", "cleaning", A.mask_wipe, 6, "oneshot", -24, dict(maxVoices=1, rateJitter=0.05, minInterval=150), "Wiping clay off with a damp cloth (some end in a soft clean squeak)."),
    ("patch_apply", "tools", A.patch_apply, 4, "oneshot", -25, dict(maxVoices=1, rateJitter=0.04), "Pimple patch: off the backing, pressed on, smoothed."),
    ("patch_peel", "tools", P.patch_peel, 4, "oneshot", -19, dict(maxVoices=1, rateJitter=0.05), "Pimple patch peeled off."),
    # --- Reactions: 4 voice sets (f1 younger feminine, f2 older feminine, m1 younger masculine, m2 older masculine) ---
] + [
    (f"react_{r}_{v}", "reactions", getattr(VO, f"{r}_{v}"), 4 if r in ("ouch", "annoyed") else 3, "oneshot", -26 if r in ("breath",) else (-22 if r in ("ouch", "annoyed") else -24),
     dict(maxVoices=1, rateJitter=0.02, group="voice", voice=v, reaction=r), f"{VO.REACTIONS[r][1]} Voice {v}.")
    for r in VO.REACTIONS for v in VO.VOICES
] + [
    # --- UI ---
    ("ui_click", "ui", T.ui_click, 4, "oneshot", -24, dict(_peak=-8, preload=True, maxVoices=2, rateJitter=0.03, minInterval=30), "Button click."),
    ("ui_hover", "ui", T.ui_hover, 3, "oneshot", -34, dict(_peak=-20, preload=True, maxVoices=1, rateJitter=0.04, minInterval=60), "Very soft hover tick."),
    ("ui_confirm", "ui", T.ui_confirm, 2, "oneshot", -22, dict(preload=True, maxVoices=1), "Confirm / start."),
    ("ui_back", "ui", T.ui_back, 2, "oneshot", -24, dict(preload=True, maxVoices=1), "Back / cancel."),
    ("ui_error", "ui", T.ui_error, 2, "oneshot", -24, dict(preload=True, maxVoices=1, minInterval=200), "Gentle 'not allowed'."),
    ("ui_toggle_on", "ui", T.ui_toggle_on, 1, "oneshot", -26, dict(preload=True, maxVoices=1), "Toggle switched on."),
    ("ui_toggle_off", "ui", T.ui_toggle_off, 1, "oneshot", -26, dict(preload=True, maxVoices=1), "Toggle switched off."),
    ("ui_open", "ui", T.ui_open, 2, "oneshot", -28, dict(preload=True, maxVoices=1), "Panel / menu opens (soft whoosh)."),
    ("ui_close", "ui", T.ui_close, 2, "oneshot", -28, dict(preload=True, maxVoices=1), "Panel / menu closes."),
    ("ui_type", "ui", T.ui_type, 4, "oneshot", -32, dict(_peak=-16, maxVoices=2, rateJitter=0.08, minInterval=25), "Typing tick for text fields."),
    ("mistake", "ui", T.mistake, 2, "oneshot", -24, dict(preload=True, maxVoices=1, minInterval=250), "Careful! An invalid treatment action."),
    # --- Rewards (ui category) ---
    ("success_chime", "ui", T.success_chime, 3, "oneshot", -18, dict(preload=True, maxVoices=2), "Blemish finished."),
    ("sparkle", "ui", T.sparkle, 3, "oneshot", -21, dict(maxVoices=1), "Clean, fresh skin shimmer (area finished cleaning)."),
    ("stage_complete", "ui", T.stage_complete, 1, "oneshot", -19, dict(preload=True, maxVoices=1), "A treatment stage is complete."),
    ("treatment_complete", "ui", T.treatment_complete, 1, "oneshot", -18, dict(preload=True, maxVoices=1), "Whole treatment complete."),
    ("star_1", "ui", T.star_1, 1, "oneshot", -19, dict(maxVoices=1), "First star on the results screen."),
    ("star_2", "ui", T.star_2, 1, "oneshot", -18, dict(maxVoices=1), "Second star."),
    ("star_3", "ui", T.star_3, 1, "oneshot", -17, dict(maxVoices=1), "Third star."),
    ("coin", "ui", T.coin, 3, "oneshot", -21, dict(maxVoices=3, rateJitter=0.03, minInterval=45), "Coin gained (fine to call repeatedly while counting)."),
    ("xp_tick", "ui", T.xp_tick, 2, "oneshot", -28, dict(maxVoices=2, rateJitter=0.05, minInterval=35), "XP bar tick."),
    ("level_up", "ui", T.level_up, 1, "oneshot", -17, dict(maxVoices=1), "Level up fanfare."),
    ("purchase", "ui", T.purchase, 1, "oneshot", -20, dict(maxVoices=1), "Shop purchase."),
    # --- Ambience ---
    ("amb_spa", "ambience", T.spa_ambience, 1, "loop", -32, dict(stereo=True), "Spa room: fountain trickle, room tone, distant wind chimes (48 s)."),
    ("amb_treatment", "ambience", T.treatment_room_tone, 1, "loop", -36, dict(stereo=True), "Quiet clinic tone for treatment (20 s)."),
    # --- Music ---
    ("music_spa", "music", T.music_spa, 1, "loop", -24, dict(stereo=True, title="Still Water"), "Calm spa track, 72 BPM (menus, examination)."),
    ("music_lofi", "music", T.music_lofi, 1, "loop", -24, dict(stereo=True, title="Clean Slate Lo-fi"), "Mellow lo-fi beat, 78 BPM (treatment, sandbox)."),
    ("music_results", "music", T.music_results, 1, "loop", -25, dict(stereo=True, title="Glow Up"), "Light happy loop for the results / shop screens."),
]

# Extra names that point at the same files (other threads ask for these names).
ALIASES = {
    # first-pass ids keep working; they now use voice set f1
    "react_relief": "react_relief_f1",
    "react_content": "react_content_f1",
    "react_approve": "react_approve_f1",
    "react_happy": "react_happy_f1",
    "react_wince": "react_wince_f1",
    "react_breath": "react_breath_f1",
    "react_ouch": "react_ouch_f1",
    "react_annoyed": "react_annoyed_f1",
    "ui_whoosh": "ui_open",
    "ui_toggle": "ui_toggle_on",
    "ui_success": "success_chime",
    "chime": "success_chime",
}

PEAK_CEIL_DB = -1.0


def seed_for(sid, v):
    return int(hashlib.sha256(f"poreperfect:{sid}:{v}".encode()).hexdigest()[:8], 16)


def render_one(args):
    sid, cat, fn_name, mod, v, kind, target, out_dir, peak_cap = args
    fn = getattr(importlib.import_module(mod), fn_name)
    g = Gen(seed_for(sid, v))
    x = np.asarray(fn(g), dtype=np.float64)
    if kind == "loop":
        lufs = loudness_integrated(x)
    else:
        lufs = loudness_momentary_max(x)
    gain = 10 ** ((target - lufs) / 20)
    x = x * gain
    limited = 0.0
    if kind == "oneshot":
        x, limited = peak_limit(x, -1.5, 4.0)
    if peak_cap is not None and true_peak_db(x) > peak_cap:
        x = x * 10 ** ((peak_cap - true_peak_db(x)) / 20)
    tp = true_peak_db(x)
    if tp > PEAK_CEIL_DB:
        red = 10 ** ((PEAK_CEIL_DB - tp) / 20)
        x = x * red
        limited += 20 * np.log10(red)
    name = f"{sid}_{v + 1:02d}" if True else sid
    sub = os.path.join(out_dir, cat)
    os.makedirs(sub, exist_ok=True)
    data = (x.T if x.ndim == 2 else x).astype(np.float32)
    with tempfile.TemporaryDirectory() as td:
        wav = os.path.join(td, "x.wav")
        wavfile.write(wav, SR, data)
        stereo = x.ndim == 2
        q = "5" if stereo else "4"
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", wav, "-c:a", "libvorbis", "-q:a", q,
                        os.path.join(sub, name + ".ogg")], check=True)
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", wav, "-c:a", "libmp3lame", "-q:a", "2" if stereo else "4",
                        os.path.join(sub, name + ".mp3")], check=True)
        if os.environ.get("KEEP_WAV"):
            os.makedirs(os.environ["KEEP_WAV"], exist_ok=True)
            wavfile.write(os.path.join(os.environ["KEEP_WAV"], name + ".wav"), SR, data)
    seam = None
    if kind == "loop":
        a = x if x.ndim == 1 else x[0]
        seam = float(abs(a[0] - a[-1]) / (np.sqrt(np.mean(a ** 2)) + 1e-9))
    final = loudness_integrated(x) if kind == "loop" else loudness_momentary_max(x)
    return dict(id=sid, file=f"{cat}/{name}", seconds=round(x.shape[-1] / SR, 3),
                channels=2 if x.ndim == 2 else 1, lufs=round(final, 1), truePeakDb=round(true_peak_db(x), 2),
                limitedDb=round(limited, 1), seam=seam)


def js_value(v):
    return json.dumps(v)


def write_sounds_js(path, manifest):
    by_id = {}
    for r in manifest["files"]:
        by_id.setdefault(r["id"], []).append(r["file"])
    lines = [
        "// AUTO-GENERATED by src/game/audio/generator/generate_sounds.py. Edit the registry there, not here.",
        "// Every sound is original and synthesized (see AUDIO_LICENSES.md).",
        "// Files live in public/assets/audio/<file>.ogg (+ .mp3 fallback).",
        "",
        "export const CATEGORIES = ['asmr', 'tools', 'cleaning', 'water', 'reactions', 'ambience', 'music', 'ui'];",
        "",
        "export const SOUNDS = {",
    ]
    for sid, cat, fn, variants, kind, target, hints, desc in REGISTRY:
        entry = dict(category=cat, files=sorted(by_id.get(sid, [])), loop=kind == "loop")
        for k, v in hints.items():
            if k in ("stereo",) or k.startswith("_"):
                continue
            entry[k] = v
        body = ", ".join(f"{k}: {js_value(v)}" for k, v in entry.items())
        lines.append(f"  // {desc}")
        lines.append(f"  {sid}: {{ {body} }},")
    lines += [
        "};",
        "",
        "// Aliases: other names for the same sounds.",
    ] + [f"SOUNDS.{a} = {{ ...SOUNDS.{t}, aliasOf: '{t}' }};" for a, t in ALIASES.items()] + [
        "",
        "/** Every sound id, e.g. for a debug soundboard. */",
        "export const SOUND_IDS = Object.keys(SOUNDS);",
        "",
        "/** Suggested sound ids for game moments, so screens and tools stay consistent. */",
        "export const CUES = {",
        "  toolSelect: 'tool_select', toolPickup: 'tool_pickup', toolPutdown: 'tool_putdown',",
        "  extractHold: 'squeeze_loop', extractStart: 'squeeze', extractPop: 'pop', extractWet: 'squelch', extractDone: 'extract_complete',",
        "  vacuumStart: 'vacuum_start', vacuumLoop: 'vacuum_loop', vacuumStop: 'vacuum_stop', vacuumSuck: 'vacuum_slurp',",
        "  brushLoop: 'brush_loop', brushStroke: 'brush_stroke',",
        "  towelPress: 'towel_press', towelWring: 'towel_wring', steam: 'steam', splash: 'splash', drip: 'drip', rinseLoop: 'rinse_loop',",
        "  cleanserPump: 'pump', foamLather: 'foam_lather', foamLoop: 'foam_loop', foamWipe: 'foam_wipe',",
        "  serumPump: 'pump', serumDab: 'dab', serumRub: 'cream_rub',",
        "  smallPop: 'pop_small', poreTick: 'pore_tick', hairPull: 'hair_pull', towelLift: 'towel_lift', sparkle: 'sparkle',",
        "  oozeHold: 'gunk_ooze', skinTap: 'skin_tap', skinRub: 'skin_rub', massageLoop: 'skin_rub_loop', gloveMove: 'glove_move', gloveSnap: 'glove_snap',",
        "  tweezerClick: 'tweezer_click', toolTap: 'tool_tap', capOpen: 'cap_open', capClose: 'cap_close', mist: 'spray_mist', cottonSwipe: 'cotton_swipe',",
        "  serumDrop: 'serum_drop', dropperSqueeze: 'dropper_squeeze', towelPat: 'towel_pat',",
        "  tweezerPluck: 'tweezer_pluck', tweezerSlip: 'hair_slip', stripPress: 'strip_press', stripPeel: 'strip_peel', stripPeelLoop: 'strip_peel_loop',",
        "  swabPress: 'swab_press', swabRoll: 'swab_roll', maskBrush: 'mask_brush', maskWipe: 'mask_wipe', patchApply: 'patch_apply', patchPeel: 'patch_peel',",
        "  blemishDone: 'success_chime', stageDone: 'stage_complete', treatmentDone: 'treatment_complete', mistake: 'mistake',",
        "  coin: 'coin', xp: 'xp_tick', levelUp: 'level_up', purchase: 'purchase', stars: ['star_1', 'star_2', 'star_3'],",
        "  click: 'ui_click', hover: 'ui_hover', confirm: 'ui_confirm', back: 'ui_back', error: 'ui_error', open: 'ui_open', close: 'ui_close',",
        "  reaction: { wince: 'react_wince', relief: 'react_relief', happy: 'react_happy', neutral: 'react_approve', content: 'react_content', breath: 'react_breath', ouch: 'react_ouch', annoyed: 'react_annoyed' },",
        "  // per-character voices: audio.react(mood, voice) plays react_<mood>_<voice>, e.g. audio.react('ouch', 'f2')",
        "  voices: ['f1', 'f2', 'm1', 'm2'],",
        "  music: { menu: 'music_spa', treatment: 'music_lofi', results: 'music_results' },",
        "  ambience: { clinic: 'amb_spa', treatment: 'amb_treatment' },",
        "};",
        "",
    ]
    with open(path, "w") as f:
        f.write("\n".join(lines))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--js", required=True)
    ap.add_argument("--only", default="")
    ap.add_argument("--jobs", type=int, default=os.cpu_count() or 2)
    a = ap.parse_args()
    only = set(filter(None, a.only.split(",")))
    jobs = []
    for sid, cat, fn, variants, kind, target, hints, desc in REGISTRY:
        if only and sid not in only:
            continue
        mod = fn.__module__
        for v in range(variants):
            jobs.append((sid, cat, fn.__name__, mod, v, kind, target, a.out, hints.get("_peak")))
    results = []
    with ProcessPoolExecutor(a.jobs) as ex:
        for r in ex.map(render_one, jobs):
            print(f"{r['file']:<34} {r['seconds']:>6.2f}s ch{r['channels']} {r['lufs']:>6} LUFS tp {r['truePeakDb']:>6} lim {r['limitedDb']} seam {r['seam']}", flush=True)
            results.append(r)
    man_path = os.path.join(a.out, "manifest.json")
    old = {}
    if only and os.path.exists(man_path):
        old = {r["file"]: r for r in json.load(open(man_path))["files"]}
    for r in results:
        old[r["file"]] = r
    manifest = {"generator": "src/game/audio/generator/generate_sounds.py", "sampleRate": SR,
                "formats": ["ogg", "mp3"],
                "sounds": {sid: {"category": cat, "loop": kind == "loop", "variants": variants, "description": desc,
                                 **({"title": hints["title"]} if "title" in hints else {})}
                           for sid, cat, fn, variants, kind, target, hints, desc in REGISTRY},
                "files": sorted(old.values(), key=lambda r: r["file"])}
    with open(man_path, "w") as f:
        json.dump(manifest, f, indent=1)
    write_sounds_js(a.js, manifest)


if __name__ == "__main__":
    main()
