"""Renders Ear Perfect's own sounds: close, soft and a little muffled, as if heard from inside the ear.

Usage (from this folder): python3 generate_ear_sounds.py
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


def grains(g, dur, rate, lo, hi, tau=(0.001, 0.005)):
    """Many tiny dry clicks: the crackle of wax letting go."""
    out = np.zeros(g.n(dur))
    for _ in range(max(3, g.rng.poisson(rate * dur))):
        n = g.n(g.u(0.006, 0.022))
        f = g.u(lo, hi)
        c = bp(g.rng.standard_normal(n + 400), f * 0.7, f * 1.4)[400:] * expdec(n, g.u(*tau))
        place(out, c, g.n(g.u(0, dur * 0.88)), g.u(0.15, 1.0) ** 2)
    return out


def scrape(g):
    d = g.u(0.2, 0.34)
    t = g.t(d)
    env = np.sin(np.pi * np.clip(t / d, 0, 1)) ** 0.8
    rough = 0.55 + 0.45 * np.abs(lp(g.noise(d), g.u(22, 45))) * 6
    body = bp(g.pink(d), 260, g.u(1500, 2300)) * env * rough
    return body + 0.5 * grains(g, d, 120, 700, 2600) * env[: g.n(d)]


def crackle(g):
    d = g.u(0.34, 0.55)
    x = grains(g, d, 150, 500, 3800) + 0.35 * bp(g.pink(d), 150, 700) * expdec(g.n(d), 0.12)
    return x * np.linspace(1, 0.4, g.n(d))


def crumb(g):
    d = 0.22
    x = 0.7 * grains(g, d, 60, 800, 3000)
    n = g.n(0.09)
    f = g.u(240, 360)
    place(x, np.sin(2 * np.pi * np.cumsum(np.linspace(f, f * 1.7, n)) / SR) * expdec(n, 0.018), 60, 0.6)
    return x


def drop(g):
    """A warm drop landing close by, with a small round echo from the ear canal."""
    d = 0.6
    x = np.zeros(g.n(d))
    f = g.u(420, 640)
    place(x, g.bubble(f, 1.0, 0.16), 0)
    place(x, g.bubble(f * g.u(1.5, 1.9), 0.35), g.n(g.u(0.05, 0.09)))
    for k, at in enumerate((0.021, 0.047, 0.083)):
        place(x, lp(x[: g.n(0.3)].copy(), 1500 - k * 350), g.n(at), 0.32 * 0.6 ** k)
    return x + 0.12 * lp(g.noise(d), 500) * expdec(g.n(d), 0.05)


def plug_pop(g):
    """Suction builds, a deep round pop as air rushes back in, then a sticky tail."""
    d = 1.15
    x = np.zeros(g.n(d))
    n = g.n(0.26)
    rise = np.linspace(0, 1, n) ** 2.4
    place(x, bp(g.pink(0.26), 180, 1300) * rise, 0, 0.5)
    place(x, grains(g, 0.26, 140, 600, 2400) * rise, 0, 0.8)
    n = g.n(0.3)
    f = np.geomspace(g.u(130, 160), g.u(330, 400), n)
    pop = np.sin(2 * np.pi * np.cumsum(f) / SR) * expdec(n, 0.045)
    place(x, pop, g.n(0.26), 2.4)
    n = g.n(0.03)
    place(x, bp(g.noise(0.03), 700, 3200) * expdec(n, 0.005), g.n(0.26), 0.9)
    n = g.n(0.5)
    place(x, lp(g.pink(0.5), 900) * expdec(n, 0.13), g.n(0.27), 0.5)
    for _ in range(9):
        place(x, g.bubble(g.u(300, 1100), g.u(0.1, 0.35)), g.n(g.u(0.33, 0.8)))
    return x


# id, recipe, variants, loudness (LUFS)
SOUNDS = [("ear_scrape", scrape, 8, -26), ("ear_crackle", crackle, 6, -23), ("ear_crumb", crumb, 6, -23), ("ear_drop", drop, 5, -23), ("ear_plug_pop", plug_pop, 4, -17)]


def main():
    out = os.path.join(ROOT, "public/assets/audio/ear")
    os.makedirs(out, exist_ok=True)
    for si, (name, recipe, count, target) in enumerate(SOUNDS):
        for i in range(count):
            x = recipe(Gen(9000 + si * 100 + i))
            x = end_fade(fade(soft_clip(lp(hp(x / (np.max(np.abs(x)) + 1e-9), 60), 6500), 1.1), 0.002, 0.02))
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
