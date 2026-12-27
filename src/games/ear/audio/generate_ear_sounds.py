"""Ear Perfect's own sounds. Most of what is heard in the game is Pore Perfect's: the pulls, pops, squelches and small slips.
These are the few it needs besides, made with the same recipes (src/games/audio/recipes_games.py).

Usage (from this folder): python3 generate_ear_sounds.py [sound ids to render, or none for all]
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "../../audio"))
from render import render  # noqa: E402
import recipes_games as R  # noqa: E402

SOUNDS = [
    # id, recipe, takes, LUFS, loop, hints, what it is
    ("ear_drop", R.ear_drop, 10, -20, False, dict(maxVoices=3, rateJitter=0.08, minInterval=40), "A softening drop landing on the wax."),
    ("ear_fizz", R.ear_fizz, 5, -28, False, dict(maxVoices=2, rateJitter=0.06, minInterval=200), "The wax softening under the drops."),
    ("ear_crack", R.ear_crack, 14, -17, False, dict(maxVoices=4, rateJitter=0.08, minInterval=40, layers=[dict(id="wet_tail", volume=[0.25, 0.55], delay=[0.01, 0.06], rate=[0.85, 1.15], chance=0.7)]), "Dry wax letting go of the wall."),
    ("ear_rinse_loop", R.ear_water, 1, -25, True, dict(volume=1.3), "Warm water gurgling in the ear."),
    ("ear_brush_loop", R.brush, 1, -26, True, dict(volume=1.7), "A big soft brush in slow strokes. Volume and rate follow the hand."),
]

if __name__ == "__main__":
    render("ear", SOUNDS, 61000, os.path.join(HERE, "../sounds.js"))
