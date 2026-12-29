"""Sounds for the newer Freeplay cases: hard and soft plugs, single hairs, a big cyst. Built from the same wet building blocks as recipes_wet.py."""
import numpy as np
from dsp import SR, lp, hp, place
from recipes_wet import Mix, _again, _fibre, _film, _loop, _n, _tail, bub, burst, events, flick, knock, lumps, mouth, squelch_, tvres, wander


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


def wax_rip(g):
    """The wax strip is ripped off: many roots let go within a blink, faster and faster, then the paper snaps free and the skin slaps back."""
    m = Mix(0.75)
    d = g.u(0.2, 0.27)
    n = _n(d)
    k = np.arange(n) / n
    env = np.interp(k, [0, 0.08, 0.6, 0.97, 1], [0.1, 0.45, 0.75, 1, 0])
    # tacky wax letting go of the skin: dense dry grains that run up in pitch
    m.wide(lambda: mouth(events(g, n, 700 + 2100 * k ** 1.4, env, (0.00015, 0.0006), (2600, 9500), 0.6, 0.3) + g.pink(d)[:n] * env * 0.22, 0.25 + 0.6 * k + wander(g, n, 16, -0.05, 0.05), g.u(0.8, 1.0), 0.8, raw=0.3), 0, 0.85)
    # the roots
    for _ in range(g.ui(22, 32)):
        t = d * g.u(0.05, 1) ** 0.75
        f = np.exp(g.u(np.log(1000), np.log(2400)))
        m.at(burst(g, f, f * g.u(1.4, 1.9), g.u(0.0025, 0.005), g.u(170, 260), 0.0003, 1.0, 1.0), t, g.u(0.22, 0.6) * (0.5 + 0.5 * t / d), g.u(-0.9, 0.9))
    # free: a crack of the paper and the slap of skin under it
    m.at(hp(_film(g, 0.0012, 8000), 700, 1), d, 0.7)
    f = g.u(330, 460)
    m.at(burst(g, f, f * 2.0, 0.012, 95, 0.0008, 1.0, 1.1), d + 0.001, 0.95)
    m.at(knock(g, g.u(105, 130), 0.02), d + 0.002, 0.34)
    m.wide(_tail(g, 0.12, 0.6), d + 0.008, 0.3)
    return m.done(g, 0.002, 0.08)


# ------------------------------------------------------------------ a big cyst: open it, squeeze it (the usual squeezing sounds), take the sac out
def cyst_cut(g):
    """The fine tip draws through taut skin: a short, close, slightly wet zip."""
    d = g.u(0.07, 0.12)
    m = Mix(d + 0.05)
    n = _n(d)
    k = np.arange(n) / n
    env = np.interp(k, [0, 0.12, 0.7, 1], [0, 0.8, 1, 0])
    x = events(g, n, 900 + 500 * wander(g, n, 12), env, (0.00015, 0.0005), (3500, 9500), 0.45, 0.25)
    m.wide(lambda: mouth(x, 0.3 + 0.25 * k + wander(g, n, 9, -0.08, 0.08), g.u(0.85, 1.05), 0.8, raw=0.22, g=g), 0, 0.8)
    m.wide(lambda: squelch_(g, d, 0.2 + 0.3 * k, 120, env, 1.0, 0.5, 2), 0.004, 0.4)
    return m.done(g, 0.003, 0.02, room=0.03)


def cyst_open(g):
    """The pressure lets go: a tight 'p-tock', a sigh of thick stuff behind it, a few drops."""
    m = Mix(0.7)
    f = g.u(380, 560)
    m.at(burst(g, f, f * g.u(1.7, 2.3), 0.013, g.u(85, 120), 0.0009, 1.0, 1.3), 0.0003, 1.0, g.u(-0.2, 0.2))
    m.at(burst(g, f * 1.9, f * 3.0, 0.008, 150, 0.0006, 0.7, 1.0), g.u(0.012, 0.022), 0.5, g.u(-0.5, 0.5))
    m.at(knock(g, g.u(85, 115), 0.026), 0.0003, 0.42)
    d = g.u(0.32, 0.45)
    n = _n(d)
    k = np.arange(n) / n
    e, c = lumps(g, n, g.u(7, 10), 0.08, 0.75)
    env = np.interp(k, [0, 0.1, 0.5, 1], [0.2, 1, 0.6, 0]) * e
    m.wide(lambda: squelch_(g, d, c, 60 + 110 * env, env, 1.2, 0.5, 10), 0.02, 0.62)
    flick(g, m, 0.04, 0.24, 4, 0.2)
    return m.done(g, fout=0.08, room=0.06)


def sac_slide(g):
    """The sac gives a little: a rubbery, sticky slither through a tight opening."""
    d = g.u(0.2, 0.34)
    m = Mix(d + 0.1)
    n = _n(d)
    k = np.arange(n) / n
    jerk = 0.35 + 0.65 * wander(g, n, 15) ** 1.5 * 1.8
    env = np.interp(k, [0, 0.2, 0.75, 1], [0, 0.8, 1, 0]) * jerk
    c = np.clip(np.interp(k, [0, 1], [g.u(0.05, 0.2), g.u(0.35, 0.65)]) + wander(g, n, 10, -0.12, 0.12), 0, 1)
    m.wide(lambda: squelch_(g, d, c, 60 + 120 * jerk, env, g.u(1.15, 1.4), 0.65, 7, (0.0005, 0.002), (1800, 6500), 1.1), 0, 1)
    # rubber: low, tight notes that jump as it slips
    y = np.zeros(n)
    for _ in range(g.ui(2, 4)):
        f = g.u(190, 380)
        place(y, bub(g, f, g.u(4, 8) / f, g.u(0.3, 0.8)), _n(g.u(0, d * 0.8)), g.u(0.4, 1))
    m.at(lp(y, 1400, 1), 0, 0.22, g.u(-0.3, 0.3))
    return m.done(g, 0.01, 0.05, room=0.04)


def sac_out(g):
    """All of it at once: it squeaks through the opening, 'shlup', and the empty hollow behind it speaks."""
    d = g.u(0.2, 0.28)
    m = Mix(d + 0.75)
    n = _n(d)
    k = np.arange(n) / n
    env = np.interp(k, [0, 0.4, 0.92, 1], [0.05, 0.5, 1, 0.6]) * (0.5 + 0.5 * wander(g, n, 16))
    m.wide(lambda: squelch_(g, d, np.clip(0.08 + 0.7 * k ** 1.8, 0, 1), 90 + 190 * k, env, 1.25, 0.6, 9), 0, 0.6)
    f = g.u(300, 420)
    m.at(burst(g, f, f * g.u(2.0, 2.6), 0.018, g.u(65, 90), 0.0011, 1.0, 1.45), d, 1.0, g.u(-0.15, 0.15))
    m.at(burst(g, f * 2.2, f * 3.6, 0.009, 140, 0.0006, 0.8, 1.0), d + g.u(0.008, 0.016), 0.55, g.u(-0.5, 0.5))
    m.at(knock(g, g.u(70, 95), 0.034), d, 0.55)
    # the hollow closes again
    t = g.u(0.3, 0.42)
    q = _n(t)
    j = np.arange(q) / q
    e, c = lumps(g, q, g.u(6, 9), 0.05, 0.85)
    after = np.interp(j, [0, 0.08, 0.4, 1], [0.3, 1, 0.5, 0]) * e
    m.wide(lambda: squelch_(g, t, c, 50 + 120 * after, after, 1.3, 0.45, 12), d + 0.012, 0.6)
    flick(g, m, d + 0.03, d + 0.3, 6, 0.22)
    return m.done(g, 0.004, 0.1, room=0.07)


# ------------------------------------------------------------------ the spatula and the cold cotton
def blade_touch(g):
    """A thin steel edge settles on damp skin: a soft 'tk', a breath of ring, a tacky film."""
    m = Mix(0.2)
    side = g.u(-0.3, 0.3)
    m.at(knock(g, g.u(150, 210), 0.014), 0.0003, 0.6, side)
    f = g.u(900, 1300)
    m.at(burst(g, f, f * 1.25, 0.006, g.u(170, 230), 0.0005, 0.35, 0.8), 0.0005, 0.5, side)
    # steel, but thin and damped by the hand: two short high notes, very quiet
    n = _n(0.09)
    t = np.arange(n) / SR
    y = sum(a * np.sin(2 * np.pi * f1 * t) * np.exp(-t * r) for a, f1, r in ((0.6, g.u(2900, 3500), 70), (0.4, g.u(4700, 5600), 110)))
    m.at(y * np.minimum(1, t / 0.0006), 0.0006, 0.1, side)
    m.wide(_tail(g, g.u(0.03, 0.05), 0.7), 0.006, 0.22)
    return m.done(g, fout=0.03, room=0.03)


def scrape_loop(g):
    """The blade slides over oily, packed skin: a smooth hiss with a grainy, wet edge. Volume and speed follow the hand."""
    L, d = 5.0, 5.65
    n = _n(d)
    e = wander(g, n, 6, 0.45, 1.0)
    c = 0.35 + wander(g, n, 5, -0.12, 0.14)

    def make():
        grain = events(g, n, 520 * e, e, (0.0002, 0.0008), (2800, 8000), 0.55, 0.35)
        wet = squelch_(g, d, np.clip(c * 0.8, 0, 1), 90 * e, e, 0.9, 0.5, 5, (0.0003, 0.0012), (2200, 7000), 1.0)
        return mouth(grain, c, 0.85, 0.9, raw=0.2, g=g) + 0.75 * wet
    return _loop(g, L, make)


def scoop_pop(g):
    """Several plugs leave their pores along the edge: a quick uneven run of tiny wet pops over a short slurp."""
    count = g.ui(3, 6)
    span = g.u(0.05, 0.11)
    m = Mix(span + 0.2)
    ts = sorted(g.u(0, span) for _ in range(count))
    for i, t in enumerate(ts):
        f = np.exp(g.u(np.log(620), np.log(1750)))
        side = g.u(-0.7, 0.7)
        gain = g.u(0.45, 1.0) * (1 if i else 1.1)
        m.at(burst(g, f, f * g.u(1.6, 2.2), g.u(0.004, 0.009), g.u(120, 200), 0.0005, 0.8, 1.1), 0.0004 + t, gain, side)
        m.at(knock(g, g.u(130, 210), 0.012), 0.0004 + t, 0.25 * gain, side)
    d = span + 0.06
    n = _n(d)
    k = np.arange(n) / n
    env = np.sin(np.pi * np.clip(k, 0, 1)) ** 0.7
    m.wide(lambda: squelch_(g, d, np.interp(k, [0, 1], [0.25, 0.7]), 110 * env + 20, env, g.u(0.8, 1.0), 0.45, 6), 0, 0.42)
    return m.done(g, fout=0.04, room=0.04)


def cold_dab(g):
    """Ice cold, damp cotton meets warm skin: a soft pat, a wet kiss, and the frost ticking as it warms."""
    m = Mix(0.62)
    m.at(knock(g, g.u(95, 130), 0.024), 0.0003, 0.8, g.u(-0.15, 0.15))
    d = 0.1
    n = _n(d)
    k = np.arange(n) / n
    e = np.interp(k, [0, 0.08, 1], [0, 1, 0]) ** 1.3
    m.wide(lambda: _fibre(g, d, e, 0.1, 0.4, 0.8), 0, 0.5)
    m.wide(lambda: squelch_(g, d, 0.3 + 0.3 * k, 110, e, 1.1, 0.5, 5), 0.004, 0.4)
    # frost: a handful of thin glassy ticks, spread out and dying away
    for t in sorted(g.u(0.05, 0.5) for _ in range(g.ui(8, 13))):
        f = np.exp(g.u(np.log(2600), np.log(6200)))
        nn = _n(0.022)
        tt = np.arange(nn) / SR
        y = np.sin(2 * np.pi * f * tt) * np.exp(-tt * g.u(220, 420)) * np.minimum(1, tt / 0.0003)
        m.at(y, t, g.u(0.05, 0.17) * (1 - 0.7 * t / 0.5), g.u(-0.9, 0.9))
    return m.done(g, fout=0.05, room=0.05)


def cold_loop(g):
    """Damp cold cotton gliding over skin: soft and close, with now and then a thin tick of ice."""
    L, d = 5.0, 5.65
    n = _n(d)
    e = wander(g, n, 4, 0.5, 1.0)

    def make():
        y = _fibre(g, d, e, 0.1, 0.45, 0.9)
        ice = np.zeros(n)
        for t in [g.u(0, d - 0.05) for _ in range(26)]:
            nn = _n(0.02)
            tt = np.arange(nn) / SR
            place(ice, np.sin(2 * np.pi * np.exp(g.u(np.log(2600), np.log(5600))) * tt) * np.exp(-tt * 330) * np.minimum(1, tt / 0.0004), _n(t), g.u(0.2, 1))
        return y + 0.12 * np.max(np.abs(y)) * ice
    return _loop(g, L, make)


def pore_close(g):
    """A pore draws together: a tiny wet kiss that bends downward and stops dry."""
    m = Mix(0.14)
    side = g.u(-0.6, 0.6)
    f = np.exp(g.u(np.log(900), np.log(1700)))
    m.at(burst(g, f, f * g.u(0.55, 0.7), g.u(0.006, 0.01), g.u(110, 160), 0.0007, 0.35, 1.0), 0.0004, 1.0, side)
    d = g.u(0.03, 0.05)
    n = _n(d)
    k = np.arange(n) / n
    env = np.interp(k, [0, 0.3, 1], [0.2, 1, 0])
    m.wide(lambda: squelch_(g, d, np.interp(k, [0, 1], [0.6, 0.15]), 120, env, 0.7, 0.5, 2), 0, 0.5)
    return m.done(g, fout=0.02, room=0.04)


# ------------------------------------------------------------------ small layers under the sounds above
def skin_snap(g):
    """The skin falls back after a hair or a sac lets go: a soft, round 'thp'."""
    m = Mix(0.12)
    side = g.u(-0.3, 0.3)
    m.at(knock(g, g.u(150, 230), 0.016), 0.0003, 0.9, side)
    f = g.u(480, 760)
    m.at(burst(g, f, f * g.u(0.7, 0.85), 0.007, g.u(140, 190), 0.0007, 0.25, 0.9), 0.001, 0.6, side)
    m.wide(_tail(g, g.u(0.025, 0.04), 0.7), 0.004, 0.3)
    return m.done(g, fout=0.03, room=0.03)


def scrape_bit(g):
    """A grain under the blade: a tiny gritty lift, sometimes two."""
    m = Mix(0.09)
    for i in range(g.ui(1, 2)):
        f = np.exp(g.u(np.log(1500), np.log(3400)))
        m.at(burst(g, f, f * g.u(1.1, 1.5), 0.003, g.u(240, 380), g.u(0.0003, 0.0007), 0.8, 0.9), 0.0003 + i * g.u(0.012, 0.03), g.u(0.5, 1.0), g.u(-0.8, 0.8))
    m.wide(_tail(g, g.u(0.02, 0.035), 0.5), 0.001, 0.4)
    return m.done(g, fout=0.01, room=0.03)


def ice_tick(g):
    """Frost giving way on warm skin: one or two thin, quiet ticks."""
    m = Mix(0.09)
    for i in range(g.ui(1, 2)):
        f = np.exp(g.u(np.log(2300), np.log(5200)))
        n = _n(0.03)
        t = np.arange(n) / SR
        y = (np.sin(2 * np.pi * f * t) + 0.35 * np.sin(2 * np.pi * f * 1.51 * t)) * np.exp(-t * g.u(180, 330)) * np.minimum(1, t / 0.0004)
        m.at(y, 0.0003 + i * g.u(0.015, 0.04), g.u(0.4, 1.0), g.u(-0.8, 0.8))
    m.at(burst(g, 1900, 2300, 0.003, 300, 0.0004, 0.5, 0.7), 0.0003, 0.35, g.u(-0.5, 0.5))
    return m.done(g, fout=0.01, room=0.05)


# ------------------------------------------------------------------ Live: a viewer's spot lands on the face
def _swell(g, d, size, low, up, weight):
    """Skin fills up from below: a closed wet hollow that opens and rises, then goes taut with a soft 'p'."""
    m = Mix(d + 0.16)
    n = _n(d)
    k = np.arange(n) / n
    env = np.interp(k, [0, 0.15, 0.8, 1], [0, 0.35, 1, 0])
    c = 0.05 + 0.5 * k ** 1.6 + wander(g, n, 9, -0.04, 0.05)
    m.wide(lambda: mouth(events(g, n, 160 + 260 * k, env, (0.0008, 0.0024), (1100, 3600), 0.7, 0.6), c, size, 1.3, raw=0.03, g=g), 0, 0.8)
    f = np.linspace(low, low * up, n)
    m.at(tvres(g.pink(d)[:n], f, 60 + f * 0.12) * env, 0, 0.5)
    for _ in range(g.ui(2, 4)):
        t = d * g.u(0.2, 0.9)
        m.at(bub(g, low * g.u(1.6, 3.0), g.u(0.006, 0.012)), t, g.u(0.08, 0.2), g.u(-0.6, 0.6))
    f = low * up * g.u(1.1, 1.3)
    m.at(burst(g, f, f * 1.35, 0.014, 120, 0.002, 0.45, 1.1), d * 0.97, 0.55)
    m.at(knock(g, g.u(95, 135) / size ** 0.5, 0.018 * size), d * 0.98, weight)
    return m.done(g, 0.006, 0.05, room=0.05)


def spot_rise(g):
    """A pimple comes up: a short, soft 'bwup'."""
    return _swell(g, g.u(0.11, 0.16), g.u(1.0, 1.25), g.u(210, 290), g.u(1.8, 2.3), 0.25)


def spot_rise_giant(g):
    """A giant one swells up: slow, deep and creamy, taut at the end."""
    return _swell(g, g.u(0.42, 0.55), g.u(1.35, 1.6), g.u(135, 170), g.u(2.4, 3.0), 0.4)
