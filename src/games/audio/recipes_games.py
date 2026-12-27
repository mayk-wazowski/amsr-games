"""What Ear and Smile Perfect add to Pore Perfect's sounds (generator/recipes_wet.py), built the way those are.

The rules, measured on Pore Perfect's own sounds:
  - A sound that lasts moves in lumps you can almost count, 15 to 25 a second. A thousand tiny splashes a second is hiss.
  - A pop lands at once, with the picture: any run-up is a sound of its own, played before it.
  - No plain tones: noise and pressure drive every burst.
  - After a break there is always a little wet or crumbly rest.
"""
from functools import partial

import numpy as np
from dsp import bp, hp
from recipes_wet import (Mix, _again, _fibre, _loop, _n, _peel, _tail, bubbles, burst, events, flick, knock, lumps, mouth,
                         pop_giant, squelch_, wander)


def curve(n, xs, ys):
    return np.interp(np.arange(n) / n, xs, ys)


# ------------------------------------------------------------------ both games
def _water(g, size, lively):
    """Warm water in a small wet space: it gulps and gurgles in lumps, with round bubbles in every lump."""
    L, d = 7.0, 7.65
    n = _n(d)
    env, c = lumps(g, n, lively, 0.05, 0.8, 0.14)
    env = env * wander(g, n, 1.6, 0.6, 1.0)

    def one():
        y = squelch_(g, d, c, 45 + 130 * env, env, size, 0.55, 0, (0.0003, 0.0014), (2200, 7500), bunch=0.9)
        return hp(y + bubbles(g, n, 60 * d, 380 / size, 1700 / size, env ** 1.5, 0.9), 120, 1)
    return _loop(g, L, one)


ear_water = partial(_water, size=1.25, lively=8)
mouth_water = partial(_water, size=1.0, lively=9)


# ------------------------------------------------------------------ ear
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


# ------------------------------------------------------------------ smile
def crunch(g):
    """A piece of tartar breaking off: it pops loose, crumbles in quick little steps, and leaves something wet."""
    m = Mix(0.5)
    f = g.u(620, 1080)
    side = g.u(-0.25, 0.25)
    m.at(burst(g, f, f * g.u(1.5, 2.1), g.u(0.007, 0.013), g.u(85, 140), g.u(0.0006, 0.0011), 1.15, 1.0), 0.0004, 1.0, side)
    m.at(knock(g, g.u(100, 155), g.u(0.012, 0.018)), 0.0004, 0.24, side)
    t = 0.0
    for k in range(g.ui(4, 8)):
        t += g.u(0.006, 0.022) * (1 + 0.15 * k)
        q = np.exp(g.u(np.log(900), np.log(2700)))
        m.at(burst(g, q, q * g.u(1.2, 1.6), 0.005, g.u(150, 280), g.u(0.0004, 0.0008), 0.9, 1.0), t, g.u(0.3, 0.8) * 0.9 ** k, g.u(-0.9, 0.9))
    m.wide(_tail(g, g.u(0.1, 0.2), g.u(0.75, 0.95)), 0.006, g.u(0.35, 0.5))
    return m.done(g, fout=0.04)


def candy(g):
    """Hard sugar: brighter and firmer, a 'tk' that runs apart in a sprinkle of smaller ones."""
    m = Mix(0.4)
    f = g.u(1150, 1750)
    side = g.u(-0.3, 0.3)
    m.at(burst(g, f, f * g.u(1.3, 1.7), 0.006, g.u(130, 200), g.u(0.0005, 0.0008), 1.1, 1.0), 0.0004, 1.0, side)
    _again(g, m, f, side)
    m.at(knock(g, g.u(150, 220), 0.01), 0.0004, 0.16, side)
    t = 0.01
    for k in range(g.ui(5, 10)):
        t += g.u(0.006, 0.026) * (1 + 0.12 * k)
        q = np.exp(g.u(np.log(1500), np.log(3300)))
        m.at(burst(g, q, q * g.u(1.1, 1.4), 0.004, g.u(220, 380), 0.0004, 0.8, 1.0), t, g.u(0.2, 0.6) * 0.92 ** k, g.u(-1, 1))
    m.wide(_tail(g, g.u(0.06, 0.12), 0.65), 0.004, 0.35)
    return m.done(g, fout=0.03)


def big_break(g):
    """The biggest piece comes off: Pore Perfect's giant pop, with rubble running down after it."""
    y = pop_giant(g)
    m = Mix(max(1.6, y.shape[1] / 48000))
    m.x[:, : y.shape[1]] += y / np.abs(y).max()
    for _ in range(g.ui(9, 14)):
        q = np.exp(g.u(np.log(700), np.log(2600)))
        m.at(burst(g, q, q * g.u(1.2, 1.6), 0.006, g.u(140, 280), 0.0007, 1.0, 1.0), 0.012 + abs(g.rng.normal(0, 0.16)), g.u(0.15, 0.42), g.u(-1, 1))
    flick(g, m, 0.05, 0.8, g.ui(4, 8), 0.3)
    return m.done(g, fout=0.15)


def polish(g):
    """A brush turning in thick paste: slow wet squish after squish, with foam in it."""
    L, d = 6.0, 6.65
    n = _n(d)
    env, c = lumps(g, n, 7.5, 0.15, 0.95, 0.2)
    fz = np.clip(env, 0, 1.2)
    return _loop(g, L, lambda: squelch_(g, d, c, 40 + 85 * env, env, 0.95, 0.5, 60, (0.0003, 0.0014), (2500, 8500), bunch=0.9)
                 + mouth(events(g, n, 20 + 130 * fz, fz, (0.0002, 0.0006), (4000, 9000), 0.9, 0.6), 0.75, 0.75, 0.8, raw=0.15) * 0.25)


def suck(g):
    """The little straw drinking the water: air and water taking turns."""
    L, d = 6.0, 6.65
    n = _n(d)
    lv, c = lumps(g, n, 9.5, 0.1, 0.85, 0.2)
    return _loop(g, L, lambda: squelch_(g, d, c, 60 + 90 * lv, lv, 1.05, 0.7, 60, (0.0003, 0.0015), (2200, 8000)) + bp(g.pink(d)[:n], 300, 2200, 1) * lv * 0.1)
