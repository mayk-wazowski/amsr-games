"""What Ear and Smile Perfect add to Pore Perfect's sounds (generator/recipes_wet.py), built the way those are.

The rules, measured on Pore Perfect's own sounds:
  - A sound that lasts moves in lumps you can almost count, 15 to 25 a second. A thousand tiny splashes a second is hiss.
  - A pop lands at once, with the picture: any run-up is a sound of its own, played before it.
  - No plain tones: noise and pressure drive every burst.
  - After a break there is always a little wet or crumbly rest.
"""
import numpy as np
from dsp import hp
from recipes_wet import _loop, _n, bubbles, lumps, squelch_, wander


def curve(n, xs, ys):
    return np.interp(np.arange(n) / n, xs, ys)


def water(g, size, lively):
    """Warm water in a small wet space: it gulps and gurgles in lumps, with round bubbles in every lump."""
    L, d = 7.0, 7.65
    n = _n(d)
    env, c = lumps(g, n, lively, 0.05, 0.8, 0.14)
    env = env * wander(g, n, 1.6, 0.6, 1.0)

    def one():
        y = squelch_(g, d, c, 45 + 130 * env, env, size, 0.55, 0, (0.0003, 0.0014), (2200, 7500), bunch=0.9)
        return hp(y + bubbles(g, n, 60 * d, 380 / size, 1700 / size, env ** 1.5, 0.9), 120, 1)
    return _loop(g, L, one)
