"""Smile Perfect's own sounds: close, crisp and dry, as if the microphone lay on the tooth.

Usage (from this folder): python3 generate_smile_sounds.py [sound ids to render, or none for all]

Made the same way as Ear Perfect's (see generate_ear_sounds.py): quiet loops that follow the hand, with small one-shots
on top, and cracks built from separate little breaks instead of tones.
"""
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "../../audio"))
from render import render  # noqa: E402
from dsp import SR, bp, hp, lp, place  # noqa: E402
from recipes_wet import (Mix, _again, _fibre, _film, _loop, _n, _tail, bubbles, burst, events, flick, knock, lumps, mouth,  # noqa: E402
                         squelch_, tvres, wander)


def curve(n, xs, ys):
    return np.interp(np.arange(n) / n, xs, ys)


def enamel(x, hard=1.0, size=1.0):
    """What a tooth adds to whatever touches it: short, dull rings, far too short to be a note."""
    y = np.zeros(len(x))
    for f, bw, a in ((980, 260, 0.8), (1750, 330, 1.0), (2900, 480, 0.75), (4300, 800, 0.35)):
        y = y + tvres(x, f / size, bw / size) * a * 5
    return y * hard


# ------------------------------------------------------------------ the scraper
def scrape_loop(g):
    """A steel hook over rough tartar: a dry crunchy scratch that skips from grain to grain."""
    L, d = 5.0, 5.65
    n = _n(d)
    e = wander(g, n, 4.2, 0.3, 1.0)

    def one():
        x = events(g, n, 80 + 260 * e, e, (0.0003, 0.0011), (2200, 7000), 0.95, 0.7)
        return enamel(x, 0.5) + mouth(x, wander(g, n, 5, 0.25, 0.65), 0.95, 0.6, raw=0.2) * 0.7 + bp(g.pink(d)[:n], 250, 1600, 1) * e * 0.1
    return _loop(g, L, one)


def scrape_bit(g):
    """The hook jumps over an edge: 'krk'."""
    m = Mix(0.16)
    side = g.u(-0.5, 0.5)
    t = 0.0
    for k in range(g.ui(2, 5)):
        f = np.exp(g.u(np.log(750), np.log(2300)))
        y = burst(g, f, f * g.u(1.05, 1.35), g.u(0.004, 0.008), g.u(200, 380), g.u(0.0004, 0.0009), 0.75, 1.0)
        m.at(y + enamel(y, 0.12), t, g.u(0.4, 1) * 0.88 ** k, np.clip(side + g.u(-0.3, 0.3), -1, 1))
        t += g.u(0.006, 0.026)
    m.at(knock(g, g.u(170, 260), 0.007), 0, 0.1, side)
    return m.done(g, 0.0005, 0.015, room=0.03)


def clean_loop(g):
    """The hook on a tooth's smooth face, shaving off a thin film: light, even and silky."""
    L, d = 5.0, 5.65
    n = _n(d)
    e = wander(g, n, 3.0, 0.5, 1.0)
    return _loop(g, L, lambda: lp(enamel(events(g, n, 420 + 700 * e, e, (0.0002, 0.0007), (2000, 6000), 0.5, 0.2), 0.45, 0.92) + bp(g.pink(d)[:n], 500, 3000, 1) * e * 0.12, 7000, 1))


# ------------------------------------------------------------------ breaking
def crack(g):
    """A piece snaps off: like biting something crisp. A first break, then the rest gives way in quick little steps."""
    m = Mix(0.4)
    f = g.u(560, 1050)
    side = g.u(-0.25, 0.25)
    y = burst(g, f, f * g.u(1.4, 1.9), 0.008, g.u(130, 210), 0.0009, 1.0, 1.0)
    m.at(y + enamel(y, 0.1), 0.0004, 1.0, side)
    m.at(knock(g, g.u(110, 160), 0.012), 0.0004, 0.2, side)
    t = 0.0
    for k in range(g.ui(5, 10)):
        t += g.u(0.003, 0.02) * (1 + 0.2 * k)
        q = np.exp(g.u(np.log(800), np.log(2700)))
        m.at(burst(g, q, q * g.u(1.05, 1.4), 0.005, g.u(210, 420), g.u(0.0004, 0.0009), 0.9, 1.0), t, g.u(0.3, 0.9) * 0.88 ** k, g.u(-0.9, 0.9))
    d = g.u(0.1, 0.2)
    e = curve(_n(d), [0, 0.05, 1], [0.3, 1, 0]) ** 1.5
    m.wide(lambda: mouth(events(g, _n(d), 60 + 420 * e, e, (0.0003, 0.001), (2500, 8000), 0.9, 0.5), 0.55, 0.9, 0.6, raw=0.25), 0.006, 0.45)
    return m.done(g, 0.0003, 0.04, room=0.04)


def _glass(g, f):
    """A hard clear splinter: rings for a few milliseconds only."""
    n = _n(0.06)
    x = np.concatenate([_film(g, 0.0005, 8000), np.zeros(n)])[:n]
    return sum(tvres(x, f * r, bw) * a for r, bw, a in ((1, 55, 7), (1.71, 90, 5), (2.63, 160, 3)))


def glass(g):
    """Hard sugar or honey crystal breaking: a clear snap and a sprinkle of splinters."""
    m = Mix(0.42)
    f = g.u(900, 1400)
    m.at(burst(g, f, f * 1.5, 0.006, 190, 0.0007, 1.0, 1.0), 0.0004, 1.0, g.u(-0.2, 0.2))
    m.at(knock(g, g.u(140, 190), 0.009), 0.0004, 0.13)
    t = 0.0
    for k in range(g.ui(6, 12)):
        m.at(_glass(g, np.exp(g.u(np.log(1200), np.log(2400)))), t, g.u(0.2, 0.62) * 0.87 ** k, g.u(-1, 1))
        t += g.u(0.004, 0.03) * (1 + 0.15 * k)
    return m.done(g, 0.0003, 0.05, room=0.06)


def chip(g):
    """The loose bit tumbles over the teeth: two to five light ticks, closer and softer."""
    m = Mix(0.5)
    t, gain, f, side = 0.0, 1.0, g.u(1100, 2000), g.u(-0.6, 0.6)
    gap = g.u(0.05, 0.085)
    for _ in range(g.ui(2, 5)):
        q = f * g.u(0.88, 1.15)
        y = burst(g, q, q * 1.12, 0.004, g.u(110, 180), 0.0004, 0.5, 1.0)
        m.at(y + enamel(y, 0.12), t, gain, side)
        t += gap
        gap *= g.u(0.6, 0.85)
        gain *= g.u(0.5, 0.75)
        side = np.clip(side + g.u(-0.35, 0.35), -1, 1)
    return m.done(g, 0.0004, 0.03, room=0.05)


def big_crack(g):
    """The big one: creaks that come faster and faster, a deep break, then rubble trickling down."""
    m = Mix(2.2)
    t, gap = 0.0, g.u(0.075, 0.1)
    while gap > 0.012:
        f = g.u(260, 620)
        y = burst(g, f, f * g.u(1.1, 1.4), 0.01, g.u(100, 180), 0.001, 0.6, 1.0)
        m.at(y + enamel(y, 0.06), t, 0.22 + 0.4 * (1 - gap / 0.1), g.u(-0.6, 0.6))
        t += gap
        gap *= g.u(0.8, 0.92)
    f = g.u(190, 260)
    m.at(burst(g, f, f * 2.1, 0.026, 36, 0.002, 1.1, 1.3), t, 1.25)
    m.at(knock(g, g.u(50, 64), 0.05), t, 0.4)
    for k in range(g.ui(10, 16)):
        q = np.exp(g.u(np.log(480), np.log(2600)))
        y = burst(g, q, q * g.u(1.1, 1.5), 0.007, g.u(150, 330), g.u(0.0005, 0.0012), 1.0, 1.0)
        m.at(y + enamel(y, 0.08), t + abs(g.rng.normal(0, 0.05)), g.u(0.3, 0.85), g.u(-1, 1))
    d = 1.0
    n = _n(d)
    e = curve(n, [0, 0.03, 0.3, 1], [0.3, 1, 0.35, 0]) ** 1.2
    m.wide(lambda: enamel(events(g, n, 10 + 260 * e, e, (0.0003, 0.0012), (2200, 7000), 1.0, 0.9), 0.4, 1.1) + mouth(events(g, n, 10 + 160 * e, e, (0.0004, 0.0014), (2000, 7000), 1.0, 0.9), 0.45, 1.2, 0.6), t + 0.01, 0.6)
    for k in range(g.ui(4, 7)):
        q = g.u(1100, 2200)
        m.at(burst(g, q, q * 1.1, 0.004, 150, 0.0004, 0.5, 1.0), t + g.u(0.25, 0.95), g.u(0.1, 0.3), g.u(-1, 1))
    return m.done(g, 0.002, 0.15, room=0.07, drive=1.2)


# ------------------------------------------------------------------ food
def pluck(g):
    """Something slips out from between two teeth: a tight wet squeeze, then a round 'tup'."""
    a = g.u(0.13, 0.22)
    m = Mix(a + 0.3)
    n = _n(a)
    k = np.arange(n) / n
    m.wide(lambda: squelch_(g, a, 0.1 + 0.55 * k ** 1.5, 50 + 170 * k, 0.15 + 0.85 * k ** 1.5, 1.05, 0.4, 3), 0, 0.55)
    f = g.u(480, 760)
    m.at(burst(g, f, f * g.u(1.8, 2.4), 0.012, g.u(80, 120), 0.0008, 0.9, 1.1), a, 1.0, g.u(-0.2, 0.2))
    m.at(knock(g, g.u(120, 160), 0.013), a, 0.2)
    m.wide(_tail(g, g.u(0.09, 0.16), 0.9), a + 0.004, 0.5)
    return m.done(g, 0.003, 0.05)


# ------------------------------------------------------------------ polish, water, suction
def polish_loop(g):
    """Soft bristles turning in thick paste: a purr with foam in it."""
    L, d = 5.0, 5.65
    n = _n(d)
    t = np.arange(n) / SR
    turn = 0.62 + 0.38 * np.sin(2 * np.pi * np.cumsum(10.5 + wander(g, n, 1.5, -0.8, 0.8)) / SR)
    e = wander(g, n, 2.0, 0.6, 1.0)

    def one():
        x = events(g, n, 260 + 900 * turn, turn * e, (0.0003, 0.0009), (1800, 5500), 0.5, 0.2)
        y = mouth(x, 0.15 + 0.3 * turn, 1.05, 0.5, raw=0.25) * 0.45 + bp(g.pink(d)[:n], 220, 1800, 1) * turn * e * 0.12
        y = y + squelch_(g, d, 0.1 + 0.45 * turn * e, 26 + 50 * turn, turn * e, 1.2, 0.35, 26) * 0.55
        return y + tvres(g.rng.standard_normal(n), 112, 5) * 0.35
    return _loop(g, L, one)


def polish_bit(g):
    """Foam squeezing out from under the brush."""
    d = g.u(0.07, 0.16)
    m = Mix(d + 0.05)
    n = _n(d)
    k = np.arange(n) / n
    a = g.u(0.15, 0.5)
    e = curve(n, [0, 0.25, 1], [0, 1, 0])
    m.wide(lambda: squelch_(g, d, a + g.u(-0.15, 0.35) * k, 60 + 110 * e, e, g.u(0.95, 1.25), 0.4, 4), 0, 1.0)
    return m.done(g, 0.003, 0.03, room=0.03)


def squeak(g):
    """A clean tooth: one small rubbery squeak, soft and low enough not to hurt."""
    d = g.u(0.09, 0.17)
    n = _n(d + 0.04)
    k = np.arange(n) / n
    f = g.u(620, 880) * np.interp(k, [0, 0.3, 1], [0.8, 1.0, g.u(1.25, 1.6)]) * (1 + 0.012 * wander(g, n, 60, -1, 1))
    ph = np.cumsum(f) / SR
    # stick and slip: each turn is a small jerk, never a clean wave
    saw = ((ph % 1) ** 3 - 0.25) * wander(g, n, 90, 0.6, 1.0) + g.rng.standard_normal(n) * 0.05
    y = lp(enamel(saw, 0.25) + saw * 0.25, 3400, 2) * curve(n, [0, 0.2, 0.7, 1], [0, 1, 0.7, 0])
    m = Mix(d + 0.1)
    m.at(y, 0, 0.8, g.u(-0.3, 0.3))
    e = curve(n, [0, 0.3, 1], [0, 1, 0])
    m.wide(lambda: _fibre(g, n / SR, e, 0.2, 0.6, 0.4), 0, 0.5)
    return m.done(g, 0.006, 0.04, room=0.06)


def rinse_loop(g):
    """Water running over the teeth and into the mouth."""
    L, d = 7.0, 7.65
    n = _n(d)
    e = wander(g, n, 2.2, 0.55, 1.0)

    def one():
        x = events(g, n, 900 + 1300 * e, e, (0.0002, 0.0009), (2000, 6500), 0.6, 0.3)
        y = mouth(x, wander(g, n, 6, 0.25, 0.75), 1.1, 0.4, raw=0.35) * 0.17 + bp(g.pink(d)[:n], 450, 3800, 1) * e * 0.09
        y = y + bubbles(g, n, 170 * d, 600, 2900, e, 0.36) + bubbles(g, n, 10 * d, 260, 600, e, 0.35)
        return hp(lp(y, 7500, 1), 160, 1)
    return _loop(g, L, one)


def suck_loop(g):
    """The little straw that drinks the water: air and water taking turns, a steady soft gurgle."""
    L, d = 6.0, 6.65
    n = _n(d)
    lv, c = lumps(g, n, 9.5, 0.1, 0.75, 0.25)
    return _loop(g, L, lambda: squelch_(g, d, c, 60 + 90 * lv, lv, 1.15, 0.6, 34, (0.0004, 0.0016), (1800, 6000)) + bubbles(g, n, 26 * d, 320, 1300, lv, 0.7) + bp(g.pink(d)[:n], 300, 2200, 1) * (0.5 + 0.5 * lv) * 0.12)


def slurp(g):
    """The last drops up the straw: 'shlrrp'."""
    d = g.u(0.3, 0.55)
    m = Mix(d + 0.15)
    n = _n(d)
    k = np.arange(n) / n
    lv, _ = lumps(g, n, g.u(16, 24), 0.1, 0.9, 0.15)
    e = curve(n, [0, 0.15, 0.8, 1], [0.1, 1, 0.8, 0]) * lv
    m.wide(lambda: squelch_(g, d, np.clip(0.15 + 0.6 * k + wander(g, n, 12, -0.15, 0.15), 0, 1), 80 + 130 * e, e, 1.05, 0.7, 14), 0, 1.0)
    f = g.u(460, 680)
    m.at(burst(g, f, f * 2.0, 0.012, 90, 0.0007, 0.6, 1.1), d * 0.97, 0.6, g.u(-0.3, 0.3))
    return m.done(g, 0.005, 0.05)


SOUNDS = [
    # id, recipe, takes, LUFS, loop, hints, what it is
    ("smile_scrape_loop", scrape_loop, 1, -26, True, dict(bits=dict(id="smile_scrape_bit", rate=[4, 20], volume=[0.35, 1.0])), "Steel hook over rough tartar. Volume and rate follow the hand."),
    ("smile_scrape_bit", scrape_bit, 18, -24, False, dict(maxVoices=6, rateJitter=0.12), "The hook jumps over an edge, played over smile_scrape_loop."),
    ("smile_clean_loop", clean_loop, 1, -28, True, dict(), "The hook on a smooth tooth, shaving off a thin film."),
    ("smile_crack", crack, 14, -19, False, dict(maxVoices=4, rateJitter=0.09, minInterval=60), "A piece of tartar snapping off."),
    ("smile_glass", glass, 10, -20, False, dict(maxVoices=4, rateJitter=0.09, minInterval=60), "Hard sugar or honey crystal snapping off."),
    ("smile_chip", chip, 10, -26, False, dict(maxVoices=3, rateJitter=0.1, minInterval=40), "The loose bit tumbling over the teeth."),
    ("smile_big_crack", big_crack, 6, -14, False, dict(maxVoices=1, rateJitter=0.04), "The biggest piece breaking free."),
    ("smile_pluck", pluck, 8, -19, False, dict(maxVoices=2, rateJitter=0.08), "Food slipping out from between two teeth."),
    ("smile_polish", polish_loop, 1, -26, True, dict(bits=dict(id="smile_polish_bit", rate=[1.5, 7], volume=[0.35, 0.9])), "Soft bristles turning in thick paste."),
    ("smile_polish_bit", polish_bit, 14, -26, False, dict(maxVoices=4, rateJitter=0.12), "Foam squeezing out from under the brush, played over smile_polish."),
    ("smile_squeak", squeak, 8, -27, False, dict(maxVoices=2, rateJitter=0.07, minInterval=120), "A clean tooth: one small rubbery squeak."),
    ("smile_rinse_loop", rinse_loop, 1, -26, True, dict(), "Water running over the teeth."),
    ("smile_suck_loop", suck_loop, 1, -26, True, dict(bits=dict(id="smile_slurp", rate=[0.4, 2.2], volume=[0.25, 0.7])), "The suction straw drinking the water."),
    ("smile_slurp", slurp, 10, -22, False, dict(maxVoices=2, rateJitter=0.09), "The last drops up the straw, played over smile_suck_loop."),
]

if __name__ == "__main__":
    render("smile", SOUNDS, 52000, os.path.join(HERE, "../sounds.js"))
