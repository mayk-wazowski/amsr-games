"""Ear Perfect's own sounds: close, warm and different in each ear, as if heard from inside the ear.

Usage (from this folder): python3 generate_ear_sounds.py [sound ids to render, or none for all]

They use the same building blocks as Pore Perfect's pops (generator/recipes_wet.py explains how those work): separate
little bursts of stuff letting go, sounding through a small hollow that keeps changing. No plain tones, no steady hiss.
What the hand does is a quiet loop (…_loop) that follows its speed, with small one-shots (…_bit) on top that come faster
the faster it moves, so nothing ever repeats and nothing sounds while the hand rests.
"""
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "../../audio"))
from render import render  # noqa: E402
from dsp import SR, bp, hp, lp, peaking, place  # noqa: E402
from recipes_wet import (Mix, _again, _fibre, _film, _loop, _n, _peel, _tail, bub, bubbles, burst, events, flick, knock, lumps,  # noqa: E402
                         mouth, squelch_, tvres, wander)


def inside(x):
    """The ear canal's own color: a little warmer below, a soft bump near 2.7 kHz, less air."""
    return np.array([lp(peaking(peaking(c, 240, 2.5, 0.8), 2700, 2.5, 1.0), 9000, 1) for c in x])


def curve(n, xs, ys):
    return np.interp(np.arange(n) / n, xs, ys)


# ------------------------------------------------------------------ the pick
def scrape_loop(g):
    """A small steel loop gliding over waxy skin: soft and dense, a bit sticky, never a squeal."""
    L, d = 5.0, 5.65
    n = _n(d)
    e = wander(g, n, 3.4, 0.35, 1.0)

    def one():
        x = events(g, n, 140 + 380 * e, e, (0.0003, 0.0013), (1800, 6000), 0.75, 0.5)
        y = mouth(x, wander(g, n, 4, 0.2, 0.6), 1.05, 0.6, raw=0.2) + bp(g.pink(d)[:n], 180, 1200, 1) * e * 0.14
        return y + squelch_(g, d, wander(g, n, 5, 0.05, 0.4), 16 + 30 * e, e, 1.35, 0.35, 4) * 0.5
    return inside(_loop(g, L, one))


def scrape_bit(g):
    """The loop catches on a bit of wax and lets go."""
    m = Mix(0.2)
    side = g.u(-0.6, 0.6)
    t = 0.0
    for _ in range(g.ui(1, 3)):
        f = np.exp(g.u(np.log(420), np.log(1500)))
        m.at(burst(g, f, f * g.u(1.1, 1.5), g.u(0.006, 0.012), g.u(170, 300), g.u(0.0006, 0.0013), 0.55, 1.0), t, g.u(0.4, 1), np.clip(side + g.u(-0.4, 0.4), -1, 1))
        t += g.u(0.01, 0.045)
    d = g.u(0.05, 0.11)
    m.wide(lambda: _fibre(g, d, curve(_n(d), [0, 0.2, 1], [0.1, 1, 0]), 0.15, 0.5, 0.5), 0, g.u(0.35, 0.7))
    m.at(knock(g, g.u(150, 230), 0.009), 0, 0.12, side)
    return inside(m.done(g, 0.001, 0.02, room=0.03))


def scrape(g):
    """One short touch of the pick."""
    d = g.u(0.16, 0.28)
    m = Mix(d + 0.05)
    n = _n(d)
    e = curve(n, [0, 0.25, 0.7, 1], [0, 1, 0.6, 0])
    m.wide(lambda: mouth(events(g, n, 150 + 420 * e, e, (0.0003, 0.0012), (1800, 6000), 0.8, 0.5), wander(g, n, 9, 0.2, 0.65), 1.05, 0.6, raw=0.2) + bp(g.pink(d)[:n], 180, 1200, 1) * e * 0.14, 0, 0.9)
    f = g.u(600, 1200)
    m.at(burst(g, f, f * 1.3, 0.008, 230, 0.0008, 0.5, 1.0), g.u(0.01, d * 0.6), 0.55, g.u(-0.5, 0.5))
    return inside(m.done(g, 0.003, 0.03))


def crackle(g):
    """Dry wax cracking away from the wall: one deep crack, then the rest of the edge follows in steps."""
    m = Mix(0.62)
    f = g.u(330, 560)
    m.at(burst(g, f, f * g.u(1.5, 1.9), 0.012, g.u(90, 140), 0.0011, 0.85, 1.1), 0.0004, 1.0, g.u(-0.3, 0.3))
    m.at(knock(g, g.u(85, 125), 0.017), 0.0004, 0.22)
    t = 0.0
    for k in range(g.ui(6, 11)):
        t += g.u(0.008, 0.05) * (1 + k * 0.12)
        q = np.exp(g.u(np.log(480), np.log(2100)))
        m.at(burst(g, q, q * g.u(1.1, 1.5), g.u(0.004, 0.01), g.u(170, 330), g.u(0.0004, 0.001), g.u(0.6, 1), 1.0), t, g.u(0.25, 0.8) * np.exp(-k * 0.12), g.u(-1, 1))
    d = g.u(0.22, 0.34)
    m.wide(lambda: _peel(g, d, curve(_n(d), [0, 0.1, 1], [1, 0.8, 0]), 1.3, 34), 0.004, 0.5)
    flick(g, m, 0.06, 0.4, g.ui(3, 6), 0.22, 900, 2600)
    return inside(m.done(g, 0.0005, 0.06))


def crumb(g):
    """One small crumb coming off: a firm dry 'tk', then it rolls into the loop."""
    m = Mix(0.3)
    f = np.exp(g.u(np.log(620), np.log(1500)))
    side = g.u(-0.4, 0.4)
    m.at(burst(g, f, f * g.u(1.4, 1.9), g.u(0.006, 0.012), g.u(120, 200), g.u(0.0005, 0.001), 0.85, 1.1), 0.0004, 1.0, side)
    _again(g, m, f, side)
    m.at(knock(g, g.u(150, 210), 0.01), 0.0004, 0.1, side)
    m.wide(_tail(g, g.u(0.05, 0.1), 0.85), 0.004, 0.35)
    q = g.u(1500, 2500)
    m.at(burst(g, q, q * 1.1, 0.004, 260, 0.0004, 0.4, 1.0), g.u(0.07, 0.12), g.u(0.15, 0.3), side + g.u(-0.3, 0.3))
    return inside(m.done(g, fout=0.03))


# ------------------------------------------------------------------ drops
def drop(g):
    """A warm drop landing close by. The tunnel gives it a small round echo, a little later in one ear."""
    m = Mix(0.7)
    f = g.u(330, 520)
    side = g.u(-0.35, 0.35)
    y = np.zeros(_n(0.2))
    place(y, _film(g, 0.0009, 3500), 0, 0.25)
    place(y, bub(g, f, g.u(0.009, 0.014), g.u(0.6, 1.0)), _n(0.002), 1.0)
    place(y, bub(g, f * g.u(1.7, 2.3), 0.005, 0.8), _n(g.u(0.03, 0.06)), g.u(0.3, 0.55))
    if g.u(0, 1) < 0.6:
        place(y, bub(g, f * g.u(2.4, 3.2), 0.0035, 0.9), _n(g.u(0.07, 0.12)), g.u(0.15, 0.35))
    m.at(y, 0, 1.0, side)
    for k, at in enumerate((0.017, 0.039, 0.071, 0.11)):
        m.at(lp(y, 1700 - 300 * k, 1), at * g.u(0.9, 1.1), 0.34 * 0.62 ** k, side * (-1) ** (k + 1) * 2)
    m.at(knock(g, g.u(100, 140), 0.014), 0.001, 0.2, side)
    m.wide(_tail(g, g.u(0.06, 0.12), 1.2), 0.012, 0.22)
    return inside(m.done(g, 0.0005, 0.08, room=0.09))


def fizz(g):
    """The drops at work: tiny bubbles going out in the wax, thinning out."""
    d = g.u(1.5, 2.0)
    m = Mix(d + 0.1)
    n = _n(d)
    e = curve(n, [0, 0.06, 0.4, 1], [0.1, 1, 0.45, 0]) ** 1.3
    m.wide(lambda: mouth(events(g, n, 14 + 210 * e, e, (0.0002, 0.0007), (3000, 8000), 0.9, 0.5), wander(g, n, 5, 0.45, 0.85), 0.85, 0.8, raw=0.12) * 0.5 + bubbles(g, n, 70 * d, 700, 2900, e, 0.5) + bubbles(g, n, 7 * d, 260, 600, e, 0.4), 0, 1.0)
    return inside(m.done(g, 0.02, 0.2, room=0.07))


# ------------------------------------------------------------------ pulling the big piece
def peel_loop(g):
    """Dry wax being drawn out of the tunnel: it holds, creaks and slips, low and slow."""
    L, d = 6.0, 6.65
    n = _n(d)
    p = wander(g, n, 2.2, 0.45, 1.0)
    env, c = lumps(g, n, 3.6, 0.02, 0.5, 0.25)
    return inside(_loop(g, L, lambda: _peel(g, d, p, 1.25, 19) + hp(squelch_(g, d, c, 30 + 40 * env, env, 1.35, 0.5, 8, (0.0006, 0.0022), (1600, 5500), bunch=0.9), 170, 1) * 0.8))


def peel_bit(g):
    """One stick and slip: a low creak that climbs, then it lets go of the wall."""
    d = g.u(0.045, 0.13)
    m = Mix(d + 0.09)
    n = _n(d)
    k = np.arange(n) / n
    e = curve(n, [0, 0.7, 1], [0.2, 1, 0.4])
    m.wide(lambda: mouth(events(g, n, 60 + 260 * k ** 1.4, e, (0.0004, 0.0016), (2000, 7000), 0.6, 0.3) + g.pink(d)[:n] * e * 0.12, g.u(0.1, 0.35) + 0.3 * k, g.u(1.15, 1.5), 0.9, raw=0.14), 0, 0.85)
    f = np.exp(g.u(np.log(380), np.log(1150)))
    m.at(burst(g, f, f * g.u(1.3, 1.8), 0.008, g.u(120, 220), 0.0008, 0.75, 1.0), d, g.u(0.45, 0.9), g.u(-0.7, 0.7))
    return inside(m.done(g, 0.002, 0.03, room=0.03))


def snap(g):
    """A sticky string stretched thin, then it snaps back: a tiny climbing 'eeuh', 'tp'."""
    d = g.u(0.04, 0.09)
    m = Mix(d + 0.14)
    n = _n(d)
    k = np.arange(n) / n
    m.wide(lambda: squelch_(g, d, 0.3 + 0.6 * k ** 1.5, 120 + 170 * k, curve(n, [0, 0.8, 1], [0.1, 1, 0.5]), g.u(0.8, 1.0), 0.35, 1), 0, 0.45)
    f = g.u(720, 1350)
    m.at(burst(g, f, f * g.u(1.8, 2.5), 0.008, g.u(90, 160), 0.0006, 0.85, 1.05), d, 1.0, g.u(-0.9, 0.9))
    m.at(knock(g, g.u(140, 200), 0.01), d, 0.14)
    m.wide(_tail(g, g.u(0.04, 0.09), 0.75), d + 0.003, 0.4)
    return inside(m.done(g, 0.002, 0.03))


def plug_pop(g):
    """The plug comes free: suction builds up, a deep hollow pop as air rushes in, then the sticky rest follows."""
    m = Mix(2.0)
    a = g.u(0.3, 0.42)
    n = _n(a)
    k = np.arange(n) / n
    m.wide(lambda: squelch_(g, a, 0.08 + 0.6 * k ** 1.6, 35 + 190 * k ** 2, 0.15 + 0.85 * k ** 1.7, 1.45, 0.6, 7, (0.0005, 0.002), (1800, 7000)), 0, 0.5)
    f = g.u(165, 230)
    m.at(burst(g, f, f * g.u(2.0, 2.5), 0.034, g.u(26, 36), 0.0022, 0.9, 1.4), a, 1.25)
    m.at(burst(g, f * 2.7, f * 4.6, 0.016, 75, 0.0013, 1.0, 1.0), a + 0.0015, 0.6, g.u(-0.3, 0.3))
    m.at(knock(g, g.u(46, 58), 0.06), a, 0.42)
    r = 0.5  # the ear breathing in
    e = curve(_n(r), [0, 0.04, 1], [0, 1, 0]) ** 2
    m.wide(lambda: bp(g.pink(r)[: _n(r)], 160, 1500, 1) * e, a, 0.22)
    d = g.u(0.75, 1.05)
    nd = _n(d)
    lv, c = lumps(g, nd, g.u(5, 7.5), 0.03, 0.75)
    env = curve(nd, [0, 0.04, 0.4, 1], [0.4, 1, 0.55, 0]) * lv
    m.wide(lambda: squelch_(g, d, c, 45 + 120 * env, env, g.u(1.3, 1.55), 0.5, 26, (0.0005, 0.002), (2000, 7000)), a + 0.012, 0.75)
    for j in range(g.ui(2, 4)):
        q = f * g.u(2.2, 4.5)
        m.at(burst(g, q, q * 1.8, 0.012, 110, 0.0009, 0.8, 1.0), a + 0.07 + j * g.u(0.06, 0.16), g.u(0.25, 0.5), g.u(-0.9, 0.9))
    flick(g, m, a + 0.03, a + 0.7, g.ui(5, 9), 0.32, 700, 2800)
    return inside(m.done(g, 0.006, 0.15, room=0.08, drive=1.2))


# ------------------------------------------------------------------ water, cotton, brush
def rinse_loop(g):
    """Warm water running into a small round space: a soft stream full of round bubbles, with deep ones under it."""
    L, d = 7.0, 7.65
    n = _n(d)
    e = wander(g, n, 1.8, 0.55, 1.0)

    def one():
        # the stream itself is thousands of small splashes; the round bubbles sit in it
        x = events(g, n, 700 + 900 * e, e, (0.0003, 0.0011), (1500, 5000), 0.6, 0.3)
        y = mouth(x, wander(g, n, 6, 0.15, 0.6), 1.25, 0.4, raw=0.35) * 0.16 + bp(g.pink(d)[:n], 350, 3000, 1) * e * 0.09
        y = y + bubbles(g, n, 150 * d, 480, 2300, e, 0.4) + bubbles(g, n, 9 * d, 210, 480, e, 0.3)
        return hp(lp(y, 6500, 1), 150, 1)
    return inside(_loop(g, L, one))


def rinse_bit(g):
    """A gulp in the stream: a few round bubbles one after another, climbing."""
    m = Mix(0.5)
    t = 0.0
    f = g.u(210, 420)
    for _ in range(g.ui(3, 7)):
        m.at(bub(g, f, g.u(2.4, 4.5) / f, g.u(0.5, 1.0)), t, g.u(0.4, 1), g.u(-0.8, 0.8))
        t += g.u(0.018, 0.06)
        f *= g.u(0.95, 1.35)
    m.wide(_tail(g, 0.12, 1.2), 0.01, 0.2)
    return inside(m.done(g, 0.002, 0.06, room=0.07))


def drain(g):
    """The last of the water runs out: a slow gurgle that ends in a small 'glup'."""
    d = g.u(1.1, 1.4)
    m = Mix(d + 0.4)
    n = _n(d)
    lv, c = lumps(g, n, 7.5, 0.05, 0.7, 0.1)
    e = curve(n, [0, 0.1, 0.7, 1], [0.3, 1, 0.7, 0.2]) * lv
    m.wide(lambda: squelch_(g, d, c, 26 + 50 * e, e, 1.5, 0.45, 6, (0.0006, 0.002), (1500, 5000)) * 0.6 + bubbles(g, n, 55 * d, 260, 1100, e, 0.8), 0, 0.9)
    f = g.u(250, 340)
    for j in range(3):
        m.at(bub(g, f * (1 + 0.35 * j), 0.02, 1.0), d + j * 0.075, 0.9 - 0.2 * j, g.u(-0.4, 0.4))
    return inside(m.done(g, 0.03, 0.12, room=0.08))


def swab_loop(g):
    """Cotton turning against damp skin: thick, soft and dull."""
    L, d = 5.0, 5.65
    n = _n(d)
    e = wander(g, n, 4.5, 0.4, 1.0)
    return inside(_loop(g, L, lambda: lp(_fibre(g, d, e, 0.05, 0.45, 0.4), 5200, 1)))


def swab_bit(g):
    """The cotton rolls over: a small squish with fibres round it."""
    d = g.u(0.1, 0.2)
    m = Mix(d + 0.06)
    n = _n(d)
    e = curve(n, [0, 0.4, 1], [0, 1, 0])
    a = g.u(0.08, 0.3)
    m.wide(lambda: _fibre(g, d, e, 0.1, 0.4) * 0.6 + squelch_(g, d, a + 0.3 * e, 40 + 80 * e, e, g.u(1.2, 1.5), 0.4, 2) * 0.8, 0, 1.0)
    m.at(knock(g, g.u(100, 150), 0.012), 0.002, 0.1)
    return inside(m.done(g, 0.006, 0.04, room=0.04))


def _hair(g, d, e, c):
    """Thousands of soft hairs sweeping past, close to the ear."""
    n = _n(d)
    x = events(g, n, 500 + 1500 * e, e, (0.00025, 0.0008), (1500, 5000), 0.45, 0.2)
    y = mouth(x, c, 1.1, 0.35, raw=0.4) * 0.35
    for lo, hi, a in ((180, 700, 0.5), (700, 2400, 0.42), (2400, 5200, 0.12)):
        y = y + bp(g.pink(d)[:n], lo, hi, 1) * e * a * wander(g, n, 9, 0.55, 1.0)
    return lp(y, 6500, 1)


def brush_loop(g):
    """A big fluffy brush going round and round."""
    L, d = 7.0, 7.65
    n = _n(d)
    e = wander(g, n, 1.6, 0.45, 1.0)
    return inside(_loop(g, L, lambda: _hair(g, d, e * wander(g, n, 1.2, 0.6, 1.0), wander(g, n, 1.5, 0.2, 0.6))))


def brush_bit(g):
    """The brush changes direction: one soft swish that passes from ear to ear."""
    d = g.u(0.32, 0.6)
    m = Mix(d + 0.05)
    n = _n(d)
    e = np.sin(np.pi * np.arange(n) / n) ** 1.6
    y = _hair(g, d, e, 0.2 + 0.4 * np.arange(n) / n)
    way = curve(n, [0, 1], [0, 1] if g.u(0, 1) < 0.5 else [1, 0]) * 0.7 + 0.15
    for c, w in enumerate((np.cos(way * np.pi / 2), np.sin(way * np.pi / 2))):
        place(m.x[c], y / (np.abs(y).max() + 1e-9) * w, 0)
    return inside(m.done(g, 0.02, 0.05, room=0.04))


def hum(g):
    """A tuning fork held near the ear when it is clean: one warm tone that slowly breathes, a little different in each ear."""
    d = 4.4
    t = np.arange(_n(d)) / SR
    f = g.u(210, 222)
    out = []
    for det in (0.0, 0.55):
        x = np.sin(2 * np.pi * (f + det) * t) + 0.55 * np.sin(2 * np.pi * (f + 0.8 - det) * t)
        x += 0.14 * np.sin(2 * np.pi * f * 2 * t) * np.exp(-t / 0.9) + 0.035 * np.sin(2 * np.pi * f * 6.27 * t) * np.exp(-t / 0.15)
        x *= np.clip(t / 0.05, 0, 1) ** 2 * np.exp(-t / 1.35) * np.clip((d - t) / 0.9, 0, 1) ** 1.5
        x[: _n(0.1)] += lp(g.rng.standard_normal(_n(0.1)), 700, 2) * np.exp(-t[: _n(0.1)] / 0.008) * 0.12
        out.append(x)
    return np.array(out)


SOUNDS = [
    # id, recipe, takes, LUFS, loop, hints, what it is
    ("ear_scrape_loop", scrape_loop, 1, -26, True, dict(bits=dict(id="ear_scrape_bit", rate=[3, 17], volume=[0.35, 1.0])), "The pick gliding over wax and skin. Volume and rate follow the hand."),
    ("ear_scrape_bit", scrape_bit, 16, -25, False, dict(maxVoices=5, rateJitter=0.12), "The pick catches on a bit of wax, played over ear_scrape_loop."),
    ("ear_scrape", scrape, 8, -25, False, dict(maxVoices=2, rateJitter=0.09, minInterval=130), "One short touch of the pick."),
    ("ear_crackle", crackle, 10, -20, False, dict(maxVoices=3, rateJitter=0.08, minInterval=90), "Dry wax cracking away from the wall."),
    ("ear_crumb", crumb, 12, -20, False, dict(maxVoices=4, rateJitter=0.1, minInterval=40), "One small crumb coming off."),
    ("ear_drop", drop, 8, -22, False, dict(maxVoices=3, rateJitter=0.08, minInterval=40), "A softening drop landing deep in the ear."),
    ("ear_fizz", fizz, 5, -29, False, dict(maxVoices=2, rateJitter=0.06, minInterval=200), "Drops fizzing in the wax."),
    ("ear_peel_loop", peel_loop, 1, -25, True, dict(bits=dict(id="ear_peel_bit", rate=[3, 15], volume=[0.4, 1.0])), "Dry wax drawn out of the tunnel. Volume and rate follow the pull."),
    ("ear_peel_bit", peel_bit, 18, -23, False, dict(maxVoices=6, rateJitter=0.12), "One stick and slip, played over ear_peel_loop."),
    ("ear_snap", snap, 12, -21, False, dict(maxVoices=5, rateJitter=0.1, minInterval=30), "A sticky string snapping."),
    ("ear_plug_pop", plug_pop, 7, -14, False, dict(maxVoices=1, rateJitter=0.04), "The plug coming free."),
    ("ear_rinse_loop", rinse_loop, 1, -26, True, dict(bits=dict(id="ear_rinse_bit", rate=[0.5, 3.5], volume=[0.3, 0.8])), "Warm water running into the ear."),
    ("ear_rinse_bit", rinse_bit, 10, -26, False, dict(maxVoices=3, rateJitter=0.12), "A gulp in the stream, played over ear_rinse_loop."),
    ("ear_drain", drain, 4, -22, False, dict(maxVoices=1, rateJitter=0.05), "The last of the water running out."),
    ("ear_swab_loop", swab_loop, 1, -26, True, dict(bits=dict(id="ear_swab_bit", rate=[1.5, 8], volume=[0.35, 0.9])), "Cotton turning against damp skin. Volume and rate follow the hand."),
    ("ear_swab_bit", swab_bit, 12, -25, False, dict(maxVoices=3, rateJitter=0.1), "The cotton rolls over, played over ear_swab_loop."),
    ("ear_brush_loop", brush_loop, 1, -25, True, dict(bits=dict(id="ear_brush_bit", rate=[0.6, 3.2], volume=[0.4, 1.0])), "A big soft brush going round. Volume and rate follow the hand."),
    ("ear_brush_bit", brush_bit, 12, -25, False, dict(maxVoices=3, rateJitter=0.08), "One soft swish from ear to ear, played over ear_brush_loop."),
    ("ear_hum", hum, 2, -25, False, dict(maxVoices=1, rateJitter=0.01), "A tuning fork humming when the ear is clean."),
]

if __name__ == "__main__":
    render("ear", SOUNDS, 41000, os.path.join(HERE, "../sounds.js"))
