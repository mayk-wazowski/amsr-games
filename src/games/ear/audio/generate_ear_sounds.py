"""Ear Perfect's own sounds. Most of what is heard in the game is Pore Perfect's: the pulls, pops, squelches and small slips.
These are the few it needs besides, made with the same recipes (recipes_ear.py).

Usage (from this folder): python3 generate_ear_sounds.py [sound ids to render, or none for all]
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "../../audio"))
from render import render  # noqa: E402
import recipes_ear as R  # noqa: E402

TAIL = [dict(id="wet_tail", volume=[0.25, 0.55], delay=[0.01, 0.06], rate=[0.85, 1.15], chance=0.6)]
# The loops are stored quietly and turned up by the game: the files get smaller that way.
SOUNDS = [
    # id, recipe, takes, LUFS, loop, hints, what it is
    ("ear_drop", R.ear_drop, 10, -18, False, dict(maxVoices=3, rateJitter=0.08, minInterval=40), "A softening drop landing on the wax."),
    ("ear_fizz", R.ear_fizz, 3, -24.5, False, dict(maxVoices=2, rateJitter=0.06, minInterval=200), "The wax softening under the drops."),
    ("ear_tap", R.ear_tap, 7, -25, False, dict(maxVoices=2, rateJitter=0.12, minInterval=60), "A small tool set down on wax or skin."),
    ("ear_drum", R.ear_drum, 4, -19, False, dict(maxVoices=2, rateJitter=0.08, minInterval=120), "The eardrum touched: a soft deep thud."),
    ("ear_crack", R.ear_crack, 10, -17, False, dict(maxVoices=4, rateJitter=0.08, minInterval=40, layers=TAIL), "Dry wax letting go of the wall."),
    ("ear_crumb", R.ear_crumb, 12, -19, False, dict(crowd=0.2, maxVoices=5, rateJitter=0.12, minInterval=30), "Flaky wax crumbling."),
    ("ear_rock", R.ear_rock, 11, -17.5, False, dict(crowd=0.25, maxVoices=4, rateJitter=0.1, minInterval=30), "A hard plug shifting: deep and hollow."),
    ("ear_layer", R.ear_layer, 8, -18.5, False, dict(maxVoices=3, rateJitter=0.08, minInterval=80), "One thick layer coming away."),
    ("ear_gum", R.ear_gum, 8, -18.5, False, dict(maxVoices=3, rateJitter=0.1, minInterval=80), "Gum stretching until it lets go."),
    ("ear_release", R.ear_release, 4, -14.5, False, dict(crowd=0.05, maxVoices=2, rateJitter=0.05), "The whole plug comes free: a deep round pop with a wet, slow tail."),
    ("ear_dab", R.ear_dab, 20, -24, False, dict(crowd=0.15, maxVoices=5, rateJitter=0.12, minInterval=25), "One small turn of damp cotton."),
    ("ear_bristle", R.ear_bristle, 14, -26, False, dict(crowd=0.15, maxVoices=5, rateJitter=0.12, minInterval=25), "A few brush hairs springing free."),
    ("ear_rinse_loop", R.ear_water, 2, -32, True, dict(volume=4), "Warm water gurgling in the ear."),
    ("ear_swab_loop", R.swab_loop, 2, -32, True, dict(volume=1.8, bits=dict(id="ear_dab", rate=[4, 15], volume=[0.42, 0.85])), "Cotton on a wet wall. Volume, rate and the small dabs follow the hand."),
    ("ear_brush_loop", R.brush_loop, 2, -33, True, dict(volume=3.4, bits=dict(id="ear_bristle", rate=[3, 11], volume=[0.35, 0.9])), "A big soft brush. Volume, rate and the springing hairs follow the hand."),
]

if __name__ == "__main__":
    render("ear", SOUNDS, 61000, os.path.join(HERE, "../sounds.js"))
