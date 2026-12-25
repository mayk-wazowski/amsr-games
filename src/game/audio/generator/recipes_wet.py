"""Popping sounds, version 4: wet, close and physical.

What was wrong before: version 2 was thousands of tiny clicks a second, which reads as static. Version 3 went
the other way: a pop was mostly a pure tone ringing for 25-60 ms, which reads as a cartoon 'bloop', and there was
almost nothing above 2.5 kHz, so it sounded far away.

How real wet sounds work, and what is done here:
  - Gunk between two surfaces lets go in separate little bursts, tens to a couple of hundred a second, bunched and
    very uneven in strength. You can almost count them. -> events()
  - Those bursts sound through the small, changing hollow they happen in, just like a mouth. That moving colour is
    the 'squelch'. -> mouth()
  - Bubbles ring at 3 / radius(m) Hz and rise in pitch as they die (Minnaert; van den Doel 2005, Moss 2010).
  - A pop is a skin film tearing (under a millisecond), then the hollow behind it ringing for a few milliseconds
    while its opening widens, so its pitch jumps up. Noise and pressure drive it, never a plain tone. -> burst()
  - Glue and sticky strands stick, stretch and slip: each slip is its own small tearing burst.
  - ASMR works best when it feels close and differs between the ears (Shimokura 2022, r = -0.89 between ear
    likeness and tingles), with repeating but uneven patterns (arXiv 2504.00621).
Everything is original and made from scratch: no recordings."""
import numpy as np
import scipy.signal as sg
from dsp import SR, lp, hp, bp, peaking, place, fade, loopify, trim_tail, make_ir, soft_clip
from recipes_asmr import env_curve, grains


def _n(d):
    return max(1, int(round(d * SR)))


def tvres(x, f, bw, block=32):
    """Resonance whose pitch and width can move (arrays or numbers)."""
    n = len(x)
    f = np.broadcast_to(np.asarray(f, float), n)
    bw = np.broadcast_to(np.asarray(bw, float), n)
    y = np.empty(n)
    z = np.zeros(2)
    for i in range(0, n, block):
        r = np.exp(-np.pi * bw[i] / SR)
        th = 2 * np.pi * min(f[i], SR * 0.45) / SR
        g = (1 - r * r) * 0.5
        y[i:i + block], z = sg.lfilter([g, 0, -g], [1, -2 * r * np.cos(th), r * r], x[i:i + block], zi=z)
    return y


def wander(g, n, hz, lo=0.0, hi=1.0):
    """A slow random path between lo and hi."""
    k = max(4, int(n / SR * hz * 2) + 4)
    pts = g.rng.uniform(0, 1, k)
    x = np.interp(np.linspace(0, k - 1.001, n), np.arange(k), pts)
    return lo + (hi - lo) * lp(np.concatenate([np.full(2000, x[0]), x]), hz * 2.5, 1)[2000:]


# ------------------------------------------------------------------ building blocks
def _film(g, tear, bright):
    """One film of fluid giving way: a pressure step and a scrap of noise, 0.3 to 3 ms."""
    n = _n(tear * 7)
    t = np.arange(n) / SR
    nz = g.rng.standard_normal(n)
    nz = lp(nz, bright, 1)
    return (nz * 0.8 + np.exp(-t / (tear * 0.35)) * 1.6 * g.rng.choice([-1, 1])) * np.exp(-t / tear) * (1 - np.exp(-t / 0.00006))


def events(g, n, rate, amp, tear=(0.0003, 0.0014), bright=(2500, 9000), uneven=0.85, bunch=0.6):
    """Bursts one after another. rate (per second) and amp are arrays. bunch: how much they come in clumps."""
    out = np.zeros(n + _n(0.02))
    rate = np.broadcast_to(np.asarray(rate, float), n)
    amp = np.broadcast_to(np.asarray(amp, float), n)
    clump = np.exp(bunch * 1.6 * (wander(g, n, 14) - 0.5) * 2)
    bank = [_film(g, np.exp(g.u(np.log(tear[0]), np.log(tear[1]))), np.exp(g.u(np.log(bright[0]), np.log(bright[1])))) for _ in range(28)]
    pos = g.rng.exponential(1.0) / max(rate[0], 1) * 0.5
    while True:
        i = int(pos * SR)
        if i >= n:
            break
        a = amp[i] * np.exp(np.clip(g.rng.normal(0, uneven), -2.2, 1.5)) * clump[i] ** 0.5
        if a > 1e-4:
            place(out, bank[g.ui(0, len(bank) - 1)], i, a)
        r = max(rate[i] * clump[i], 2.0)
        pos += (0.25 + 0.75 * g.rng.exponential(1.0)) / r
    return out[:n]


_F = ((250, 880), (720, 2050), (1900, 3250), (3300, 4900), (5600, 7400))
_G = (0.8, 1.0, 0.85, 0.6, 0.4)
_Q = (6.0, 9.0, 9.0, 8.0, 6.0)


def mouth(x, c, size=1.0, wetq=1.0, raw=0.09, g=None):
    """The hollow the wet stuff moves in. c: 0 nearly closed (dark) to 1 open (bright). size > 1 is bigger, so lower.
    With g, each resonance also drifts by itself, as the shape of the hollow changes and not only its size."""
    n = len(x)
    c = np.clip(np.broadcast_to(np.asarray(c, float), n), 0, 1)
    y = x * raw
    for (a, b), g0, q in zip(_F, _G, _Q):
        f = a * (b / a) ** c / size
        if g is not None:
            f = f * wander(g, n, 11, 0.8, 1.22)
        y = y + tvres(x, f, f / (q * wetq)) * g0 * 3.2 * np.sqrt(q)
    return y


def tame(y, crest=4.2):
    """Rounds off the odd burst that jumps far above the rest: on headphones that is a click, not a squelch."""
    act = np.abs(y) > np.abs(y).max() * 0.01
    lvl = crest * np.sqrt(np.mean(y[act] ** 2)) + 1e-9
    return lvl * np.tanh(y / lvl)


def bub(g, f, tau, rise=0.6):
    """A bubble closing: short, rising, a little rough."""
    n = _n(min(tau * 7, 0.2))
    t = np.arange(n) / SR
    ph = 2 * np.pi * np.cumsum(f * (1 + rise * np.minimum(t / (tau * 4), 1))) / SR
    return np.sin(ph) * np.exp(-t / tau) * (1 - np.exp(-t / 0.0005))


def bubbles(g, n, count, lo, hi, env, amp=1.0):
    out = np.zeros(n)
    count = int(count)
    if count < 1:
        return out
    p = np.clip(np.broadcast_to(env, n), 0, None) + 1e-9
    for at in g.rng.choice(n, count, p=p / p.sum()):
        f = np.exp(g.u(np.log(lo), np.log(hi)))
        place(out, bub(g, f, g.u(2.2, 5) / f, g.u(0.3, 1.1)), at, amp * g.u(0.25, 1) * (800 / f) ** 0.4)
    return out


def lumps(g, n, rate, lo=0.05, hi=0.85, floor=0.18):
    """Thick stuff moves in lumps. Each one starts shut, opens as it squeezes through ('gwuh') and shrinks away.
    Gives the strength and the opening of the hollow together, because in real life they move together."""
    env, c = np.full(n, floor), np.full(n, lo + 0.15)
    pos = 0.0
    while int(pos * SR) < n:
        d = g.u(0.7, 1.5) / rate
        i = int(pos * SR)
        L = min(_n(d), n - i)
        k = np.arange(L) / _n(d)
        a = np.exp(np.clip(g.rng.normal(0, 0.45), -0.9, 0.6))
        up = g.u(0.08, 0.3)
        env[i:i + L] = floor + a * np.interp(k, [0, up, 1], [0.05, 1, 0.02]) ** 1.2
        from_, to = lo + g.u(0, 0.2), g.u(lo + 0.35, hi)
        shut = to - g.u(0.15, 0.5)
        if g.u(0, 1) < 0.25:
            from_, to = to, from_ + 0.1  # now and then it is pressed shut instead
            shut = to
        c[i:i + L] = np.interp(k, [0, g.u(0.35, 0.7), 1], [from_, to, max(shut, lo)])
        pos += d * g.u(0.75, 1.15)
    return lp(np.concatenate([np.full(500, env[0]), env]), 90, 1)[500:], np.clip(lp(np.concatenate([np.full(500, c[0]), c]), 60, 1)[500:], 0, 1)


def squelch_(g, dur, c, rate, env, size=1.0, film=0.35, bub_n=10, tear=(0.0003, 0.0016), bright=(2500, 9000), wetq=1.0, bunch=0.7):
    """The wet voice: bursts and a breath of fluid noise through the moving hollow, plus a few bubbles."""
    n = _n(dur)
    env = np.broadcast_to(np.asarray(env, float), n)
    x = events(g, n, rate, env, tear, bright, bunch=bunch)
    # fluid sliding between the bursts: noise that swells just as the film stretches
    grip = lp(np.abs(x), 40, 1)
    grip = grip / (grip.max() + 1e-9)
    x = x + g.pink(dur)[:n] * env * (0.25 + 0.75 * grip) * film
    y = mouth(x, c, size, wetq, g=g)
    return y + bubbles(g, n, g.rng.poisson(bub_n), 420 / size, 2400 / size, env, 0.5) if bub_n else y


def burst(g, f0, f1, open_s=0.012, ring=95.0, tear=0.0009, sharp=1.0, hollow=1.0):
    """The pop itself: skin tears, the hollow behind it speaks for a few milliseconds and its pitch jumps up."""
    n = _n(0.11)
    t = np.arange(n) / SR
    push = np.exp(-((t - 0.0007) / 0.00035) ** 2) * 2.2 + g.rng.standard_normal(n) * np.exp(-t / (tear * 2.2)) * 0.8
    f = f0 + (f1 - f0) * (1 - np.exp(-t / (open_s * 0.5)))
    y = tvres(push, f, ring * 0.62, 16) * 17.0
    y += tvres(push, f * g.u(2.2, 2.7), ring * 2.6, 16) * 6.0
    y += tvres(push, f * g.u(4.1, 5.0), ring * 5.0, 16) * 3.2
    skin = g.rng.standard_normal(n) * np.exp(-t / tear)
    skin = hp(lp(skin, 9500, 1), 1300, 1)
    y = y * hollow * 0.55 + skin * 0.4 * sharp
    return y * (1 - np.exp(-t / 0.00008))


def knock(g, f, tau):
    """The weight under it: skin bouncing back. Noise-driven, so it is a thud and not a beep."""
    n = _n(tau * 7)
    t = np.arange(n) / SR
    x = lp(g.rng.standard_normal(n), 500, 1) * np.exp(-t / 0.004) * 0.5 + np.exp(-((t - 0.002) / 0.0012) ** 2)
    return tvres(x, f * (1 + 0.7 * np.exp(-t / 0.012)), 1 / (np.pi * tau)) * 13 * (1 - np.exp(-t / 0.0008))


def near(y, side):
    """Puts a sound beside the head: the far ear hears it a touch later, softer and duller. side -1 left .. 1 right."""
    d = int(abs(side) * 0.00042 * SR)
    far = np.concatenate([np.zeros(d), y])[: len(y)] if d else y
    far = far * (1 - 0.35 * abs(side))
    if abs(side) > 0.1:
        far = lp(far, 9000 - 4500 * abs(side), 1)
    return np.array([far, y]) if side > 0 else np.array([y, far])


class Mix:
    def __init__(self, dur):
        self.x = np.zeros((2, _n(dur)))

    # Every part is brought to the same peak first, so gain says how tall it stands in the mix.
    def at(self, y, t=0.0, gain=1.0, side=0.0):
        s = near(y / (np.abs(y).max() + 1e-9), side)
        for c in range(2):
            place(self.x[c], s[c], _n(t) if t > 0 else 0, gain)

    def wide(self, make, t=0.0, gain=1.0):
        """Made separately for each ear."""
        two = [tame(make()), tame(make())]
        k = gain / (max(np.abs(y).max() for y in two) + 1e-9)
        for c in range(2):
            place(self.x[c], two[c], _n(t) if t > 0 else 0, k)

    def done(self, g, fin=0.0003, fout=0.04, room=0.05, drive=1.0):
        y = np.array([close(c) for c in self.x])
        # a tiny treated room, different in each ear, so it sits in front of you and not inside a pipe
        ir = make_ir(g.rng, 0.09, 0.0012, 0.5)
        pad = np.concatenate([y, np.zeros((2, _n(0.09)))], axis=1)
        wet = np.array([sg.fftconvolve(pad[c], ir[c])[: pad.shape[1]] for c in range(2)])
        y = pad * (1 - room) + wet * room * 1.6
        pk = np.abs(y).max() + 1e-9
        y = soft_clip(y / pk, 1.1 * drive)  # rounds the tallest spikes a little, as a close mic does
        return trim_tail(np.array([fade(c, fin, fout) for c in y]), -58)


def close(x):
    y = peaking(x, 160, 2.5, 0.8)
    y = peaking(y, 5200, -2.5, 1.1)
    y = lp(y, 11500, 1)
    return hp(y, 38, 2)


def flick(g, m, t0, t1, count, gain, lo=900, hi=3600):
    """Droplets flicking off to the sides."""
    for _ in range(count):
        f = np.exp(g.u(np.log(lo), np.log(hi)))
        y = np.zeros(_n(0.03))
        place(y, _film(g, g.u(0.0003, 0.0008), 8000), 0, 0.5)
        place(y, bub(g, f, g.u(2, 4) / f, 0.8), 0, 0.6)
        m.at(y, g.u(t0, t1), gain * g.u(0.25, 1), g.u(-1, 1))


# ------------------------------------------------------------------ pops
def _tail(g, d, size=1.0, big=1.0):
    """What follows a pop: the gunk comes through and settles. It opens, then closes again."""
    n = _n(d)
    k = np.arange(n) / n
    top = g.u(0.55, 0.95)
    peak = g.u(0.12, 0.4)
    c = np.interp(k, [0, peak, 1], [g.u(0.15, 0.4), top, g.u(0.05, 0.3)]) + wander(g, n, 14, -0.3, 0.3)
    env = np.interp(k, [0, 0.03, g.u(0.25, 0.45), 1], [0.3, 1, g.u(0.35, 0.65), 0]) ** 1.25
    rate = np.interp(k, [0, 0.2, 1], [g.u(150, 260), g.u(90, 170), g.u(22, 45)])
    return lambda: squelch_(g, d, c, rate, env, size, 0.3, 9 * d / 0.2 * big)


def pop(g):
    """Whitehead: skin tears, a short hollow 'pock', a little wet after it. Every take is built differently."""
    m = Mix(0.4)
    kind = g.ui(0, 3)
    f = g.u(560, 980)
    side = g.u(-0.25, 0.25)
    m.at(burst(g, f, f * g.u(1.5, 2.2), g.u(0.007, 0.016), g.u(75, 125), g.u(0.0006, 0.0012), [1.25, 0.8, 1.0, 1.1][kind], [0.8, 1.2, 1.0, 0.9][kind]), 0.0005, 1.0, side)
    m.at(knock(g, g.u(95, 150), g.u(0.012, 0.019)), 0.0005, g.u(0.16, 0.27), side)
    if kind == 2:  # it comes in two goes
        t2 = g.u(0.022, 0.05)
        m.at(burst(g, f * 1.35, f * 2.4, 0.008, 130, 0.0006, 1.0, 0.8), t2, g.u(0.45, 0.7), -side)
    if kind == 3:  # a splat
        flick(g, m, 0.01, 0.12, g.ui(3, 6), 0.35)
    d = g.u(0.1, 0.2)
    m.wide(_tail(g, d, g.u(0.8, 1.0)), 0.006, g.u(0.38, 0.6))
    return m.done(g, fout=0.03)


def wet_tail(g):
    """Laid under a pop as it plays, a new one each time, so no two pops are the same."""
    d = g.u(0.16, 0.42)
    m = Mix(d + 0.05)
    m.wide(_tail(g, d, g.u(0.85, 1.25), 1.3), 0, 1.0)
    if g.u(0, 1) < 0.4:
        flick(g, m, 0.03, d * 0.7, g.ui(1, 4), 0.4)
    return m.done(g, 0.003, 0.05)


def _again(g, m, f, side):
    """Sometimes it lets go in two or three tiny steps: 'tk-k'."""
    t = 0.0
    for _ in range(g.ui(0, 2) if g.u(0, 1) < 0.55 else 0):
        t += g.u(0.006, 0.024)
        q = f * g.u(0.75, 1.6)
        m.at(burst(g, q, q * g.u(1.1, 1.5), 0.005, g.u(180, 320), 0.0005, 0.8, 1.0), t, g.u(0.3, 0.75), np.clip(side + g.u(-0.5, 0.5), -1, 1))


def pop_small(g):
    """Milia and tiny ones: a firm little 'tk' with a pin-size wet end."""
    m = Mix(0.16)
    f = g.u(1250, 1950)
    side = g.u(-0.35, 0.35)
    m.at(burst(g, f, f * g.u(1.3, 1.7), 0.006, g.u(150, 230), g.u(0.0004, 0.0007), 0.95, 1.0), 0.0004, 1.0, side)
    _again(g, m, f, side)
    m.at(knock(g, g.u(190, 260), 0.007), 0.0004, 0.09, side)
    m.wide(_tail(g, g.u(0.04, 0.08), 0.62), 0.004, 0.35)
    return m.done(g, fout=0.02)


def pop_juicy(g):
    """Juicy pimple: it bursts, then it gushes in lumps."""
    m = Mix(0.95)
    f = g.u(390, 620)
    side = g.u(-0.2, 0.2)
    m.at(burst(g, f, f * g.u(1.6, 2.3), g.u(0.012, 0.02), g.u(60, 90), g.u(0.0009, 0.0016), 1.1, 1.1), 0.0005, 1.0, side)
    m.at(knock(g, g.u(80, 115), g.u(0.02, 0.028)), 0.0005, 0.23, side)
    for _ in range(g.ui(1, 2)):
        m.at(burst(g, f * g.u(1.2, 1.7), f * g.u(2.1, 2.9), 0.012, 110, 0.0009, 0.9, 0.9), g.u(0.03, 0.12), g.u(0.3, 0.55), g.u(-0.6, 0.6))
    d = g.u(0.42, 0.68)
    n = _n(d)
    k = np.arange(n) / n
    e, c = lumps(g, n, g.u(7, 11))
    env = np.interp(k, [0, 0.03, 0.4, 1], [0.4, 1, 0.65, 0]) * e
    m.wide(lambda: squelch_(g, d, c, 60 + 170 * env, env, g.u(1.05, 1.3), 0.45, 26), 0.008, 0.8)
    flick(g, m, 0.02, 0.3, g.ui(4, 8), 0.4)
    return m.done(g, fout=0.08, drive=1.15)


def extract_complete(g):
    """Deep bump: a heavy, low release and a thick slow ooze."""
    m = Mix(1.15)
    f = g.u(270, 380)
    m.at(burst(g, f, f * g.u(1.7, 2.3), 0.022, g.u(45, 65), g.u(0.0012, 0.002), 0.95, 1.2), 0.0005, 1.0, g.u(-0.2, 0.2))
    m.at(knock(g, g.u(62, 85), 0.035), 0.0005, 0.29)
    d = g.u(0.6, 0.85)
    n = _n(d)
    k = np.arange(n) / n
    e, c = lumps(g, n, g.u(4.5, 7), 0.02, 0.65)
    env = np.interp(k, [0, 0.05, 0.5, 1], [0.35, 1, 0.6, 0]) * e
    m.wide(lambda: squelch_(g, d, c, 45 + 110 * env, env, g.u(1.35, 1.6), 0.5, 22, (0.0005, 0.0022), (2000, 7000)), 0.012, 0.8)
    m.at(burst(g, f * 1.6, f * 2.6, 0.02, 90, 0.0012, 0.7, 1.0), g.u(0.1, 0.2), 0.45, g.u(-0.6, 0.6))
    flick(g, m, 0.05, 0.4, g.ui(2, 5), 0.3, 700, 2500)
    return m.done(g, fout=0.1, drive=1.15)


def pop_giant(g):
    """Giant pimple: a big hollow burst, a splash to both sides and a long lumpy gush."""
    m = Mix(1.8)
    f = g.u(210, 290)
    m.at(burst(g, f, f * 2.2, 0.03, 38, 0.002, 1.1, 1.3), 0.0005, 1.15)
    m.at(burst(g, f * 2.4, f * 4.2, 0.015, 85, 0.0012, 1.2, 1.0), 0.002, 0.7)
    m.at(knock(g, g.u(48, 60), 0.06), 0.0005, 0.36)
    d = g.u(1.15, 1.5)
    n = _n(d)
    k = np.arange(n) / n
    e, c = lumps(g, n, g.u(6, 9), 0.05, 0.95)
    env = np.interp(k, [0, 0.03, 0.35, 0.75, 1], [0.4, 1, 0.75, 0.35, 0]) * e
    m.wide(lambda: squelch_(g, d, c, 60 + 190 * env, env, g.u(1.2, 1.45), 0.55, 70), 0.01, 0.95)
    for j in range(g.ui(3, 5)):  # the rest of it comes in gulps
        m.at(burst(g, f * g.u(1.6, 2.6), f * g.u(3, 5), 0.018, 100, 0.0012, 0.9, 1.0), 0.09 + j * g.u(0.08, 0.17), g.u(0.3, 0.6), g.u(-0.9, 0.9))
    flick(g, m, 0.02, 0.7, g.ui(12, 20), 0.45)
    return m.done(g, fout=0.15, room=0.07, drive=1.3)


def pore_tick(g):
    """One pore letting go: a pin-size sticky tick."""
    m = Mix(0.07)
    f = np.exp(g.u(np.log(1100), np.log(3600)))
    m.at(burst(g, f, f * g.u(1.15, 1.5), 0.004, g.u(260, 420), g.u(0.0003, 0.0006), 0.75, 1.0), 0.0003, 1.0, g.u(-0.8, 0.8))
    _again(g, m, f, 0)
    m.wide(_tail(g, g.u(0.02, 0.04), 0.55), 0.002, 0.3)
    return m.done(g, fout=0.01, room=0.03)


# ------------------------------------------------------------------ squeezing and pulling
def squelch(g):
    """A wet squelch. It presses shut, sucks open, or does both."""
    d = g.u(0.2, 0.42)
    m = Mix(d + 0.05)
    n = _n(d)
    k = np.arange(n) / n
    way = [[0.15, 0.5, 0.9], [0.85, 0.45, 0.1], [0.2, 0.85, 0.2]][g.ui(0, 2)]
    c = np.interp(k, [0, 0.5, 1], way) + wander(g, n, 13, -0.25, 0.25)
    env = np.interp(k, [0, g.u(0.08, 0.3), 0.65, 1], [0, 1, g.u(0.5, 0.9), 0])
    r = g.u(90, 170)
    m.wide(lambda: squelch_(g, d, c, r * (0.5 + 0.8 * env), env, g.u(0.95, 1.3), 0.4, 12), 0, 1.0)
    if way[2] > 0.5:
        f = g.u(600, 1000)
        m.at(burst(g, f, f * 1.7, 0.008, 140, 0.0006, 0.7, 0.9), d * 0.93, 0.4, g.u(-0.5, 0.5))
    return m.done(g, 0.003, 0.05)


def squeeze(g):
    """Skin taking the pressure: a soft press, then slow sticky creaks as it tightens."""
    d = g.u(0.38, 0.6)
    m = Mix(d + 0.1)
    n = _n(d)
    k = np.arange(n) / n
    env = np.interp(k, [0, 0.18, 0.6, 1], [0, 1, 0.7, 0])
    c = np.interp(k, [0, 1], [0.35, 0.1]) + wander(g, n, 8, -0.12, 0.12)
    m.wide(lambda: squelch_(g, d, c, 34 + 50 * k, env, 1.45, 0.75, 4, (0.0006, 0.0024), (1500, 5000)), 0.004, 1.0)
    m.wide(lambda: lp(g.pink(d)[:n], 340, 2) * env, 0, 0.22)
    m.at(knock(g, g.u(80, 120), 0.018), 0.004, 0.16)
    return m.done(g, 0.012, 0.08)


def _loop(g, L, make, xf=0.6):
    chans = [tame(close(make()[: _n(L + xf)]), 3.8) for _ in range(2)]
    return np.array([loopify(c, _n(L), _n(xf)) for c in chans])


def squeeze_loop(g):
    """Pressure held: a low, slow creep that never quite repeats. The game turns it up as the pressure builds."""
    L, d = 7.0, 7.65
    n = _n(d)
    env, c = lumps(g, n, 3.4, 0.02, 0.55, 0.3)
    return _loop(g, L, lambda: squelch_(g, d, c, 34 * env, env, 1.4, 0.6, 14, (0.0006, 0.0024), (1500, 5500), bunch=0.9) + lp(g.pink(d)[:n], 300, 2) * env * 0.3)


def squeeze_bit(g):
    """One creak under the fingers. The game plays these as the pressure goes up."""
    d = g.u(0.05, 0.12)
    m = Mix(d + 0.03)
    n = _n(d)
    k = np.arange(n) / n
    a = g.u(0.1, 0.45)
    m.wide(lambda: squelch_(g, d, a + 0.25 * k, g.u(60, 130), np.interp(k, [0, 0.15, 1], [0, 1, 0]), g.u(1.1, 1.5), 0.35, 1.2, (0.0005, 0.002), (1800, 6000)), 0, 1.0)
    return m.done(g, 0.002, 0.02, room=0.03)


def stretch_loop(g):
    """The bed under a pull: thick and gluey. The small slips on top of it (stretch_bit) follow the hand."""
    L, d = 6.0, 6.65
    n = _n(d)
    env, c = lumps(g, n, 6.5, 0.1, 0.9, 0.28)
    return _loop(g, L, lambda: squelch_(g, d, c, 40 + 75 * env, env, 1.1, 0.5, 40, (0.0004, 0.0018), (2200, 8000), bunch=0.9))


def stretch_bit(g):
    """One slip of a sticky strand: it grips, stretches (the pitch climbs) and lets go with a wet tick."""
    d = g.u(0.05, 0.13)
    m = Mix(d + 0.08)
    n = _n(d)
    k = np.arange(n) / n
    a = g.u(0.15, 0.5)
    m.wide(lambda: squelch_(g, d, a + g.u(0.25, 0.5) * k ** 1.5, 110 + 120 * k, np.interp(k, [0, 0.75, 1], [0.15, 1, 0.5]), g.u(0.85, 1.15), 0.4, 1.5), 0, 0.8)
    f = g.u(900, 1900)
    m.at(burst(g, f, f * g.u(1.3, 1.7), 0.005, g.u(170, 280), 0.0005, 0.8, 0.9), d, 0.75, g.u(-0.5, 0.5))
    m.wide(_tail(g, 0.045, 0.75), d + 0.003, 0.35)
    return m.done(g, 0.003, 0.02, room=0.03)


def gunk_ooze(g):
    """Slow ooze: thick lumps pushing through a small hole."""
    d = g.u(0.8, 1.25)
    m = Mix(d + 0.1)
    n = _n(d)
    k = np.arange(n) / n
    e, c = lumps(g, n, g.u(4.5, 7.5), 0.05, 0.7)
    env = np.interp(k, [0, 0.2, 0.75, 1], [0, 0.8, 1, 0]) * e
    m.wide(lambda: squelch_(g, d, c, 35 + 90 * env, env, 1.25, 0.55, 24, (0.0005, 0.002), (2000, 7000)), 0, 1)
    return m.done(g, 0.02, 0.1)


def strand_pull(g):
    """One packed pore: a dry little 'tk' as the plug lets go, then a tiny wet end. Made to stack at 12 a second."""
    m = Mix(0.2)
    f = np.exp(g.u(np.log(750), np.log(2600)))
    side = g.u(-0.6, 0.6)
    m.at(burst(g, f, f * g.u(1.25, 1.7), g.u(0.004, 0.009), g.u(150, 260), g.u(0.0004, 0.0008), g.u(0.45, 0.9), 1.0), 0.0003, 1.0, side)
    _again(g, m, f, side)
    m.at(knock(g, g.u(170, 260), 0.008), 0.0003, 0.10, side)
    m.wide(_tail(g, g.u(0.045, 0.11), g.u(0.6, 0.85)), 0.004, g.u(0.25, 0.42))
    return m.done(g, fout=0.02, room=0.03)


def strand_long(g):
    """A long strand slides out: slow sticky slips that climb as it thins, then a soft wet pop."""
    d = g.u(0.34, 0.52)
    m = Mix(d + 0.25)
    n = _n(d)
    k = np.arange(n) / n
    jerk = 0.4 + 0.6 * wander(g, n, 13) ** 1.4 * 1.7
    env = np.interp(k, [0, 0.12, 0.85, 1], [0, 0.55, 1, 0.3]) * jerk
    c = np.clip(np.interp(k, [0, 1], [0.12, g.u(0.7, 0.95)]) + wander(g, n, 9, -0.12, 0.12), 0, 1)
    m.wide(lambda: squelch_(g, d, c, 55 + 110 * k * jerk, env, g.u(0.9, 1.1), 0.5, 9), 0.002, 0.7)
    f = g.u(620, 900)
    m.at(burst(g, f, f * g.u(1.7, 2.2), 0.01, g.u(90, 130), 0.0007, 0.9, 1.1), d, 0.95, g.u(-0.3, 0.3))
    m.at(knock(g, 120, 0.014), d, 0.16)
    m.wide(_tail(g, g.u(0.08, 0.14), 0.85), d + 0.005, 0.45)
    return m.done(g, 0.003, 0.05)


# ------------------------------------------------------------------ hairs, strips, patches
def _slide(g, d):
    """A hair sliding out of its root: a fine dry zip that climbs."""
    n = _n(d)
    k = np.arange(n) / n
    x = events(g, n, 260 + 900 * k ** 1.5, k ** 1.2 * 0.8 + 0.1, (0.00015, 0.0005), (4000, 10000), 0.6, 0.3)
    return mouth(x, 0.35 + 0.6 * k, 0.8, 0.8, raw=0.2)


def _hair(g, grip):
    m = Mix(0.45)
    t = 0.0
    if grip:
        f = g.u(3300, 4600)
        y = tvres(_film(g, 0.0005, 9000), f, 160) * 8 + tvres(_film(g, 0.0005, 9000), f * 1.52, 260) * 5
        m.at(np.concatenate([y, np.zeros(_n(0.02))]), 0, 0.16, g.u(-0.4, 0.4))
        t = g.u(0.05, 0.075)
    d = g.u(0.1, 0.17)
    m.wide(lambda: _slide(g, d), t, 0.5)
    f = g.u(850, 1350)
    m.at(burst(g, f, f * g.u(1.5, 2), 0.007, 140, 0.0006, 1.0, 1.0), t + d, 1.0, g.u(-0.3, 0.3))
    m.wide(_tail(g, g.u(0.06, 0.1), 0.7), t + d + 0.004, 0.4)
    return m.done(g, fout=0.03)


def hair_pull(g):
    return _hair(g, False)


def tweezer_pluck(g):
    return _hair(g, True)


def _peel(g, d, pace, size=1.0, slips=30):
    """Glue letting go: it holds, then slips, and each slip is a small tearing burst with its own body."""
    n = _n(d)
    pace = np.broadcast_to(np.asarray(pace, float), n)
    gate = np.zeros(n)
    pos = 0.0
    while True:
        i = int(pos * SR)
        if i >= n:
            break
        L = _n(g.u(0.006, 0.024))
        seg = np.arange(min(4 * L, n - i)) / L
        v = np.minimum(seg * 6, 1) * np.exp(-seg * 1.1) * np.exp(np.clip(g.rng.normal(0, 0.5), -1.2, 0.9))
        gate[i:i + len(v)] = np.maximum(gate[i:i + len(v)], v)
        pos += (0.35 + 0.65 * g.rng.exponential(1.0)) / (slips * max(pace[i], 0.15))
    e = gate * pace
    x = events(g, n, 120 + 750 * e, 0.1 * pace + e, (0.0002, 0.0009), (3000, 9000), 0.7, 0.2)
    x += g.pink(d)[:n] * e * 0.22
    return mouth(x, np.clip(0.3 + 0.35 * e + wander(g, n, 6, -0.15, 0.15), 0, 1), size, 0.75, raw=0.2)


def strip_peel(g):
    d = g.u(0.55, 0.85)
    m = Mix(d + 0.1)
    p = np.interp(np.arange(_n(d)) / _n(d), [0, 0.1, 0.9, 1], [0, 0.7, 1, 0])
    m.wide(lambda: _peel(g, d, p), 0, 1)
    return m.done(g, 0.008, 0.06)


def strip_peel_loop(g):
    L, d = 5.0, 5.65
    n = _n(d)
    p = wander(g, n, 2.5, 0.5, 1.0)

    def one():
        x = _peel(g, d, p, 1.05, 26)
        for _ in range(14):
            place(x, burst(g, g.u(900, 1900), g.u(1900, 2800), 0.005, 250, 0.0005, 0.6, 0.9), g.ui(0, n - 1), g.u(0.15, 0.4))
        return x
    return _loop(g, L, one)


def peel_bit(g):
    """One slip of the glue. The game plays these with the hand, so a slow peel crackles slowly."""
    d = g.u(0.03, 0.085)
    m = Mix(d + 0.04)
    n = _n(d)
    k = np.arange(n) / n
    e = np.interp(k, [0, 0.12, 1], [0.1, 1, 0])
    m.wide(lambda: mouth(events(g, n, 200 + 600 * e, e, (0.0002, 0.0008), (3000, 9000), 0.7, 0.2) + g.pink(d)[:n] * e * 0.2, g.u(0.2, 0.6) + 0.2 * k, g.u(0.85, 1.2), 0.8, raw=0.2), 0, 0.9)
    if g.u(0, 1) < 0.45:  # a pore comes with it
        f = g.u(1000, 2000)
        m.at(burst(g, f, f * 1.4, 0.005, 240, 0.0004, 0.7, 1.0), g.u(0.005, d), 0.7, g.u(-0.7, 0.7))
    return m.done(g, 0.001, 0.015, room=0.03)


def strip_rip(g):
    """The strip comes free: the last glue runs, a handful of pores pop, the sheet flaps loose."""
    m = Mix(0.8)
    d = g.u(0.2, 0.3)
    k = np.arange(_n(d)) / _n(d)
    m.wide(lambda: _peel(g, d, 0.45 + 0.75 * k ** 1.5, 1.0, 55), 0, 0.8)
    for _ in range(g.ui(7, 12)):
        f = g.u(800, 2000)
        m.at(burst(g, f, f * g.u(1.3, 1.7), 0.006, 190, 0.0006, 0.8, 1.0), g.u(d * 0.35, d + 0.09), g.u(0.25, 0.65), g.u(-1, 1))
    f = g.u(380, 560)
    m.at(burst(g, f, f * 1.9, 0.014, 80, 0.001, 1.0, 1.1), d, 0.95)
    m.at(knock(g, 95, 0.02), d, 0.20)
    n2 = _n(0.22)
    k2 = np.arange(n2) / n2
    m.wide(lambda: bp(g.pink(0.22)[:n2], 250, 1800, 1) * np.exp(-k2 * 5) * (0.5 + 0.5 * np.cos(2 * np.pi * 19 * k2 * 0.22)) * 0.5, d + 0.01, 0.5)
    m.wide(_tail(g, 0.16, 0.9), d + 0.006, 0.4)
    return m.done(g, 0.002, 0.08)


def strip_haul(g):
    """The peeled strip turned over to show what is on it: stiff wet paper flexing, bits still sticking."""
    d = g.u(1.0, 1.3)
    m = Mix(d + 0.1)
    n = _n(d)
    k = np.arange(n) / n
    bend = np.interp(k, [0, 0.15, 0.4, 0.55, 0.8, 1], [0, 1, 0.25, 0.8, 0.2, 0])

    def paper():
        x = events(g, n, 25 + 170 * bend, bend, (0.0003, 0.0012), (2500, 8000), 1.0, 0.8)
        return mouth(x, wander(g, n, 5, 0.35, 0.8), 1.15, 0.55, raw=0.25) + bp(g.pink(d)[:n], 300, 2600, 1) * bend * 0.12
    m.wide(paper, 0, 1.0)
    for _ in range(g.ui(4, 7)):
        m.at(burst(g, g.u(1100, 2000), g.u(2000, 2800), 0.005, 260, 0.0004, 0.7, 0.9), g.u(0.05, d * 0.85), g.u(0.12, 0.3), g.u(-0.9, 0.9))
    return m.done(g, 0.01, 0.1)


def patch_peel(g):
    """A gel patch: rubbery stretch, then it lets go with a wet pop."""
    m = Mix(0.7)
    d = g.u(0.26, 0.38)
    n = _n(d)
    k = np.arange(n) / n
    m.wide(lambda: _peel(g, d, 0.25 + 0.7 * k, 1.25, 26) * 0.6 + squelch_(g, d, 0.15 + 0.6 * k, 45 + 90 * k, 0.2 + 0.8 * k, 1.2, 0.4, 5) * 0.8, 0, 0.7)
    f = g.u(480, 700)
    m.at(burst(g, f, f * 2, 0.013, 85, 0.0009, 0.95, 1.1), d, 1.1, g.u(-0.2, 0.2))
    m.at(knock(g, 105, 0.018), d, 0.16)
    m.wide(_tail(g, 0.13, 0.95), d + 0.006, 0.5)
    return m.done(g, 0.004, 0.05)


# ------------------------------------------------------------------ vacuum
def vacuum_slurp(g):
    """Sucked up the nozzle: a tightening slurp, then a 'thup' up the tube."""
    d = g.u(0.17, 0.32)
    m = Mix(d + 0.25)
    n = _n(d)
    k = np.arange(n) / n
    env = np.interp(k, [0, 0.7, 1], [0.12, 1, 0.5]) * (0.5 + 0.7 * wander(g, n, 15))
    c = np.clip(0.08 + 0.8 * k ** 1.4 + wander(g, n, 11, -0.1, 0.1), 0, 1)
    m.wide(lambda: squelch_(g, d, c, 90 + 160 * k, env, 1.05, 1.0, 9), 0, 0.8)
    _thup(g, m, d * 0.98, g.u(420, 640), 1.0)
    return m.done(g, 0.004, 0.04)


def _thup(g, m, t, f, gain):
    """Something small hitting the inside of a glass tube."""
    side = g.u(-0.3, 0.3)
    m.at(burst(g, f, f * g.u(1.9, 2.6), 0.013, g.u(65, 100), 0.0008, 0.55, 1.2), t, gain, side)
    y = np.concatenate([_film(g, 0.0008, 6000), np.zeros(_n(0.05))])
    h = g.u(2100, 3100)
    m.at(tvres(y, h, 55) * 5 + tvres(y, h * 1.63, 90) * 3, t + 0.006, gain * 0.22, side)


def pore_suck(g):
    """One strand shooting into the vacuum glass: 'thp'. Made to stack at 10 a second."""
    m = Mix(0.22)
    d = g.u(0.022, 0.05)
    n = _n(d)
    k = np.arange(n) / n
    m.wide(lambda: squelch_(g, d, 0.25 + 0.6 * k, 200, k ** 0.7, 0.85, 1.1, 1), 0, 0.7)
    _thup(g, m, d, g.u(720, 1150), 1.0)
    m.wide(_tail(g, 0.035, 0.7), d + 0.008, 0.25)
    return m.done(g, 0.002, 0.02, room=0.03)


def vacuum_empty(g):
    """The full glass emptied onto a tissue: a slide, then a soft wet flop."""
    d = g.u(0.2, 0.3)
    m = Mix(0.95)
    n = _n(d)
    k = np.arange(n) / n
    m.wide(lambda: squelch_(g, d, 0.6 - 0.45 * k, 60 + 90 * k, k ** 1.2, 1.25, 0.6, 6), 0, 0.6)
    m.at(knock(g, g.u(80, 105), 0.028), d, 0.34)
    m.at(burst(g, g.u(330, 430), g.u(520, 640), 0.02, 130, 0.002, 0.45, 1.0), d, 0.7)
    m.wide(lambda: _tail(g, g.u(0.3, 0.42), 1.35, 1.6)(), d + 0.004, 0.7)
    m.at(knock(g, 120, 0.016), d + g.u(0.12, 0.18), 0.14, g.u(-0.4, 0.4))
    return m.done(g, 0.006, 0.08)


# ------------------------------------------------------------------ swabs, tissue, blood, closing
def _fibre(g, d, e, lo=0.25, hi=0.7, damp=0.0):
    """Paper or cotton moving on skin: soft, dense and dull, never hissy."""
    n = _n(d)
    x = events(g, n, 180 + 900 * e, e, (0.0003, 0.0011), (1800, 5500), 0.55, 0.3)
    y = mouth(x, wander(g, n, 8, lo, hi), 1.1, 0.45, raw=0.3) * 0.5 + bp(g.pink(d)[:n], 180, 1500, 1) * e * 0.22
    if damp:
        y += squelch_(g, d, wander(g, n, 7, 0.1, 0.55), 20 + 60 * e, e, 1.2, 0.3, 4) * damp
    return lp(y, 7500, 1)


def swab_press(g):
    d = g.u(0.2, 0.32)
    m = Mix(d + 0.1)
    e = np.interp(np.arange(_n(d)) / _n(d), [0, 0.25, 1], [0, 1, 0])
    m.wide(lambda: _fibre(g, d, e, 0.1, 0.45, 0.35), 0, 1)
    m.at(knock(g, g.u(90, 130), 0.015), 0.004, 0.16)
    return m.done(g, 0.005, 0.05)


def swab_roll(g):
    """Rolling pressure under the swabs: cotton on the outside, a wet squish inside."""
    d = g.u(0.22, 0.38)
    m = Mix(d + 0.1)
    n = _n(d)
    k = np.arange(n) / n
    e = np.interp(k, [0, 0.35, 1], [0, 1, 0])
    a = g.u(0.15, 0.4)
    c = np.clip(np.interp(k, [0, 0.5, 1], [a, a + g.u(0.2, 0.45), a]) + wander(g, n, 9, -0.1, 0.1), 0, 1)
    m.wide(lambda: _fibre(g, d, e, 0.1, 0.4) * 0.35 + squelch_(g, d, c, 45 + 90 * e, e, g.u(1.1, 1.35), 0.4, 8), 0, 1)
    return m.done(g, 0.008, 0.05)


def tissue_touch(g):
    d = g.u(0.09, 0.13)
    m = Mix(d + 0.06)
    e = np.interp(np.arange(_n(d)) / _n(d), [0, 0.08, 1], [0, 1, 0]) ** 1.3
    m.wide(lambda: _fibre(g, d, e, 0.25, 0.6), 0, 1)
    m.at(knock(g, g.u(130, 180), 0.012), 0.001, 0.20, g.u(-0.3, 0.3))
    return m.done(g, 0.002, 0.03)


def tissue_loop(g):
    """Wiping: soft paper and a little damp. Volume and speed follow the hand."""
    L, d = 5.0, 5.65
    n = _n(d)
    e = wander(g, n, 5, 0.45, 1.0)
    return _loop(g, L, lambda: _fibre(g, d, e, 0.2, 0.65, 0.3))


def tissue_lift(g):
    """The tissue comes away: a small sticky un-stick."""
    d = g.u(0.2, 0.32)
    m = Mix(d + 0.15)
    n = _n(d)
    k = np.arange(n) / n
    e = np.interp(k, [0, 0.5, 1], [0.1, 1, 0.2])
    m.wide(lambda: _peel(g, d, e * 0.8, 1.15, 34) * 0.6 + _fibre(g, d, e, 0.25, 0.6) * 0.6, 0, 1)
    f = g.u(700, 1000)
    m.at(burst(g, f, f * 1.7, 0.009, 150, 0.0006, 0.6, 0.9), d * 0.9, 0.5, g.u(-0.4, 0.4))
    return m.done(g, 0.004, 0.05)


def blood_bead(g):
    """Blood welling up in the hole: low, small and soft."""
    d = g.u(0.26, 0.36)
    m = Mix(d + 0.1)
    n = _n(d)
    k = np.arange(n) / n
    e = np.interp(k, [0, 0.4, 1], [0, 1, 0]) ** 1.2
    m.wide(lambda: lp(squelch_(g, d, 0.05 + 0.4 * k, 26 + 24 * k, e, 1.5, 0.5, 5, (0.0006, 0.0022), (1200, 4000)), 3200, 1), 0, 1)
    f = g.u(330, 470)
    m.at(bub(g, f, 0.011, 0.7), d * g.u(0.45, 0.65), 0.4, g.u(-0.3, 0.3))
    return m.done(g, 0.012, 0.08)


def hole_close(g):
    """A hole closing under foam or serum: skin drawing together, 'mwp', and foam bubbles going out."""
    m = Mix(0.65)
    d = g.u(0.13, 0.19)
    n = _n(d)
    k = np.arange(n) / n
    m.wide(lambda: squelch_(g, d, 0.75 - 0.7 * k, 150 - 80 * k, np.interp(k, [0, 0.2, 1], [0.2, 1, 0.1]), 1.15, 0.5, 5), 0, 0.75)
    f = g.u(520, 720)
    m.at(burst(g, f * 1.5, f * 0.75, 0.02, 80, 0.0008, 0.35, 1.0), d * 0.85, 0.85, g.u(-0.2, 0.2))
    b = 0.4
    nb = _n(b)
    kb = np.arange(nb) / nb
    fz = np.interp(kb, [0, 0.1, 1], [0, 1, 0]) ** 1.6
    m.wide(lambda: mouth(events(g, nb, 25 + 260 * fz, fz, (0.0002, 0.0006), (4000, 9000), 0.8, 0.3), 0.75, 0.75, 0.8, raw=0.15) * 0.4 + bubbles(g, nb, 14, 900, 2800, fz, 0.35), d * 0.8, 0.35)
    return m.done(g, 0.002, 0.08, room=0.08)


def count_milestone(g):
    """Fifty out: two soft felt-mallet notes, quieter than any pop."""
    m = Mix(0.75)
    for i, f in enumerate((587.33, 880.0)):
        n = _n(0.42)
        t = np.arange(n) / SR
        y = sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t / tau) for r, a, tau in ((1, 1, 0.13), (2.0, 0.18, 0.07), (3.93, 0.1, 0.025)))
        y = y * (1 - np.exp(-t / 0.002)) + lp(g.rng.standard_normal(n), 900, 2) * np.exp(-t / 0.006) * 0.25
        m.at(y, i * 0.085, 0.8 + 0.2 * i, (-0.25, 0.25)[i])
    return m.done(g, 0.001, 0.15, room=0.12)
