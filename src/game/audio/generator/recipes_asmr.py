"""Close-mic ASMR recipes (v2). Built from granular noise textures, friction models and
noise-excited resonators instead of pure tones, so they sound tactile and physical rather than
'beepy'. These replace the first-pass towel, pop, squeeze, vacuum, brush, foam and cream sounds and
add the new ASMR layers (skin, gloves, tweezers, caps, mist, cotton, dropper)."""
import numpy as np
import scipy.signal as sg
from dsp import (SR, lp, hp, bp, reso, peaking, expdec, adsr, place, fade, loopify, trim_tail,
                 reverb, circ, end_fade)


# =====================================================================
# Building blocks
# =====================================================================
def _kernels(g, lo, hi, glen, k=8):
    ks = []
    for i in range(k):
        fc = np.exp(np.log(lo) + (np.log(hi) - np.log(lo)) * (i + g.u(0, 1)) / k)
        L = max(8, int(g.u(*glen) * SR))
        nz = g.rng.standard_normal(L + 64)
        lo_f, hi_f = fc / 1.5, min(fc * 1.5, SR * 0.45)
        y = bp(nz, lo_f, hi_f, 2)[64:]
        y *= np.hanning(L)
        y /= np.sqrt(np.sum(y ** 2)) + 1e-9
        ks.append(y)
    return ks


def grains(g, dur, rate, lo, hi, glen=(0.0006, 0.003), amp_sigma=0.8, circular=False, k=8):
    """Granular crackle: Poisson grains of band-limited noise. rate = events/s (number or per-sample array).
    Fabric fibres, tacky wet skin, foam fizz, bristles all come from this with different settings."""
    n = g.n(dur)
    rate_arr = np.full(n, float(rate)) if np.isscalar(rate) else np.asarray(rate, float)[:n]
    rmax = max(float(rate_arr.max()), 1e-6)
    count = g.rng.poisson(rmax * dur)
    pos = g.rng.integers(0, n, count)
    keep = g.rng.uniform(0, 1, count) < rate_arr[pos] / rmax
    pos = pos[keep]
    amps = np.exp(np.clip(g.rng.normal(0, amp_sigma, len(pos)), -2 * amp_sigma, 1.2 * amp_sigma)) * g.rng.choice([-1, 1], len(pos))
    ks = _kernels(g, lo, hi, glen, k)
    which = g.rng.integers(0, len(ks), len(pos))
    out = np.zeros(n)
    for i, kern in enumerate(ks):
        imp = np.zeros(n)
        sel = which == i
        np.add.at(imp, pos[sel], amps[sel])
        if circular:
            y = sg.fftconvolve(imp, kern)
            y[: len(y) - n] += y[n:]
            out += y[:n]
        else:
            out += sg.fftconvolve(imp, kern)[:n]
    return out * 0.12


def friction(g, dur, speed, lo=120, hi=2200, crackle=1.0, grain_lo=700, grain_hi=4200):
    """Fingertip / pad sliding on skin: soft broadband rub whose brightness and grit follow speed (0..1)."""
    n = g.n(dur)
    sp = np.clip(np.asarray(speed, float)[:n], 0, 1)
    base = g.pink(dur)
    # brightness follows speed: crossfade a dark and a brighter band
    dark = bp(base, lo, lo * 6, 2)
    bright = bp(base, lo * 3, hi, 2)
    rub = dark * (0.4 + 0.6 * sp) + bright * sp ** 1.3
    rub *= sp ** 0.8
    gr = grains(g, dur, 150 + 2600 * sp, grain_lo, grain_hi, glen=(0.0005, 0.002), amp_sigma=0.9)
    return rub * 0.25 + gr * crackle * sp


def tacky(g, dur, rate0, rate1=0.0, lo=1500, hi=6500, shape=2.0):
    """Sticky / moist micro-clicks whose density falls from rate0 to rate1 (wet skin, cream, gunk)."""
    n = g.n(dur)
    tt = np.arange(n) / n
    r = rate1 + (rate0 - rate1) * (1 - tt) ** shape
    return grains(g, dur, r, lo, hi, glen=(0.0004, 0.0016), amp_sigma=0.9)


def rclick(g, freqs, bws, amps=None, exc=0.0012, length=0.08):
    """Noise-excited resonator click (plastic caps, metal tips, pump clicks)."""
    e = g.noise(exc) * np.hanning(g.n(exc))
    x = np.zeros(g.n(length))
    x[: len(e)] = e
    out = np.zeros_like(x)
    amps = amps or [1.0] * len(freqs)
    for f, bw, a in zip(freqs, bws, amps):
        out += reso(x, f * g.u(0.97, 1.03), bw) * a
    out = end_fade(out, 0.3)
    return out / (np.max(np.abs(out)) + 1e-9)


def body_thump(g, f=160, decay=0.03, length=0.15):
    """Soft low 'thump' (noise-excited, not a sine) for contact weight."""
    e = lp(g.noise(0.01), 600, 2) * np.hanning(g.n(0.01))
    x = np.zeros(g.n(length))
    x[: len(e)] = e
    return reso(x, f, 1.0 / (np.pi * decay)) * 8 + lp(x, 400) * 0.5


def closemic(g, x, room=0.05):
    """Close-microphone colour: warm proximity lows, softened presence, no fizzy top, tiny booth."""
    y = peaking(x, 180, 3.0, 0.8)
    y = peaking(y, 3200, -2.5, 1.0)
    y = lp(y, 10500, 1)
    y = hp(y, 40, 2)
    if room > 0:
        y = reverb(y, g.rng, rt60=0.14, mix=room, predelay=0.002, damp=0.6)
    return y


def env_curve(n, points):
    """Piecewise-linear envelope from (time_fraction, value) pairs."""
    xs = np.array([p[0] for p in points]) * (n - 1)
    return np.interp(np.arange(n), xs, [p[1] for p in points])


def stroke_speed(n, ease=1.6):
    """Bell-shaped speed profile of one hand stroke."""
    return np.sin(np.pi * np.arange(n) / n) ** ease


def done(g, x, fin=0.003, fout=0.04, room=0.05):
    return trim_tail(fade(closemic(g, x, room), fin, fout), -66)


# =====================================================================
# Towel and steam
# =====================================================================
def fabric(g, dur, density_env, lo=900, hi=5500, soft=1.0):
    """Terry cloth: dense fibre crackle (granular) over a muffled cloth swish."""
    n = g.n(dur)
    d = np.asarray(density_env)[:n]
    fib = grains(g, dur, 300 + 5000 * d, lo, hi, glen=(0.0004, 0.0018), amp_sigma=0.7)
    swish = bp(g.pink(dur), 200, 1600, 2) * (0.25 + 0.75 * d)
    return lp(fib * d * 0.9, 6500 * soft, 2) + swish * 0.18


def towel_press(g):
    """Warm towel laid over the face: soft padded 'fwump' of air, fibres settling, a hint of damp."""
    dur = g.u(0.75, 0.95)
    n = g.n(dur)
    out = np.zeros(n + g.n(0.2))
    air = lp(g.noise(0.3), g.u(220, 300), 2) * adsr(g.n(0.3), 0.02, 0.06, 0.35, 0.18)
    place(out, air * 1.3, 0)
    place(out, body_thump(g, g.u(120, 170), 0.04) * 0.5, int(0.012 * SR))
    dens = env_curve(n, [(0, 0), (0.03, 1.0), (0.18, 0.55), (0.6, 0.18), (1, 0)])
    place(out, fabric(g, dur, dens, 800, 4800, soft=0.85) * 0.7, int(0.01 * SR))
    place(out, lp(tacky(g, 0.4, 90, 0, 900, 3000), 4000) * 0.25, int(0.05 * SR))
    return done(g, out, 0.006, 0.12)


def towel_pat(g):
    """Two or three gentle pats of the towel against the cheeks."""
    out = np.zeros(g.n(1.0))
    t = 0.0
    for i in range(g.ui(2, 3)):
        d = g.u(0.18, 0.24)
        n = g.n(d)
        p = lp(g.noise(0.12), g.u(260, 380), 2) * adsr(g.n(0.12), 0.006, 0.03, 0.3, 0.07)
        place(out, p * g.u(0.8, 1.0), int(t * SR))
        place(out, fabric(g, d, env_curve(n, [(0, 0), (0.05, 0.9), (0.4, 0.2), (1, 0)]), 900, 4500, 0.8) * 0.45, int(t * SR))
        t += d + g.u(0.08, 0.16)
    return done(g, out[: g.n(t + 0.2)], 0.004, 0.08)


def towel_lift(g):
    """Peeling the warm towel off the skin: fibres releasing, a soft damp unstick, a little air."""
    dur = g.u(0.55, 0.75)
    n = g.n(dur)
    out = np.zeros(n + g.n(0.2))
    dens = env_curve(n, [(0, 0), (0.2, 0.5), (0.55, 1.0), (0.85, 0.35), (1, 0)])
    place(out, fabric(g, dur, dens, 900, 5200, soft=0.9) * 0.65, 0)
    place(out, tacky(g, dur * 0.7, 30, 220, 1200, 4200, shape=0.5) * 0.35, int(0.1 * SR))
    air = lp(g.noise(dur), 450, 2) * np.sin(np.pi * np.arange(n) / n) ** 2 * 0.25
    place(out, air, 0)
    return done(g, out, 0.02, 0.1)


def towel_wring(g):
    """Twisting the wet towel over a basin: fibre creak in pulses, then water running out and dripping."""
    tw = g.u(0.8, 1.0)
    n = g.n(tw)
    out = np.zeros(g.n(2.0))
    pulses = (0.5 + 0.5 * np.sin(2 * np.pi * g.u(5, 7) * np.arange(n) / SR)) ** 2
    dens = pulses * stroke_speed(n, 1.2)
    place(out, fabric(g, tw, dens, 700, 4200, soft=0.8) * 0.7, 0)
    # water squeezed out: a short rush then thinning trickle (noise + low bubbles, not tonal beeps)
    wd = 1.1
    wn = g.n(wd)
    wenv = env_curve(wn, [(0, 0), (0.08, 1.0), (0.4, 0.55), (1, 0)])
    rush = lp(bp(g.pink(wd), 300, 5000, 2), 3500, 2) * wenv * 0.35
    bub = lp(g.bubble_stream(wd, 140, 250, 1100, amp_sigma=0.5, circular=False, amp=0.18), 2000) * wenv
    place(out, rush + bub, int(0.3 * SR))
    for _ in range(g.ui(2, 4)):
        place(out, lp(g.bubble(g.u(500, 900), g.u(0.05, 0.12)), 2500), int(g.u(1.35, 1.8) * SR))
    return done(g, out, 0.02, 0.15, room=0.08)


def steam(g):
    """Steam rising from the warm towel: a breathy, soft whisper that swells and fades."""
    dur = g.u(1.8, 2.4)
    n = g.n(dur)
    turb = 1 + 0.35 * lp(g.noise(dur), 3, 2) * 6
    air = lp(hp(g.pink(dur), 600, 2), 4500, 2) * np.clip(turb, 0.4, 1.8)
    breath = lp(g.pink(dur), 420, 2) * 0.5
    x = (air + breath) * np.sin(np.pi * np.arange(n) / n) ** 2
    return fade(closemic(g, x * 0.15, 0.03), 0.08, 0.3)


def steam_loop(g):
    L, xf = 6.0, 0.8
    dur = L + xf
    turb = np.clip(1 + 0.3 * lp(g.noise(dur), 2.5, 2) * 6, 0.5, 1.6)
    x = lp(hp(g.pink(dur), 600, 2), 4200, 2) * turb + lp(g.pink(dur), 400, 2) * 0.45
    return loopify(x * 0.12, g.n(L), g.n(xf))


# =====================================================================
# Extraction
# =====================================================================
def pop(g, small=False):
    """Satisfying, clean release: a tight wet 'tsk', a soft cavity knock and a sticky tail. No beeps."""
    out = np.zeros(g.n(0.45))
    pre = g.n(g.u(0.01, 0.03))
    # pressure just before release: tiny skin strain crackle
    place(out, tacky(g, 0.03, 900, 300, 1200, 4000, 0.5) * 0.15, 0)
    f = g.u(1500, 2600) * (1.4 if small else 1.0)
    click = rclick(g, [f, f * 1.85, f * 3.1], [f * 0.22, f * 0.35, f * 0.5], [1.0, 0.45, 0.2], exc=0.0005, length=0.05)
    place(out, click * (0.45 if small else 0.55), pre)
    if not small:
        place(out, body_thump(g, g.u(170, 260), g.u(0.015, 0.025), 0.1) * 0.55, pre)
    # wet sticky tail: dense right after, thinning out
    td = g.u(0.12, 0.22) * (0.6 if small else 1.0)
    place(out, tacky(g, td, 1100 if not small else 700, 0, 1500, 5500, 1.8) * 1.2, pre + g.n(0.004))
    return done(g, out, 0.0005, 0.03, room=0.06)


def pop_small(g):
    return pop(g, small=True)


def squelch(g):
    """Soft sticky squelch: viscous push with tacky crackle, low and close."""
    dur = g.u(0.3, 0.5)
    n = g.n(dur)
    env = env_curve(n, [(0, 0), (0.1, 1), (0.5, 0.6), (1, 0)])
    visc = lp(g.pink(dur), g.u(500, 800), 2) * env * (0.6 + 0.4 * np.abs(lp(g.noise(dur), 18, 1)) * 4)
    out = visc * 0.5 + tacky(g, dur, 2200, 100, 900, 5000, 1.0) * 0.6 * env
    place(out, body_thump(g, g.u(140, 220), 0.02, 0.1)[: n] * 0.25, 0)
    return done(g, out, 0.004, 0.05)


def squeeze(g):
    """Pressure building with the extractor: skin strain, slow tacky crackle that tightens. No buzz."""
    dur = g.u(0.7, 1.1)
    n = g.n(dur)
    sp = env_curve(n, [(0, 0), (0.6, 0.6), (0.92, 1.0), (1, 0.2)])
    rub = friction(g, dur, sp * 0.5, 100, 1400, crackle=0.4, grain_lo=500, grain_hi=2500)
    strain = grains(g, dur, 80 + 900 * sp, 700, 2600, glen=(0.001, 0.004), amp_sigma=0.6) * sp
    out = rub * 0.8 + strain * 0.6 + tacky(g, dur, 40, 300, 1500, 5000, 0.4) * 0.3 * sp
    return done(g, out, 0.02, 0.06)


def squeeze_loop(g):
    L, xf = 4.0, 0.4
    dur = L + xf
    n = g.n(dur)
    sp = 0.55 + 0.15 * np.sin(2 * np.pi * 0.5 * np.arange(n) / SR)
    x = friction(g, dur, sp * 0.5, 100, 1400, 0.4, 500, 2500) * 0.8
    x += grains(g, dur, 500, 700, 2600, glen=(0.001, 0.004), amp_sigma=0.6) * sp * 0.6
    x += tacky(g, dur, 160, 160, 1500, 5000) * 0.2
    x = closemic(g, x, 0)
    return loopify(x, g.n(L), g.n(xf))


def gunk_ooze(g):
    """Slow, satisfying extrusion (subtle): a viscous creep with fine sticky crackle, 0.8-1.3 s."""
    dur = g.u(0.8, 1.3)
    n = g.n(dur)
    env = env_curve(n, [(0, 0), (0.15, 0.7), (0.7, 1.0), (1, 0)])
    creep = lp(g.pink(dur), g.u(350, 600), 2) * env
    crack = tacky(g, dur, 900, 900, 1200, 4500) * env
    out = creep * 0.45 + crack * 0.5
    return done(g, out, 0.02, 0.08)


def extract_complete(g):
    """Extraction finished: a last viscous release, a clean pop, then a quiet sticky settle."""
    out = np.zeros(g.n(0.9))
    place(out, gunk_ooze(g)[: g.n(0.35)] * 0.7, 0)
    place(out, pop(g) * 1.0, g.n(0.3))
    return trim_tail(out)


def pore_tick(g):
    """A single pore clearing: tiny wet tick."""
    f = g.u(2500, 4200)
    x = rclick(g, [f, f * 2.1], [f * 0.3, f * 0.5], [1, 0.3], exc=0.0003, length=0.03) * 0.6
    x = np.concatenate([x, np.zeros(g.n(0.04))])
    place(x, tacky(g, 0.03, 900, 0, 2500, 7000) * 0.3, g.n(0.002))
    return done(g, x, 0.0002, 0.01, room=0.03)


def hair_pull(g):
    """Ingrown hair coming free: a short fine friction zip and a tiny snap."""
    d = g.u(0.06, 0.1)
    n = g.n(d)
    out = np.zeros(n + g.n(0.12))
    z = grains(g, d, 1500 + 9000 * (np.arange(n) / n) ** 2, 1500, 6000, glen=(0.0003, 0.001))
    place(out, z * 0.5, 0)
    f = g.u(2200, 3200)
    place(out, rclick(g, [f, f * 1.7], [f * 0.3, f * 0.4], exc=0.0004, length=0.04) * 0.6, n)
    return done(g, out, 0.002, 0.02)


# =====================================================================
# Vacuum
# =====================================================================
def _airflow(g, dur, intensity=1.0):
    """Air rushing through a small nozzle: noise through soft tube resonances, gently turbulent."""
    base = g.pink(dur)
    tube = sum(reso(base, f, bw) * a for f, bw, a in [(620, 260, 1.0), (1240, 420, 0.6), (2300, 800, 0.4)])
    turb = np.clip(1 + 0.25 * lp(g.noise(dur), 6, 2) * 6, 0.5, 1.6)
    return (lp(tube, 4500, 2) * 0.8 + lp(base, 300, 2) * 0.2) * turb * intensity


def _motor(g, dur, f0=118.0):
    """Quiet, smooth motor hum: few harmonics, low-passed, no buzz."""
    tt = np.arange(g.n(dur)) / SR
    ph = 2 * np.pi * f0 * tt
    m = np.sin(ph) + 0.35 * np.sin(2 * ph + 0.3) + 0.12 * np.sin(3 * ph + 1.1)
    return lp(m, 380, 2) * 0.05


def vacuum_loop(g):
    L, xf = 4.0, 0.5
    dur = L + xf
    x = _airflow(g, dur) + _motor(g, dur)
    x = closemic(g, x * 0.35, 0)
    return loopify(x, g.n(L), g.n(xf))


def vacuum_start(g):
    dur = 0.7
    n = g.n(dur)
    ramp = 1 - np.exp(-np.arange(n) / SR / 0.18)
    x = _airflow(g, dur) * ramp + _motor(g, dur) * ramp
    place(x, rclick(g, [1800, 3100], [400, 700], exc=0.0006, length=0.04) * 0.35, 0)
    return fade(closemic(g, x * 0.35, 0), 0.001, 0.12)


def vacuum_stop(g):
    dur = 0.8
    n = g.n(dur)
    ramp = np.exp(-np.arange(n) / SR / 0.2)
    x = (_airflow(g, dur) + _motor(g, dur)) * ramp
    place(x, rclick(g, [1600, 2900], [400, 700], exc=0.0006, length=0.04) * 0.25, 0)
    return fade(closemic(g, x * 0.35, 0), 0.01, 0.12)


def vacuum_slurp(g):
    """Gunk pulled into the nozzle: airflow tightens, sticky slurp crackle, soft 'thup' at the end."""
    dur = g.u(0.35, 0.55)
    n = g.n(dur)
    env = env_curve(n, [(0, 0.3), (0.15, 1.0), (0.8, 0.8), (1, 0)])
    air = _airflow(g, dur, 1.0) * env * 0.45
    slurp = tacky(g, dur, 3000, 600, 800, 4500, 0.8) * env * 0.8
    wet = lp(g.pink(dur), 900, 2) * env * np.abs(lp(g.noise(dur), 25, 1)) * 3 * 0.4
    out = np.zeros(n + g.n(0.15))
    place(out, air + slurp + wet, 0)
    place(out, body_thump(g, g.u(220, 320), 0.012, 0.08) * 0.5, int(n * 0.93))
    return done(g, out, 0.005, 0.04)


# =====================================================================
# Brush, foam, cream, dab, pump
# =====================================================================
def _brush_stroke_sig(g, dur, dirn=1):
    n = g.n(dur)
    sp = stroke_speed(n, 1.4)
    bristle = grains(g, dur, 600 + 7000 * sp, 1800, 7000, glen=(0.0003, 0.0012), amp_sigma=0.7) * sp
    bristle = lp(bristle, 6200 if dirn > 0 else 5200, 2)
    rub = friction(g, dur, sp * 0.6, 150, 1500, crackle=0.2)
    wet = tacky(g, dur, 300, 300, 1500, 5000) * sp * 0.4
    return bristle * 0.8 + rub * 0.7 + wet


def brush_loop(g):
    """Soft cleansing brush moving back and forth on damp skin (about 2.5 strokes/s). 4 s seamless."""
    L, xf = 4.0, 0.25
    dur = L + xf
    out = np.zeros(g.n(dur) + g.n(0.6))
    stroke = 0.4
    t, k = 0.0, 0
    while t < dur:
        s = _brush_stroke_sig(g, stroke * g.u(1.05, 1.2), 1 if k % 2 == 0 else -1)
        place(out, s * g.u(0.85, 1.0), int(t * SR))
        t += stroke
        k += 1
    x = closemic(g, out, 0)
    return loopify(x, g.n(L), g.n(xf))


def brush_stroke(g):
    return done(g, _brush_stroke_sig(g, g.u(0.3, 0.45), g.ui(0, 1) * 2 - 1), 0.004, 0.04)


def foam_loop(g):
    """Cleanser foam fizzing close to the ear: fine crackle of popping bubbles. 4 s seamless."""
    L = 4.0
    fizz = grains(g, L, 900, 2500, 8000, glen=(0.0002, 0.0007), amp_sigma=1.1, circular=True)
    bed = grains(g, L, 3000, 3000, 8000, glen=(0.0002, 0.0005), amp_sigma=0.5, circular=True) * 0.25
    pops = grains(g, L, 45, 900, 3000, glen=(0.0005, 0.002), amp_sigma=0.8, circular=True)
    x = fizz * 0.9 + bed + pops * 0.7
    return circ(lambda y: lp(hp(y, 300), 9000, 2), x)


def foam_lather(g):
    """Working cleanser into a lather with fingertips: squishy pushes plus fizz."""
    dur = g.u(0.8, 1.1)
    n = g.n(dur)
    pushes = (0.5 + 0.5 * np.sin(2 * np.pi * g.u(3, 4) * np.arange(n) / SR - np.pi / 2)) ** 2
    shape = np.sin(np.pi * np.arange(n) / n) ** 0.8
    squish = lp(g.pink(dur), 900, 2) * pushes * shape * 0.5
    fizz = grains(g, dur, 1500 + 2500 * pushes, 2200, 8500, glen=(0.0002, 0.0008), amp_sigma=1.0) * shape
    out = squish + fizz * 0.6 + tacky(g, dur, 500, 500, 900, 3500) * pushes * 0.4
    return done(g, out, 0.02, 0.1)


def foam_wipe(g):
    """Soft pad wiping foam away: plush swipe with a wet edge."""
    dur = g.u(0.35, 0.5)
    n = g.n(dur)
    sp = stroke_speed(n, 2)
    out = friction(g, dur, sp, 150, 2500, crackle=0.5) + grains(g, dur, 1500 * sp, 2000, 8000, (0.0002, 0.0007)) * 0.4
    return done(g, out, 0.01, 0.05)


def cream_rub(g):
    """Spreading cream / serum with fingertips: slick, glidey rub with fine tacky detail."""
    dur = g.u(0.6, 0.95)
    n = g.n(dur)
    strokes = g.ui(1, 2)
    sp = np.zeros(n)
    for s in range(strokes):
        a, b = int(n * s / strokes), int(n * (s + 1) / strokes)
        sp[a:b] = stroke_speed(b - a, 1.5)
    out = friction(g, dur, sp * 0.7, 120, 1600, crackle=0.25) + tacky(g, dur, 400, 400, 1200, 4500) * sp * 0.5
    return done(g, out, 0.02, 0.08)


def dab(g):
    """Wet fingertip dab: soft padded contact and a sticky little release."""
    out = np.zeros(g.n(0.3))
    p = lp(g.noise(0.06), g.u(700, 1100), 2) * adsr(g.n(0.06), 0.002, 0.015, 0.2, 0.03)
    place(out, p, 0)
    place(out, body_thump(g, g.u(180, 260), 0.012, 0.06) * 0.25, 0)
    place(out, tacky(g, g.u(0.06, 0.12), 1500, 0, 1500, 6000, 1.2) * 0.45, g.n(g.u(0.015, 0.035)))
    return done(g, out, 0.0005, 0.03)


def pump(g):
    """Pump bottle: plastic press with spring, a short creamy squirt, return click."""
    out = np.zeros(g.n(0.7))
    f = g.u(1900, 2600)
    place(out, rclick(g, [f, f * 1.6, f * 2.7], [300, 500, 900], [1, 0.6, 0.3]) * 0.7, 0)
    sd = g.u(0.12, 0.18)
    sn = g.n(sd)
    sq = bp(g.pink(sd), 600, 3500, 2) * env_curve(sn, [(0, 0), (0.1, 1), (0.6, 0.6), (1, 0)])
    place(out, sq * 0.35 + tacky(g, sd, 1800, 200, 900, 4000) * 0.4, g.n(0.03))
    place(out, lp(g.bubble(g.u(350, 480), 0.12, eps=0.15), 1500), g.n(0.04) + sn)
    f2 = g.u(1400, 1900)
    place(out, rclick(g, [f2, f2 * 1.7], [300, 500]) * 0.45, g.n(g.u(0.28, 0.36)))
    return done(g, out, 0.0005, 0.04)


# =====================================================================
# New ASMR layers
# =====================================================================
def skin_tap(g):
    """Gentle fingertip tap on the cheek: soft, close, padded."""
    out = np.zeros(g.n(0.14))
    p = lp(g.noise(0.03), g.u(900, 1500), 2) * expdec(g.n(0.03), g.u(0.004, 0.007), 0.0004)
    place(out, p, 0)
    place(out, body_thump(g, g.u(200, 320), 0.008, 0.06) * 0.3, 0)
    place(out, tacky(g, 0.03, 600, 0, 2000, 6000) * 0.12, g.n(0.004))
    return done(g, out, 0.0003, 0.02)


def skin_rub(g):
    """Slow fingertip rub across the skin, one or two strokes."""
    dur = g.u(0.5, 0.9)
    n = g.n(dur)
    sp = stroke_speed(n, 1.3) * g.u(0.6, 0.9)
    return done(g, friction(g, dur, sp, 110, 2000, crackle=0.6), 0.02, 0.06)


def skin_rub_loop(g):
    """Continuous slow massage rub (2 strokes/s). 4 s seamless."""
    L, xf = 4.0, 0.3
    dur = L + xf
    n = g.n(dur)
    sp = 0.15 + 0.6 * np.abs(np.sin(2 * np.pi * 1.0 * np.arange(n) / SR)) ** 1.5
    x = closemic(g, friction(g, dur, sp, 110, 2000, crackle=0.6), 0)
    return loopify(x, g.n(L), g.n(xf))


def glove_move(g):
    """Nitrile glove hand moving close to the mic: crinkly stretch and soft rubbery creaks."""
    dur = g.u(0.4, 0.8)
    n = g.n(dur)
    act = env_curve(n, [(0, 0), (0.2, 0.8), (0.5, 0.4), (0.75, 1.0), (1, 0)])
    crinkle = grains(g, dur, 200 + 3000 * act, 1200, 6000, glen=(0.0006, 0.0025), amp_sigma=1.1) * act
    stretch = bp(g.pink(dur), 400, 2500, 2) * act * 0.12
    # rubbery stick-slip squeaks: short resonant bursts, quiet
    sq = np.zeros(n)
    for _ in range(g.ui(1, 3)):
        f = g.u(700, 1400)
        L = g.n(g.u(0.02, 0.05))
        e = grains(g, L / SR, 2500, f * 0.8, f * 1.2, glen=(0.0004, 0.001))
        place(sq, reso(e, f, 80) * 2, g.ui(0, max(1, n - L)))
    return done(g, crinkle * 0.7 + stretch + sq * 0.25, 0.01, 0.05)


def glove_snap(g):
    """Glove cuff snapped at the wrist: elastic slap with a little rubber wobble."""
    out = np.zeros(g.n(0.35))
    place(out, grains(g, 0.08, env_curve(g.n(0.08), [(0, 0), (1, 6000)]), 1500, 6000) * 0.4, 0)
    s = g.n(0.08)
    slap = bp(g.noise(0.03), 400, 5000, 2) * expdec(g.n(0.03), 0.004, 0.0002)
    place(out, slap * 0.9, s)
    place(out, body_thump(g, g.u(140, 200), 0.03, 0.15) * 0.6, s)
    return done(g, out, 0.002, 0.05)


def tweezer_click(g):
    """Steel tweezer tips touching: a tiny bright tick with a short ring."""
    f = g.u(5200, 7600)
    x = rclick(g, [f, f * 1.47, f * 0.62], [120, 200, 90], [1.0, 0.5, 0.35], exc=0.0002, length=0.12)
    return done(g, x * 0.5, 0.0002, 0.03, room=0.08)


def tool_tap(g):
    """Metal tool tapped lightly on a glass dish / steel tray."""
    f = g.u(1700, 2600)
    x = rclick(g, [f, f * 2.32, f * 4.25, f * 0.71], [25, 50, 90, 40], [1, 0.5, 0.25, 0.4], exc=0.0003, length=0.6)
    return done(g, x * 0.35, 0.0002, 0.1, room=0.1)


def cap_open(g):
    """Flip-top bottle cap opening: plastic hinge click with a tiny suction pop."""
    out = np.zeros(g.n(0.25))
    place(out, grains(g, 0.04, 2500, 1500, 5000, (0.0003, 0.001)) * 0.25, 0)
    f = g.u(1500, 2200)
    place(out, rclick(g, [f, f * 1.9, f * 3.3], [250, 500, 900], [1, 0.5, 0.25]) * 0.8, g.n(0.04))
    place(out, lp(g.bubble(g.u(700, 1100), 0.15, eps=0.2), 3000), g.n(0.045))
    return done(g, out, 0.001, 0.03)


def cap_close(g):
    """Snapping the cap shut: a firmer, lower plastic click."""
    out = np.zeros(g.n(0.2))
    f = g.u(1100, 1600)
    place(out, rclick(g, [f, f * 2.1, f * 3.6], [220, 450, 800], [1, 0.55, 0.3]) * 0.9, 0)
    place(out, body_thump(g, g.u(250, 350), 0.01, 0.06) * 0.25, 0)
    return done(g, out, 0.0005, 0.03)


def spray_mist(g):
    """Fine facial mist spray: trigger click then a soft, airy 'pssht'."""
    out = np.zeros(g.n(0.9))
    f = g.u(2000, 2600)
    place(out, rclick(g, [f, f * 1.7], [400, 700]) * 0.4, 0)
    d = g.u(0.35, 0.5)
    n = g.n(d)
    env = env_curve(n, [(0, 0), (0.04, 1), (0.3, 0.7), (1, 0)])
    mist = lp(hp(g.pink(d), 1800, 2), 9000, 2) * env * 0.35
    mist += grains(g, d, 3000 * env, 3000, 9000, (0.0002, 0.0006), amp_sigma=0.6) * env * 0.4
    place(out, mist, g.n(0.02))
    # droplets landing on skin
    place(out, tacky(g, 0.25, 600, 0, 2000, 6000) * 0.15, g.n(0.05) + n // 2)
    return done(g, out, 0.001, 0.08)


def cotton_swipe(g):
    """Cotton pad swiped across the skin: plush, fibrous, gentle."""
    dur = g.u(0.35, 0.6)
    n = g.n(dur)
    sp = stroke_speed(n, 1.8)
    fib = grains(g, dur, 300 + 3500 * sp, 900, 4500, glen=(0.0005, 0.002), amp_sigma=0.7) * sp
    out = friction(g, dur, sp * 0.6, 130, 1800, crackle=0.2) + lp(fib, 5000, 2) * 0.6
    return done(g, out, 0.01, 0.05)


def serum_drop(g):
    """Glass dropper: a drop of serum landing on skin (soft liquid plip and a tiny spread)."""
    out = np.zeros(g.n(0.4))
    place(out, lp(g.bubble(g.u(900, 1500), 0.35, eps=0.1), 4000), 0)
    place(out, tacky(g, 0.12, 900, 0, 1500, 5000) * 0.25, g.n(0.01))
    return done(g, out, 0.0005, 0.04, room=0.07)


def dropper_squeeze(g):
    """Squeezing the rubber bulb of a glass dropper: soft rubber creak and a tiny glass tick."""
    out = np.zeros(g.n(0.4))
    d = g.u(0.15, 0.25)
    n = g.n(d)
    place(out, grains(g, d, 300 + 2500 * stroke_speed(n), 800, 3000, (0.001, 0.003)) * stroke_speed(n) * 0.5, 0)
    f = g.u(4200, 5600)
    place(out, rclick(g, [f, f * 1.6], [150, 250], exc=0.0002, length=0.08) * 0.25, n)
    return done(g, out, 0.005, 0.04)


# =====================================================================
# New tools: tweezers, pore strip, cotton swabs, clay mask, pimple patch
# =====================================================================
def tweezer_pluck(g):
    """Tweezers grip a hair, a short pull, then it comes free with a tiny snap."""
    out = np.zeros(g.n(0.45))
    f = g.u(5200, 7400)
    place(out, rclick(g, [f, f * 1.47], [140, 220], exc=0.0002, length=0.08) * 0.35, 0)
    d = g.u(0.08, 0.14)
    n = g.n(d)
    start = g.n(g.u(0.06, 0.1))
    pull = grains(g, d, 400 + 5000 * (np.arange(n) / n) ** 2, 1500, 6000, glen=(0.0003, 0.001)) * (np.arange(n) / n)
    place(out, pull * 0.6, start)
    f2 = g.u(2200, 3200)
    place(out, rclick(g, [f2, f2 * 1.8], [f2 * 0.3, f2 * 0.4], exc=0.0005, length=0.04) * 0.55, start + n)
    place(out, tacky(g, 0.04, 800, 0, 2000, 6000) * 0.3, start + n)
    return done(g, out, 0.0005, 0.03)


def hair_slip(g):
    """Tweezers slip off a hair: quick metal tip scrape and a light double tick."""
    out = np.zeros(g.n(0.3))
    d = g.u(0.04, 0.07)
    place(out, grains(g, d, 6000, 3000, 8000, glen=(0.0002, 0.0006)) * stroke_speed(g.n(d)) * 0.4, 0)
    f = g.u(5500, 7800)
    place(out, rclick(g, [f, f * 1.47], [160, 240], exc=0.0002, length=0.06) * 0.3, g.n(d))
    place(out, rclick(g, [f * 1.02, f * 1.5], [160, 240], exc=0.0002, length=0.05) * 0.18, g.n(d + g.u(0.02, 0.04)))
    return done(g, out, 0.001, 0.03)


def strip_press(g):
    """Pressing a pore strip on: smooth pad of fingers and a soft adhesive grip."""
    dur = g.u(0.5, 0.7)
    n = g.n(dur)
    sp = stroke_speed(n, 1.5)
    out = friction(g, dur, sp * 0.5, 120, 1400, crackle=0.2)
    out += tacky(g, dur, 300, 900, 1000, 3500, 0.6) * sp * 0.35
    out += lp(g.noise(dur), 500, 2) * sp * 0.12
    return done(g, out, 0.01, 0.06)


def strip_peel(g):
    """Slowly peeling a pore strip: sticky adhesive crackle that builds, little pops of pores letting go."""
    dur = g.u(1.0, 1.6)
    n = g.n(dur)
    prog = np.arange(n) / n
    pace = np.clip(0.4 + 0.6 * prog + 0.25 * lp(g.noise(dur), 4, 2) * 6, 0.1, 1.2)
    crackle = grains(g, dur, 900 + 4500 * pace, 900, 5000, glen=(0.0004, 0.0018), amp_sigma=0.9) * pace
    tear = bp(g.pink(dur), 400, 2500, 2) * pace * 0.12
    out = crackle * 0.8 + tear
    for _ in range(g.ui(6, 12)):  # individual pores releasing
        f = g.u(2000, 4200)
        place(out, rclick(g, [f, f * 1.9], [f * 0.3, f * 0.5], exc=0.0004, length=0.03) * g.u(0.15, 0.35), g.ui(0, n - 1))
    out *= env_curve(n, [(0, 0), (0.05, 1), (0.95, 1), (1, 0)])
    return done(g, out, 0.01, 0.06)


def strip_peel_loop(g):
    """Peeling held/dragged slowly: steady sticky crackle (tie volume/rate to drag speed). 3 s seamless."""
    L, xf = 3.0, 0.3
    dur = L + xf
    n = g.n(dur)
    pace = np.clip(0.7 + 0.25 * lp(g.noise(dur), 4, 2) * 6, 0.3, 1.1)
    x = grains(g, dur, 900 + 4500 * pace, 900, 5000, glen=(0.0004, 0.0018), amp_sigma=0.9) * pace * 0.8
    x += bp(g.pink(dur), 400, 2500, 2) * pace * 0.12
    for _ in range(14):
        f = g.u(2000, 4200)
        place(x, rclick(g, [f, f * 1.9], [f * 0.3, f * 0.5], exc=0.0004, length=0.03) * g.u(0.15, 0.3), g.ui(0, n - 1))
    x = closemic(g, x, 0)
    return loopify(x, g.n(L), g.n(xf))


def swab_press(g):
    """Cotton swab pressed against the skin: soft cotton compress and a tiny damp squish."""
    out = np.zeros(g.n(0.35))
    d = g.u(0.12, 0.2)
    n = g.n(d)
    env = env_curve(n, [(0, 0), (0.25, 1), (1, 0)])
    comp = grains(g, d, 300 + 2500 * env, 800, 3500, glen=(0.0008, 0.003), amp_sigma=0.6) * env
    place(out, comp * 0.6 + lp(g.noise(d), 600, 2) * env * 0.15, 0)
    place(out, tacky(g, 0.08, 500, 0, 1200, 4000) * 0.25, g.n(d * 0.6))
    return done(g, out, 0.003, 0.03)


def swab_roll(g):
    """Rolling a cotton swab across the skin: soft fibrous rub."""
    dur = g.u(0.35, 0.6)
    n = g.n(dur)
    sp = stroke_speed(n, 1.4)
    fib = grains(g, dur, 200 + 2500 * sp, 700, 3500, glen=(0.0008, 0.003), amp_sigma=0.6) * sp
    out = fib * 0.6 + friction(g, dur, sp * 0.4, 120, 1200, crackle=0.2)
    return done(g, out, 0.01, 0.05)


def mask_brush(g):
    """Flat brush laying on thick clay: slow, dense, creamy and squishy, with soft bristle drag."""
    dur = g.u(0.5, 0.8)
    n = g.n(dur)
    sp = stroke_speed(n, 1.3)
    paste = lp(g.pink(dur), g.u(500, 750), 2) * sp * (0.7 + 0.3 * np.abs(lp(g.noise(dur), 20, 1)) * 4) * 0.5
    sticky = tacky(g, dur, 700, 700, 700, 3000) * sp * 0.7
    bristle = lp(grains(g, dur, 300 + 1500 * sp, 1500, 5000, glen=(0.0004, 0.0012)), 4500, 2) * sp * 0.3
    return done(g, paste + sticky + bristle, 0.02, 0.06)


def mask_wipe(g):
    """Wiping clay off with a damp cloth: wet, smooth drag with a slight soft squeak of clean skin."""
    dur = g.u(0.45, 0.7)
    n = g.n(dur)
    sp = stroke_speed(n, 1.6)
    wet = friction(g, dur, sp * 0.7, 140, 1800, crackle=0.3)
    damp = tacky(g, dur, 500, 500, 900, 3500) * sp * 0.45
    cloth = lp(grains(g, dur, 300 + 2000 * sp, 900, 4000, glen=(0.0006, 0.002)), 5000, 2) * sp * 0.3
    out = wet + damp + cloth
    if g.u(0, 1) < 0.6:  # soft 'squeaky clean' at the end of some strokes
        f = g.u(900, 1300)
        L = g.n(0.06)
        e = grains(g, 0.06, 3000, f * 0.8, f * 1.2, glen=(0.0004, 0.001))
        place(out, reso(e, f, 70) * np.hanning(L) * 0.8, int(n * 0.75))
    return done(g, out, 0.01, 0.05)


def patch_apply(g):
    """Pimple patch: peeled off its backing (tiny crackle), then pressed on with a soft tap and smooth."""
    out = np.zeros(g.n(0.75))
    d = g.u(0.15, 0.25)
    place(out, grains(g, d, 2500, 1500, 5000, glen=(0.0003, 0.001)) * stroke_speed(g.n(d), 1.0) * 0.35, 0)
    t = g.n(d + g.u(0.12, 0.2))
    place(out, skin_tap(g) * 0.7, t)
    sm = g.u(0.15, 0.25)
    place(out, friction(g, sm, stroke_speed(g.n(sm)) * 0.45, 120, 1500, 0.2) * 0.8, t + g.n(0.05))
    return done(g, out, 0.002, 0.05, room=0.02)


def patch_peel(g):
    """Peeling a pimple patch off: short, soft sticky release."""
    d = g.u(0.2, 0.35)
    n = g.n(d)
    prog = np.arange(n) / n
    out = grains(g, d, 800 + 5000 * prog, 1000, 5000, glen=(0.0004, 0.0015), amp_sigma=0.8) * (0.3 + 0.7 * prog)
    out = np.concatenate([out * 0.7, np.zeros(g.n(0.08))])
    f = g.u(1800, 2600)
    place(out, rclick(g, [f, f * 1.8], [f * 0.35, f * 0.5], exc=0.0006, length=0.04) * 0.3, n)
    return done(g, out, 0.005, 0.03)
