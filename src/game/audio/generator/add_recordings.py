"""Puts real recordings (a phone is fine) into the game, in place of a made sound or mixed in with its takes.

    python3 add_recordings.py pop my_pops.m4a                 # use only the recordings for 'pop'
    python3 add_recordings.py squelch slime.wav --mode mix    # play them among the made ones
    python3 add_recordings.py pop --remove                    # back to the made sounds

One file can hold many takes with a short pause between them: it is cut at the pauses. Each take is trimmed so it
starts at once, cleaned of rumble, and set to the same loudness as the sound it stands in for, so nothing else in the
game has to change. Loops (ids ending in _loop) take one steady recording of 3 seconds or more.
Only add recordings you made or may use in a game, and list them in AUDIO_LICENSES.md.
Needs: numpy, scipy, pyloudnorm, ffmpeg."""
import argparse
import json
import os
import re
import subprocess
import sys
import tempfile

import numpy as np
from scipy.io import wavfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from dsp import SR, hp, lp, fade, loopify, loudness_integrated, loudness_momentary_max, peak_limit, true_peak_db  # noqa: E402
from generate_sounds import REGISTRY  # noqa: E402

AUDIO = os.path.normpath(os.path.join(HERE, "../../../../public/assets/audio"))
JS = os.path.normpath(os.path.join(HERE, "../recordings.js"))


def read(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-f", "f32le", "-ar", str(SR), "-ac", "2", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).T.astype(float)


def split(x, gap=0.16, longest=2.0):
    """Start and end of each take: louder than the room, with quiet of `gap` seconds before the next one."""
    k = int(0.005 * SR)
    m = np.abs(x).max(axis=0)
    e = np.array([m[i:i + k].max() for i in range(0, len(m), k)])
    room = np.percentile(e, 20)
    on = max(room * 4, e.max() * 0.06)
    off = max(room * 1.8, e.max() * 0.012)
    out, start, quiet = [], None, 0
    for i, v in enumerate(e):
        if start is None:
            if v > on:
                start, quiet = i, 0
        else:
            quiet = quiet + 1 if v < off else 0
            if quiet * 0.005 >= gap or (i - start) * 0.005 >= longest or i == len(e) - 1:
                out.append((start * k, (i - quiet + 1) * k))
                start = None
    return out


def onset(x):
    """The first sample that is really part of the sound."""
    m = np.abs(x).max(axis=0)
    return int(np.argmax(m > m.max() * 0.08))


def level(x, target, kind, cap):
    loud = loudness_integrated if kind == "loop" else loudness_momentary_max
    x = x * 10 ** ((target - loud(x)) / 20)
    if kind != "loop":
        x, _ = peak_limit(x, -1.5, 6.0)
    top = min(cap if cap is not None else -1.0, -1.0)
    return x * 10 ** (min(0, top - true_peak_db(x)) / 20)


def encode(x, name):
    folder = os.path.join(AUDIO, "recorded")
    os.makedirs(folder, exist_ok=True)
    with tempfile.TemporaryDirectory() as td:
        wav = os.path.join(td, "x.wav")
        wavfile.write(wav, SR, x.T.astype(np.float32))
        for ext, args in (("ogg", ["-c:a", "libvorbis", "-q:a", "5"]), ("mp3", ["-c:a", "libmp3lame", "-q:a", "2"])):
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", wav, *args, os.path.join(folder, f"{name}.{ext}")], check=True)
    return f"recorded/{name}"


def read_js():
    out = {}
    for sid, mode, files in re.findall(r"^  (\w+): \{ mode: '(\w+)', files: (\[.*?\]) \},$", open(JS).read(), re.M):
        out[sid] = {"mode": mode, "files": json.loads(files.replace("'", '"'))}
    return out


def write_js(recs):
    head = open(JS).read().split("export const RECORDINGS")[0]
    body = "".join("  %s: { mode: '%s', files: [%s] },\n" % (k, v["mode"], ", ".join(f"'{f}'" for f in v["files"])) for k, v in sorted(recs.items()))
    with open(JS, "w") as f:
        f.write(head + "export const RECORDINGS = {\n" + body + "};\n")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("sound", help="a sound id from sounds.js, such as pop, squelch or strand_pull")
    ap.add_argument("files", nargs="*")
    ap.add_argument("--mode", choices=["replace", "mix"], default="replace")
    ap.add_argument("--remove", action="store_true")
    ap.add_argument("--most", type=int, default=24, help="keep at most this many takes")
    a = ap.parse_args()
    reg = {r[0]: r for r in REGISTRY}
    if a.sound not in reg:
        sys.exit(f"There is no sound called '{a.sound}'. The ids are in sounds.js.")
    recs = read_js()
    if a.remove:
        recs.pop(a.sound, None)
        write_js(recs)
        print(f"{a.sound} uses the made sounds again. The files in public/assets/audio/recorded are still there.")
        return
    if not a.files:
        sys.exit("Give one or more recordings.")
    _, _, _, _, kind, target, hints, _ = reg[a.sound]
    names = []
    for path in a.files:
        x = np.array([hp(c, 45, 2) for c in read(path)])
        if kind == "loop":
            secs = x.shape[1] / SR
            if secs < 3:
                sys.exit(f"{path} is {secs:.1f} s; a loop needs 3 seconds or more.")
            xf = int(0.5 * SR)
            body = x[:, int(0.2 * SR): int(min(secs - 0.1, 12) * SR)]
            takes = [loopify(body, body.shape[1] - xf, xf)]
        else:
            takes = []
            for s, e in split(x):
                t = x[:, max(0, s - 240): e + int(0.03 * SR)]
                t = t[:, max(0, onset(t) - 24):]
                if t.shape[1] > 0.02 * SR:
                    takes.append(np.array([fade(c, 0.0003, 0.02) for c in t]))
        for t in takes[: a.most - len(names)]:
            t = np.array([lp(c, 14000, 1) for c in t])
            names.append(encode(level(t, target, kind, hints.get("_peak")), f"{a.sound}_{len(names) + 1:02d}"))
    if not names:
        sys.exit("No clear sound was found in there. Record closer, with a short pause between takes.")
    recs[a.sound] = {"mode": a.mode, "files": names}
    write_js(recs)
    print(f"{a.sound}: {len(names)} take(s) added ({a.mode}).")


if __name__ == "__main__":
    main()
