"""Smile Perfect's own sounds. Most of what is heard in the game is Pore Perfect's: the small pops, slips and squelches.
These are the few it needs besides, made with the same recipes (src/games/audio/recipes_games.py).

Usage (from this folder): python3 generate_smile_sounds.py [sound ids to render, or none for all]
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "../../audio"))
from render import render  # noqa: E402
import recipes_games as R  # noqa: E402

TAIL = [dict(id="wet_tail", volume=[0.3, 0.7], delay=[0.006, 0.04], rate=[0.9, 1.25], chance=0.8)]
SOUNDS = [
    # id, recipe, takes, LUFS, loop, hints, what it is
    ("smile_crunch", R.crunch, 18, -17, False, dict(maxVoices=6, rateJitter=0.09, minInterval=30, layers=TAIL), "A piece of tartar breaking off."),
    ("smile_candy", R.candy, 14, -18, False, dict(maxVoices=6, rateJitter=0.09, minInterval=30), "Hard sugar or honey breaking off."),
    ("smile_big_break", R.big_break, 7, -13, False, dict(maxVoices=1, rateJitter=0.05, layers=[dict(id="wet_tail", volume=[0.5, 0.9], delay=[0.35, 0.9], rate=[0.65, 0.9], chance=0.9)]), "The biggest piece coming off."),
    ("smile_polish", R.polish, 1, -25, True, dict(volume=1.3, bits=dict(id="squeeze_bit", rate=[1.5, 7], volume=[0.35, 0.9])), "A brush turning in thick paste."),
    ("smile_rinse_loop", R.mouth_water, 1, -25, True, dict(volume=1.2), "Water running over the teeth."),
    ("smile_suck_loop", R.suck, 1, -25, True, dict(volume=1.3), "The suction straw drinking the water."),
]

if __name__ == "__main__":
    render("smile", SOUNDS, 72000, os.path.join(HERE, "../sounds.js"))
