"""Ear Perfect's own sounds. The rules are in src/games/audio/recipes_games.py."""
from functools import partial

import numpy as np
from recipes_games import curve, water
from recipes_wet import Mix, _fibre, _loop, _n, _peel, _tail, burst, knock, lumps, squelch_, wander

ear_water = partial(water, size=1.25, lively=8)


def ear_drop(g):
    """A drop landing on soft wax: a small wet 'tup' that sinks in."""
    m = Mix(0.4)
    f = g.u(430, 680)
    side = g.u(-0.3, 0.3)
    m.at(burst(g, f, f * g.u(1.5, 2.1), g.u(0.012, 0.02), g.u(80, 120), g.u(0.0007, 0.0012), 0.6, 1.15), 0.0005, 1.0, side)
    m.at(knock(g, g.u(100, 150), 0.015), 0.0005, 0.2, side)
    m.at(burst(g, f * g.u(1.6, 2.2), f * g.u(2.6, 3.4), 0.008, 150, 0.0005, 0.5, 1.0), g.u(0.035, 0.07), g.u(0.25, 0.45), -side)
    m.wide(_tail(g, g.u(0.12, 0.22), 1.0), 0.008, 0.5)
    return m.done(g, fout=0.05)


def ear_fizz(g):
    """The drops at work: wax softening in small wet crackles that thin out."""
    d = g.u(1.3, 1.8)
    m = Mix(d + 0.1)
    n = _n(d)
    e = curve(n, [0, 0.05, 0.35, 1], [0.1, 1, 0.45, 0]) ** 1.3
    lv, c = lumps(g, n, 9, 0.3, 0.9, 0.12)
    m.wide(lambda: squelch_(g, d, c, 12 + 120 * e * lv, e * (0.3 + 0.7 * lv), 0.75, 0.15, 30, (0.0002, 0.0008), (3000, 9000), bunch=1.0), 0, 1.0)
    return m.done(g, 0.01, 0.15)


def ear_crack(g):
    """The edge of the wax letting go of the wall: a firm hollow crack, then the glue runs after it."""
    m = Mix(0.55)
    f = g.u(470, 780)
    side = g.u(-0.25, 0.25)
    m.at(burst(g, f, f * g.u(1.5, 2.1), g.u(0.009, 0.015), g.u(85, 130), g.u(0.0008, 0.0014), 1.1, 1.0), 0.0004, 1.0, side)
    m.at(knock(g, g.u(90, 135), 0.018), 0.0004, 0.24, side)
    t = 0.0
    for k in range(g.ui(4, 8)):
        t += g.u(0.007, 0.03)
        q = np.exp(g.u(np.log(750), np.log(2400)))
        m.at(burst(g, q, q * g.u(1.2, 1.6), 0.006, g.u(150, 270), 0.0006, 0.9, 1.0), t, g.u(0.3, 0.75) * 0.9 ** k, g.u(-0.9, 0.9))
    d = g.u(0.16, 0.28)
    m.wide(lambda: _peel(g, d, curve(_n(d), [0, 0.1, 1], [1, 0.8, 0]), 1.0, 45), 0.004, 0.5)
    m.wide(_tail(g, g.u(0.1, 0.18), 0.95), 0.01, 0.35)
    return m.done(g, fout=0.05)


def brush(g):
    """A soft brush in slow strokes: each one swells close to the ear and dies away."""
    L, d = 7.0, 7.65
    n = _n(d)
    e = np.zeros(n)
    pos = 0.0
    while pos < d:
        s = g.u(0.3, 0.48)
        i = int(pos * n / d)
        k = np.arange(min(_n(s), n - i)) / _n(s)
        e[i:i + len(k)] = np.sin(np.pi * k ** 0.8) ** 1.7 * g.u(0.65, 1.0)
        pos += s * g.u(0.95, 1.15)
    e = 0.04 + 0.96 * e
    return _loop(g, L, lambda: _fibre(g, d, e * wander(g, n, 16, 0.45, 1.0), 0.2, 0.7, 0.25))
