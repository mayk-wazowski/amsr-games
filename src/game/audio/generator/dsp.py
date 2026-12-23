"""Small DSP toolkit used to synthesize every Pore Perfect sound.

All sounds are original and made from scratch with numpy/scipy (no samples,
no recordings), so they carry no third-party license.
"""
import numpy as np
import scipy.signal as sg

SR = 48000


class Gen:
    """Random source + helpers bound to one seed, so each variation is repeatable."""

    def __init__(self, seed):
        self.rng = np.random.default_rng(seed)

    # ---------- basics ----------
    def n(self, d):
        return max(1, int(round(d * SR)))

    def t(self, d):
        return np.arange(self.n(d)) / SR

    def noise(self, d):
        return self.rng.standard_normal(self.n(d))

    def pink(self, d):
        n = self.n(d)
        white = self.rng.standard_normal(n + 4096)
        # Paul Kellet style pink filter
        b = [0.049922035, -0.095993537, 0.050612699, -0.004408786]
        a = [1, -2.494956002, 2.017265875, -0.522189400]
        return sg.lfilter(b, a, white)[4096:] * 8

    def u(self, lo, hi):
        return float(self.rng.uniform(lo, hi))

    def ui(self, lo, hi):
        return int(self.rng.integers(lo, hi + 1))

    # ---------- events ----------
    def bubble(self, f0, amp=1.0, eps=0.12, dur=None):
        """Van den Doel bubble: rising sine with exponential decay (water plinks)."""
        d = 0.13 * f0 + 0.0072 * f0 ** 1.5
        if dur is None:
            dur = min(0.25, 7.0 / d)
        tt = self.t(dur)
        eps = min(eps, 0.5 / (d * dur))  # keep the upward chirp gentle so tiny bubbles don't click
        f = f0 * (1 + eps * d * tt)
        ph = 2 * np.pi * np.cumsum(f) / SR
        env = np.exp(-d * tt) * (1 - np.exp(-tt / 0.0006)) ** 2
        return amp * np.sin(ph) * env

    def bubble_stream(self, dur, rate, f_lo, f_hi, amp_sigma=0.6, eps=0.12, circular=True, amp=1.0):
        """Poisson stream of bubbles, log-uniform sizes. circular=True wraps tails for loops."""
        out = np.zeros(self.n(dur))
        count = self.rng.poisson(rate * dur)
        for _ in range(count):
            f0 = np.exp(self.u(np.log(f_lo), np.log(f_hi)))
            a = amp * np.exp(self.rng.normal(0, amp_sigma)) * (1000.0 / f0) ** 0.35
            b = self.bubble(f0, a, eps)
            place(out, b, self.ui(0, len(out) - 1), circular=circular)
        return out


# ---------- filters ----------
def _sos(kind, f, order=2):
    f = np.atleast_1d(f).astype(float)
    f = np.clip(f, 10, SR / 2 * 0.98)
    return sg.butter(order, f if len(f) > 1 else f[0], btype=kind, fs=SR, output="sos")


def lp(x, f, order=2):
    return sg.sosfilt(_sos("lowpass", f, order), x)


def hp(x, f, order=2):
    return sg.sosfilt(_sos("highpass", f, order), x)


def bp(x, lo, hi, order=2):
    return sg.sosfilt(_sos("bandpass", [lo, hi], order), x)


def reso(x, f, bw):
    """Two-pole resonator (formants, body modes). Unity-ish peak gain."""
    r = np.exp(-np.pi * bw / SR)
    th = 2 * np.pi * f / SR
    a = [1, -2 * r * np.cos(th), r * r]
    b = [(1 - r * r) * 0.5, 0, -(1 - r * r) * 0.5]
    return sg.lfilter(b, a, x)


def tv_bandpass(x, fc, q=4.0, block=256):
    """Bandpass whose centre follows the array fc (per sample). Block-wise state-variable filter."""
    y = np.zeros_like(x)
    low = band = 0.0
    for i in range(0, len(x), block):
        f = float(np.mean(fc[i:i + block]))
        g = 2 * np.sin(np.pi * min(f, SR * 0.22) / SR)
        damp = 1.0 / q
        seg = x[i:i + block]
        out = np.empty_like(seg)
        for j, s in enumerate(seg):
            high = s - low - damp * band
            band += g * high
            low += g * band
            out[j] = band
        y[i:i + block] = out
    return y


def peaking(x, f, gain_db, q=1.0):
    A = 10 ** (gain_db / 40)
    w = 2 * np.pi * f / SR
    al = np.sin(w) / (2 * q)
    b = [1 + al * A, -2 * np.cos(w), 1 - al * A]
    a = [1 + al / A, -2 * np.cos(w), 1 - al / A]
    return sg.lfilter(np.array(b) / a[0], np.array(a) / a[0], x)


# ---------- envelopes / mixing ----------
def expdec(n, tau, attack=0.001):
    tt = np.arange(n) / SR
    return np.exp(-tt / tau) * (1 - np.exp(-tt / max(attack, 1e-5)))


def adsr(n, a, d, s, r):
    env = np.ones(n) * s
    na, nd, nr = int(a * SR), int(d * SR), int(r * SR)
    na = max(na, 1)
    env[:na] = np.linspace(0, 1, na) ** 1.5
    if nd > 0:
        env[na:na + nd] = np.linspace(1, s, len(env[na:na + nd]))
    if nr > 0:
        env[-nr:] *= np.linspace(1, 0, nr) ** 2
    return env


def place(buf, x, at, gain=1.0, circular=False):
    at = int(at)
    if circular:
        L = len(buf)
        idx = (np.arange(len(x)) + at) % L
        np.add.at(buf, idx, x * gain)
        return buf
    if at >= len(buf):
        return buf
    end = min(len(buf), at + len(x))
    if at < 0:
        x = x[-at:]
        at = 0
        end = min(len(buf), len(x))
    buf[at:end] += x[: end - at] * gain
    return buf


def fade(x, fin=0.002, fout=0.01):
    x = x.copy()
    a, b = int(fin * SR), int(fout * SR)
    if a > 0:
        x[:a] *= np.linspace(0, 1, a) ** 2
    if b > 0:
        x[-b:] *= np.linspace(1, 0, b) ** 2
    return x


def loopify(x, L, xf):
    """Seamless loop: take L samples, crossfade the overflow back into the head (equal power)."""
    x = np.asarray(x)
    assert x.shape[-1] >= L + xf
    out = x[..., :L].copy()
    w = np.linspace(0, np.pi / 2, xf)
    out[..., :xf] = out[..., :xf] * np.sin(w) + x[..., L:L + xf] * np.cos(w)
    return out


def trim_tail(x, thresh_db=-70):
    a = np.abs(x if x.ndim == 1 else x.max(axis=0))
    th = 10 ** (thresh_db / 20) * max(a.max(), 1e-9)
    idx = np.nonzero(a > th)[0]
    if len(idx) == 0:
        return x
    end = min(a.shape[-1], idx[-1] + int(0.01 * SR))
    y = x[..., :end].copy()
    k = min(int(0.008 * SR), y.shape[-1])
    y[..., -k:] *= np.linspace(1, 0, k)
    return y


def soft_clip(x, drive=1.0):
    return np.tanh(x * drive) / np.tanh(drive)


# ---------- reverb ----------
def make_ir(rng, rt60=1.2, predelay=0.012, damp=0.5, stereo=True, length=None):
    length = length or min(rt60 * 1.2, 4.0)
    n = int(length * SR)
    tt = np.arange(n) / SR
    chans = []
    for _ in range(2 if stereo else 1):
        nz = rng.standard_normal(n)
        bright = nz
        dark = lp(nz, 1800, 2)
        mixw = np.clip(tt / (rt60 * damp + 1e-6), 0, 1)
        ir = (bright * (1 - mixw) + dark * mixw * 2.0) * np.exp(-6.9 * tt / rt60)
        ir[: int(predelay * SR)] = 0
        # a few early reflections
        for _ in range(6):
            d = int(rng.uniform(predelay * 0.4, predelay * 3.5) * SR)
            if d < n:
                ir[d] += rng.uniform(-0.6, 0.6)
        ir /= np.sqrt(np.sum(ir ** 2)) + 1e-9
        chans.append(ir)
    return np.array(chans)


def reverb(x, rng, rt60=1.2, mix=0.2, predelay=0.012, damp=0.5, stereo_out=False):
    """Convolution reverb with a synthetic IR. Mono in -> mono or stereo out."""
    ir = make_ir(rng, rt60, predelay, damp, stereo=True)
    pad = np.concatenate([x, np.zeros(ir.shape[1])])
    wet = np.array([sg.fftconvolve(pad, ir[c])[: len(pad)] for c in range(2)])
    dry = np.array([pad, pad])
    out = dry * (1 - mix) + wet * mix * 1.4
    return out if stereo_out else out.mean(axis=0)


def reverb_circular(xs, rng, rt60=2.5, mix=0.3, predelay=0.02):
    """Reverb for a stereo loop: the tail wraps around to the start so the loop stays seamless."""
    L = xs.shape[1]
    ir = make_ir(rng, rt60, predelay, 0.5, stereo=True)
    out = xs.copy() * (1 - mix)
    for c in range(2):
        src = xs[c]
        wet = sg.fftconvolve(src, ir[c])
        folded = np.zeros(L)
        for k in range(0, len(wet), L):
            seg = wet[k:k + L]
            folded[: len(seg)] += seg
        out[c] += folded * mix * 1.4
    return out


def pan(x, p):
    """p in -1..1, equal power. Mono in -> stereo out."""
    a = (p + 1) * np.pi / 4
    return np.array([x * np.cos(a), x * np.sin(a)])


# ---------- loudness (ITU-R BS.1770 K-weighting at 48 kHz) ----------
_K1 = ([1.53512485958697, -2.69169618940638, 1.19839281085285], [1.0, -1.69065929318241, 0.73248077421585])
_K2 = ([1.0, -2.0, 1.0], [1.0, -1.99004745483398, 0.99007225036621])


def _kw(x):
    return sg.lfilter(*_K2, sg.lfilter(*_K1, x))


def loudness_momentary_max(x):
    """Max 400 ms momentary loudness in LUFS (good measure for short one-shots)."""
    chans = x if x.ndim == 2 else x[None, :]
    win = int(0.4 * SR)
    ms = None
    for c in chans:
        c = np.concatenate([c, np.zeros(win)])
        k = _kw(c) ** 2
        cs = np.concatenate([[0], np.cumsum(k)])
        m = (cs[win:] - cs[:-win]) / win
        ms = m if ms is None else ms + m
    return -0.691 + 10 * np.log10(np.max(ms) + 1e-12)


def loudness_integrated(x):
    import pyloudnorm as pyln
    meter = pyln.Meter(SR)
    data = x.T if x.ndim == 2 else x
    return meter.integrated_loudness(data)


def true_peak_db(x):
    up = sg.resample_poly(x if x.ndim == 1 else x.T, 4, 1, axis=0)
    return 20 * np.log10(np.max(np.abs(up)) + 1e-12)


def peak_limit(x, ceil_db=-1.5, max_red_db=4.0, look_ms=1.0):
    """Very short lookahead limiter for transient one-shots (shaves only the first ms of a click).
    Returns (y, reduction_db_used)."""
    from scipy.ndimage import minimum_filter1d
    ceil = 10 ** (ceil_db / 20)
    a = np.abs(x) if x.ndim == 1 else np.abs(x).max(axis=0)
    peak = a.max()
    if peak <= ceil:
        return x, 0.0
    floor = 10 ** (-max_red_db / 20)
    g = np.clip(ceil / (a + 1e-12), floor, 1.0)
    k = max(1, int(look_ms * SR / 1000))
    g = minimum_filter1d(g, 2 * k + 1)
    w = np.hanning(2 * k + 3)[1:-1]
    g = np.convolve(g, w / w.sum(), mode="same")
    return x * g, float(20 * np.log10(g.min()))


def end_fade(x, frac=0.3):
    """Fade the last part of a synthesized note to zero so truncated decays never click."""
    n = x.shape[-1]
    k = max(1, int(n * frac))
    w = np.ones(n)
    w[-k:] = np.cos(np.linspace(0, np.pi / 2, k)) ** 2
    return x * w


def circ(fn, x, pad_s=0.5):
    """Apply a filter to a loop as if it were circular (pre-roll with the loop's own tail)."""
    k = min(int(pad_s * SR), x.shape[-1])
    y = fn(np.concatenate([x[..., -k:], x], axis=-1))
    return y[..., k:]
