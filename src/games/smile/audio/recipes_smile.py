"""Smile Perfect's own sounds. The rules are in src/games/audio/recipes_games.py."""
import numpy as np
from dsp import bp, hp, lp, place
from recipes_games import curve
from recipes_wet import Mix, _again, _loop, _n, _peel, _tail, bub, bubbles, burst, events, flick, knock, lumps, mouth, pop_giant, squelch_, wander


def _soft(y, ms, top):
    """Takes the needle off an attack: it still lands at once, but swells over a part of a millisecond."""
    t = np.arange(len(y)) / 48000
    return lp(y * (1 - np.exp(-t / (ms / 1000))), top, 1)


def _room(x, d=0.15):
    """A little silence behind the shortest ones: an MP3 of only a few frames doesn't play everywhere."""
    return np.pad(x, ((0, 0), (0, max(0, _n(d) - x.shape[1]))))


def _crumble(g, m, count, lo, hi, gap, gain, fall=0.9, wide=0.9, t=0.0, top=9000, grow=0.13):
    """Bits running apart: little bursts, each a bit later and a bit softer than the one before."""
    for k in range(count):
        t += g.u(*gap) * (1 + grow * k)
        q = np.exp(g.u(np.log(lo), np.log(hi)))
        m.at(_soft(burst(g, q, q * g.u(1.15, 1.5), 0.005, g.u(150, 290), g.u(0.0004, 0.0008), 0.85, 1.0), 0.15, top), t, g.u(*gain) * fall ** k, g.u(-wide, wide))
    return t


# ------------------------------------------------------------------ a piece comes off, one voice for each kind
def crunch(g):
    """Crusty: it pops loose and dry flakes run off it. More flakes and less wet than the others."""
    m = Mix(0.5)
    f = g.u(700, 1150)
    side = g.u(-0.25, 0.25)
    m.at(burst(g, f, f * g.u(1.5, 2.0), g.u(0.006, 0.011), g.u(95, 150), g.u(0.0006, 0.0011), 1.1, 1.0), 0.0004, 1.0, side)
    m.at(knock(g, g.u(110, 160), g.u(0.011, 0.016)), 0.0004, 0.22, side)
    t = _crumble(g, m, g.ui(5, 9), 900, 2500, (0.007, 0.022), (0.3, 0.62))
    _crumble(g, m, g.ui(3, 6), 1100, 2600, (0.012, 0.035), (0.12, 0.3), t=t)
    m.wide(_tail(g, g.u(0.08, 0.15), g.u(0.72, 0.9)), 0.006, g.u(0.26, 0.4))
    return m.done(g, fout=0.04)


def flake(g):
    """Coffee: a thin film of tartar lifts off. Softer and lighter, a 'pk' with a short papery end."""
    m = Mix(0.36)
    f = g.u(820, 1300)
    side = g.u(-0.3, 0.3)
    m.at(_soft(burst(g, f, f * g.u(1.3, 1.7), 0.007, g.u(130, 200), 0.0008, 0.7, 1.0), 0.3, 6500), 0.0004, 1.0, side)
    m.at(knock(g, g.u(130, 180), 0.011), 0.0004, 0.2, side)
    d = g.u(0.05, 0.09)
    m.wide(lambda: _peel(g, d, curve(_n(d), [0, 0.15, 1], [0.4, 1, 0]), 1.1, 60), 0.006, g.u(0.3, 0.45))
    _crumble(g, m, g.ui(2, 5), 900, 2200, (0.012, 0.03), (0.15, 0.4), t=0.01, top=7000)
    m.wide(_tail(g, g.u(0.09, 0.16), g.u(0.8, 1.0)), 0.008, g.u(0.35, 0.5))
    return m.done(g, fout=0.04)


def cream(g):
    """Plaque: a creamy lump slides off. A round wet 'pwup' with thick stuff following in two or three lumps."""
    m = Mix(0.62)
    f = g.u(430, 700)
    side = g.u(-0.25, 0.25)
    m.at(_soft(burst(g, f, f * g.u(1.6, 2.2), g.u(0.012, 0.02), g.u(70, 105), 0.0012, 0.7, 1.15), 0.35, 6000), 0.0004, 1.0, side)
    m.at(knock(g, g.u(85, 125), 0.018), 0.0004, 0.22, side)
    d = g.u(0.24, 0.42)
    n = _n(d)
    e, c = lumps(g, n, g.u(8, 12), 0.08, 0.8, 0.15)
    env = curve(n, [0, 0.05, 0.45, 1], [0.35, 1, 0.6, 0]) * e
    m.wide(lambda: squelch_(g, d, c, 60 + 120 * env, env, g.u(1.1, 1.35), 0.5, 16, (0.0005, 0.002), (2000, 6500)), 0.006, g.u(0.65, 0.85))
    if g.u(0, 1) < 0.6:
        m.at(_soft(burst(g, f * 1.4, f * 2.3, 0.012, 120, 0.0009, 0.6, 1.0), 0.3, 6000), g.u(0.04, 0.12), g.u(0.3, 0.5), -side)
    return m.done(g, fout=0.05, drive=1.1)


def rock(g):
    """Stone and boulders: deep, hollow and firm. A 'tok' with weight, then a few heavy bits knock after it."""
    m = Mix(0.6)
    f = g.u(430, 660)
    side = g.u(-0.2, 0.2)
    m.at(burst(g, f, f * g.u(1.5, 1.9), g.u(0.009, 0.015), g.u(60, 95), g.u(0.0008, 0.0014), 1.0, 1.25), 0.0004, 1.0, side)
    m.at(burst(g, f * g.u(2.3, 2.9), f * g.u(3.3, 4.0), 0.006, 170, 0.0007, 1.0, 0.9), 0.0012, g.u(0.5, 0.75), side)
    m.at(knock(g, g.u(72, 105), g.u(0.018, 0.026)), 0.0004, 0.2, side)
    t = 0.0
    for k in range(g.ui(3, 6)):
        t += g.u(0.012, 0.04) * (1 + 0.2 * k)
        q = g.u(480, 1300)
        m.at(burst(g, q, q * g.u(1.2, 1.6), 0.008, g.u(110, 190), 0.0008, 0.9, 1.0), t, g.u(0.25, 0.65) * 0.88 ** k, g.u(-0.8, 0.8))
        if g.u(0, 1) < 0.5:
            m.at(knock(g, g.u(120, 190), 0.012), t, 0.08, 0)
    m.wide(_tail(g, g.u(0.1, 0.18), g.u(0.95, 1.2)), 0.008, g.u(0.42, 0.58))
    return m.done(g, fout=0.05, drive=1.1)


def candy(g):
    """Hard sugar: a clean firm 'tk' that runs apart in a sprinkle of smaller ones. Glassy, but round at the edges."""
    m = Mix(0.45)
    f = g.u(950, 1500)
    side = g.u(-0.3, 0.3)
    m.at(_soft(burst(g, f, f * g.u(1.25, 1.55), 0.006, g.u(110, 170), g.u(0.0006, 0.0009), 0.75, 1.0), 0.3, 6000), 0.0004, 1.0, side)
    if g.u(0, 1) < 0.5:  # it goes in two snaps
        q = f * g.u(0.8, 1.35)
        m.at(_soft(burst(g, q, q * 1.35, 0.005, g.u(130, 210), 0.0006, 0.7, 1.0), 0.25, 6000), g.u(0.014, 0.034), g.u(0.45, 0.75), -side)
    m.at(knock(g, g.u(130, 200), 0.012), 0.0004, 0.2, side)
    _crumble(g, m, g.ui(6, 11), 1250, 2500, (0.006, 0.026), (0.22, 0.6), 0.92, 1.0, 0.008, 6500, 0.12)
    m.wide(_tail(g, g.u(0.07, 0.13), 0.75), 0.005, g.u(0.32, 0.44))
    return m.done(g, fout=0.03)


def honey(g):
    """Honey: glass that is still sticky inside. It cracks, a thread stretches behind it and lets go with a wet tick."""
    m = Mix(0.56)
    f = g.u(780, 1200)
    side = g.u(-0.25, 0.25)
    m.at(_soft(burst(g, f, f * g.u(1.35, 1.75), 0.008, g.u(95, 145), 0.0009, 0.75, 1.1), 0.3, 6000), 0.0004, 1.0, side)
    m.at(knock(g, g.u(105, 155), 0.015), 0.0004, 0.22, side)
    _crumble(g, m, g.ui(2, 5), 1100, 2200, (0.008, 0.026), (0.2, 0.5), 0.9, 0.9, 0.006, 6000)
    d = g.u(0.1, 0.2)
    n = _n(d)
    k = np.arange(n) / n
    a = g.u(0.1, 0.35)
    m.wide(lambda: squelch_(g, d, a + g.u(0.3, 0.5) * k ** 1.4, 90 + 110 * k, curve(n, [0, 0.2, 0.8, 1], [0.6, 0.7, 1, 0.3]), 1.0, 0.45, 5), 0.012, g.u(0.5, 0.68))
    q = g.u(700, 1250)
    m.at(_soft(burst(g, q, q * g.u(1.4, 1.8), 0.007, g.u(120, 180), 0.0007, 0.7, 1.0), 0.25, 6000), 0.012 + d, g.u(0.35, 0.55), np.clip(side + g.u(-0.5, 0.5), -1, 1))
    m.wide(_tail(g, g.u(0.06, 0.11), 0.85), 0.018 + d, 0.3)
    return m.done(g, fout=0.04)


# ------------------------------------------------------------------ around the break
def crack(g):
    """Before it goes: a short creak as the piece takes the strain, and the crack jumps on with a dull snap at its end."""
    m = Mix(0.24)
    f = g.u(750, 1350)
    side = g.u(-0.35, 0.35)
    m.at(_soft(burst(g, f, f * g.u(1.2, 1.6), 0.006, g.u(120, 200), 0.0007, 0.8, 1.05), 0.2, 7500), 0.0004, 1.0, side)
    _again(g, m, f * 0.9, side)
    m.at(knock(g, g.u(140, 200), 0.01), 0.0004, 0.2, side)
    d = g.u(0.05, 0.12)
    n = _n(d)
    k = np.arange(n) / n
    m.wide(lambda: squelch_(g, d, 0.5 - 0.3 * k, 150 - 90 * k, (1 - k) ** 1.2, 1.0, 0.25, 1.5, (0.0004, 0.0014), (2200, 7000)), 0.006, g.u(0.35, 0.5))
    return _room(m.done(g, fout=0.03, room=0.03))


def crumbs(g):
    """The loose piece and its crumbs come down: a small patter on wet teeth, quieter and quieter."""
    m = Mix(0.5)
    t = 0.0
    for k in range(g.ui(3, 6)):
        q = np.exp(g.u(np.log(650), np.log(1900)))
        m.at(_soft(burst(g, q, q * g.u(1.15, 1.5), 0.006, g.u(130, 230), 0.0007, 0.65, 1.0), 0.25, 6500), t + 0.0004, g.u(0.55, 1) * 0.8 ** k, g.u(-0.9, 0.9))
        t += g.u(0.02, 0.075)
    m.wide(_tail(g, g.u(0.08, 0.15), 0.8), 0.004, 0.32)
    return m.done(g, fout=0.03)


def tap(g):
    """A tool set down on a wet tooth: small, dull and close. Felt more than heard."""
    m = Mix(0.14)
    f = g.u(560, 950)
    side = g.u(-0.2, 0.2)
    m.at(_soft(burst(g, f, f * g.u(1.1, 1.35), 0.006, g.u(170, 260), 0.0009, 0.5, 1.0), 0.4, 4500), 0.0004, 1.0, side)
    m.at(knock(g, g.u(150, 210), 0.009), 0.0004, 0.3, side)
    m.wide(_tail(g, g.u(0.03, 0.06), 0.8), 0.003, 0.4)
    return _room(m.done(g, fout=0.02, room=0.03))


def big_break(g):
    """The biggest piece comes off: Pore Perfect's giant pop, with rubble running down after it and one last drop."""
    y = pop_giant(g)
    m = Mix(max(1.75, y.shape[1] / 48000))
    y = y / np.abs(y).max()
    y[:, _n(0.03):] *= 0.8  # the hit stands above everything that follows it
    y[:, _n(0.012):_n(0.03)] *= np.linspace(1, 0.8, _n(0.03) - _n(0.012))
    m.x[:, : y.shape[1]] += y
    for _ in range(g.ui(9, 14)):
        q = np.exp(g.u(np.log(600), np.log(2200)))
        m.at(_soft(burst(g, q, q * g.u(1.2, 1.6), 0.006, g.u(130, 240), 0.0008, 0.9, 1.0), 0.15, 8000), 0.02 + abs(g.rng.normal(0, 0.17)), g.u(0.12, 0.3), g.u(-1, 1))
    for _ in range(g.ui(3, 5)):  # the heavy bits
        q = g.u(380, 700)
        m.at(burst(g, q, q * 1.5, 0.012, 110, 0.001, 0.8, 1.1), g.u(0.09, 0.55), g.u(0.15, 0.28), g.u(-0.8, 0.8))
    flick(g, m, 0.05, 0.8, g.ui(4, 8), 0.25)
    d = g.u(0.5, 0.65)  # it runs out slowly, so the moment has an end
    n = _n(d)
    e, c = lumps(g, n, g.u(5, 7), 0.05, 0.6)
    env = curve(n, [0, 0.2, 1], [0.3, 1, 0]) * e
    m.wide(lambda: squelch_(g, d, c, 30 + 70 * env, env, 1.3, 0.5, 14, (0.0005, 0.002), (2000, 6500)), g.u(0.95, 1.1), 0.24)
    return m.done(g, fout=0.18)


# ------------------------------------------------------------------ food, each with its own way out
def leaf(g):
    """A wet leaf: a thin flat smack as it peels off the tooth."""
    m = Mix(0.4)
    d = g.u(0.06, 0.1)
    n = _n(d)
    k = np.arange(n) / n
    f = g.u(620, 880)
    m.at(_soft(burst(g, f, f * g.u(1.7, 2.2), 0.007, g.u(120, 170), 0.0008, 0.8, 1.0), 0.2, 7500), 0.0004, 1.0, g.u(-0.2, 0.2))
    m.wide(lambda: squelch_(g, d, 0.45 + 0.45 * k, 220 - 80 * k, (1 - k) ** 0.8, 0.95, 0.5, 5), 0.002, 0.65)
    m.wide(_tail(g, g.u(0.12, 0.2), 0.75), 0.03, 0.4)
    flick(g, m, 0.03, 0.16, g.ui(2, 4), 0.25)
    return m.done(g, fout=0.04)


def hull(g):
    """A popcorn shell: dry, stiff and thin. It flicks out from between the teeth."""
    m = Mix(0.3)
    f = g.u(1050, 1500)
    side = g.u(-0.2, 0.2)
    m.at(_soft(burst(g, f, f * g.u(1.3, 1.6), 0.005, g.u(140, 200), 0.0006, 0.9, 1.0), 0.15, 7500), 0.0004, 1.0, side)
    m.at(_soft(burst(g, f * 0.7, f * 1.05, 0.006, 170, 0.0007, 0.8, 1.0), 0.15, 7000), g.u(0.016, 0.03), g.u(0.55, 0.8), -side)
    m.at(knock(g, g.u(140, 190), 0.011), 0.0004, 0.2, side)
    d = g.u(0.05, 0.08)
    m.wide(lambda: _peel(g, d, curve(_n(d), [0, 0.1, 1], [0.6, 1, 0]), 0.9, 80), 0.004, 0.4)
    m.wide(_tail(g, g.u(0.06, 0.1), 0.7), 0.01, 0.22)
    return _room(m.done(g, fout=0.03))


def seed(g):
    """A seed wedged in tight: a tiny tick as it turns, then it pops out."""
    m = Mix(0.4)
    f = g.u(640, 900)
    side = g.u(-0.2, 0.2)
    m.at(_soft(burst(g, f * 1.7, f * 2.1, 0.004, 220, 0.0005, 0.8, 1.0), 0.15, 7000), 0.0004, 0.55, -side)
    t = g.u(0.022, 0.034)
    m.at(burst(g, f, f * g.u(1.7, 2.2), 0.009, g.u(80, 110), 0.0008, 0.9, 1.2), t, 1.0, side)
    m.at(knock(g, g.u(110, 150), 0.016), t, 0.15, side)
    m.wide(_tail(g, g.u(0.09, 0.15), 0.85), t + 0.005, 0.42)
    return m.done(g, fout=0.03)


def berry(g):
    """A bit of berry: it bursts and the juice runs."""
    m = Mix(0.75)
    f = g.u(400, 600)
    side = g.u(-0.2, 0.2)
    m.at(burst(g, f, f * g.u(1.7, 2.3), g.u(0.012, 0.018), g.u(65, 90), 0.001, 1.0, 1.15), 0.0004, 1.0, side)
    m.at(knock(g, g.u(85, 115), 0.022), 0.0004, 0.24, side)
    d = g.u(0.35, 0.5)
    n = _n(d)
    e, c = lumps(g, n, g.u(8, 12))
    env = curve(n, [0, 0.03, 0.4, 1], [0.4, 1, 0.6, 0]) * e
    m.wide(lambda: squelch_(g, d, c, 60 + 160 * env, env, g.u(1.0, 1.2), 0.45, 24), 0.006, 0.8)
    flick(g, m, 0.02, 0.25, g.ui(4, 7), 0.35)
    return m.done(g, fout=0.06, drive=1.1)


# ------------------------------------------------------------------ brush, water, straw
def _turn(x):
    """Turns a loop so that its two ends meet in its quietest moment, where nobody can hear the seam in any file format."""
    e = np.convolve(np.tile((x ** 2).sum(0), 2), np.ones(_n(0.05)) / _n(0.05), "same")[: x.shape[1]]
    return np.roll(x, -int(np.argmin(e)), axis=1)


def polish(g):
    """A brush turning in thick paste: slow wet squish after squish, with foam in it."""
    L, d = 9.0, 9.65
    n = _n(d)
    env, c = lumps(g, n, g.u(7, 8), 0.12, 0.9, 0.2)
    env = env * wander(g, n, 0.7, 0.75, 1.1)
    fz = np.clip(env, 0, 1.2)
    return _turn(_loop(g, L, lambda: squelch_(g, d, c, 40 + 85 * env, env, 1.0, 0.5, 60, (0.0003, 0.0015), (2300, 7500), bunch=0.9)
                 + mouth(events(g, n, 20 + 120 * fz, fz, (0.0002, 0.0006), (3500, 8000), 0.9, 0.6), 0.7, 0.8, 0.8, raw=0.12) * 0.13))


def mouth_water(g):
    """Warm water playing over the teeth: it gulps and gurgles in lumps, with round bubbles in every lump."""
    L, d = 9.0, 9.65
    n = _n(d)
    env, c = lumps(g, n, g.u(8.5, 9.5), 0.05, 0.8, 0.16)
    env = env * wander(g, n, 1.6, 0.6, 1.0)

    def one():
        y = squelch_(g, d, c, 45 + 130 * env, env, 1.0, 0.55, 0, (0.0003, 0.0015), (2000, 7000), bunch=0.9)
        return hp(y + bubbles(g, n, 60 * d, 360, 1700, env ** 1.5, 0.95), 120, 1)
    return _turn(_loop(g, L, one))


def suck(g):
    """The little straw drinking the water: air and water taking turns, big gulps between small ones."""
    L, d = 7.0, 7.65  # one drink takes about five seconds
    n = _n(d)
    lv, c = lumps(g, n, g.u(9, 10), 0.08, 0.82, 0.2)
    lv = lv * wander(g, n, 1.3, 0.65, 1.1)
    return _turn(_loop(g, L, lambda: squelch_(g, d, c, 60 + 90 * lv, lv, 1.1, 0.7, 60, (0.0003, 0.0016), (2000, 7000)) + bubbles(g, n, 14 * d, 300, 900, lv ** 1.5, 0.6) + bp(g.pink(d)[:n], 250, 1900, 1) * lv * 0.09))


def gurgle(g):
    """The last of the water goes: gulps that come slower and lower, one deep swallow, and air."""
    m = Mix(1.45)
    t = 0.0
    for k in range(g.ui(4, 5)):
        d = g.u(0.07, 0.11) * (1 + 0.16 * k)
        n = _n(d)
        x = np.arange(n) / n
        m.wide(lambda: squelch_(g, d, 0.15 + (0.75 - 0.08 * k) * x, 130 + 60 * x, curve(n, [0, 0.6, 1], [0.3, 1, 0.1]), 1.05 + 0.08 * k, 0.7, 8), t, 0.75)
        q = g.u(560, 680) * 0.89 ** k
        m.at(burst(g, q, q * 1.8, 0.012, 95, 0.0009, 0.6, 1.2), t + d * 0.9 + 0.0004, g.u(0.5, 0.75), g.u(-0.4, 0.4))
        t += d + g.u(0.015, 0.035) * (1 + 0.5 * k)
    q = g.u(300, 370)
    m.at(burst(g, q, q * 2.1, 0.022, 60, 0.0012, 0.7, 1.3), t, 1.0, 0)
    m.at(knock(g, g.u(75, 95), 0.026), t, 0.3)
    d = g.u(0.35, 0.45)
    n = _n(d)
    e, c = lumps(g, n, 8, 0.1, 0.7)
    env = curve(n, [0, 0.08, 1], [0.4, 1, 0]) ** 1.3 * e
    m.wide(lambda: squelch_(g, d, c, 40 + 90 * env, env, 1.15, 0.9, 12), t + 0.01, 0.5)
    y = np.zeros(_n(0.12))
    place(y, bub(g, g.u(480, 620), 0.012, 0.8), 0, 1)
    m.at(y, t + d * 0.9, 0.22, g.u(-0.5, 0.5))
    return m.done(g, 0.002, 0.08)
