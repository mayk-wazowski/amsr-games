"""Renders Smile Perfect's own sounds: close, crisp and dry, like a dental scraper heard from the chair.

Usage (from this folder): python3 generate_smile_sounds.py
Needs numpy, scipy and ffmpeg. Everything is synthesized from scratch; no samples are used.
"""
import os
import subprocess
import sys
import tempfile

import numpy as np
from scipy.io import wavfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "../../../.."))
sys.path.insert(0, os.path.join(ROOT, "src/game/audio/generator"))
from dsp import SR, Gen, bp, end_fade, expdec, fade, hp, loudness_momentary_max, lp, peak_limit, place, soft_clip  # noqa: E402


def grains(g, dur, rate, lo, hi, tau=(0.001, 0.004)):
    """Many tiny dry clicks."""
    out = np.zeros(g.n(dur))
    for _ in range(max(3, g.rng.poisson(rate * dur))):
        n = g.n(g.u(0.005, 0.018))
        f = g.u(lo, hi)
        c = bp(g.rng.standard_normal(n + 400), f * 0.7, f * 1.4)[400:] * expdec(n, g.u(*tau))
        place(out, c, g.n(g.u(0, dur * 0.88)), g.u(0.15, 1.0) ** 2)
    return out


def tick(g, f, tau, gain=1.0):
    """A small hard body ringing for a moment: enamel or a loose chip."""
    n = g.n(0.12)
    t = np.arange(n) / SR
    x = sum(a * np.sin(2 * np.pi * f * k * t + g.u(0, 6)) * expdec(n, tau / k) for k, a in ((1, 1.0), (1.58, 0.55), (2.41, 0.3)))
    return gain * x


def scrape(g):
    """Steel over a rough crust: a stick-slip rasp with a woody body, no squeal."""
    d = g.u(0.16, 0.28)
    t = g.t(d)
    env = np.sin(np.pi * np.clip(t / d, 0, 1)) ** 0.7
    rasp = 0.4 + 0.6 * np.clip(np.sin(2 * np.pi * np.cumsum(np.linspace(g.u(55, 80), g.u(80, 120), len(t))) / SR), 0, 1)
    body = bp(g.pink(d), 700, g.u(2600, 3600)) * rasp + 0.6 * bp(g.pink(d), 250, 700)
    return body * env + 0.7 * grains(g, d, 130, 1100, 3800)[: len(t)] * env


def crack(g):
    """One crunchy snap, then crumbs."""
    d = 0.42
    x = np.zeros(g.n(d))
    n = g.n(0.04)
    place(x, bp(g.noise(0.04), 500, 4200) * expdec(n, 0.006), 0, 1.5)
    place(x, tick(g, g.u(420, 640), 0.014), 0, 0.8)
    place(x, tick(g, g.u(700, 950), 0.01), g.n(g.u(0.012, 0.03)), 0.6)
    tail = grains(g, d, 110, 800, 3600)
    return x + 0.8 * tail * expdec(len(tail), 0.12)


def chip(g):
    """A chip bouncing off steel: two or three soft ticks."""
    x = np.zeros(g.n(0.4))
    at = 0.0
    gain = 1.0
    f = g.u(1200, 1900)
    for _ in range(int(g.u(2, 4.99))):
        place(x, tick(g, f * g.u(0.95, 1.06), 0.012), g.n(at), gain)
        at += g.u(0.05, 0.09) * (0.5 + gain * 0.5)
        gain *= 0.55
    return x


def big_crack(g):
    """Creaks under strain, a deep break, a shower of crumbs."""
    d = 1.3
    x = np.zeros(g.n(d))
    for k in range(6):
        place(x, tick(g, g.u(260, 420), 0.009), g.n(0.02 + k * g.u(0.035, 0.05)), 0.25 + k * 0.09)
    hit = g.n(0.34)
    n = g.n(0.3)
    f = np.geomspace(210, 95, n)
    place(x, np.sin(2 * np.pi * np.cumsum(f) / SR) * expdec(n, 0.06), hit, 1.5)
    n = g.n(0.07)
    place(x, bp(g.noise(0.07), 350, 4000) * expdec(n, 0.014), hit, 2.0)
    for k in range(3):
        place(x, crack(g), hit + g.n(0.03 + k * g.u(0.05, 0.08)), 0.7 - k * 0.15)
    tail = grains(g, 0.8, 90, 900, 4000)
    place(x, tail * expdec(len(tail), 0.25), hit, 0.9)
    return x


def pluck(g):
    """A wet little slip and a round pop."""
    x = np.zeros(g.n(0.4))
    n = g.n(0.13)
    place(x, bp(g.pink(0.13), 400, 2200) * np.linspace(0, 1, n) ** 2, 0, 0.6)
    place(x, g.bubble(g.u(480, 700), 1.0, 0.12), g.n(0.13), 1.0)
    place(x, g.bubble(g.u(900, 1300), 0.4), g.n(0.19), 0.6)
    return x


def polish(g):
    """Seamless loop: soft bristles whirring in paste, with small wet bubbles."""
    d = 4.0
    over = 0.5
    t = g.t(d + over)
    turn = 1 + 0.3 * np.sin(2 * np.pi * 13 * t) + 0.12 * np.sin(2 * np.pi * 2.0 * t)
    x = bp(g.pink(d + over), 350, 2600) * turn
    x += 0.05 * lp(np.sin(2 * np.pi * 104 * t) + 0.4 * np.sin(2 * np.pi * 208 * t), 400) * (1 + 0.1 * np.sin(2 * np.pi * 2 * t))
    for _ in range(60):
        place(x, g.bubble(g.u(600, 1700), g.u(0.02, 0.09)), g.n(g.u(0.0, d)))
    n, m = g.n(d), len(x) - g.n(d)
    k = np.linspace(0, 1, m)
    out = x[:n].copy()
    out[:m] = x[:m] * np.sqrt(k) + x[n : n + m] * np.sqrt(1 - k)
    return out


# id, recipe, variants, loudness (LUFS), loop
SOUNDS = [
    ("smile_scrape", scrape, 8, -26, False), ("smile_crack", crack, 6, -22, False), ("smile_chip", chip, 6, -27, False),
    ("smile_big_crack", big_crack, 3, -17, False), ("smile_pluck", pluck, 4, -22, False), ("smile_polish", polish, 1, -27, True),
]


def main():
    out = os.path.join(ROOT, "public/assets/audio/smile")
    os.makedirs(out, exist_ok=True)
    for si, (name, recipe, count, target, loop) in enumerate(SOUNDS):
        for i in range(count):
            x = recipe(Gen(12000 + si * 100 + i))
            x = soft_clip(lp(hp(x / (np.max(np.abs(x)) + 1e-9), 60), 7500), 1.1)
            if not loop:
                x = end_fade(fade(x, 0.002, 0.02))
            for _ in range(2):
                x = x * 10 ** ((target - loudness_momentary_max(x)) / 20)
                x, _ = peak_limit(x, -3.0)
            with tempfile.TemporaryDirectory() as td:
                wav = os.path.join(td, "x.wav")
                wavfile.write(wav, SR, np.asarray(np.clip(x, -1, 1) * 32767, dtype=np.int16))
                base = os.path.join(out, f"{name}_{i + 1:02d}")
                for args in (["-c:a", "libvorbis", "-q:a", "4", base + ".ogg"], ["-c:a", "libmp3lame", "-q:a", "4", base + ".mp3"]):
                    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav, "-map_metadata", "-1", *args], check=True)
        print(name, count, "ok")


if __name__ == "__main__":
    main()
