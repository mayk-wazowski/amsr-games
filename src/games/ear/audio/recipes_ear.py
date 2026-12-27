"""Ear Perfect's own sounds. The rules are in src/games/audio/recipes_games.py."""
import numpy as np
from dsp import bp, hp, lp, place
from recipes_games import curve
from recipes_wet import Mix, _fibre, _loop, _n, _peel, _tail, bubbles, burst, events, knock, lumps, mouth, squelch_, wander


# ------------------------------------------------------------------ drops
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
    d = g.u(1.0, 1.4)
    m = Mix(d + 0.1)
    n = _n(d)
    e = curve(n, [0, 0.05, 0.35, 1], [0.1, 1, 0.45, 0]) ** 1.3
    lv, c = lumps(g, n, 9, 0.3, 0.9, 0.12)
    m.wide(lambda: squelch_(g, d, c, 12 + 120 * e * lv, e * (0.3 + 0.7 * lv), 0.85, 0.15, 30, (0.0002, 0.0008), (2600, 7500), bunch=1.0), 0, 1.0)
    return m.done(g, 0.01, 0.15)


# ------------------------------------------------------------------ a tool meeting the ear
def ear_tap(g):
    """A small tool set down: skin gives a little, with a damp edge to it."""
    m = Mix(0.22)
    f = g.u(420, 760)
    side = g.u(-0.3, 0.3)
    m.at(burst(g, f, f * g.u(0.8, 1.3), g.u(0.01, 0.018), g.u(130, 210), g.u(0.0008, 0.0014), 0.3, 1.0), 0.0005, 0.8, side)
    m.at(knock(g, g.u(120, 190), g.u(0.01, 0.016)), 0.0005, 0.12, side)
    m.wide(_tail(g, g.u(0.06, 0.12), g.u(0.9, 1.2)), 0.004, g.u(0.35, 0.6))
    return m.done(g, fout=0.03)


def ear_drum(g):
    """The eardrum touched: a soft, deep skin thud, very close."""
    m = Mix(0.4)
    f = g.u(260, 370)
    m.at(burst(g, f, f * g.u(1.1, 1.35), 0.02, g.u(85, 125), 0.0016, 0.25, 1.2), 0.0005, 1.0, g.u(-0.15, 0.15))
    m.at(knock(g, g.u(72, 100), g.u(0.022, 0.03)), 0.0005, 0.2)
    m.wide(lambda: lp(_tail(g, 0.16, 1.45)(), 2600, 1), 0.006, 0.42)
    return m.done(g, fout=0.06)


# ------------------------------------------------------------------ how each kind of wax lets go
def ear_crack(g):
    """The edge of the wax letting go of the wall: a firm hollow crack, then the glue runs after it."""
    m = Mix(0.55)
    f = g.u(440, 740)
    side = g.u(-0.25, 0.25)
    m.at(burst(g, f, f * g.u(1.5, 2.1), g.u(0.009, 0.015), g.u(85, 130), g.u(0.0008, 0.0014), 0.9, 1.0), 0.0004, 1.0, side)
    m.at(knock(g, g.u(90, 135), 0.018), 0.0004, 0.26, side)
    t = 0.0
    for k in range(g.ui(4, 8)):
        t += g.u(0.007, 0.03)
        q = np.exp(g.u(np.log(700), np.log(2100)))
        m.at(burst(g, q, q * g.u(1.2, 1.6), 0.006, g.u(150, 270), 0.0006, 0.7, 1.0), t, g.u(0.3, 0.75) * 0.9 ** k, g.u(-0.9, 0.9))
    d = g.u(0.16, 0.28)
    m.wide(lambda: _peel(g, d, curve(_n(d), [0, 0.1, 1], [1, 0.8, 0]), 1.0, 45), 0.004, 0.5)
    m.wide(_tail(g, g.u(0.1, 0.18), 0.95), 0.01, 0.35)
    return m.done(g, fout=0.05)


def ear_crumb(g):
    """Dry wax crumbling: soft little crumbs one after another, each its own size. No sharp edges."""
    m = Mix(0.5)
    t = 0.0
    n = g.ui(4, 9)
    first = g.ui(0, 2)
    for k in range(n):
        f = np.exp(g.u(np.log(520), np.log(1900)))
        a = (1.0 if k == first else g.u(0.3, 0.75)) * 0.92 ** k
        m.at(burst(g, f, f * g.u(1.05, 1.5), g.u(0.005, 0.01), g.u(170, 300), g.u(0.0006, 0.0012), 0.45, 1.0), t + 0.0005, a, g.u(-0.8, 0.8))
        t += g.u(0.01, 0.055)
    m.at(knock(g, g.u(150, 220), 0.01), 0.0005, 0.14)
    d = g.u(0.14, 0.26)
    m.wide(lambda: _peel(g, d, curve(_n(d), [0, 0.15, 1], [0.6, 1, 0]), g.u(1.05, 1.25), 38), 0.003, 0.4)
    return m.done(g, fout=0.05)


def ear_rock(g):
    """A hard plug shifting: deep and hollow, like a stone moving in a small wooden bowl, with a little grit after it."""
    m = Mix(0.5)
    f = g.u(280, 430)
    side = g.u(-0.2, 0.2)
    m.at(burst(g, f, f * g.u(1.3, 1.8), g.u(0.01, 0.018), g.u(60, 95), g.u(0.001, 0.0018), 0.7, 1.2), 0.0005, 1.0, side)
    m.at(burst(g, f * g.u(2.2, 3.0), f * g.u(3.2, 4.2), 0.008, 170, 0.0008, 0.7, 1.0), 0.001, g.u(0.3, 0.5), -side)
    m.at(knock(g, g.u(70, 105), g.u(0.02, 0.028)), 0.0005, 0.15, side)
    t = g.u(0.02, 0.04)
    for k in range(g.ui(2, 6)):
        q = np.exp(g.u(np.log(480), np.log(1500)))
        m.at(burst(g, q, q * g.u(1.1, 1.4), 0.007, g.u(140, 230), 0.0008, 0.5, 1.0), t, g.u(0.18, 0.45) * 0.88 ** k, g.u(-0.8, 0.8))
        t += g.u(0.012, 0.05)
    m.wide(_tail(g, g.u(0.12, 0.22), 1.35), 0.012, 0.36)
    return m.done(g, fout=0.07)


def ear_layer(g):
    """One thick old layer coming away: it sticks, slips in slow heavy steps, then lifts with a soft low pop."""
    d = g.u(0.3, 0.52)
    m = Mix(d + 0.3)
    n = _n(d)
    p = curve(n, [0, 0.12, 0.8, 1], [0.1, 0.5, 1, 0.5])
    size = g.u(1.35, 1.65)
    m.wide(lambda: _peel(g, d, p, size, g.u(24, 34)) + 0.35 * squelch_(g, d, curve(n, [0, 1], [0.1, 0.6]), 40 + 60 * p, p, size, 0.4, 4), 0, 0.75)
    f = g.u(330, 520)
    m.at(burst(g, f, f * g.u(1.6, 2.1), 0.014, g.u(80, 120), 0.001, 0.7, 1.1), d * 0.96, 0.9, g.u(-0.3, 0.3))
    m.at(knock(g, g.u(90, 120), 0.02), d * 0.96, 0.2)
    m.wide(_tail(g, g.u(0.1, 0.18), 1.2), d + 0.004, 0.42)
    return m.done(g, 0.005, 0.06)


def ear_gum(g):
    """Gum stretching: it draws out, the sound climbs with it, and it lets go with a round rubbery pop."""
    d = g.u(0.2, 0.42)
    m = Mix(d + 0.3)
    n = _n(d)
    k = np.arange(n) / n
    e = curve(n, [0, 0.15, 0.85, 1], [0, 0.5, 1, 0.4]) * (0.45 + 0.55 * lumps(g, n, g.u(13, 19), floor=0.1)[0])
    c = np.clip(0.06 + g.u(0.6, 0.85) * k ** 1.3 + wander(g, n, 10, -0.08, 0.08), 0, 1)
    m.wide(lambda: squelch_(g, d, c, 80 + 110 * k, e, g.u(0.95, 1.2), 0.5, 10), 0.001, 0.65)
    f = g.u(400, 640)
    m.at(burst(g, f, f * g.u(2.0, 2.6), g.u(0.016, 0.026), g.u(70, 100), 0.0008, 0.6, 1.2), d, 1.0, g.u(-0.25, 0.25))
    m.at(knock(g, g.u(105, 140), 0.016), d, 0.2)
    m.wide(_tail(g, g.u(0.1, 0.2), 1.05), d + 0.004, 0.45)
    return m.done(g, 0.003, 0.05)


def ear_release(g):
    """The big moment: the plug comes free. A deep round pop as the air rushes in, a wet gulp after it, and a slow tail that settles."""
    m = Mix(1.7)
    f = g.u(190, 250)
    m.at(burst(g, f, f * g.u(2.1, 2.7), 0.034, g.u(40, 52), 0.0022, 0.45, 1.3), 0.0005, 1.0)
    m.at(burst(g, f * g.u(2.3, 2.9), f * g.u(4.0, 5.0), 0.018, 80, 0.0013, 0.6, 1.0), 0.002, 0.5, g.u(-0.3, 0.3))
    m.at(knock(g, g.u(52, 66), 0.045), 0.0005, 0.26)
    # the walls let go of the last wet bits: one big gulp, then smaller ones
    t = g.u(0.07, 0.11)
    for k in range(g.ui(3, 5)):
        q = f * g.u(1.7, 2.6)
        m.at(burst(g, q, q * g.u(1.6, 2.2), 0.02, g.u(80, 115), 0.0012, 0.5, 1.1), t, g.u(0.32, 0.48) * 0.82 ** k, g.u(-0.7, 0.7))
        t += g.u(0.08, 0.19) * (1 + 0.25 * k)
    d = g.u(1.05, 1.35)
    n = _n(d)
    e, c = lumps(g, n, g.u(6.5, 9), 0.04, 0.8, 0.08)
    env = curve(n, [0, 0.03, 0.3, 0.7, 1], [0.4, 1, 0.55, 0.2, 0]) * e
    m.wide(lambda: squelch_(g, d, c, 50 + 150 * env, env, g.u(1.25, 1.45), 0.5, 55, (0.0005, 0.002), (2000, 7000)), 0.01, 0.48)
    return m.done(g, fout=0.2, room=0.08, drive=1.2)


# ------------------------------------------------------------------ cotton and hairs
def ear_dab(g):
    """One small turn of damp cotton on skin."""
    d = g.u(0.05, 0.12)
    m = Mix(d + 0.04)
    n = _n(d)
    e = curve(n, [0, g.u(0.1, 0.3), 1], [0, 1, 0]) ** 1.2
    c = g.u(0.1, 0.45) + g.u(-0.1, 0.35) * np.arange(n) / n
    m.wide(lambda: _fibre(g, d, e, 0.15, 0.55) * 0.5 + squelch_(g, d, np.clip(c, 0, 1), 90 + 90 * e, e, g.u(0.95, 1.3), 0.35, 2) * 0.8, 0, 1.0)
    return m.done(g, 0.002, 0.02, room=0.03)


def ear_bristle(g):
    """A few soft hairs of the brush springing free, one after another."""
    m = Mix(0.2)
    t = 0.0
    for _ in range(g.ui(2, 5)):
        d = g.u(0.018, 0.04)
        n = _n(d)
        e = curve(n, [0, 0.12, 1], [0.1, 1, 0])
        c = g.u(0.25, 0.75)
        m.wide(lambda: lp(mouth(events(g, n, 500 + 500 * e, e, (0.0004, 0.0012), (1800, 5000), 0.5, 0.2), c, 1.15, 0.6, raw=0.25), 5200, 1), t, g.u(0.35, 1.0))
        t += g.u(0.012, 0.035)
    return m.done(g, 0.002, 0.02, room=0.03)


# ------------------------------------------------------------------ beds under the hand
L = 9.0


def _bed(g, make):
    """The top is taken off a bed: it is quiet up there anyway, and it keeps the files small."""
    return _loop(g, L, lambda: lp(make(), 6000, 4))


def ear_water(g):
    """Warm water in a small wet space: it gulps and gurgles in lumps, with round bubbles in every lump."""
    d = L + 0.65
    n = _n(d)
    e, c = lumps(g, n, g.u(7.5, 10), 0.05, 0.8, 0.14)
    e = e * wander(g, n, 1.6, 0.6, 1.0)

    def one():
        y = squelch_(g, d, c, 45 + 130 * e, e, 1.25, 0.55, 0, (0.0003, 0.0014), (2200, 7500), bunch=0.9)
        return hp(y + bubbles(g, n, 62 * d, 290, 1400, e ** 1.5, 0.9), 120, 1)
    return _bed(g, one)


def swab_loop(g):
    """Cotton rubbing a wet wall: soft fibre outside, a small damp squish in every turn of it."""
    d = L + 0.65
    n = _n(d)
    e, c = lumps(g, n, 12, 0.1, 0.65, 0.12)
    slow = wander(g, n, 2.2, 0.6, 1.0)
    return _bed(g, lambda: _fibre(g, d, e * slow, 0.15, 0.55) * 0.75 + squelch_(g, d, c, 30 + 110 * e, e * slow, 1.15, 0.4, 24) * 0.6)


def brush_loop(g):
    """A big soft brush: bundles of hair drag and spring back, close to the ear, in slow swells."""
    d = L + 0.65
    n = _n(d)
    e, _ = lumps(g, n, 12, floor=0.1)
    swell = np.zeros(n)
    pos = 0.0
    while pos < d:
        s = g.u(0.35, 0.7)
        i = int(pos * n / d)
        k = np.arange(min(_n(s), n - i)) / _n(s)
        swell[i:i + len(k)] = np.sin(np.pi * k ** 0.8) ** 1.3 * g.u(0.6, 1.0)
        pos += s * g.u(0.9, 1.1)
    e = e * (0.25 + 0.75 * swell)

    def one():
        y = _fibre(g, d, e, 0.2, 0.65, 0.12)
        for _ in range(int(9 * d)):  # hairs springing back
            i = g.ui(0, n - 1)
            f = np.exp(g.u(np.log(600), np.log(1500)))
            place(y, burst(g, f, f * g.u(1.1, 1.4), 0.006, 260, 0.0009, 0.25, 0.9), i, g.u(0.05, 0.2) * (0.2 + swell[i]))
        return y
    return _bed(g, one)
