"""Smile Perfect's own sounds. Most of what is heard in the game is Pore Perfect's: the small pops, slips and squelches.
These are the few it needs besides, made with the same recipes (recipes_smile.py).

Usage (from this folder): python3 generate_smile_sounds.py [sound ids to render, or none for all]
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "../../audio"))
from render import render  # noqa: E402
import recipes_smile as R  # noqa: E402

TAIL = [dict(id="wet_tail", volume=[0.3, 0.7], delay=[0.006, 0.04], rate=[0.9, 1.25], chance=0.8)]
DRY = [dict(id="wet_tail", volume=[0.2, 0.45], delay=[0.02, 0.07], rate=[1.0, 1.3], chance=0.55)]
OFF = dict(maxVoices=4, rateJitter=0.08, minInterval=30)
SOUNDS = [
    # id, recipe, takes, LUFS, loop, hints, what it is
    ("smile_crunch", R.crunch, 14, -17, False, dict(OFF, layers=DRY), "A piece breaking off. Crusty tartar: dry flakes."),
    ("smile_flake", R.flake, 9, -17, False, dict(OFF, layers=TAIL), "Coffee tartar: thinner and softer."),
    ("smile_cream", R.cream, 12, -17.5, False, dict(OFF), "Plaque: a creamy lump."),
    ("smile_rock", R.rock, 10, -16.5, False, dict(OFF, layers=TAIL), "Stone and boulders: deep, hollow and firm."),
    ("smile_candy", R.candy, 16, -18, False, dict(OFF, layers=DRY), "Hard sugar."),
    ("smile_honey", R.honey, 10, -17.5, False, dict(OFF), "Honey: glass with something sticky in it."),
    ("smile_crack", R.crack, 12, -21, False, dict(maxVoices=3, rateJitter=0.1, minInterval=30, crowd=0.15), "The cracks jump further, before a piece goes."),
    ("smile_crumbs", R.crumbs, 10, -24, False, dict(maxVoices=3, rateJitter=0.12), "What broke off comes down on the teeth."),
    ("smile_tap", R.tap, 10, -27, False, dict(maxVoices=2, rateJitter=0.1, minInterval=60), "A tool touches a tooth."),
    ("smile_big_break", R.big_break, 5, -13, False, dict(maxVoices=1, rateJitter=0.05), "The biggest piece coming off."),
    ("smile_leaf", R.leaf, 4, -18, False, dict(maxVoices=2, rateJitter=0.07), "Food coming out. A leaf: wet and thin."),
    ("smile_hull", R.hull, 4, -18, False, dict(maxVoices=2, rateJitter=0.07), "A popcorn shell: a dry flick."),
    ("smile_seed", R.seed, 4, -18, False, dict(maxVoices=2, rateJitter=0.07), "A seed: a tick, then a pop."),
    ("smile_berry", R.berry, 4, -17, False, dict(maxVoices=2, rateJitter=0.07), "A berry: juicy."),
    ("smile_gurgle", R.gurgle, 3, -19, False, dict(maxVoices=1, rateJitter=0.05), "The last of the water."),
    ("smile_polish", R.polish, 2, -25, True, dict(volume=1.6, bits=dict(id="squeeze_bit", rate=[1.5, 7], volume=[0.35, 0.9])), "A brush turning in thick paste."),
    ("smile_rinse_loop", R.mouth_water, 2, -25, True, dict(volume=1.5), "Water running over the teeth."),
    ("smile_suck_loop", R.suck, 2, -25, True, dict(volume=1.55), "The suction straw drinking the water."),
]

if __name__ == "__main__":
    render("smile", SOUNDS, 72000, os.path.join(HERE, "../sounds.js"))
