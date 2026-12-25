"""Eigenkomposition für den ERLEN-Film: Musik und Sounddesign, vollständig synthetisiert
(keine Samples, keine Fremdrechte).   python synth.py <public/audio>
Raster: 60/120 BPM – alle Szenenschnitte (8, 19, 34, 49, 64 s) liegen exakt auf der Zählzeit."""
import sys, os, subprocess
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve

SR = 48000
rng = np.random.default_rng(1)
NOTE = {n: i for i, n in enumerate("C C# D D# E F F# G G# A A# B".split())}


def hz(n):
    return 440 * 2 ** ((NOTE[n[:-1]] + 12 * (int(n[-1]) + 1) - 69) / 12)


def T(d):
    return np.arange(int(d * SR)) / SR


def filt(x, f, kind="low", order=2):
    return sosfilt(butter(order, np.array(f) / (SR / 2), kind, output="sos"), x)


def noise(d):
    return rng.standard_normal(int(d * SR))


def adsr(d, a, r):
    t = T(d)
    return np.clip(t / a, 0, 1) ** 1.3 * np.clip((d - t) / r, 0, 1) ** 1.3


class Mix:
    def __init__(s, dur):
        s.b = np.zeros((2, int(dur * SR)))
        s.w = np.zeros((2, int(dur * SR)))  # Hallweg

    def add(s, x, t, g=1.0, pan=0.0, wet=0.25):
        i = int(t * SR)
        if x.ndim == 1:
            x = np.stack([x * np.cos((pan + 1) * np.pi / 4), x * np.sin((pan + 1) * np.pi / 4)]) * 1.2
        if i < 0:
            x, i = x[:, -i:], 0
        n = min(x.shape[1], s.b.shape[1] - i)
        if n > 0:
            s.b[:, i:i + n] += x[:, :n] * g
            s.w[:, i:i + n] += x[:, :n] * g * wet

    def out(s, rt=3.2):
        t = T(rt)
        res = s.b.copy()
        for c in range(2):
            ir = filt(noise(rt), [180, 5200], "band") * np.exp(-t * 6.9 / rt) * np.clip(t / .02, 0, 1)
            res[c] += fftconvolve(s.w[c], ir / np.sqrt((ir ** 2).sum()))[:res.shape[1]] * 1.3
        return res


# ---------- Instrumente ----------
def pad(notes, d, bright=900, a=1.2, r=1.6):
    t = T(d)
    out = np.zeros((2, len(t)))
    for n in notes:
        for k in range(6):
            f = hz(n) * 2 ** (rng.uniform(-9, 9) / 1200)
            ph = rng.random()
            saw = 2 * ((f * t + ph + .0015 * np.sin(2 * np.pi * .3 * t + k)) % 1) - 1
            out[k % 2] += saw
    out = np.stack([filt(o, bright, order=3) for o in out]) * adsr(d, min(a, d / 2), min(r, d / 2))
    return out / (3 * len(notes))


def piano(n, d=3.5, v=1.0):
    """weicher Filzpiano-Klang"""
    t, f = T(d), hz(n)
    x = sum(np.sin(2 * np.pi * f * h * (1 + .0003 * h * h) * t) * np.exp(-t * (1.0 + h * .75)) / h ** 1.7 for h in range(1, 9))
    x += filt(noise(d), 900) * np.exp(-t * 60) * .25
    return x * v * np.clip(t / .004, 0, 1) * np.clip((d - t) / .3, 0, 1) * .5


def bass(n, d=.24, v=1.0):
    t, f = T(d), hz(n)
    saw = 2 * ((f * t) % 1) - 1
    return (filt(saw, 420, order=3) * .8 + np.sin(2 * np.pi * f * t)) * np.exp(-t * 7) * np.clip(t / .004, 0, 1) * np.clip((d - t) / .03, 0, 1) * v


def spicc(n, d=.22, v=1.0):
    """kurzer Streicher"""
    t, f = T(d), hz(n)
    x = sum(2 * ((f * (1 + q) * t + rng.random()) % 1) - 1 for q in (-.004, -.0015, .002, .0045)) / 4
    return filt(x, [220, 3000], "band") * np.exp(-t * 14) * np.clip(t / .012, 0, 1) * np.clip((d - t) / .03, 0, 1) * v


def taiko(v=1.0, f0=52, d=1.6):
    t = T(d)
    ph = 2 * np.pi * np.cumsum(f0 * (1 + 1.6 * np.exp(-t * 34))) / SR
    x = np.sin(ph) * np.exp(-t * 4.2) + .35 * np.sin(ph * 1.58) * np.exp(-t * 9)
    x += filt(noise(d), [90, 1300], "band") * np.exp(-t * 26) * 1.0
    return np.tanh(x * 1.6 * v)


def tom(v=1.0, f0=95):
    return taiko(v, f0, .7) * .6


def tick(v=1.0):
    t = T(.09)
    return filt(noise(.09), 5200, "high") * np.exp(-t * 75) * v * .35


def clap(v=1.0):
    t = T(.7)
    x = filt(noise(.7), [500, 3600], "band")
    e = sum(np.exp(-np.clip(t - o, 0, 9) * 26) * (t >= o) for o in (0, .012, .026)) / 3
    return x * e * v * .9


def boom(d=5.0):
    t = T(d)
    ph = 2 * np.pi * np.cumsum(30 + 46 * np.exp(-t * 7)) / SR
    x = np.sin(ph) * np.exp(-t * 1.0) + filt(noise(d), 240) * np.exp(-t * 3.2) * 2.2
    return np.tanh(x * 1.5)


def riser(d=3.0, tonal=None):
    t = T(d)
    k = (t / d)
    n = noise(d)
    x = filt(n, 700) * (1 - k) + filt(n, [900, 6500], "band") * k * 1.1
    x *= k ** 2.6
    if tonal:
        f = hz(tonal) * 2 ** (k ** 2)
        x = x * .6 + filt(2 * ((np.cumsum(f) / SR) % 1) - 1, 1800) * k ** 3 * .28
    return x * np.clip((d - t) / .02, 0, 1) * .8


def reverse_cym(d=2.0):
    t = T(d)
    return filt(noise(d), 3000, "high") * np.exp((t - d) * 2.8) * np.clip((d - t) / .015, 0, 1) * .5


def shimmer(d=5.0):
    """Goldglanz für das Logo"""
    t = T(d)
    out = np.zeros((2, len(t)))
    for i, n in enumerate(["A5", "D6", "F#6", "A6", "D7", "F#7"]):
        o = .09 * i
        tt = np.clip(t - o, 0, None)
        x = np.sin(2 * np.pi * hz(n) * tt + 1.2 * np.sin(2 * np.pi * hz(n) * 2.76 * tt) * np.exp(-tt * 5)) * np.exp(-tt * 1.6) * np.clip(tt / .01, 0, 1)
        out[i % 2] += x / (1 + i * .35)
        out[1 - i % 2] += x / (1 + i * .35) * .4
    return out * .16


# ---------- Komposition ----------
CH = {"Dm": ("D", ["D3", "A3", "D4", "F4"]), "Bb": ("A#", ["A#2", "F3", "D4", "F4"]), "F": ("F", ["F3", "A3", "C4", "F4"]),
      "C": ("C", ["C3", "G3", "C4", "E4"]), "Gm": ("G", ["G2", "D3", "A#3", "D4"]), "D": ("D", ["D3", "A3", "D4", "F#4", "A4"]), "A": ("A", ["A2", "E3", "A3", "C#4"])}
PROG = ["Dm", "Bb", "F", "C"]


def compose(dur, sections, hit):
    """sections: (start, ende, stufe) – stufe: atmo | build | drive | calm | peak ; hit = Logo-Schlag"""
    m = Mix(dur)
    # durchgehendes Fundament bis zum Logo
    t = T(hit)
    dr = (np.sin(2 * np.pi * hz("D1") * t) + .5 * np.sin(2 * np.pi * hz("D2") * t + np.sin(2 * np.pi * .11 * t))) * (.75 + .25 * np.sin(2 * np.pi * .13 * t))
    m.add(dr * np.clip(t / 2.5, 0, 1) * np.clip((hit - .5 - t) / .15, 0, 1), 0, .16, wet=.1)
    wind = filt(noise(hit), [120, 700], "band") * (.6 + .4 * np.sin(2 * np.pi * .09 * t + 1)) * np.clip(t / 3, 0, 1) * np.clip((hit - .5 - t) / .15, 0, 1)
    m.add(wind, 0, .07, wet=.6)
    bar = 0
    for a, b, lv in sections:
        L = b - a
        step = 4 if L >= 8 else 2
        marks = list(np.arange(a, b - 1.01, step)) + [b]
        for i, (x, y) in enumerate(zip(marks, marks[1:])):
            root, notes = CH[PROG[(bar + i) % 4]]
            d = y - x
            bright = {"atmo": 420, "build": 700, "drive": 1100, "calm": 850, "peak": 2100}[lv]
            g = {"atmo": .30, "build": .40, "drive": .46, "calm": .44, "peak": .62}[lv]
            tail = 0 if abs(y - hit) < .01 else 1.0
            m.add(pad(notes, d + tail - (.5 if not tail else 0), bright, 1.8 if lv == "atmo" else .5, 1.2 if tail else .12), x, g, wet=.35)
            if lv in ("peak",):
                m.add(pad([n[:-1] + str(int(n[-1]) + 1) for n in notes[1:]], d + tail - (.5 if not tail else 0), 3200, .3, 1.0 if tail else .12), x, .26, wet=.5)
            nb = int(round(d / .5))
            for q in range(nb):  # Achtel (0,5 s)
                tt = x + q * .5
                if tt >= hit - .5:
                    break
                k = (tt - a) / L
                n_hi = [notes[-1], notes[1], notes[2], notes[1]][q % 4]
                up = lambda n, o=1: n[:-1] + str(int(n[-1]) + o)
                if lv in ("atmo", "build", "calm") and q % 4 == 0:
                    m.add(piano(up(notes[(q // 4) % 2 + 2]), 3.6, .55), tt, .34, -.2, .9)
                if lv == "calm" and q % 4 == 2:
                    m.add(piano(up(n_hi), 3, .45), tt, .3, .25, .9)
                if lv == "build":
                    if q % 4 == 0:
                        m.add(taiko(.55 + .4 * k), tt, .48, wet=.3)
                    if k > .35:
                        m.add(bass(root + "2", .24, .5), tt, .30 * k, wet=.05)
                    m.add(tick(.5), tt + .25, .5 * k, .4, .2)
                if lv in ("drive", "peak", "calm"):
                    g2 = {"drive": 1, "peak": 1.15, "calm": .55}[lv]
                    for s in range(2):
                        m.add(bass(root + "2", .24, 1 if s == 0 else .7), tt + s * .25, .27 * g2, wet=.05)
                if lv in ("drive", "peak"):
                    if q % 4 == 0:
                        m.add(taiko(1), tt, .62, wet=.25)
                    if q % 4 == 3:
                        m.add(taiko(.7, 60), tt, .36, .1, .3)
                        m.add(tom(.7), tt + .25, .34, .3, .3)
                    if q % 4 == 2:
                        m.add(clap(.8), tt, .42 if lv == "peak" else .26, 0, .6)
                    m.add(tick(.8), tt, .42, -.35, .15)
                    m.add(tick(1), tt + .25, .55, .35, .15)
                if lv == "peak":
                    if q % 4 == 1:
                        m.add(tom(.8, 80), tt + .25, .36, -.3, .3)
                    for s in range(4):
                        m.add(spicc(up(notes[[1, 2, 3, 2][s]]), .2, 1 if s == 0 else .7), tt + s * .125, .75, .3 if s % 2 else -.3, .35)
                if lv == "drive" and k > .3:
                    for s in range(2):
                        m.add(spicc(up(notes[[1, 3][s]]), .22, .8), tt + s * .25, .5, .25 if s else -.25, .35)
        bar += len(marks) - 1
        if a > 0:  # Schnittakzent
            m.add(taiko(1, 44, 2.4), a, .62, wet=.4)
            m.add(reverse_cym(1.5), a - 1.5, .30, wet=.3)
    # Steigerung bis zum Schlag, dann eine halbe Sekunde Stille – der Atemzug vor dem Logo
    rd = min(4.0, hit * .3)
    m.add(riser(rd - .5, "D4"), hit - rd, .62, wet=.2)
    n = int((rd - .5) / .125)
    for i in range(n):
        k = i / n
        m.add(tom(.4 + .6 * k, 70 + 25 * (i % 3)), hit - rd + i * .125, .40 * k ** 1.4, .5 * np.sin(i), .25)
    # Logo
    d = dur - hit
    m.add(boom(min(5, d)), hit, .80, wet=.35)
    m.add(taiko(1.2, 40, 2.6), hit, .7, wet=.5)
    m.add(shimmer(min(5, d)), hit + .15, .8, wet=1.1)
    m.add(pad(CH["D"][1], d, 1700, .15, min(3.0, d * .5)), hit, .62, wet=.5)
    m.add(pad(["D2", "A2", "D3"], d, 600, .1, min(3.0, d * .5)), hit, .5, wet=.3)
    mel = [(1.0, "F#5"), (2.0, "A5"), (3.0, "D6"), (5.0, "A5"), (6.0, "F#5"), (7.0, "D5")]
    for o, nn in mel:
        if o < d - 1.6:
            m.add(piano(nn, min(3.5, d - o), .6), hit + o, .36, 0, .9)
    x = m.out()
    x *= np.concatenate([np.ones(max(0, x.shape[1] - int(1.4 * SR))), np.linspace(1, 0, min(x.shape[1], int(1.4 * SR))) ** 1.5])
    return x


def master(x, rms=None, peak=.82):
    x = np.stack([filt(c, 32, "high") for c in x])
    if rms:  # Klangbalance für Handylautsprecher: Tiefbass zurück, Präsenz nach vorn, sanfte Begrenzung
        x = np.stack([c - .55 * filt(c, 85, order=1) + 1.3 * filt(c, 450, "high", 1) + 1.6 * filt(c, 2500, "high", 1) for c in x])
        x = np.tanh(x * rms / np.sqrt((x ** 2).mean()))
    return x / np.abs(x).max() * peak


def save(p, x):
    if x.ndim == 1:
        x = np.stack([x, x])
    d = (np.clip(x, -1, 1).T * 32767).astype("<i2")
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "s16le", "-ar", str(SR), "-ac", "2", "-i", "-", "-compression_level", "8", p], input=d.tobytes(), check=True)
    print(p, round(x.shape[1] / SR, 2), "s")


# ---------- Geräusche ----------
def sfx():
    o = {}
    def rv(f, d, rt=1.4):
        m = Mix(d)
        f(m)
        return master(m.out(rt), peak=.7)
    def step(m, t, g=1.0, p=0.0):
        n = T(.16)
        m.add(filt(noise(.16), [120, 900], "band") * np.exp(-n * 42) * 1.4 + np.sin(2 * np.pi * 74 * n) * np.exp(-n * 34), t, g, p, .35)
        m.add(filt(noise(.05), [1800, 5200], "band") * np.exp(-T(.05) * 95), t + .004, g * .5, p, .35)
    o["steps"] = rv(lambda m: [step(m, .05 + i * .62, 1 - .1 * (i % 2), .15 * (-1) ** i) for i in range(3)], 2.2)
    o["step-single"] = rv(lambda m: (step(m, .02), step(m, .10, .5)), 1.2)
    def cloth(m):
        t = T(.9)
        e = np.exp(-((t - .25) / .12) ** 2) + .8 * np.exp(-((t - .6) / .09) ** 2)
        m.add(filt(noise(.9), [900, 5200], "band") * e * (.6 + .4 * filt(rng.standard_normal(len(t)), 40) * 8), 0, .6, .1, .2)
    o["cloth"] = rv(cloth, 1.2, .5)
    def keys(m):
        for i in range(13):
            t = T(.6)
            f = rng.uniform(2600, 7200)
            m.add((np.sin(2 * np.pi * f * t) + .6 * np.sin(2 * np.pi * f * 1.51 * t)) * np.exp(-t * rng.uniform(16, 34)), rng.uniform(0, .5) if i else .02, rng.uniform(.1, .45), rng.uniform(-.4, .4), .25)
    o["keys"] = rv(keys, 1.4, .8)
    def dr(m):
        for tt, f, g in ((.02, 420, .8), (.09, 240, 1)):
            t = T(.12)
            m.add(filt(noise(.12), [f, f * 5], "band") * np.exp(-t * 60), tt, g, 0, .5)
        t = T(1.5)
        m.add(filt(noise(1.5), [90, 700], "band") * np.exp(-((t - .6) / .4) ** 2), .1, .5, 0, .6)
        m.add(np.sin(2 * np.pi * 55 * t) * np.exp(-((t - .5) / .35) ** 2), .1, .35, 0, .4)
    o["door"] = rv(dr, 2.4, 2.0)
    def wh(m, d=1.0, c=.55):
        t = T(d)
        e = np.exp(-((t - c * d) / (.17 * d)) ** 2)
        n = noise(d)
        k = np.clip(t / d, 0, 1)
        x = (filt(n, 500) * (1 - k) * 2 + filt(n, [500, 3200], "band") * k) * e
        m.add(np.stack([x * (1 - k * .6), x * (.4 + k * .6)]), 0, 1, wet=.3)
    o["whoosh"] = rv(wh, 1.3)
    def imp(m):
        m.add(taiko(1.1, 42, 2.0), 0, .9, wet=.5)
        m.add(filt(noise(.3), 2400) * np.exp(-T(.3) * 22), 0, .5, wet=.6)
    o["impact"] = rv(imp, 2.8, 2.2)
    def city(m):
        d = 9.5
        t = T(d)
        for s in (0, 1):
            x = filt(noise(d), [60, 420], "band") * (.7 + .3 * np.sin(2 * np.pi * .17 * t + s * 2))
            z = np.zeros((2, len(t)))
            z[s] = x
            m.add(z, 0, .8, wet=.2)
        for c, p in ((2.2, -.7), (5.4, .7)):  # vorbeifahrende Autos
            m.add(filt(noise(d), [180, 1300], "band") * np.exp(-((t - c) / .9) ** 2), 0, .35, p, .3)
        m.b *= np.clip(t / 2, 0, 1) * np.clip((d - t) / 2.5, 0, 1)
    o["city"] = rv(city, 9.5, 1.5)
    return o


if __name__ == "__main__":
    out = sys.argv[1]
    M = {
        "main-75": compose(75, [(0, 8, "atmo"), (8, 19, "build"), (19, 34, "drive"), (34, 49, "calm"), (49, 64, "peak")], 64),
        "brand-30": compose(30, [(0, 5, "atmo"), (5, 14, "build"), (14, 24, "peak")], 24),
        "recruiting-20": compose(20, [(0, 4, "build"), (4, 15, "peak")], 15),
        "performance-15": compose(15, [(0, 11, "peak")], 11),
    }
    for k, v in M.items():
        save(os.path.join(out, "music", k + ".flac"), master(v, .16))
    for k, v in sfx().items():
        save(os.path.join(out, "sfx", k + ".flac"), v)
