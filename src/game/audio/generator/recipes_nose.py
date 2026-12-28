"""Sounds for the nose cases: hard and soft plugs. Built from the same wet building blocks as recipes_wet.py."""
import numpy as np
from dsp import lp, hp, place
from recipes_wet import Mix, _again, _film, _n, _tail, burst, events, knock, mouth, squelch_, tvres, wander


# ------------------------------------------------------------------ plugs of different hardness (the Freeplay sliders)
def plug_tug(g):
    """A stuck plug under the loop: the skin creaks and gives a little, but nothing comes out yet."""
    d = g.u(0.09, 0.17)
    m = Mix(d + 0.06)
    n = _n(d)
    k = np.arange(n) / n
    # slow, separate slips with a low, tight hollow: dry leather, not wet
    x = events(g, n, 70 + 90 * k, np.interp(k, [0, 0.3, 0.8, 1], [0.1, 0.6, 1, 0]), (0.0004, 0.0012), (1600, 5200), 0.7, 0.4)
    c = 0.08 + g.u(0.1, 0.25) * k + wander(g, n, 12, -0.05, 0.08)
    m.wide(lambda: mouth(x, c, g.u(0.9, 1.15), 1.2, raw=0.12, g=g), 0, 0.9)
    m.at(knock(g, g.u(110, 160), 0.012), g.u(0.0, 0.02), 0.22, g.u(-0.3, 0.3))
    return m.done(g, 0.004, 0.03, room=0.03)


def plug_snap(g):
    """A hard plug gives way: it holds for an instant, snaps out with a dry crack, and the empty pore pocks."""
    m = Mix(0.24)
    side = g.u(-0.5, 0.5)
    t = g.u(0.012, 0.028)
    n = _n(t)
    k = np.arange(n) / n
    m.at(mouth(events(g, n, 300 + 500 * k, k ** 2, (0.0002, 0.0006), (3000, 8000), 0.5, 0.2), 0.3 + 0.5 * k, 0.8, raw=0.25), 0, 0.3, side)
    # the crack: a few hard grains that part one after the other within 6 ms
    crack = np.zeros(_n(0.03))
    for _ in range(g.ui(3, 5)):
        place(crack, _film(g, g.u(0.00025, 0.0006), 9500), _n(g.u(0, 0.006)), g.u(0.4, 1))
    m.at(hp(crack, 900, 1), t, 0.55, side)
    f = np.exp(g.u(np.log(620), np.log(1500)))
    m.at(burst(g, f, f * g.u(1.5, 2.1), g.u(0.005, 0.009), g.u(110, 180), 0.0006, 0.8, 1.15), t + 0.002, 1.0, side)
    _again(g, m, f, side)
    m.at(knock(g, g.u(150, 220), 0.011), t + 0.002, 0.24, side)
    m.wide(_tail(g, g.u(0.03, 0.06), 0.7), t + 0.008, 0.16)
    return m.done(g, fout=0.02, room=0.04)


def plug_soft(g):
    """A runny plug slithers out: hardly any pop, a small creamy 'slup'."""
    d = g.u(0.09, 0.17)
    m = Mix(d + 0.1)
    n = _n(d)
    k = np.arange(n) / n
    env = np.interp(k, [0, 0.18, 0.7, 1], [0.05, 0.8, 1, 0.05])
    c = np.interp(k, [0, 0.5, 1], [0.08, g.u(0.35, 0.6), g.u(0.6, 0.9)])
    m.wide(lambda: squelch_(g, d, c, 90 + 80 * k, env, g.u(1.0, 1.25), 0.6, 7, (0.0005, 0.002), (1800, 6500)), 0, 0.95)
    f = g.u(480, 900)
    m.at(burst(g, f, f * g.u(1.4, 1.9), 0.011, g.u(130, 190), 0.0008, 0.3, 1.0), d * 0.9, 0.45, g.u(-0.4, 0.4))
    return m.done(g, 0.003, 0.03, room=0.03)


# ------------------------------------------------------------------ one hair at a time
def hair_tug(g):
    """The hair goes tight and the skin comes up with it: a tiny dry creak that climbs."""
    d = g.u(0.05, 0.1)
    m = Mix(d + 0.05)
    n = _n(d)
    k = np.arange(n) / n
    x = events(g, n, 160 + 260 * k, np.interp(k, [0, 0.4, 1], [0.15, 0.7, 1]) * np.interp(k, [0.92, 1], [1, 0]), (0.0002, 0.0006), (2800, 8000), 0.5, 0.35)
    m.wide(lambda: mouth(x, 0.28 + 0.4 * k + wander(g, n, 14, -0.06, 0.06), g.u(0.7, 0.9), 1.1, raw=0.18, g=g), 0, 0.9)
    return m.done(g, 0.002, 0.015, room=0.02)


def hair_pluck(g):
    """One hair, root and all: a quick zip up the hair, a crisp 'tk' as the root lets go, and the skin falls back."""
    m = Mix(0.26)
    side = g.u(-0.45, 0.45)
    d = g.u(0.022, 0.042)
    n = _n(d)
    k = np.arange(n) / n
    zip_ = mouth(events(g, n, 700 + 1500 * k, 0.15 + 0.85 * k ** 1.6, (0.00012, 0.0004), (5000, 11000), 0.4, 0.2), 0.45 + 0.5 * k, 0.7, 0.8, raw=0.25)
    m.at(zip_, 0, 0.34, side)
    f = np.exp(g.u(np.log(1150), np.log(2300)))
    m.at(burst(g, f, f * g.u(1.4, 1.9), g.u(0.0035, 0.006), g.u(150, 240), 0.0004, 1.1, 1.0), d, 1.0, side)
    # the root: small, round and a bit wet
    r = g.u(420, 700)
    m.at(burst(g, r, r * g.u(1.5, 2.0), 0.008, g.u(120, 170), 0.0006, 0.2, 1.1), d + 0.004, 0.5, side)
    m.at(knock(g, g.u(140, 200), 0.013), d + 0.003, 0.26, side)
    m.wide(_tail(g, g.u(0.03, 0.05), 0.6), d + 0.01, 0.13)
    return m.done(g, fout=0.02, room=0.04)
