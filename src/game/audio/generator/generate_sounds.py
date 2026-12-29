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
import recipes_wet as W  # noqa: E402
import recipes_nose as N  # noqa: E402
import importlib  # noqa: E402

# id, category, recipe, variants, kind, target LUFS, extra playback hints, description
# kind: 'oneshot' (target = max momentary loudness) or 'loop' (target = integrated loudness)
REGISTRY = [
    # --- ASMR extraction --- (layers: laid under the sound as it plays, picked anew each time. bits: small one-shots that follow the hand over a loop)
    ("pop", "asmr", W.pop, 18, "oneshot", -17, dict(preload=True, maxVoices=8, rateJitter=0.09, minInterval=30,
        layers=[dict(id="wet_tail", volume=[0.35, 0.8], delay=[0.004, 0.035], rate=[0.85, 1.25], chance=0.85)]), "Whitehead pop: skin tears, a short hollow 'pock', a little wet after it."),
    ("wet_tail", "asmr", W.wet_tail, 16, "oneshot", -23, dict(preload=True, maxVoices=5, rateJitter=0.08), "Layer: the wet end of a pop. Played under pops, a new one each time."),
    ("squelch", "asmr", W.squelch, 14, "oneshot", -21, dict(preload=True, maxVoices=3, rateJitter=0.08), "A wet squelch: pressing shut, sucking open, or both."),
    ("squeeze", "asmr", W.squeeze, 8, "oneshot", -25, dict(preload=True, maxVoices=2, rateJitter=0.06), "Skin taking the pressure: a soft press and slow sticky creaks."),
    ("squeeze_loop", "asmr", W.squeeze_loop, 1, "loop", -26, dict(preload=True, bits=dict(id="squeeze_bit", rate=[1.5, 8], volume=[0.3, 0.9])), "Pressure held: a slow low creep. Volume and rate follow the pressure."),
    ("squeeze_bit", "asmr", W.squeeze_bit, 14, "oneshot", -26, dict(preload=True, maxVoices=4, rateJitter=0.12), "One creak under the fingers, played over squeeze_loop."),
    ("pop_small", "asmr", W.pop_small, 12, "oneshot", -20, dict(preload=True, maxVoices=6, rateJitter=0.1, minInterval=30), "Milia and tiny ones: a firm little 'tk' with a pin-size wet end."),
    ("pore_tick", "asmr", W.pore_tick, 14, "oneshot", -25, dict(crowd=0.15, preload=True, maxVoices=6, rateJitter=0.12, minInterval=30, _peak=-5), "One pore letting go: a pin-size sticky tick."),
    ("hair_pull", "asmr", W.hair_pull, 7, "oneshot", -20, dict(preload=True, maxVoices=2, rateJitter=0.07), "Ingrown hair: a fine zip that climbs, then it comes free."),
    ("extract_complete", "asmr", W.extract_complete, 8, "oneshot", -16, dict(preload=True, maxVoices=3, rateJitter=0.06,
        layers=[dict(id="wet_tail", volume=[0.3, 0.6], delay=[0.12, 0.45], rate=[0.68, 0.85], chance=0.6)]), "Deep bump: a heavy low release and a thick slow ooze."),
    ("pop_juicy", "asmr", W.pop_juicy, 12, "oneshot", -15, dict(preload=True, maxVoices=5, rateJitter=0.08,
        layers=[dict(id="wet_tail", volume=[0.35, 0.7], delay=[0.1, 0.35], rate=[0.8, 1.1], chance=0.7)]), "Juicy pimple: it bursts, then it gushes in lumps."),
    ("pop_giant", "asmr", W.pop_giant, 7, "oneshot", -13, dict(preload=True, maxVoices=3, rateJitter=0.05,
        layers=[dict(id="wet_tail", volume=[0.5, 0.9], delay=[0.35, 0.9], rate=[0.65, 0.9], chance=0.9)]), "Giant pimple: a big hollow burst, a splash and a long lumpy gush."),
    ("stretch_loop", "asmr", W.stretch_loop, 1, "loop", -25, dict(preload=True, bits=dict(id="stretch_bit", rate=[3, 17], volume=[0.35, 1.0])), "The bed under a pull: thick and gluey. Volume and rate follow the hand."),
    ("stretch_bit", "asmr", W.stretch_bit, 18, "oneshot", -24, dict(preload=True, maxVoices=6, rateJitter=0.12), "One slip of a sticky strand, played over stretch_loop."),
    ("strand_pull", "asmr", W.strand_pull, 18, "oneshot", -23, dict(volume=1.35, crowd=0.15, preload=True, maxVoices=8, rateJitter=0.12, minInterval=25, _peak=-3), "One packed pore pulled: a small dry 'tk' with a tiny wet end. Stacks at 12 a second."),
    ("strand_long", "asmr", W.strand_long, 8, "oneshot", -20, dict(preload=True, maxVoices=3, rateJitter=0.08), "A long strand slides out: sticky slips that climb, then a soft wet pop."),
    ("plug_tug", "asmr", N.plug_tug, 12, "oneshot", -26, dict(maxVoices=3, rateJitter=0.12, minInterval=60), "A stuck plug being worked at: the skin creaks and gives, nothing comes out yet."),
    ("plug_snap", "asmr", N.plug_snap, 14, "oneshot", -21, dict(volume=1.05, crowd=0.2, maxVoices=6, rateJitter=0.1, minInterval=30, _peak=-3), "A hard plug snaps out: a dry crack and an empty little pock."),
    ("hair_tug", "asmr", N.hair_tug, 10, "oneshot", -29, dict(maxVoices=3, rateJitter=0.1, minInterval=50), "A single hair goes tight in the tweezers: a tiny dry creak."),
    ("hair_pluck", "asmr", N.hair_pluck, 16, "oneshot", -20, dict(layers=[dict(id="skin_snap", volume=[0.4, 0.8], delay=[0.02, 0.05], rate=[0.85, 1.2], chance=0.9)], volume=1.05, crowd=0.2, maxVoices=4, rateJitter=0.08, minInterval=30, _peak=-2.5), "One hair comes out with its root: a quick zip and a crisp little 'tk'."),
    ("wax_rip", "asmr", N.wax_rip, 6, "oneshot", -16, dict(layers=[dict(id="skin_snap", volume=[0.6, 1.0], delay=[0.2, 0.26], rate=[0.65, 0.8], chance=1)], preload=True, maxVoices=2, rateJitter=0.05, _peak=-1.5), "A wax strip rips a whole patch of hairs out: roots let go faster and faster, then the skin slaps back."),
    ("spot_rise", "asmr", N.spot_rise, 10, "oneshot", -25, dict(preload=True, maxVoices=4, rateJitter=0.1, minInterval=60, _peak=-6), "Live: a pimple comes up on the face: a short, soft 'bwup'."),
    ("spot_rise_giant", "asmr", N.spot_rise_giant, 5, "oneshot", -20, dict(preload=True, maxVoices=2, rateJitter=0.05, _peak=-3), "Live: a giant pimple swells up: slow, deep and creamy, taut at the end."),
    ("cyst_cut", "asmr", N.cyst_cut, 12, "oneshot", -24, dict(maxVoices=4, rateJitter=0.08, minInterval=40), "The lancet draws through taut skin: a short, close zip."),
    ("cyst_open", "asmr", N.cyst_open, 6, "oneshot", -17, dict(layers=[dict(id="wet_tail", volume=[0.35, 0.7], delay=[0.12, 0.35], rate=[0.7, 0.95], chance=0.9)], maxVoices=2, rateJitter=0.05, _peak=-1.5), "A big cyst opens: a tight 'p-tock' and thick stuff behind it."),
    ("sac_slide", "asmr", N.sac_slide, 12, "oneshot", -23, dict(maxVoices=3, rateJitter=0.08, minInterval=80), "The sac of a cyst gives a little: a rubbery slither."),
    ("sac_out", "asmr", N.sac_out, 6, "oneshot", -16, dict(layers=[dict(id="skin_snap", volume=[0.6, 1.0], delay=[0.1, 0.16], rate=[0.6, 0.75], chance=1), dict(id="wet_tail", volume=[0.4, 0.8], delay=[0.16, 0.4], rate=[0.7, 0.9], chance=0.9)], maxVoices=2, rateJitter=0.04, _peak=-1.2), "The whole sac comes out: 'shlup', and the hollow behind it."),
    ("blade_touch", "asmr", N.blade_touch, 8, "oneshot", -26, dict(maxVoices=2, rateJitter=0.08, minInterval=80), "The spatula's edge settles on damp skin."),
    ("scrape_loop", "asmr", N.scrape_loop, 1, "loop", -25, dict(bits=dict(id="scrape_bit", rate=[2, 14], volume=[0.3, 0.9]), preload=True), "The spatula slides over packed skin. Volume and rate follow the hand."),
    ("scoop_pop", "asmr", N.scoop_pop, 16, "oneshot", -20, dict(layers=[dict(id="wet_tail", volume=[0.2, 0.45], delay=[0.02, 0.09], rate=[0.95, 1.3], chance=0.6)], crowd=0.25, maxVoices=4, rateJitter=0.08, minInterval=45, _peak=-2.5), "Several plugs leave their pores along the spatula's edge."),
    ("cold_dab", "asmr", N.cold_dab, 6, "oneshot", -22, dict(maxVoices=2, rateJitter=0.05, minInterval=120), "Ice cold cotton meets warm skin: a soft pat and ticking frost."),
    ("cold_loop", "asmr", N.cold_loop, 1, "loop", -23.5, dict(bits=dict(id="ice_tick", rate=[0.8, 5], volume=[0.3, 0.8]), preload=True), "Cold damp cotton gliding over skin. Volume and rate follow the hand."),
    ("pore_close", "asmr", N.pore_close, 14, "oneshot", -22.5, dict(maxVoices=4, rateJitter=0.08, minInterval=60), "A pore draws together: a tiny wet kiss."),
    ("skin_snap", "asmr", N.skin_snap, 8, "oneshot", -25, dict(maxVoices=3, rateJitter=0.08), "Layer: the skin falls back after a hair or a sac lets go."),
    ("scrape_bit", "asmr", N.scrape_bit, 14, "oneshot", -27, dict(maxVoices=4, rateJitter=0.12), "A grain under the spatula, played over scrape_loop."),
    ("ice_tick", "asmr", N.ice_tick, 10, "oneshot", -31, dict(maxVoices=3, rateJitter=0.12), "Frost ticking under the cotton, played over cold_loop."),
    ("plug_soft", "asmr", N.plug_soft, 12, "oneshot", -23, dict(volume=1.2, crowd=0.15, maxVoices=8, rateJitter=0.12, minInterval=25, _peak=-3), "A runny plug slithers out: a small creamy 'slup'."),
    ("strip_rip", "asmr", W.strip_rip, 7, "oneshot", -17, dict(preload=True, maxVoices=2, rateJitter=0.05), "The strip comes free: the glue runs, pores pop, the sheet flaps loose."),
    ("strip_haul", "asmr", W.strip_haul, 4, "oneshot", -25, dict(maxVoices=1, rateJitter=0.05), "The peeled strip turned over to show what it pulled."),
    ("blood_bead", "asmr", W.blood_bead, 8, "oneshot", -29, dict(preload=True, maxVoices=3, rateJitter=0.12), "Blood welling up in the hole: low, small and soft."),
    ("tissue_touch", "asmr", W.tissue_touch, 6, "oneshot", -26, dict(preload=True, maxVoices=2, rateJitter=0.08), "A tissue landing on the skin."),
    ("tissue_loop", "asmr", W.tissue_loop, 1, "loop", -26, dict(preload=True), "Wiping with a tissue: soft paper, a bit damp. Volume and rate follow the hand."),
    ("tissue_lift", "asmr", W.tissue_lift, 6, "oneshot", -25, dict(preload=True, maxVoices=2, rateJitter=0.07), "The tissue comes away: a small sticky un-stick."),
    ("hole_close", "asmr", W.hole_close, 8, "oneshot", -21, dict(preload=True, maxVoices=3, rateJitter=0.08), "A hole closing under foam or serum: skin drawing together and foam bubbles going out."),
    # --- Tools ---
    ("tool_pickup", "tools", S.tool_pickup, 4, "oneshot", -24, dict(preload=True, maxVoices=2, rateJitter=0.04), "Lifting a steel tool from the tray."),
    ("tool_putdown", "tools", S.tool_putdown, 4, "oneshot", -22, dict(preload=True, maxVoices=2, rateJitter=0.04), "Setting a tool down on the steel tray."),
    ("tool_select", "tools", S.tool_select, 3, "oneshot", -25, dict(preload=True, maxVoices=2, rateJitter=0.03), "Small metallic ting when choosing a tool."),
    ("vacuum_loop", "tools", A.vacuum_loop, 1, "loop", -25, dict(preload=True), "Pore vacuum running: smooth airflow through the nozzle, quiet motor. Volume/rate can follow suction."),
    ("vacuum_start", "tools", A.vacuum_start, 1, "oneshot", -24, dict(preload=True, maxVoices=1), "Vacuum spinning up (play, then start vacuum_loop)."),
    ("vacuum_stop", "tools", A.vacuum_stop, 1, "oneshot", -25, dict(preload=True, maxVoices=1), "Vacuum winding down."),
    ("vacuum_slurp", "tools", W.vacuum_slurp, 12, "oneshot", -19, dict(_peak=-4, preload=True, maxVoices=4, rateJitter=0.08, minInterval=50), "Gunk sucked up the nozzle: a tightening slurp and a 'thup'."),
    ("pore_suck", "tools", W.pore_suck, 12, "oneshot", -23, dict(volume=1.35, crowd=0.15, _peak=-5, preload=True, maxVoices=7, rateJitter=0.12, minInterval=25), "One strand shooting into the vacuum glass: 'thp'. Stacks at 10 a second."),
    ("vacuum_empty", "tools", W.vacuum_empty, 5, "oneshot", -21, dict(maxVoices=1, rateJitter=0.05), "The full glass emptied onto a tissue: a soft wet flop."),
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
    ("gunk_ooze", "asmr", W.gunk_ooze, 6, "oneshot", -24, dict(maxVoices=2, rateJitter=0.06), "Slow ooze: thick lumps pushing through a small hole."),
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
    ("tweezer_pluck", "tools", W.tweezer_pluck, 9, "oneshot", -20, dict(preload=True, maxVoices=2, rateJitter=0.07), "Tweezers: a tiny steel tick, a short pull, the hair comes free."),
    ("hair_slip", "tools", A.hair_slip, 5, "oneshot", -27, dict(maxVoices=1, rateJitter=0.06, minInterval=120), "Tweezers slip off the hair (missed grip)."),
    ("strip_press", "tools", A.strip_press, 5, "oneshot", -25, dict(maxVoices=1, rateJitter=0.05), "Pore strip pressed on: smooth fingers and soft adhesive grip."),
    ("strip_peel", "asmr", W.strip_peel, 6, "oneshot", -22, dict(maxVoices=1, rateJitter=0.05), "Pore strip peeling: glue holding and slipping."),
    ("strip_peel_loop", "asmr", W.strip_peel_loop, 1, "loop", -24, dict(preload=True, bits=dict(id="peel_bit", rate=[4, 22], volume=[0.35, 1.0])), "Pore strip peel while dragging. Volume and rate follow the hand."),
    ("peel_bit", "asmr", W.peel_bit, 18, "oneshot", -24, dict(preload=True, maxVoices=6, rateJitter=0.12), "One slip of the glue, played over strip_peel_loop."),
    ("swab_press", "tools", W.swab_press, 8, "oneshot", -25, dict(preload=True, maxVoices=2, rateJitter=0.07, minInterval=80), "Cotton swabs pressed on the skin."),
    ("swab_roll", "tools", W.swab_roll, 10, "oneshot", -23, dict(preload=True, maxVoices=2, rateJitter=0.08, minInterval=100), "Rolling pressure under the swabs: cotton outside, a wet squish inside."),
    ("mask_brush", "cleaning", A.mask_brush, 6, "oneshot", -24, dict(maxVoices=1, rateJitter=0.05, minInterval=150), "Brushing on thick clay mask: dense, creamy, squishy stroke."),
    ("mask_wipe", "cleaning", A.mask_wipe, 6, "oneshot", -24, dict(maxVoices=1, rateJitter=0.05, minInterval=150), "Wiping clay off with a damp cloth (some end in a soft clean squeak)."),
    ("patch_apply", "tools", A.patch_apply, 4, "oneshot", -25, dict(maxVoices=1, rateJitter=0.04), "Pimple patch: off the backing, pressed on, smoothed."),
    ("patch_peel", "tools", W.patch_peel, 6, "oneshot", -19, dict(maxVoices=2, rateJitter=0.06), "Gel patch: rubbery stretch, then it lets go with a wet pop."),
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
    ("count_milestone", "ui", W.count_milestone, 1, "oneshot", -27, dict(maxVoices=1, minInterval=400), "Every 50 pores out: two soft mallet notes."),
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
