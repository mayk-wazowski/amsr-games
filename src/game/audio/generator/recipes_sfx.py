"""Recipes for the one-shot and loop sound effects. Each recipe takes a Gen (seeded) and returns audio."""
import numpy as np
from dsp import (SR, end_fade, circ, lp, hp, bp, reso, tv_bandpass, peaking, expdec, adsr, place, fade,
                 loopify, trim_tail, reverb, soft_clip)


# =====================================================================
# ASMR extraction
# =====================================================================
def micro_wet(g, dur, count, f_lo=1500, f_hi=6000, amp=0.25, spread=1.0):
    """Tiny wet bubble clicks scattered with denser start (sticky, moist texture)."""
    out = np.zeros(g.n(dur))
    for _ in range(count):
        at = int(len(out) * (g.u(0, 1) ** (1.8 / spread)))
        f0 = np.exp(g.u(np.log(f_lo), np.log(f_hi)))
        place(out, g.bubble(f0, amp * g.u(0.3, 1.0), eps=g.u(0.05, 0.3)), at)
    return out


def pop(g):
    """The money shot: a clean, satisfying pop. Tight click, quick resonant body, small wet tail."""
    dur = 0.45
    out = np.zeros(g.n(dur))
    pre = int(g.u(0.006, 0.02) * SR)  # tiny pressure creak before the release
    creak = bp(g.noise(0.02), 700, 2200) * expdec(g.n(0.02), 0.006, 0.004) * 0.08
    place(out, creak, 0)

    # transient click
    c = bp(g.noise(0.006), 2200, 7000, 2) * expdec(g.n(0.006), 0.0009, 0.00005)
    place(out, c * 0.9, pre)

    # body: fast downward chirp like a cork / bubble-wrap pop
    f1 = g.u(650, 1150)
    f2 = f1 * g.u(0.38, 0.5)
    tt = g.t(0.09)
    f = f2 + (f1 - f2) * np.exp(-tt / g.u(0.006, 0.011))
    ph = 2 * np.pi * np.cumsum(f) / SR
    body = (np.sin(ph) + 0.25 * np.sin(2 * ph + 0.4)) * expdec(len(tt), g.u(0.016, 0.026), 0.0004)
    place(out, body * 0.85, pre)

    # resonant 'pock' cavity on noise
    cav = reso(g.noise(0.05) * expdec(g.n(0.05), 0.004, 0.0002), f1 * g.u(1.6, 2.1), 180)
    place(out, cav * 1.6, pre)

    # soft low thump so it feels physical on headphones
    tl = g.t(0.06)
    thump = np.sin(2 * np.pi * (95 + 60 * np.exp(-tl / 0.01)) * tl) * expdec(len(tl), 0.018, 0.001)
    place(out, thump * 0.35, pre)

    # moist tail
    tail = lp(micro_wet(g, 0.22, g.ui(4, 9), 1800, 6500, amp=0.18), 7000, 2)
    place(out, tail, pre + int(0.008 * SR))
    out = reverb(out, g.rng, rt60=0.28, mix=0.1, predelay=0.004)
    return trim_tail(hp(out, 45))


def squelch(g):
    """Wet sticky squelch (follow-up to a pop / gunk coming out). Not gross-loud: soft and textured."""
    dur = g.u(0.28, 0.45)
    out = np.zeros(g.n(dur))
    body = lp(g.noise(dur), 900, 2) * adsr(g.n(dur), 0.01, 0.06, 0.5, dur * 0.6)
    wob = 1 + 0.6 * np.sin(2 * np.pi * g.u(18, 32) * g.t(dur) + g.u(0, 6))
    out += body * wob * 0.35
    out += micro_wet(g, dur, g.ui(14, 26), 900, 4200, amp=0.35, spread=1.6)
    out += micro_wet(g, dur, g.ui(6, 12), 3500, 8000, amp=0.12, spread=1.0)
    out = peaking(out, g.u(500, 800), 5, 1.2)
    out = reverb(out, g.rng, rt60=0.25, mix=0.08, predelay=0.004)
    return trim_tail(fade(hp(out, 70), 0.004, 0.03))


def creak_texture(g, dur, rate0, rate1, amp_env):
    """Rubbery stick-slip creak: impulse train through skin-like resonances."""
    n = g.n(dur)
    out = np.zeros(n)
    pos = 0.0
    rates = np.linspace(rate0, rate1, n)
    while pos < n - 1:
        i = int(pos)
        imp = np.zeros(int(0.01 * SR))
        imp[0] = amp_env[i] * g.u(0.5, 1.0)
        place(out, imp, i)
        pos += SR / (rates[i] * g.u(0.7, 1.35))
    exc = out
    y = reso(exc, g.u(800, 1000), 120) * 1.0 + reso(exc, g.u(1600, 1900), 200) * 0.7 + reso(exc, g.u(2500, 2900), 300) * 0.4
    return y


def squeeze(g, dur=None):
    """Pressure building before an extraction: a soft rubbery creak and skin stretch swell."""
    dur = dur or g.u(0.7, 1.1)
    n = g.n(dur)
    env = adsr(n, dur * 0.7, 0.0, 1.0, dur * 0.15)
    cr = creak_texture(g, dur, g.u(22, 35), g.u(55, 85), env)
    rub = bp(g.noise(dur), 250, 1400, 2) * env * 0.12
    rub *= 1 + 0.4 * np.sin(2 * np.pi * g.u(3, 6) * g.t(dur))
    out = cr * 0.9 + rub + micro_wet(g, dur, g.ui(2, 5), 2000, 5000, amp=0.06, spread=0.6)
    out = reverb(out, g.rng, rt60=0.25, mix=0.08, predelay=0.004)
    return trim_tail(fade(hp(out, 80), 0.01, 0.06))


def squeeze_loop(g):
    """Held-pressure loop (4 s). Steady soft creak with slow breathing."""
    L = 4.0
    xf = 0.4
    dur = L + xf
    n = g.n(dur)
    env = 0.75 + 0.25 * np.sin(2 * np.pi * 0.5 * g.t(dur))
    cr = creak_texture(g, dur, 40, 40, env)
    rub = bp(g.noise(dur), 250, 1400, 2) * 0.1 * env
    x = cr * 0.8 + rub + micro_wet(g, dur, 10, 2000, 5000, amp=0.05, spread=0.5)
    x = hp(x, 80)
    return loopify(x, g.n(L), g.n(xf))


def extract_complete(g):
    """Gunk fully out: a gentle 'shlup' release plus a tiny sparkle of relief."""
    out = np.zeros(g.n(0.6))
    tt = g.t(0.18)
    fc = 350 + 1900 * (tt / tt[-1]) ** 1.5
    sl = tv_bandpass(g.noise(0.18), fc, q=3) * adsr(len(tt), 0.02, 0.04, 0.8, 0.08)
    place(out, sl * 0.8, 0)
    place(out, micro_wet(g, 0.2, 8, 1500, 5000, amp=0.2), int(0.05 * SR))
    pp = pop(g) * 0.55
    place(out, pp, int(0.15 * SR))
    return trim_tail(out)


# =====================================================================
# Tools
# =====================================================================
def metal_modes(g, f1, decay=0.5, ratios=(1.0, 2.756, 5.404, 8.933), amps=(1, 0.6, 0.35, 0.2), strike=1.0):
    dur = decay * 3
    tt = g.t(dur)
    out = np.zeros(len(tt))
    for k, (r, a) in enumerate(zip(ratios, amps)):
        f = f1 * r * g.u(0.995, 1.005)
        if f > SR * 0.45:
            continue
        out += a * np.sin(2 * np.pi * f * tt + g.u(0, 6)) * np.exp(-tt / (decay / (1 + k * 0.9)))
    hit = bp(g.noise(0.004), 3000, 12000, 2) * expdec(g.n(0.004), 0.0007, 0.00005) * strike
    place(out, hit, 0)
    return end_fade(out * (1 - np.exp(-tt / 0.0003)), 0.35)


def tool_pickup(g):
    """Lifting a steel tool off the tray: light tick + short slide + faint ring."""
    out = np.zeros(g.n(0.7))
    slide = bp(g.noise(0.09), 2500, 9000) * adsr(g.n(0.09), 0.02, 0.03, 0.4, 0.04) * 0.1
    place(out, slide, 0)
    ring = metal_modes(g, g.u(2100, 2900), decay=g.u(0.18, 0.28), strike=0.6) * 0.35
    place(out, ring, int(g.u(0.05, 0.08) * SR))
    out = reverb(out, g.rng, rt60=0.5, mix=0.12)
    return trim_tail(hp(out, 150))


def tool_putdown(g):
    """Setting a tool down on a steel tray: two quick contacts (small bounce) and tray ring."""
    out = np.zeros(g.n(1.2))
    f_tool = g.u(1900, 2700)
    f_tray = g.u(520, 760)
    a = metal_modes(g, f_tool, decay=g.u(0.2, 0.32), strike=1.0) * 0.5
    tray = metal_modes(g, f_tray, decay=g.u(0.35, 0.5), ratios=(1.0, 1.59, 2.14, 2.65, 3.6),
                       amps=(0.6, 0.5, 0.4, 0.3, 0.2), strike=0.3) * 0.35
    place(out, a + 0.0, 0)
    place(out, tray, 0)
    bounce = int(g.u(0.045, 0.08) * SR)
    place(out, metal_modes(g, f_tool * g.u(0.99, 1.01), decay=0.15, strike=0.5) * 0.18, bounce)
    out = reverb(out, g.rng, rt60=0.55, mix=0.12)
    return trim_tail(hp(out, 120))


def tool_select(g):
    """Short metallic 'ting' for choosing a tool in the tray UI."""
    out = metal_modes(g, g.u(2800, 3300), decay=0.22, strike=0.4) * 0.4
    return trim_tail(reverb(out, g.rng, rt60=0.6, mix=0.15))


def motor(g, dur, f0, wobble=0.004, harm=18):
    tt = g.t(dur)
    f = f0 * (1 + wobble * np.sin(2 * np.pi * 0.5 * tt) + 0.0015 * np.sin(2 * np.pi * 7.25 * tt))
    ph = 2 * np.pi * np.cumsum(f) / SR
    out = np.zeros(len(tt))
    for k in range(1, harm + 1):
        out += (1.0 / k ** 1.1) * np.sin(k * ph + 0.37 * k * k)
    return out


def vacuum_loop(g):
    """Pore vacuum running: soft motor hum + airflow + faint whistle. 4 s seamless."""
    L, xf = 4.0, 0.5
    dur = L + xf
    m = motor(g, dur, 150.0) * 0.18
    m = lp(m, 1800, 2)
    air = bp(g.pink(dur), 500, 4500, 2)
    air *= 1 + 0.15 * np.sin(2 * np.pi * 0.5 * g.t(dur)) + 0.08 * np.sin(2 * np.pi * 2.25 * g.t(dur))
    air = peaking(air, 1400, 4, 1.5) * 0.22
    whistle = np.sin(2 * np.pi * 3150 * g.t(dur) + 2 * np.sin(2 * np.pi * 0.5 * g.t(dur))) * 0.006
    x = m + air + whistle
    return loopify(x, g.n(L), g.n(xf))


def vacuum_start(g):
    dur = 0.6
    tt = g.t(dur)
    ramp = 1 - np.exp(-tt / 0.15)
    f = 150 * (0.25 + 0.75 * ramp)
    ph = 2 * np.pi * np.cumsum(f) / SR
    m = sum((1.0 / k ** 1.1) * np.sin(k * ph + 0.37 * k * k) for k in range(1, 18)) * 0.18
    m = lp(m, 1800, 2)
    air = bp(g.pink(dur), 500, 4500) * 0.22 * ramp
    click = bp(g.noise(0.01), 1500, 6000) * expdec(g.n(0.01), 0.002) * 0.3
    out = (m * ramp + air)
    place(out, click, 0)
    return fade(out, 0.001, 0.08)


def vacuum_stop(g):
    dur = 0.8
    tt = g.t(dur)
    ramp = np.exp(-tt / 0.22)
    f = 150 * (0.2 + 0.8 * ramp)
    ph = 2 * np.pi * np.cumsum(f) / SR
    m = sum((1.0 / k ** 1.1) * np.sin(k * ph + 0.37 * k * k) for k in range(1, 18)) * 0.18
    m = lp(m, 1800, 2) * ramp
    air = bp(g.pink(dur), 500, 4500) * 0.22 * np.exp(-tt / 0.12)
    return fade(m + air, 0.03, 0.1)


def vacuum_slurp(g):
    """Gunk sucked into the nozzle: rising filtered gurgle, bubbles, tiny 'thup' at the end."""
    dur = g.u(0.32, 0.5)
    tt = g.t(dur)
    fc = g.u(300, 500) * (g.u(5, 8)) ** (tt / dur)
    nz = g.noise(dur)
    gur = tv_bandpass(nz, fc, q=g.u(3, 5))
    gur *= 1 + 0.7 * np.sin(2 * np.pi * g.u(22, 38) * tt)
    gur *= adsr(len(tt), 0.02, 0.05, 0.85, dur * 0.35)
    out = np.zeros(g.n(dur + 0.25))
    place(out, gur * 0.6, 0)
    place(out, micro_wet(g, dur, g.ui(10, 18), 800, 3500, amp=0.25, spread=1.2), 0)
    # final thup
    t2 = g.t(0.06)
    th = np.sin(2 * np.pi * (240 + 300 * np.exp(-t2 / 0.008)) * t2) * expdec(len(t2), 0.015)
    place(out, th * 0.45, int(dur * SR * 0.92))
    out = reverb(out, g.rng, rt60=0.3, mix=0.08)
    return trim_tail(lp(hp(out, 80), 6000, 2))


def brush_stroke_sig(g, dur, bright=1.0):
    tt = g.t(dur)
    grain = np.abs(lp(g.noise(dur), 300, 1)) * 3 + 0.3
    bristle = lp(hp(g.noise(dur), 1800, 2), 9000 * bright, 2) * grain
    bristle = peaking(bristle, 3500 * bright, 3, 1.0)
    swell = np.sin(np.pi * np.clip(tt / dur, 0, 1)) ** 1.3
    wet = micro_wet(g, dur, int(dur * 60), 2500, 8000, amp=0.05, spread=0.4)
    return (bristle * 0.18 + wet) * swell


def brush_loop(g):
    """Cleansing brush scrubbing back and forth (3 strokes/s), wet bristles. 4 s seamless."""
    L, xf = 4.0, 0.25
    dur = L + xf
    out = np.zeros(g.n(dur) + g.n(0.5))
    stroke = 1.0 / 3.0
    t = 0.0
    k = 0
    while t < dur:
        d = stroke * g.u(1.05, 1.25)
        s = brush_stroke_sig(g, d, bright=1.0 if k % 2 == 0 else 0.82)
        place(out, s * g.u(0.85, 1.0), int(t * SR))
        t += stroke
        k += 1
    x = lp(out, 12000, 2)
    return loopify(x, g.n(L), g.n(xf))


def brush_stroke(g):
    out = brush_stroke_sig(g, g.u(0.3, 0.45), bright=g.u(0.8, 1.1))
    return fade(reverb(out, g.rng, rt60=0.3, mix=0.08), 0.004, 0.04)


def pump(g):
    """Product pump bottle: plastic press click, squirt, return click."""
    out = np.zeros(g.n(0.7))
    def click(f):
        c = reso(g.noise(0.03) * expdec(g.n(0.03), 0.0015, 0.0001), f, 400) * 1.5
        place(c, bp(g.noise(0.004), 3000, 9000) * expdec(g.n(0.004), 0.0006) * 0.3, 0)
        return c
    place(out, click(g.u(1800, 2400)), 0)
    t1 = g.t(0.14)
    sq = bp(g.noise(0.14), 900, 3500) * adsr(len(t1), 0.01, 0.03, 0.6, 0.07)
    sq = tv_bandpass(sq, 2200 - 1200 * (t1 / t1[-1]), q=2.5)
    place(out, sq * 0.9, int(0.03 * SR))
    place(out, g.bubble(g.u(380, 520), 0.35, eps=0.2), int(0.15 * SR))
    place(out, click(g.u(1300, 1700)) * 0.6, int(g.u(0.26, 0.32) * SR))
    out = reverb(out, g.rng, rt60=0.35, mix=0.1)
    return trim_tail(hp(out, 120))


def dab(g):
    """Fingertip dab of cream on skin: soft wet pat with a tiny suction release."""
    out = np.zeros(g.n(0.25))
    pat = lp(g.noise(0.05), g.u(900, 1500), 2) * expdec(g.n(0.05), 0.012, 0.0008)
    place(out, pat * 0.9, 0)
    place(out, g.bubble(g.u(1200, 2400), 0.12, eps=0.3), int(g.u(0.02, 0.05) * SR))
    place(out, micro_wet(g, 0.1, 3, 2500, 6000, amp=0.05), int(0.015 * SR))
    return trim_tail(fade(hp(out, 90), 0.001, 0.03))


def cream_rub(g):
    """Spreading cream / serum across skin, 0.6-0.9 s."""
    dur = g.u(0.6, 0.9)
    tt = g.t(dur)
    x = bp(g.noise(dur), 250, 2200, 2)
    x *= (1 + 0.5 * np.sin(2 * np.pi * g.u(2.5, 4) * tt)) * np.sin(np.pi * tt / dur) ** 1.2
    x = x * 0.3 + micro_wet(g, dur, int(dur * 25), 1500, 5000, amp=0.05, spread=0.3)
    return fade(x, 0.02, 0.08)


# =====================================================================
# Cleaning (foam)
# =====================================================================
def foam_loop(g):
    """Fizzing cleanser foam: dense tiny bubbles popping, soft. 4 s seamless."""
    L = 4.0
    x = g.bubble_stream(L, 420, 2500, 9500, amp_sigma=0.7, eps=0.2, circular=True, amp=0.12)
    x += g.bubble_stream(L, 40, 900, 2500, amp_sigma=0.5, eps=0.2, circular=True, amp=0.08)
    hiss = hp(g.noise(L + 0.3), 4000, 2) * 0.012
    hiss = loopify(hiss, g.n(L), g.n(0.3))
    return circ(lambda y: hp(y, 300), x + hiss)


def foam_lather(g):
    """Hands working cleanser into foam: squishy pushes plus crackle."""
    dur = g.u(0.7, 1.0)
    tt = g.t(dur)
    sq = lp(g.noise(dur), 1200, 2) * (0.5 + 0.5 * np.sin(2 * np.pi * g.u(3, 4.5) * tt)) ** 2
    out = sq * 0.3 * np.sin(np.pi * tt / dur)
    out += g.bubble_stream(dur, 300, 2000, 9000, amp_sigma=0.7, eps=0.25, circular=False, amp=0.1) * np.sin(np.pi * tt / dur)
    out += micro_wet(g, dur, 12, 700, 2500, amp=0.15, spread=0.5)
    return fade(hp(out, 90), 0.02, 0.1)


def foam_wipe(g):
    """Wiping foam away with a soft pad: cloth swipe with wet edge."""
    dur = g.u(0.35, 0.5)
    tt = g.t(dur)
    sw = bp(g.noise(dur), 600, 6000, 2) * np.sin(np.pi * tt / dur) ** 2
    out = sw * 0.25 + micro_wet(g, dur, 10, 1500, 6000, amp=0.08, spread=0.6)
    return fade(out, 0.01, 0.05)


# =====================================================================
# Water / towel / steam
# =====================================================================
def drip(g):
    """A single water drop plink."""
    out = np.zeros(g.n(0.4))
    hit = bp(g.noise(0.004), 1500, 8000) * expdec(g.n(0.004), 0.0006) * 0.4
    place(out, hit, 0)
    place(out, g.bubble(g.u(700, 1600), 0.9, eps=g.u(0.08, 0.16)), int(0.002 * SR))
    out = reverb(out, g.rng, rt60=0.5, mix=0.15)
    return trim_tail(out)


def splash(g):
    """Small splash of water in a basin (dipping a towel or hands)."""
    dur = 1.0
    out = np.zeros(g.n(dur))
    burst = bp(g.noise(0.4), 400, 7000, 2) * expdec(g.n(0.4), g.u(0.06, 0.1), 0.004)
    place(out, burst * 0.4, 0)
    s = g.bubble_stream(0.5, 160, 300, 2200, amp_sigma=0.6, eps=0.12, circular=False, amp=0.5)
    s *= np.exp(-g.t(0.5) / 0.15)
    place(out, s, 0)
    for _ in range(g.ui(3, 6)):
        place(out, g.bubble(g.u(800, 1800), g.u(0.1, 0.3)), int(g.u(0.2, 0.75) * SR))
    out = reverb(out, g.rng, rt60=0.6, mix=0.15)
    return trim_tail(hp(out, 80))


def rinse_loop(g):
    """Gentle running water / rinse in a basin. 5 s seamless."""
    L = 5.0
    x = g.bubble_stream(L, 380, 250, 2600, amp_sigma=0.6, eps=0.12, circular=True, amp=0.3)
    flow = lp(g.pink(L + 0.4), 5000, 2) * 0.05
    flow = loopify(flow, g.n(L), g.n(0.4))
    return circ(lambda y: hp(y, 70), x + flow)


def _soft_cloth(g, dur, lo=180, hi=1800, rate=9, amp=1.0):
    """Muffled terry-cloth texture: low-passed noise moved by a slow, smooth hand envelope."""
    tex = bp(g.pink(dur), lo, hi, 2)
    env = np.abs(lp(g.noise(dur), rate, 2))
    env = env / (np.max(env) + 1e-9)
    return tex * (0.35 + 0.65 * env) * amp


def towel_press(g):
    """Warm, damp towel laid on the face: a soft padded 'fwump', a short muffled settle, a hint of moisture."""
    out = np.zeros(g.n(1.0))
    # padded contact: low, rounded, no click
    body = lp(g.noise(0.25), g.u(220, 300), 2) * expdec(g.n(0.25), g.u(0.06, 0.08), 0.018)
    place(out, body * 1.4, 0)
    # cloth settling over the face, kept below 2 kHz so it never hisses
    sd = g.u(0.45, 0.6)
    settle = _soft_cloth(g, sd, 200, 1700, rate=7) * adsr(g.n(sd), 0.04, 0.08, 0.5, sd * 0.6)
    place(out, settle * 0.22, int(0.02 * SR))
    # faint warm moisture: very soft low droplets
    place(out, lp(micro_wet(g, 0.35, 4, 500, 1400, amp=0.03), 2200), int(0.06 * SR))
    out = reverb(out, g.rng, rt60=0.28, mix=0.06, damp=0.8)
    return trim_tail(fade(lp(hp(out, 45), 2600, 2), 0.012, 0.12))


def towel_wring(g):
    """Wringing a warm wet towel: a slow, soft cloth twist and a gentle trickle into the basin."""
    dur = 1.5
    out = np.zeros(g.n(dur + 0.4))
    tw = g.u(0.7, 0.9)
    twist = _soft_cloth(g, tw, 220, 1600, rate=6) * np.sin(np.pi * g.t(tw) / tw) ** 1.5
    place(out, twist * 0.24, 0)
    tr = g.bubble_stream(0.9, 160, 300, 1500, amp_sigma=0.5, circular=False, amp=0.22)
    tr = lp(tr, 2400, 2) * adsr(len(tr), 0.2, 0.1, 0.7, 0.45)
    place(out, tr, int(0.35 * SR))
    out = reverb(out, g.rng, rt60=0.45, mix=0.1, damp=0.8)
    return trim_tail(fade(lp(hp(out, 60), 3000, 2), 0.02, 0.15))


def steam(g):
    """Gentle steam rising off a warm towel: a soft, breathy whisper that swells and fades."""
    dur = g.u(1.8, 2.4)
    tt = g.t(dur)
    air = lp(hp(g.pink(dur), 700, 2), 3800, 2)
    breath = lp(g.pink(dur), 450, 2) * 0.6
    x = air + breath
    x *= 1 + 0.12 * np.sin(2 * np.pi * g.u(0.5, 0.9) * tt)
    x *= np.sin(np.pi * tt / dur) ** 2
    return fade(x * 0.16, 0.08, 0.3)


def steam_loop(g):
    L, xf = 5.0, 0.8
    dur = L + xf
    tt = g.t(dur)
    x = lp(hp(g.pink(dur), 700, 2), 3500, 2) + lp(g.pink(dur), 420, 2) * 0.5
    x *= 1 + 0.1 * np.sin(2 * np.pi * 0.4 * tt)
    return loopify(x * 0.12, g.n(L), g.n(xf))


# =====================================================================
# Extra cues requested by the treatment layer
# =====================================================================
def pop_small(g):
    """Small, higher pop for little bumps and milia: brighter and quicker than pop."""
    out = np.zeros(g.n(0.25))
    c = bp(g.noise(0.004), 3000, 9000, 2) * expdec(g.n(0.004), 0.0006, 0.00005)
    place(out, c * 0.7, 0)
    f1 = g.u(1300, 2100)
    tt = g.t(0.05)
    f = f1 * (0.5 + 0.5 * np.exp(-tt / g.u(0.004, 0.007)))
    ph = 2 * np.pi * np.cumsum(f) / SR
    place(out, np.sin(ph) * expdec(len(tt), g.u(0.008, 0.013), 0.0003) * 0.8, 0)
    place(out, lp(micro_wet(g, 0.1, g.ui(2, 4), 2500, 7000, amp=0.12), 8000), int(0.006 * SR))
    out = reverb(out, g.rng, rt60=0.22, mix=0.08, predelay=0.003)
    return trim_tail(hp(out, 120))


def pore_tick(g):
    """Micro pop as the vacuum or a pore strip clears one pore."""
    out = np.zeros(g.n(0.12))
    place(out, bp(g.noise(0.003), 2500, 9000) * expdec(g.n(0.003), 0.0005) * 0.6, 0)
    place(out, g.bubble(g.u(2200, 3800), 0.6, eps=0.15), 0)
    return trim_tail(hp(out, 300))


def hair_pull(g):
    """Ingrown hair coming free: a short friction zip ending in a tiny snap."""
    d = g.u(0.05, 0.09)
    tt = g.t(d)
    zip_ = tv_bandpass(g.noise(d), 1200 * (3.5 ** (tt / d)), q=3) * (tt / d) ** 1.5
    out = np.zeros(g.n(d + 0.15))
    place(out, zip_ * 0.6, 0)
    snap = bp(g.noise(0.006), 2500, 8000) * expdec(g.n(0.006), 0.001, 0.00005)
    place(out, snap * 0.8, int(d * SR))
    place(out, g.bubble(g.u(1500, 2500), 0.25, eps=0.2), int(d * SR))
    return trim_tail(hp(out, 200))


def towel_lift(g):
    """Lifting the warm towel away: a slow, soft cloth peel and a light airy release, no scratch."""
    dur = g.u(0.55, 0.75)
    tt = g.t(dur)
    peel = _soft_cloth(g, dur, 250, 1900, rate=10) * np.sin(np.pi * tt / dur) ** 1.6
    out = np.zeros(g.n(dur + 0.25))
    place(out, peel * 0.22, 0)
    air = lp(g.noise(dur), 520, 2) * np.sin(np.pi * tt / dur) ** 2 * 0.12
    place(out, air, 0)
    place(out, lp(micro_wet(g, dur * 0.6, 3, 450, 1200, amp=0.025, spread=0.6), 2000), int(0.08 * SR))
    out = reverb(out, g.rng, rt60=0.3, mix=0.06, damp=0.8)
    return trim_tail(fade(lp(hp(out, 55), 2800, 2), 0.03, 0.1))


