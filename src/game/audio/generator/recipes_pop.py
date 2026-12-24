"""Popping sounds, version 3. The older ones were mostly fine crackle, which reads as static on a speaker.
These are built around a real 'pop' (air rushing into a small opening, so its pitch jumps up), wet squish
(moving mouth-like resonances and clusters of tiny bubbles) and a sticky tail.

What studies of ASMR sounds found, and what is done about it here:
  - it has to feel close and different in each ear  -> two channels, the textures made separately for each
  - warm lows help, energy around 5 kHz gets in the way -> bass kept, a dip at 5 kHz, soft top
(Shimokura 2022, doi 10.3390/audiolres12050056; and pmc.ncbi.nlm.nih.gov/articles/PMC11444235)
A pop starts within a few milliseconds, so it lands together with the picture."""
import numpy as np
from dsp import SR, lp, hp, bp, reso, peaking, tv_bandpass, place, fade, loopify, trim_tail, make_ir, soft_clip
from recipes_asmr import grains, tacky, rclick, env_curve
import scipy.signal as sg


def _n(d):
    return max(1, int(round(d * SR)))


class Mix:
    """Two channels. both() is dead centre, wide() makes the sound twice so each ear gets its own."""

    def __init__(self, dur):
        self.x = np.zeros((2, _n(dur)))

    def both(self, y, t=0.0, gain=1.0, side=0.0):
        """side -1..1 leans it to one ear."""
        place(self.x[0], y, _n(t) if t > 0 else 0, gain * (1 - max(0, side) * 0.6))
        place(self.x[1], y, _n(t) if t > 0 else 0, gain * (1 + min(0, side) * 0.6))

    def wide(self, make, t=0.0, gain=1.0):
        for c in range(2):
            place(self.x[c], make(), _n(t) if t > 0 else 0, gain)

    def done(self, g, fin=0.0004, fout=0.05, room=0.07):
        y = np.array([_near(c) for c in self.x])
        ir = make_ir(g.rng, 0.12, 0.002, 0.6)
        pad = np.concatenate([y, np.zeros((2, _n(0.12)))], axis=1)
        wet = np.array([sg.fftconvolve(pad[c], ir[c])[: pad.shape[1]] for c in range(2)])
        y = pad * (1 - room) + wet * room
        return trim_tail(np.array([fade(c, fin, fout) for c in y]), -60)


def _near(x):
    y = peaking(x, 130, 4.0, 0.8)
    y = peaking(y, 2600, 2.0, 0.8)  # keeps it crisp on phone speakers, which have no bass
    y = peaking(y, 5200, -4.0, 1.2)
    y = lp(y, 10500, 1)
    return hp(y, 32, 2)


def plop(g, f0, f1, sweep, tau, breath=0.25):
    """Air snapping into an opening: a short ring whose pitch jumps from f0 up to f1, with a bit of air in it."""
    n = _n(max(sweep * 1.5, tau * 7))
    t = np.arange(n) / SR
    f = f1 - (f1 - f0) * np.exp(-t / (sweep * 0.4))
    ph = 2 * np.pi * np.cumsum(f) / SR
    env = (1 - np.exp(-t / 0.0007)) * np.exp(-t / tau)
    ring = np.sin(ph) + 0.28 * np.sin(2.02 * ph + 0.4) * np.exp(-t / (tau * 0.4)) + 0.1 * np.sin(3.1 * ph)
    air = tv_bandpass(g.rng.standard_normal(n), f * 1.6, 2.5) * np.exp(-t / (tau * 0.7))
    return soft_clip((ring + air * breath) * env, 0.9)


def snap(g, f=1800, amt=1.0):
    """The skin giving way: about a millisecond of dry click."""
    return rclick(g, [f, f * 1.7, f * 2.6], [f * 0.45, f * 0.6, f], [1, 0.7, 0.4], exc=0.0005, length=0.025) * amt * 1.7


def squish(g, dur, lo=260, hi=1100, wet=1.0, env=None, wob=11):
    """Wet squish: noise pushed through two moving resonances, plus clusters of tiny bubbles."""
    n = _n(dur)
    e = env if env is not None else env_curve(n, [(0, 0), (0.06, 1), (0.45, 0.55), (1, 0)])
    # lumpy, because gunk moves in little slips
    lump = np.clip(0.35 + lp(np.abs(g.rng.standard_normal(n)), 26, 2) * 0.2 + lp(g.rng.standard_normal(n), wob, 2) * 9, 0, 1.6)
    drift = lp(g.rng.standard_normal(n + 4000), 7, 2)[4000:] * 22
    path = np.clip(0.5 + drift, 0, 1)
    f1 = lo * (hi / lo) ** path
    f2 = np.clip(f1 * (2.3 + 0.5 * path), 100, 4200)
    src = g.pink(dur)[:n]
    body = tv_bandpass(src, f1, 3.2) + 1.5 * tv_bandpass(src, f2, 3.0)
    out = body * lump * e * 0.5
    # the wet clicks of it coming apart
    out += grains(g, dur, 60 + 900 * np.clip(lump * e, 0, 1.4), lo * 4, min(hi * 4, 4600), glen=(0.0006, 0.0022), amp_sigma=0.9)[:n] * lump * e * 0.9 * wet
    # bubbles come in bunches where the lumps are
    count = int(g.rng.poisson(70 * dur * wet))
    p = lump * e
    p = p / (p.sum() + 1e-9)
    for at in g.rng.choice(n, count, p=p) if count else []:
        f = np.exp(g.u(np.log(lo * 1.4), np.log(hi * 1.7)))
        place(out, g.bubble(f, g.u(0.1, 0.4), 0.2, dur=min(0.05, 14 / f)), at)
    return out


def sticky(g, dur, rate=700, lo=600, hi=3000):
    """The tail: little tacky clicks thinning out."""
    return lp(tacky(g, dur, rate, 0, lo * 1.5, hi * 1.5, 1.8), 6000, 1) * 1.8


def thump(g, f0, f1, tau):
    n = _n(tau * 6)
    t = np.arange(n) / SR
    ph = 2 * np.pi * np.cumsum(f1 + (f0 - f1) * np.exp(-t / 0.02)) / SR
    return np.sin(ph) * np.exp(-t / tau) * (1 - np.exp(-t / 0.002))


def _spatter(g, m, t0, t1, count, gain, lo=700, hi=2100):
    for _ in range(count):
        f = np.exp(g.u(np.log(lo), np.log(hi)))
        m.both(plop(g, f * 0.6, f, 0.008, g.u(0.004, 0.01), 0.3), g.u(t0, t1), gain * g.u(0.3, 1), g.u(-1, 1))


# ------------------------------------------------------------------ pops
def pop(g):
    """Whitehead: a snap, a round 'pop' and a short wet tail."""
    m = Mix(0.45)
    f = g.u(640, 860)
    m.both(snap(g, g.u(1500, 2100)), 0.001, 0.4)
    m.both(plop(g, f * 0.38, f, 0.03, g.u(0.022, 0.03)), 0.002, 0.95)
    m.both(thump(g, 150, 85, 0.02), 0.002, 0.35)
    d = g.u(0.16, 0.24)
    m.wide(lambda: squish(g, d, 380, 1300), 0.02, 0.8)
    m.wide(lambda: sticky(g, 0.2, 500), 0.05, 0.35)
    return m.done(g)


def pop_small(g):
    """Milia and other tiny ones: a small bright 'tup'."""
    m = Mix(0.22)
    f = g.u(1150, 1600)
    m.both(snap(g, g.u(2200, 2900)), 0.0005, 0.25)
    m.both(plop(g, f * 0.5, f, 0.014, g.u(0.009, 0.013)), 0.001, 0.8)
    m.wide(lambda: squish(g, 0.08, 700, 1800), 0.012, 0.45)
    return m.done(g, fout=0.03)


def pop_juicy(g):
    """Juicy pimple between two swabs: it bursts, then it gushes."""
    m = Mix(0.9)
    f = g.u(470, 620)
    m.both(snap(g, g.u(1300, 1700)), 0.001, 0.45)
    m.both(plop(g, f * 0.34, f, 0.038, g.u(0.032, 0.042)), 0.002, 1.0)
    m.both(thump(g, 125, 68, 0.032), 0.002, 0.6)
    t2 = g.u(0.055, 0.085)  # the rest of it follows
    m.both(plop(g, f * 0.6, f * g.u(1.25, 1.5), 0.02, 0.016), t2, 0.5, g.u(-0.7, 0.7))
    d = g.u(0.38, 0.55)
    m.wide(lambda: squish(g, d, 240, 1050, 1.5), 0.025, 1.15)
    _spatter(g, m, 0.09, 0.36, g.ui(3, 6), 0.3)
    m.wide(lambda: sticky(g, 0.4, 420), 0.12, 0.3)
    return m.done(g, fout=0.08)


def extract_complete(g):
    """Deep bump: a low, heavy release and a long thick ooze."""
    m = Mix(1.1)
    f = g.u(300, 390)
    m.both(snap(g, g.u(900, 1200)), 0.001, 0.4)
    m.both(plop(g, f * 0.4, f, 0.05, g.u(0.045, 0.06)), 0.002, 1.0)
    m.both(thump(g, 105, 55, 0.045), 0.002, 0.8)
    d = g.u(0.55, 0.75)
    m.wide(lambda: squish(g, d, 170, 760, 1.3, wob=8), 0.03, 1.25)
    _spatter(g, m, 0.12, 0.5, g.ui(2, 4), 0.28, 450, 1300)
    m.wide(lambda: sticky(g, 0.45, 300), 0.2, 0.28)
    return m.done(g, fout=0.1)


def pop_giant(g):
    """Giant pimple: a big hollow 'POP', a splash and a long gush."""
    m = Mix(1.7)
    f = g.u(230, 290)
    m.both(snap(g, g.u(1000, 1400)), 0.001, 0.6)
    m.both(plop(g, f * 0.35, f, 0.065, 0.075), 0.002, 1.1)
    m.both(plop(g, f * 0.9, f * 2.3, 0.03, 0.03), 0.004, 0.5)
    m.both(thump(g, 95, 42, 0.09), 0.002, 1.1)
    m.wide(lambda: squish(g, 1.1, 180, 1000, 2.2, wob=7), 0.03, 1.5)
    _spatter(g, m, 0.08, 0.8, g.ui(9, 14), 0.4, 500, 2000)
    for k in range(3):
        m.both(plop(g, f * 0.8, f * g.u(1.4, 2.2), 0.03, 0.025), 0.16 + k * g.u(0.1, 0.17), 0.45, g.u(-0.8, 0.8))
    m.wide(lambda: sticky(g, 0.7, 350), 0.3, 0.3)
    return m.done(g, fout=0.15, room=0.1)


def pore_tick(g):
    """One pore letting go."""
    m = Mix(0.08)
    f = g.u(1500, 2500)
    m.both(plop(g, f * 0.6, f, 0.006, g.u(0.004, 0.006), 0.35), 0.0005, 0.7, g.u(-0.5, 0.5))
    m.wide(lambda: sticky(g, 0.03, 500, 1200, 3500), 0.004, 0.3)
    return m.done(g, fout=0.012, room=0.04)


# ------------------------------------------------------------------ squeezing and pulling
def squelch(g):
    """A short wet squelch."""
    m = Mix(0.55)
    d = g.u(0.24, 0.42)
    m.wide(lambda: squish(g, d, g.u(220, 320), g.u(850, 1200), 1.4), 0, 1.0)
    f = g.u(420, 700)
    m.both(plop(g, f * 0.7, f, 0.02, 0.014), g.u(0.02, d * 0.5), 0.3, g.u(-0.6, 0.6))
    return m.done(g, 0.004, 0.06)


def squeeze(g):
    """Fingers taking hold: skin pressed together, soft and close."""
    d = g.u(0.35, 0.5)
    m = Mix(d + 0.1)
    n = _n(d)
    e = env_curve(n, [(0, 0), (0.25, 1), (0.6, 0.6), (1, 0)])
    m.wide(lambda: squish(g, d, 170, 620, 0.6, env=e, wob=8), 0, 1.0)
    m.wide(lambda: lp(g.pink(d), 420, 2) * e * 0.12, 0, 1.0)
    return m.done(g, 0.02, 0.08)


def _creak(g, dur, rate, lo, hi):
    """Rubbery stick and slip: soft knocks close enough together to creak."""
    n = _n(dur)
    out = np.zeros(n)
    t = 0.0
    while t < dur:
        f = np.exp(g.u(np.log(lo), np.log(hi)))
        place(out, plop(g, f * 0.85, f, 0.01, 0.006, 0.5), int(t * SR), g.u(0.25, 1))
        t += g.rng.exponential(1.0 / rate) * 0.6 + 0.4 / rate
    return out


def _loop(g, L, make, xf=0.5):
    chans = [_near(make()[: _n(L + xf)]) for _ in range(2)]
    return np.array([loopify(c, _n(L), _n(xf)) for c in chans])


def squeeze_loop(g):
    """Pressure held: slow wet creeping. The game turns it up as the pressure builds."""
    L = 4.0
    d = L + 0.55
    n = _n(d)
    flat = np.ones(n)
    return _loop(g, L, lambda: squish(g, d, 180, 700, 0.8, env=flat, wob=6) + _creak(g, d, 9, 240, 520) * 0.16)


def stretch_loop(g):
    """Pulling it out: thick, sticky and stretchy. Louder and higher the further it comes."""
    L = 4.0
    d = L + 0.55
    n = _n(d)
    flat = np.ones(n)
    return _loop(g, L, lambda: squish(g, d, 260, 1150, 1.6, env=flat, wob=9) + _creak(g, d, 20, 380, 900) * 0.2
                 + lp(tacky(g, d, 260, 260, 700, 2800), 3800, 1)[:n] * 0.35)


def gunk_ooze(g):
    d = g.u(0.7, 1.1)
    m = Mix(d + 0.1)
    e = env_curve(_n(d), [(0, 0), (0.2, 0.7), (0.7, 1), (1, 0)])
    m.wide(lambda: squish(g, d, 200, 800, 1.3, env=e, wob=7), 0, 1)
    return m.done(g, 0.02, 0.1)


# ------------------------------------------------------------------ hairs, strips, patches, vacuum
def _hair(g, grip):
    m = Mix(0.4)
    t = 0.0
    if grip:
        f = g.u(2600, 3400)
        m.both(rclick(g, [f, f * 1.5], [f * 0.08, f * 0.1], exc=0.0004, length=0.05), 0, 0.22)
        t = g.u(0.05, 0.08)
    d = g.u(0.09, 0.14)
    n = _n(d)
    rise = (np.arange(n) / n) ** 1.6
    # a thin zip that climbs as the hair slides out
    zipf = 700 * (2.6 ** (np.arange(n) / n))
    m.wide(lambda: tv_bandpass(grains(g, d, 1200 + 3500 * rise, 500, 3500), zipf, 3.0) * rise, t, 2.2)
    f = g.u(900, 1300)
    m.both(plop(g, f * 0.5, f, 0.014, 0.012), t + d, 0.75)
    m.wide(lambda: squish(g, 0.09, 500, 1500), t + d + 0.01, 0.4)
    return m.done(g, fout=0.04)


def hair_pull(g):
    return _hair(g, False)


def tweezer_pluck(g):
    return _hair(g, True)


def _peel_tex(g, d, pace, rate=26):
    """Glue letting go in tiny jumps: bursts of soft clicks in the low-mid, not hiss."""
    n = _n(d)
    jump = np.zeros(n)
    t = 0.0
    while t < d:
        i = int(t * SR)
        k = _n(g.u(0.008, 0.022))
        seg = np.exp(-np.arange(min(k * 3, n - i)) / k)
        jump[i:i + len(seg)] = np.maximum(jump[i:i + len(seg)], seg * g.u(0.45, 1))
        t += g.rng.exponential(1.0 / rate) * 0.5 + 0.5 / rate
    x = grains(g, d, 500 + 3800 * jump * pace, 550, 4000, glen=(0.0008, 0.003), amp_sigma=0.7) * (0.15 + jump) * pace
    x += bp(g.pink(d)[:n], 220, 900, 2) * jump * pace * 0.16
    return lp(x, 5500, 1)


def strip_peel(g):
    d = g.u(0.5, 0.8)
    m = Mix(d + 0.1)
    p = env_curve(_n(d), [(0, 0), (0.1, 0.7), (0.9, 1), (1, 0)])
    m.wide(lambda: _peel_tex(g, d, p), 0, 1)
    return m.done(g, 0.01, 0.06)


def strip_peel_loop(g):
    L = 3.0
    d = L + 0.55
    n = _n(d)

    def one():
        x = _peel_tex(g, d, np.clip(0.75 + lp(g.rng.standard_normal(n), 3, 2) * 8, 0.4, 1.1), 30)
        for _ in range(16):  # pores letting go
            f = g.u(800, 1900)
            place(x, plop(g, f * 0.6, f, 0.007, 0.006), g.ui(0, n - 1), g.u(0.08, 0.22))
        return x
    return _loop(g, L, one)


def strip_rip(g):
    """The strip comes free: a quick zip and a handful of pores popping."""
    m = Mix(0.75)
    d = g.u(0.2, 0.28)
    p = env_curve(_n(d), [(0, 0.2), (0.8, 1), (1, 0.2)])
    m.wide(lambda: _peel_tex(g, d, p, 60), 0, 1.4)
    f = g.u(420, 560)
    m.both(plop(g, f * 0.45, f, 0.03, 0.028), d, 0.7)
    _spatter(g, m, d * 0.5, d + 0.2, g.ui(8, 13), 0.42, 800, 2200)
    m.wide(lambda: squish(g, 0.2, 400, 1200, 0.8), d, 0.5)
    return m.done(g, 0.002, 0.08)


def patch_peel(g):
    """A gel patch: rubbery stretch, then it lets go with a little pop."""
    m = Mix(0.65)
    d = g.u(0.24, 0.34)
    p = env_curve(_n(d), [(0, 0.1), (0.7, 1), (1, 0.4)])
    m.wide(lambda: _peel_tex(g, d, p, 34) * 0.7 + squish(g, d, 300, 1000, 0.7, env=p) * 0.6, 0, 1)
    f = g.u(560, 760)
    m.both(plop(g, f * 0.4, f, 0.026, 0.022), d, 0.85)
    m.wide(lambda: squish(g, 0.14, 400, 1200), d + 0.015, 0.55)
    return m.done(g, 0.004, 0.05)


def vacuum_slurp(g):
    """Sucked up the nozzle: a rising slurp that ends in a 'thup'."""
    d = g.u(0.2, 0.32)
    m = Mix(d + 0.25)
    n = _n(d)
    k = np.arange(n) / n
    e = env_curve(n, [(0, 0.1), (0.75, 1), (1, 0)])
    fc = 280 * (g.u(4, 6) ** k)

    def one():
        lump = np.clip(0.4 + lp(g.rng.standard_normal(n), 34, 2) * 7, 0, 1.7)
        return tv_bandpass(g.pink(d)[:n], fc, 3.5) * lump * e * 1.1 + squish(g, d, 350, 1300, 1.4, env=e) * 0.6
    m.wide(one, 0, 1)
    f = g.u(480, 680)
    m.both(plop(g, f * 0.45, f, 0.024, 0.02), d * 0.97, 0.8)
    return m.done(g, 0.004, 0.04)


# ------------------------------------------------------------------ swabs and the finished hole
def swab_press(g):
    m = Mix(0.4)
    d = g.u(0.18, 0.26)
    e = env_curve(_n(d), [(0, 0), (0.3, 1), (1, 0)])
    m.wide(lambda: lp(g.pink(d), 520, 2) * e * 0.25 + squish(g, d, 200, 700, 0.5, env=e) * 0.6, 0, 1)
    m.wide(lambda: grains(g, d, 1400 * e, 500, 2200, glen=(0.001, 0.004)) * e, 0, 0.5)
    return m.done(g, 0.006, 0.05)


def swab_roll(g):
    """Rolling pressure under the swabs: a small wet squish with cotton in it."""
    m = Mix(0.5)
    d = g.u(0.22, 0.34)
    e = env_curve(_n(d), [(0, 0), (0.35, 1), (1, 0)])
    m.wide(lambda: squish(g, d, 260, 900, 1.2, env=e) + grains(g, d, 1000 * e, 500, 2000, glen=(0.001, 0.004)) * e * 0.4, 0, 1)
    return m.done(g, 0.01, 0.05)


def hole_close(g):
    """A hole closing under foam or serum: a soft 'mwop' and a breath of tiny bubbles."""
    m = Mix(0.7)
    f = g.u(520, 640)
    m.both(plop(g, f * 1.35, f * 0.62, 0.05, 0.03, 0.3), 0.004, 0.7)
    m.wide(lambda: squish(g, 0.16, 250, 800, 0.8), 0.01, 0.6)
    m.wide(lambda: g.bubble_stream(0.45, 60, 900, 2600, circular=False, amp=0.12) * env_curve(_n(0.45), [(0, 0), (0.15, 1), (1, 0)]), 0.02, 0.8)
    m.both(plop(g, f * 1.1, f * 1.45, 0.03, 0.02, 0.1), 0.12, 0.3)
    return m.done(g, 0.002, 0.1, room=0.12)
