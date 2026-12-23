"""Recipes for character reactions (non-verbal voice), UI sounds, rewards, ambience and music."""
import numpy as np
from dsp import (SR, end_fade, circ, lp, hp, bp, reso, peaking, expdec, adsr, place, fade, loopify,
                 trim_tail, reverb, reverb_circular, pan, soft_clip)


def mtof(m):
    return 440.0 * 2 ** ((m - 69) / 12)


# =====================================================================
# Voice (formant synthesis, non-verbal)
# =====================================================================
VOWELS = {
    # (freq, bandwidth, gain)
    "m": [(270, 60, 1.0), (1100, 200, 0.08), (2300, 250, 0.05), (3000, 300, 0.03)],
    "ah": [(720, 90, 1.0), (1220, 110, 0.55), (2600, 160, 0.25), (3400, 250, 0.1)],
    "uh": [(560, 90, 1.0), (1100, 120, 0.45), (2500, 170, 0.2), (3400, 250, 0.08)],
    "h": [(600, 400, 0.6), (1500, 600, 0.6), (2600, 700, 0.5), (4000, 900, 0.3)],
}


def glottal(g, f0, breath=0.3):
    """Band-limited glottal-ish source with jitter, shimmer and aspiration."""
    n = len(f0)
    jitter = 1 + 0.006 * lp(g.noise(n / SR), 30, 1) * 4
    f = f0 * jitter
    ph = 2 * np.pi * np.cumsum(f) / SR
    src = np.zeros(n)
    kmax = int(5000 / max(np.min(f0), 60))
    for k in range(1, kmax + 1):
        mask = (k * f) < 5000
        src += mask * np.sin(k * ph) / k ** 1.25
    shimmer = 1 + 0.05 * lp(g.noise(n / SR), 20, 1) * 4
    asp = hp(g.noise(n / SR), 400, 1) * 0.35
    return src * shimmer * (1 - breath) + asp * breath


def formants(x, vowel, shift=1.0):
    y = np.zeros_like(x)
    for f, bw, gain in VOWELS[vowel]:
        y += reso(x, f * shift, bw * shift) * gain
    return y


def voice_hum(g, contour, dur, breath=0.25, vowel="m", shift=1.0, base=None):
    """Closed-mouth hum following a pitch contour given as (time_frac, semitones) points."""
    n = g.n(dur)
    base = base or g.u(150, 200)
    xs = np.array([p[0] for p in contour]) * (n - 1)
    st = np.interp(np.arange(n), xs, np.array([p[1] for p in contour]))
    vib = 0.15 * np.sin(2 * np.pi * 5.2 * np.arange(n) / SR) * np.clip(np.arange(n) / SR / 0.3, 0, 1)
    f0 = base * 2 ** ((st + vib) / 12)
    y = formants(glottal(g, f0, breath), vowel, shift)
    return lp(y, 1700, 2) if vowel == "m" else lp(y, 5000, 2)


def hum_content(g):
    """Contented 'mmm' (towel feels nice)."""
    dur = g.u(0.9, 1.3)
    x = voice_hum(g, [(0, 2), (0.25, 3), (1, -2.5)], dur, breath=0.3)
    x *= adsr(len(x), 0.12, 0.1, 0.85, dur * 0.45)
    return finish_voice(g, x)


def hum_approve(g):
    """'Mm-hm' approval: two syllables, second rises."""
    d1, gap, d2 = g.u(0.22, 0.3), g.u(0.06, 0.1), g.u(0.3, 0.42)
    base = g.u(150, 200)
    a = voice_hum(g, [(0, 0), (1, -1)], d1, base=base) * adsr(g.n(d1), 0.04, 0.03, 0.9, 0.08)
    b = voice_hum(g, [(0, -1), (1, 3.5)], d2, base=base) * adsr(g.n(d2), 0.05, 0.03, 0.9, 0.15)
    out = np.zeros(g.n(d1 + gap + d2 + 0.1))
    place(out, a, 0)
    place(out, b, int((d1 + gap) * SR))
    return finish_voice(g, out)


def sigh_relief(g):
    """Relieved exhale 'haaah', mostly breath with a little voice."""
    dur = g.u(1.0, 1.4)
    n = g.n(dur)
    tt = np.arange(n) / SR
    breath = formants(g.pink(dur), "h") * 0.5 + formants(g.pink(dur), "ah") * 0.5
    voiced = voice_hum(g, [(0, 1), (1, -4)], dur, breath=0.6, vowel="ah", base=g.u(130, 170))
    venv = np.clip(np.sin(np.pi * np.clip((tt - dur * 0.1) / (dur * 0.6), 0, 1)), 0, 1) * 0.35
    x = lp(breath, 5000, 2) * 0.9 + voiced * venv
    x *= adsr(n, 0.08, 0.15, 0.7, dur * 0.55)
    return finish_voice(g, x)


def wince(g):
    """Sharp intake through teeth 'tsss' when something stings a little."""
    dur = g.u(0.35, 0.5)
    n = g.n(dur)
    x = peaking(bp(g.noise(dur), 3500, 8500, 2), 5500, 4, 1.5) * 0.6 + bp(g.noise(dur), 1500, 3500, 2) * 0.15
    x *= adsr(n, 0.03, 0.05, 0.7, dur * 0.4)
    t0 = bp(g.noise(0.01), 2000, 8000) * expdec(g.n(0.01), 0.002) * 0.4
    out = np.zeros(n + g.n(0.05))
    place(out, t0, 0)
    place(out, x, int(0.01 * SR))
    return finish_voice(g, out, rt=0.25)


def chuckle(g):
    """Soft happy 'hm-hm' chuckle."""
    base = g.u(160, 210)
    out = np.zeros(g.n(0.8))
    t = 0.0
    for i in range(g.ui(2, 3)):
        d = g.u(0.1, 0.14)
        s = voice_hum(g, [(0, 1 - i), (1, -1 - i)], d, breath=0.5, base=base)
        s *= adsr(len(s), 0.015, 0.03, 0.7, 0.05)
        place(out, s, int(t * SR))
        t += d + g.u(0.05, 0.08)
    return finish_voice(g, out)


def breath_in(g):
    """Calm, relaxed nasal inhale before the towel."""
    dur = g.u(0.8, 1.1)
    x = formants(g.pink(dur), "h", shift=1.2) * adsr(g.n(dur), dur * 0.5, 0.1, 0.8, dur * 0.35)
    x = hp(x, 300) * 0.8
    return finish_voice(g, x)


def finish_voice(g, x, rt=0.35):
    x = hp(x, 90)
    x = peaking(x, 3000, -2, 1)
    x = reverb(x, g.rng, rt60=rt, mix=0.1, predelay=0.006)
    return trim_tail(fade(x, 0.005, 0.05))


# =====================================================================
# Musical instruments
# =====================================================================
def kalimba(g, f, dur=1.5, vel=1.0):
    tt = g.t(dur)
    x = np.sin(2 * np.pi * f * tt) * np.exp(-tt / (0.55 * vel + 0.3))
    x += 0.3 * np.sin(2 * np.pi * f * 5.95 * tt) * np.exp(-tt / 0.04)
    x += 0.12 * np.sin(2 * np.pi * f * 2.0 * tt) * np.exp(-tt / 0.25)
    click = bp(g.noise(0.003), 2000, 9000) * expdec(g.n(0.003), 0.0005) * 0.15
    x[: len(click)] += click
    return end_fade(x * (1 - np.exp(-tt / 0.0008)) * vel)


def glock(g, f, dur=1.8, vel=1.0):
    tt = g.t(dur)
    x = np.sin(2 * np.pi * f * tt) * np.exp(-tt / 0.7)
    x += 0.35 * np.sin(2 * np.pi * f * 2.76 * tt) * np.exp(-tt / 0.18)
    x += 0.15 * np.sin(2 * np.pi * f * 5.40 * tt) * np.exp(-tt / 0.06)
    return end_fade(x * (1 - np.exp(-tt / 0.0005)) * vel)


def bell(g, f, dur=3.0, vel=1.0):
    tt = g.t(dur)
    parts = [(0.5, 0.25, 1.4), (1.0, 1.0, 1.2), (1.19, 0.3, 0.8), (1.5, 0.25, 0.7), (2.0, 0.4, 0.6),
             (2.74, 0.25, 0.35), (3.0, 0.15, 0.3), (4.07, 0.1, 0.2)]
    x = np.zeros(len(tt))
    for r, a, d in parts:
        if f * r < SR * 0.45:
            x += a * np.sin(2 * np.pi * f * r * tt + g.u(0, 6)) * np.exp(-tt / d)
    return end_fade(x * (1 - np.exp(-tt / 0.001)) * vel * 0.6)


def chime_tube(g, f, dur=4.0, vel=1.0):
    tt = g.t(dur)
    x = np.zeros(len(tt))
    for r, a, d in [(1.0, 1.0, 2.5), (2.756, 0.5, 1.4), (5.404, 0.25, 0.7), (8.933, 0.12, 0.35)]:
        if f * r < SR * 0.45:
            x += a * np.sin(2 * np.pi * f * r * tt + g.u(0, 6)) * np.exp(-tt / d)
    return end_fade(x * (1 - np.exp(-tt / 0.0008)) * vel, 0.4)


def epiano(g, f, dur, vel=0.8, release=0.25):
    """FM electric piano (Rhodes-like): bell tine at the attack, warm body after."""
    total = dur + release
    tt = g.t(total)
    idx = (2.2 * vel) * np.exp(-tt / 0.35) + 0.35
    mod = np.sin(2 * np.pi * f * tt) * idx
    x = np.sin(2 * np.pi * f * tt + mod)
    x += 0.18 * vel * np.sin(2 * np.pi * f * 14.0 * tt) * np.exp(-tt / 0.025)
    decay = 1.8 * (220 / max(f, 80)) ** 0.4
    env = np.exp(-tt / decay) * (1 - np.exp(-tt / 0.002))
    rel = np.ones(len(tt))
    k = int(dur * SR)
    rel[k:] = np.exp(-(np.arange(len(tt) - k) / SR) / (release / 4))
    return end_fade(x * env * rel * vel, 0.15)


def pad_voice(g, f, dur, attack=1.5, release=2.0, cutoff=1400):
    """Warm detuned-saw pad note, stereo."""
    import scipy.signal as sg
    total = dur + release
    tt = g.t(total)
    L = np.zeros(len(tt))
    R = np.zeros(len(tt))
    for det, p in [(-0.11, -0.8), (-0.04, -0.3), (0.04, 0.3), (0.11, 0.8)]:
        fr = f * 2 ** (det / 12)
        s = sg.sawtooth(2 * np.pi * fr * tt + g.u(0, 6))
        a = (p + 1) * np.pi / 4
        L += s * np.cos(a)
        R += s * np.sin(a)
    env = adsr(len(tt), attack, 0.0, 1.0, release)
    out = np.array([lp(L, cutoff, 4), lp(R, cutoff, 4)]) * env * 0.12
    return out


def sub_bass(g, f, dur, vel=0.7):
    tt = g.t(dur + 0.2)
    x = np.sin(2 * np.pi * f * tt) + 0.15 * np.sin(4 * np.pi * f * tt)
    return x * adsr(len(tt), 0.02, 0.3, 0.7, 0.25) * vel


# =====================================================================
# UI
# =====================================================================
def ui_click(g):
    """Soft rounded 'tok' for buttons."""
    tt = g.t(0.12)
    f0 = g.u(900, 1150)
    f = f0 * (0.82 + 0.18 * np.exp(-tt / 0.006))
    ph = 2 * np.pi * np.cumsum(f) / SR
    x = np.sin(ph) * expdec(len(tt), 0.018, 0.0004)
    x += 0.25 * np.sin(2.35 * ph) * expdec(len(tt), 0.008, 0.0003)
    x += bp(g.noise(0.12), 3000, 9000) * expdec(len(tt), 0.0008, 0.00005) * 0.25
    return trim_tail(reverb(x, g.rng, rt60=0.25, mix=0.06))


def ui_hover(g):
    tt = g.t(0.06)
    x = np.sin(2 * np.pi * g.u(2200, 2600) * tt) * expdec(len(tt), 0.008, 0.0005)
    return fade(x, 0.0005, 0.01)


def notes_seq(g, inst, notes, spacing, tail=1.5, vel=1.0, rt=0.9, mix=0.18):
    total = spacing * len(notes) + tail
    out = np.zeros(g.n(total))
    for i, m in enumerate(notes):
        v = vel * (1 - 0.06 * i) if isinstance(vel, float) else vel[i]
        place(out, inst(g, mtof(m), vel=v), int(i * spacing * SR))
    return trim_tail(reverb(out, g.rng, rt60=rt, mix=mix))


def ui_confirm(g):
    return notes_seq(g, kalimba, [76, 83], 0.07, tail=0.8, vel=0.9)


def ui_back(g):
    return notes_seq(g, kalimba, [79, 72], 0.07, tail=0.7, vel=0.8)


def ui_toggle_on(g):
    return notes_seq(g, kalimba, [84], 0.05, tail=0.5, vel=0.7)


def ui_toggle_off(g):
    return notes_seq(g, kalimba, [77], 0.05, tail=0.5, vel=0.7)


def ui_error(g):
    """Gentle 'nope': two low muted notes, soft not harsh."""
    import scipy.signal as sg
    out = np.zeros(g.n(0.5))
    for i, m in enumerate([57, 56]):
        tt = g.t(0.16)
        f = mtof(m)
        x = sg.sawtooth(2 * np.pi * f * tt, 0.5) * 0.6 + np.sin(2 * np.pi * f * tt)
        x = lp(x, 900, 2) * adsr(len(tt), 0.005, 0.05, 0.6, 0.08)
        place(out, x * 0.6, int(i * 0.13 * SR))
    return trim_tail(reverb(out, g.rng, rt60=0.3, mix=0.08))


def ui_whoosh(g, rising=True):
    dur = 0.32
    tt = g.t(dur)
    from dsp import tv_bandpass
    fc = (600 * 5 ** (tt / dur)) if rising else (3000 * 0.2 ** (tt / dur))
    x = tv_bandpass(g.pink(dur), fc, q=2.0) * np.sin(np.pi * tt / dur) ** 2
    return fade(x * 0.5, 0.005, 0.03)


def ui_open(g):
    return ui_whoosh(g, True)


def ui_close(g):
    return ui_whoosh(g, False)


def ui_type(g):
    """Tiny tick for keyboard typing in the name field."""
    x = bp(g.noise(0.02), 2000, 7000) * expdec(g.n(0.02), 0.002, 0.0001)
    return fade(x * 0.6, 0.0002, 0.005)


# =====================================================================
# Rewards
# =====================================================================
def coin(g):
    """Soft bright coin: two quick metallic notes."""
    base = g.ui(83, 86)
    out = np.zeros(g.n(1.0))
    for i, m in enumerate([base, base + 5]):
        place(out, glock(g, mtof(m), dur=0.8, vel=0.8 if i == 0 else 1.0), int(i * 0.065 * SR))
    return trim_tail(reverb(out, g.rng, rt60=0.7, mix=0.15))


def star(g, level):
    """Star earned. level 1-3 climbs in pitch and sparkle."""
    root = [76, 79, 84][level - 1]
    out = np.zeros(g.n(2.2))
    place(out, glock(g, mtof(root), vel=1.0), 0)
    place(out, glock(g, mtof(root + 7), vel=0.6), int(0.05 * SR))
    for i in range(4 + 2 * level):
        place(out, glock(g, mtof(root + 12 + g.ui(0, 12)), dur=0.6, vel=0.15), int((0.06 + i * 0.03) * SR))
    return trim_tail(reverb(out, g.rng, rt60=1.2, mix=0.2))


def star_1(g):
    return star(g, 1)


def star_2(g):
    return star(g, 2)


def star_3(g):
    return star(g, 3)


def xp_tick(g):
    return notes_seq(g, kalimba, [g.ui(88, 92)], 0.03, tail=0.3, vel=0.5, mix=0.1)


def success_chime(g):
    """Blemish done: bright, short, satisfying 3-note arpeggio."""
    root = [72, 74, 77][g.ui(0, 2)]
    return notes_seq(g, kalimba, [root, root + 4, root + 7, root + 12], 0.055, tail=1.4, vel=0.9, rt=1.1)


def stage_complete(g):
    return notes_seq(g, bell, [72, 79, 84], 0.12, tail=2.5, vel=0.8, rt=1.6, mix=0.22)


def treatment_complete(g):
    """End of treatment: kalimba run over a warm chord swell."""
    out_m = notes_seq(g, kalimba, [72, 76, 79, 83, 84, 88], 0.08, tail=2.5, vel=0.85, rt=1.8, mix=0.2)
    pad = sum(pad_voice(g, mtof(m), 1.2, attack=0.4, release=1.4, cutoff=1800) for m in [48, 55, 59, 64])
    out = np.zeros((2, max(len(out_m), pad.shape[1])))
    out[:, :len(out_m)] += out_m * 0.9
    out[:, :pad.shape[1]] += pad * 0.8
    return trim_tail(out)


def level_up(g):
    out_m = notes_seq(g, glock, [72, 76, 79, 84, 88, 91, 96], 0.06, tail=2.0, vel=0.8, rt=1.6, mix=0.22)
    pad = sum(pad_voice(g, mtof(m), 1.4, attack=0.25, release=1.4, cutoff=2400) for m in [48, 60, 64, 67, 71])
    out = np.zeros((2, max(len(out_m), pad.shape[1])))
    out[:, :len(out_m)] += out_m
    out[:, :pad.shape[1]] += pad * 0.7
    return trim_tail(out)


def mistake(g):
    """Gentle 'careful' cue for an invalid action: low soft wobble, not punishing."""
    tt = g.t(0.35)
    f = mtof(52) * (1 - 0.05 * tt / 0.35)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * adsr(len(tt), 0.01, 0.1, 0.5, 0.2)
    x = x * (1 + 0.3 * np.sin(2 * np.pi * 14 * tt))
    return trim_tail(reverb(lp(x, 1000), g.rng, rt60=0.4, mix=0.1))


def purchase(g):
    a = coin(g)
    b = notes_seq(g, kalimba, [84, 88, 91], 0.05, tail=0.8, vel=0.7)
    out = np.zeros(max(len(a), len(b) + g.n(0.12)))
    out[:len(a)] += a
    place(out, b, g.n(0.12))
    return out


# =====================================================================
# Ambience (stereo, seamless)
# =====================================================================
PENTA = [0, 2, 4, 7, 9]


def spa_ambience(g):
    """Quiet spa room: soft fountain trickle, low room tone, occasional distant wind chimes. 48 s."""
    L = 48.0
    n = g.n(L)
    room = loopify(lp(g.pink(L + 1), 350, 2) * 0.05, n, g.n(1.0))
    out = np.array([room, room * 0.95])
    for side in (-0.6, 0.5):
        tr = g.bubble_stream(L, 55, 500, 3200, amp_sigma=0.6, eps=0.12, circular=True, amp=0.12)
        st = loopify(lp(hp(g.pink(L + 1), 800), 4000) * 0.012, n, g.n(1.0))
        out += pan(lp(tr + st, 6500), side)
    t = g.u(1, 4)
    chimes = np.zeros((2, n))
    while t < L - 1:
        p = g.u(-0.7, 0.7)
        k = g.ui(2, 5)
        for j in range(k):
            m = 84 + PENTA[g.ui(0, 4)] + 12 * g.ui(0, 1)
            c = chime_tube(g, mtof(m), dur=4.0, vel=g.u(0.02, 0.05))
            cs = pan(c, p + g.u(-0.15, 0.15))
            at = int((t + j * g.u(0.08, 0.3)) * SR)
            idx = (np.arange(cs.shape[1]) + at) % n
            np.add.at(chimes[0], idx, cs[0])
            np.add.at(chimes[1], idx, cs[1])
        t += g.u(7, 13)
    out += chimes
    return reverb_circular(out, g.rng, rt60=2.2, mix=0.3)


def treatment_room_tone(g):
    """Even quieter, steady clinic tone for the treatment stage (no chimes). 20 s."""
    L = 20.0
    n = g.n(L)
    room = loopify(lp(g.pink(L + 1), 300, 2) * 0.06, n, g.n(1.0))
    hvac = loopify(bp(g.pink(L + 1), 150, 900) * 0.02, n, g.n(1.0))
    tr = g.bubble_stream(L, 25, 600, 3000, amp_sigma=0.6, circular=True, amp=0.06)
    out = np.array([room + hvac, room * 0.97 + hvac]) + pan(lp(tr, 5000), 0.4)
    return reverb_circular(out, g.rng, rt60=1.5, mix=0.25)


# =====================================================================
# Music (stereo, seamless loops)
# =====================================================================
def place_st(buf, x, at):
    """Circular placement of a mono or stereo event into a stereo loop buffer."""
    if x.ndim == 1:
        x = np.array([x, x])
    L = buf.shape[1]
    idx = (np.arange(x.shape[1]) + int(at)) % L
    np.add.at(buf[0], idx, x[0])
    np.add.at(buf[1], idx, x[1])


def music_spa(g):
    """'Still Water': calm spa track, 72 BPM, 16 bars, pad + Rhodes + kalimba melody + soft bass."""
    bpm = 72
    beat = 60 / bpm
    bars = 16
    L = bars * 4 * beat
    n = g.n(L)
    buf = np.zeros((2, n))
    # chords (midi), one per bar, key of C
    prog = [
        [53, 57, 60, 64],  # Fmaj7
        [52, 55, 59, 62],  # Em7
        [57, 60, 64, 67],  # Am7
        [50, 53, 57, 60],  # Dm7
        [53, 57, 60, 64],
        [52, 55, 59, 62],
        [50, 53, 57, 60],
        [55, 59, 62, 65],  # G7
    ] * 2
    bass = [41, 40, 45, 38, 41, 40, 38, 43] * 2
    for b in range(bars):
        t0 = b * 4 * beat
        ch = prog[b]
        # pad
        for m in ch:
            place_st(buf, pad_voice(g, mtof(m), 4 * beat, attack=1.2, release=2.0, cutoff=1300) * 0.55, t0 * SR)
        # bass
        place_st(buf, sub_bass(g, mtof(bass[b]), 3.6 * beat, 0.32), t0 * SR)
        # rhodes broken chord, gentle
        pattern = [0, 1.5, 2, 3] if b % 2 == 0 else [0, 1, 2.5]
        for i, p in enumerate(pattern):
            m = ch[(i + b) % 4] + 12
            vel = g.u(0.35, 0.5)
            e = epiano(g, mtof(m), beat * 1.6, vel=vel)
            place_st(buf, pan(e, g.u(-0.35, 0.35)) * 0.32, (t0 + p * beat + g.u(0, 0.015)) * SR)
    # kalimba melody, sparse, pentatonic over the chords
    scale = [72, 74, 76, 79, 81, 84]
    t = 2 * beat
    k = 3
    while t < L - beat:
        k = max(0, min(len(scale) - 1, k + g.ui(-2, 2)))
        m = scale[k]
        place_st(buf, pan(kalimba(g, mtof(m), dur=2.0, vel=g.u(0.12, 0.2)), g.u(-0.4, 0.4)), t * SR)
        t += beat * [1, 1.5, 2, 2, 3][g.ui(0, 4)]
    buf = reverb_circular(buf, g.rng, rt60=3.0, mix=0.32, predelay=0.03)
    return circ(lambda y: hp(y, 30), buf)


def drum_kick(g):
    tt = g.t(0.4)
    f = 45 + 75 * np.exp(-tt / 0.03)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * expdec(len(tt), 0.18, 0.001)
    return lp(x, 2000) * 0.9


def drum_snare(g):
    """Soft brushed rim / snare for lo-fi."""
    tt = g.t(0.3)
    nz = bp(g.noise(0.3), 1200, 7000) * expdec(len(tt), 0.07, 0.002)
    tone = np.sin(2 * np.pi * 190 * tt) * expdec(len(tt), 0.04, 0.001)
    return lp(nz * 0.45 + tone * 0.3, 6000)


def drum_hat(g, open_=False):
    tt = g.t(0.2)
    x = hp(g.noise(0.2), 7000, 2) * expdec(len(tt), 0.08 if open_ else 0.02, 0.0005)
    return x * 0.18


def music_lofi(g):
    """'Pore Perfect Lo-fi': mellow lo-fi beat, 78 BPM, swing, Rhodes chords, vinyl crackle. 16 bars."""
    bpm = 78
    beat = 60 / bpm
    bars = 16
    L = bars * 4 * beat
    n = g.n(L)
    buf = np.zeros((2, n))
    prog = [
        [50, 53, 57, 60, 64],  # Dm9
        [55, 59, 62, 65, 69],  # G13-ish
        [48, 52, 55, 59, 62],  # Cmaj9
        [45, 48, 52, 55, 59],  # Am9
    ] * 4
    bass = [38, 43, 36, 33] * 4
    swing = 0.62
    for b in range(bars):
        t0 = b * 4 * beat
        ch = prog[b]
        # rhodes comping: on 1 and the 'and' of 2
        for hit, dur in [(0, 1.4), (1 + swing, 1.6)] + ([(3 + swing, 0.6)] if b % 4 == 3 else []):
            for m in ch[1:]:
                e = epiano(g, mtof(m), dur * beat, vel=g.u(0.35, 0.48))
                place_st(buf, pan(e, g.u(-0.25, 0.25)) * 0.2, (t0 + hit * beat + g.u(0, 0.02)) * SR)
        place_st(buf, sub_bass(g, mtof(bass[b]), 1.8 * beat, 0.4), t0 * SR)
        place_st(buf, sub_bass(g, mtof(bass[b] + (7 if b % 2 else 12)), 1.0 * beat, 0.3), (t0 + (2 + swing) * beat) * SR)
        # drums
        dr = np.zeros(g.n(4 * beat + 0.5))
        for p in [0, 2 + swing] + ([1.5 + 0.12] if b % 2 else []):
            place(dr, drum_kick(g) * g.u(0.8, 0.95), int(p * beat * SR))
        for p in [1, 3]:
            place(dr, drum_snare(g) * g.u(0.75, 0.9), int((p * beat + 0.012) * SR))
        for i in range(8):
            p = (i // 2) + (swing if i % 2 else 0)
            place(dr, drum_hat(g, open_=(i == 7 and b % 4 == 3)) * g.u(0.5, 1.0) * (0.7 if i % 2 else 1), int(p * beat * SR))
        place_st(buf, pan(dr, 0.05) * 0.7, t0 * SR)
    # melody: sparse kalimba hook in the second half
    hook = [(0, 76), (0.5 + 0.12, 74), (1.5, 72), (3, 69)]
    for b in range(8, 16, 2):
        for p, m in hook:
            place_st(buf, pan(kalimba(g, mtof(m + (0 if b % 4 == 0 else 2)), 1.5, vel=0.22), 0.3), (b * 4 * beat + p * beat) * SR)
    # warmth: gentle saturation + lowpass
    buf = reverb_circular(buf, g.rng, rt60=1.6, mix=0.18)
    buf = soft_clip(buf * 1.5, 1.2) / 1.5
    buf = circ(lambda y: lp(y, 9000, 2), buf)
    # vinyl crackle + hiss (seamless)
    crackle = np.zeros(n)
    for _ in range(int(L * 9)):
        at = g.ui(0, n - 1)
        c = hp(g.noise(0.002), 2000) * expdec(g.n(0.002), 0.0003) * np.exp(g.rng.normal(-3.2, 0.8))
        place(crackle, c, at, circular=True)
    hiss = loopify(bp(g.noise(L + 0.5), 3000, 12000) * 0.004, n, g.n(0.5))
    buf += np.array([crackle + hiss, crackle * 0.9 + hiss])
    return circ(lambda y: hp(y, 30), buf)


def music_results(g):
    """Short warm results-screen loop, 90 BPM, 8 bars, light and happy."""
    bpm = 90
    beat = 60 / bpm
    bars = 8
    L = bars * 4 * beat
    n = g.n(L)
    buf = np.zeros((2, n))
    prog = [[60, 64, 67, 71], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65]] * 2
    bass = [48, 45, 41, 43] * 2
    for b in range(bars):
        t0 = b * 4 * beat
        for m in prog[b]:
            place_st(buf, pad_voice(g, mtof(m), 4 * beat, attack=0.6, release=1.5, cutoff=1800) * 0.4, t0 * SR)
        for q in range(4):
            place_st(buf, sub_bass(g, mtof(bass[b]), 0.8 * beat, 0.25 if q else 0.35), (t0 + q * beat) * SR)
        for i in range(8):
            m = prog[b][[0, 1, 2, 3, 2, 1, 2, 3][i]] + 12
            place_st(buf, pan(kalimba(g, mtof(m), 1.2, vel=g.u(0.12, 0.18)), (-0.3, 0.3)[i % 2]), (t0 + i * beat / 2) * SR)
    buf = reverb_circular(buf, g.rng, rt60=2.0, mix=0.25)
    return circ(lambda y: hp(y, 30), buf)


def sparkle(g):
    """Fresh, clean skin shine: a quick shimmer of high bell notes."""
    out = np.zeros(g.n(2.0))
    notes = [88, 91, 93, 96, 98, 100, 103]
    for i in range(g.ui(6, 9)):
        m = notes[g.ui(0, len(notes) - 1)]
        place(out, glock(g, mtof(m), dur=0.9, vel=g.u(0.15, 0.4) * (1 - i * 0.06)), int((i * g.u(0.025, 0.045)) * SR))
    return trim_tail(reverb(out, g.rng, rt60=1.4, mix=0.25))
