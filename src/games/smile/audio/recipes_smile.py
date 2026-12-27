"""Smile Perfect's own sounds. The rules are in src/games/audio/recipes_games.py."""
from functools import partial

import numpy as np
from dsp import bp
from recipes_games import water
from recipes_wet import Mix, _again, _loop, _n, _tail, burst, events, flick, knock, lumps, mouth, pop_giant, squelch_

mouth_water = partial(water, size=1.0, lively=9)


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
