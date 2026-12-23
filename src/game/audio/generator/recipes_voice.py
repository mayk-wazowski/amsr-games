"""Customer reaction voices (v2): four voice sets with different pitch, formants and timbre.
f1 = younger feminine, f2 = older feminine, m1 = younger masculine, m2 = older masculine.
Formant synthesis with moving formants, so 'ow', 'ouch', 'hey' read as words while staying soft.
All synthesized; no recordings."""
import numpy as np
import scipy.signal as sg
from dsp import SR, lp, hp, bp, peaking, adsr, place, fade, trim_tail, reverb

VOICES = {
    # f0: base pitch (Hz); fs: formant scale; breath: aspiration mix; tilt: spectral slope; jit: jitter; creak: vocal fry
    "f1": dict(f0=235, fs=1.20, breath=0.32, tilt=1.45, jit=0.005, creak=0.0),
    "f2": dict(f0=190, fs=1.12, breath=0.30, tilt=1.35, jit=0.009, creak=0.02),
    "m1": dict(f0=128, fs=1.00, breath=0.22, tilt=1.20, jit=0.006, creak=0.0),
    "m2": dict(f0=100, fs=0.92, breath=0.22, tilt=1.15, jit=0.012, creak=0.06),
}

# vowel formant targets (adult male reference): (F1, F2, F3, F4)
V = {
    "a": (730, 1100, 2450, 3300),   # "ah"
    "o": (570, 840, 2410, 3300),    # "aw"
    "u": (330, 870, 2250, 3300),    # "oo"
    "e": (530, 1840, 2480, 3400),   # "eh"
    "i": (300, 2250, 2900, 3500),   # "ee"
    "m": (260, 1050, 2300, 3100),   # nasal hum
    "h": (700, 1500, 2600, 3500),
}
BW = (90, 110, 160, 250)
GAIN = (1.0, 0.55, 0.28, 0.12)


def _contour(n, pts):
    xs = np.array([p[0] for p in pts]) * (n - 1)
    return np.interp(np.arange(n), xs, [p[1] for p in pts])


def glottal(g, f0, v, breath=None):
    n = len(f0)
    breath = v["breath"] if breath is None else breath
    jit = 1 + v["jit"] * lp(g.noise(n / SR), 30, 1) * 4
    f = f0 * jit
    ph = 2 * np.pi * np.cumsum(f) / SR
    src = np.zeros(n)
    kmax = int(5500 / max(np.min(f0), 60))
    for k in range(1, kmax + 1):
        src += ((k * f) < 5500) * np.sin(k * ph) / k ** v["tilt"]
    if v["creak"] > 0:  # occasional vocal fry: amplitude dips every other period
        src *= 1 - v["creak"] * 4 * (0.5 + 0.5 * np.sign(np.sin(ph / 2))) * (lp(g.noise(n / SR), 8, 1) > 0)
    shimmer = 1 + 0.05 * lp(g.noise(n / SR), 20, 1) * 4
    asp = hp(g.noise(n / SR), 500, 1) * 0.35
    return src * shimmer * (1 - breath) + asp * breath


def formant_tv(x, vowel_track, fs, block=128):
    """Parallel formant filter whose targets move along vowel_track (list of (time_frac, vowel))."""
    n = len(x)
    keys = [(t, V[v]) for t, v in vowel_track]
    xs = np.array([k[0] for k in keys]) * (n - 1)
    y = np.zeros(n)
    for i in range(4):
        freqs = np.interp(np.arange(n), xs, [k[1][i] for k in keys]) * fs
        zi = np.zeros(2)
        bw = BW[i] * fs
        out = np.zeros(n)
        for s in range(0, n, block):
            f = float(np.mean(freqs[s:s + block]))
            r = np.exp(-np.pi * bw / SR)
            th = 2 * np.pi * f / SR
            a = [1, -2 * r * np.cos(th), r * r]
            b = [(1 - r * r) * 0.5, 0, -(1 - r * r) * 0.5]
            seg, zi = sg.lfilter(b, a, x[s:s + block], zi=zi)
            out[s:s + block] = seg
        y += out * GAIN[i]
    return y


def syllable(g, v, dur, pitch_pts, vowel_track, amp_pts, breath=None, nasal=False):
    n = g.n(dur)
    f0 = v["f0"] * 2 ** (_contour(n, pitch_pts) / 12)
    vib = 1 + 0.004 * np.sin(2 * np.pi * 5.5 * np.arange(n) / SR)
    src = glottal(g, f0 * vib, v, breath)
    y = formant_tv(src, vowel_track, v["fs"])
    if nasal:
        y = lp(y, 1500 * v["fs"], 2)
    return y * _contour(n, amp_pts)


def breath_noise(g, v, dur, vowel, amp_pts, lo=300, hi=6000):
    n = g.n(dur)
    x = formant_tv(bp(g.pink(dur), lo, hi, 2), [(0, vowel), (1, vowel)], v["fs"])
    return x * _contour(n, amp_pts)


def finish(g, x, rt=0.3):
    x = hp(x, 80)
    x = peaking(x, 180, 2.0, 0.8)  # close-mic warmth
    x = peaking(x, 3200, -2.0, 1.0)
    x = reverb(x, g.rng, rt60=rt, mix=0.08, predelay=0.005)
    return trim_tail(fade(x, 0.004, 0.05))


def _jit(g, pts, amt=1.0):
    return [(t, p + g.u(-amt, amt)) for t, p in pts]


# ---------------------------------------------------------------- reactions
def relief(g, v):
    dur = g.u(1.0, 1.4)
    br = breath_noise(g, v, dur, "a", [(0, 0), (0.08, 1), (0.6, 0.6), (1, 0)])
    vo = syllable(g, v, dur, _jit(g, [(0, 1), (1, -4)]), [(0, "a"), (1, "a")],
                  [(0, 0), (0.15, 0.35), (0.6, 0.2), (1, 0)], breath=0.6)
    return finish(g, lp(br, 5000, 2) * 0.9 + vo)


def content(g, v):
    dur = g.u(0.9, 1.3)
    y = syllable(g, v, dur, _jit(g, [(0, 2), (0.25, 3), (1, -2.5)]), [(0, "m"), (1, "m")],
                 [(0, 0), (0.12, 1), (0.6, 0.85), (1, 0)], nasal=True)
    return finish(g, y)


def approve(g, v):
    d1, gap, d2 = g.u(0.2, 0.28), g.u(0.06, 0.1), g.u(0.3, 0.4)
    a = syllable(g, v, d1, _jit(g, [(0, 0), (1, -1)], 0.5), [(0, "m"), (1, "m")], [(0, 0), (0.2, 1), (0.8, 1), (1, 0)], nasal=True)
    b = syllable(g, v, d2, _jit(g, [(0, -1), (1, 3.5)], 0.5), [(0, "m"), (1, "m")], [(0, 0), (0.2, 1), (0.7, 0.9), (1, 0)], nasal=True)
    out = np.zeros(g.n(d1 + gap + d2 + 0.1))
    place(out, a, 0)
    place(out, b, g.n(d1 + gap))
    return finish(g, out)


def happy(g, v):
    out = np.zeros(g.n(0.8))
    t = 0.0
    for i in range(g.ui(2, 3)):
        d = g.u(0.1, 0.14)
        s = syllable(g, v, d, [(0, 2 - i), (1, -i)], [(0, "m"), (1, "m")], [(0, 0), (0.15, 1), (0.6, 0.7), (1, 0)], breath=0.5, nasal=True)
        place(out, s, g.n(t))
        t += d + g.u(0.05, 0.08)
    return finish(g, out)


def wince(g, v):
    """Sharp hiss through the teeth. Feminine sets get a brighter hiss."""
    dur = g.u(0.35, 0.5)
    n = g.n(dur)
    c = 4800 * (1.15 if v["fs"] > 1.05 else 1.0)
    x = peaking(bp(g.noise(dur), c * 0.7, c * 1.8, 2), c * 1.1, 4, 1.5) * 0.6
    x = x * adsr(n, 0.03, 0.05, 0.7, dur * 0.4)
    # a little voiced catch at the start ("ts-")
    catch = syllable(g, v, 0.08, [(0, 3), (1, 1)], [(0, "i"), (1, "i")], [(0, 0), (0.3, 0.5), (1, 0)], breath=0.7)
    out = np.zeros(n + g.n(0.05))
    place(out, catch, 0)
    place(out, x, g.n(0.02))
    return finish(g, out, 0.25)


def breath_in(g, v):
    dur = g.u(0.8, 1.1)
    x = breath_noise(g, v, dur, "h", [(0, 0), (0.5, 1), (0.85, 0.8), (1, 0)], 400, 5000)
    return finish(g, hp(x, 300) * 0.8)


def ouch(g, v):
    """Pained reaction when a sensitive spot (eyes, lips) is touched. Three shapes:
    'ah!' (sharp), 'ow' (a->oo glide) and 'ouch' (ow + 'ch')."""
    kind = g.ui(0, 2)
    if kind == 0:  # "ah!"
        dur = g.u(0.22, 0.32)
        y = syllable(g, v, dur, _jit(g, [(0, 5), (0.2, 6), (1, 0)]), [(0, "a"), (1, "a")],
                     [(0, 0), (0.04, 1), (0.4, 0.8), (1, 0)], breath=0.25)
    else:  # "ow" / "ouch"
        dur = g.u(0.32, 0.45)
        y = syllable(g, v, dur, _jit(g, [(0, 4), (0.25, 5), (1, -1)]), [(0, "a"), (0.35, "a"), (0.85, "u"), (1, "u")],
                     [(0, 0), (0.05, 1), (0.6, 0.8), (1, 0)], breath=0.22)
        if kind == 2:  # 'ch'
            ch_d = 0.09
            ch = bp(g.noise(ch_d), 2200 * v["fs"], 6000 * v["fs"], 2) * adsr(g.n(ch_d), 0.006, 0.02, 0.5, 0.06) * 0.07
            y = np.concatenate([y, np.zeros(g.n(0.03) + len(ch))])
            place(y, ch, g.n(dur + 0.015))
    # glottal onset: tiny catch of breath before
    pre = breath_noise(g, v, 0.05, "a", [(0, 0), (1, 0.3)])
    out = np.concatenate([pre, y])
    return finish(g, out, 0.28)


def annoyed(g, v):
    """Mild protest on repeated pokes: 'hey' (rise-fall) or a disapproving 'mm-mm'."""
    if g.ui(0, 1) == 0:  # hey
        h = breath_noise(g, v, 0.07, "e", [(0, 0), (1, 0.6)], 400, 6000)
        dur = g.u(0.28, 0.36)
        y = syllable(g, v, dur, _jit(g, [(0, 2), (0.35, 4), (1, -1)]), [(0, "e"), (0.55, "e"), (1, "i")],
                     [(0, 0.3), (0.1, 1), (0.7, 0.8), (1, 0)])
        out = np.concatenate([h, y])
    else:  # mm-mm (no)
        d1, gap, d2 = g.u(0.16, 0.22), g.u(0.06, 0.09), g.u(0.2, 0.28)
        a = syllable(g, v, d1, [(0, 3), (1, 2)], [(0, "m"), (1, "m")], [(0, 0), (0.2, 1), (0.8, 1), (1, 0)], nasal=True)
        b = syllable(g, v, d2, [(0, 1), (1, -3)], [(0, "m"), (1, "m")], [(0, 0), (0.2, 1), (0.7, 0.9), (1, 0)], nasal=True)
        out = np.zeros(g.n(d1 + gap + d2 + 0.05))
        place(out, a, 0)
        place(out, b, g.n(d1 + gap))
    return finish(g, out)


REACTIONS = {
    "relief": (relief, "Relieved exhale."),
    "content": (content, "Contented 'mmm'."),
    "approve": (approve, "'Mm-hm' approval."),
    "happy": (happy, "Soft happy chuckle."),
    "wince": (wince, "Sharp hiss through the teeth (a little sting)."),
    "breath": (breath_in, "Calm relaxed inhale."),
    "ouch": (ouch, "Pained 'ah!', 'ow' or 'ouch' when a sensitive spot (eyes, lips) is touched."),
    "annoyed": (annoyed, "Mild protest on repeated pokes: 'hey' or a disapproving 'mm-mm'."),
}


def make(reaction, voice):
    fn = REACTIONS[reaction][0]
    v = VOICES[voice]

    def recipe(g):
        return fn(g, v)

    recipe.__name__ = f"{reaction}_{voice}"
    return recipe


# module-level recipe functions, e.g. ouch_f1, relief_m2 (so worker processes can look them up by name)
for _r in REACTIONS:
    for _v in VOICES:
        globals()[f"{_r}_{_v}"] = make(_r, _v)
