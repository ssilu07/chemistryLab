"""Synthesises the backing groove and sound effects, ducks them under the voice -> audio/mix.m4a"""
import numpy as np, subprocess
SR, DUR = 44100, 104.5
N = int(SR * DUR); R = np.random.default_rng(7)
t = lambda d: np.arange(int(SR * d)) / SR
env = lambda d, a=.004, k=6: np.minimum(t(d) / a, 1) * np.exp(-t(d) * k)
def filt(x, lo=None, hi=None):
    f = np.fft.rfft(x); q = np.fft.rfftfreq(len(x), 1 / SR); g = np.ones_like(q)
    if lo: g *= 1 / (1 + (lo / np.maximum(q, 1)) ** 4)
    if hi: g *= 1 / (1 + (q / hi) ** 4)
    return np.fft.irfft(f * g, len(x))
noise = lambda d: R.standard_normal(int(SR * d))
def sweep(f0, f1, d, k=5, curve=1.): f = f0 + (f1 - f0) * (t(d) / d) ** curve; return np.sin(2 * np.pi * np.cumsum(f) / SR) * env(d, .004, k)
def add(bus, x, at, g=1.):
    i = int(at * SR); x = x[:max(0, len(bus) - i)]; bus[i:i + len(x)] += x * g
# ---------- instruments ----------
def pluck(f, d=.5):
    n = int(SR / f); b = filt(R.uniform(-1, 1, n), None, 3500); m = int(SR * d); o = np.zeros(m); o[:n] = b
    for i in range(n, m, n - 1 if n > 2 else 1):   # block Karplus-Strong
        e = min(i + n - 1, m); prev = o[i - n:i - n + (e - i) + 1]; o[i:e] = .498 * (prev[:e - i] + prev[1:e - i + 1])
    return o * env(d, .002, 3)
def marimba(f, d=.45): x = t(d); return (np.sin(2 * np.pi * f * x) + .35 * np.sin(2 * np.pi * f * 3.93 * x) * np.exp(-x * 22)) * env(d, .003, 9)
def dha(d=.38): return sweep(140, 82, d, 9, .4) * 1.1 + filt(noise(d), 300, 2500) * env(d, .001, 60) * .35
def na(d=.16): x = t(d); return (np.sin(2 * np.pi * 395 * x) + .6 * np.sin(2 * np.pi * 790 * x) + .3 * np.sin(2 * np.pi * 1190 * x)) * env(d, .001, 26) + filt(noise(d), 2000, 7000) * env(d, .001, 90) * .3
def ge(d=.34): return sweep(88, 150, d, 9, 1.6)
def shaker(d=.07): return filt(noise(d), 5000) * env(d, .012, 55)
def bass(f, d=.3): x = t(d); return (np.sin(2 * np.pi * f * x) + .25 * np.sin(4 * np.pi * f * x)) * env(d, .006, 6)
# ---------- groove: 104 bpm, D mixolydian-ish, 4 bar loop ----------
music = np.zeros(N); B = 60 / 104; S16 = B / 4; note = lambda m: 440 * 2 ** ((m - 69) / 12)
steps = [[62, 0, 66, 0, 69, 0, 0, 71, 0, 69, 0, 66, 0, 0, 62, 0], [67, 0, 71, 0, 74, 0, 0, 71, 0, 69, 0, 67, 0, 0, 66, 0], [62, 0, 66, 0, 69, 0, 74, 0, 72, 0, 71, 0, 69, 0, 66, 0], [64, 0, 67, 0, 69, 0, 0, 66, 0, 64, 0, 62, 0, 0, 0, 0]]
bassn = [38, 43, 38, 45]; cache = {}
def c(fn, *a):
    k = (fn.__name__,) + a
    if k not in cache: cache[k] = fn(*a)
    return cache[k]
MICRO = [(16.75, 45.1), (51.15, 54.4), (58.45, 65.3), (75.7, 77.9)]; HOLD = [(5.05, 6.0), (9.55, 10.75), (86.6, 91.9), (95.9, 98.0)]
inside = lambda x, L: any(a <= x < b for a, b in L)
bar = 0; x0 = 0.
while x0 < 102.3:
    for i in range(16):
        at = x0 + i * S16 + (S16 * .12 if i % 2 else 0)
        if inside(at, HOLD) or at > 102.3: continue
        m = inside(at, MICRO); n = steps[bar % 4][i]
        if n: add(music, c(marimba, note(n + 12)) * .5 if m else c(pluck, note(n)) * 1.0, at, .5)
        if n and not m and bar % 8 > 3: add(music, c(marimba, note(n + 12)), at, .16)
        if i in (0, 6, 8, 14): add(music, c(bass, note(bassn[bar % 4] + (7 if i in (6, 14) else 0))), at, .42)
        if not m:
            if i in (0, 10): add(music, c(dha), at, .55)
            if i in (4, 7, 12, 15): add(music, c(na), at, .20)
            if i in (3, 8): add(music, c(ge), at, .34)
        elif i in (0, 8): add(music, c(ge), at, .28)
        add(music, c(shaker), at, .10 if i % 4 == 2 else .045)
    x0 += 16 * S16; bar += 1
for k, n in enumerate([62, 66, 69, 74]): add(music, pluck(note(n), 1.6), 102.35 + k * .07, .7)
# ---------- effects ----------
fx = np.zeros(N)
whoosh = lambda d=.45: filt(noise(d), 300, 3200) * np.sin(np.pi * t(d) / d) ** 2
pop = lambda f=420: sweep(f, f * 2.3, .11, 22)
splat = lambda: filt(noise(.35), 120, 1500) * env(.35, .002, 15) * 1.4 + sweep(220, 60, .35, 12)
ding = lambda f=1320, d=1.1: (np.sin(2 * np.pi * f * t(d)) + .5 * np.sin(2 * np.pi * f * 2.01 * t(d)) + .25 * np.sin(2 * np.pi * f * 3.02 * t(d))) * env(d, .002, 5)
buzz = lambda d=.38: np.tanh(3 * np.sin(2 * np.pi * 120 * t(d))) * env(d, .005, 3) * .5
def boing(d=.5): x = t(d); return np.sin(2 * np.pi * (230 * x + 9 * np.sin(2 * np.pi * 11 * x) * np.exp(-4 * x))) * env(d, .003, 6)
def bubblesfx(d, n):
    o = np.zeros(int(SR * (d + .2)))
    for _ in range(n): f = R.uniform(350, 1100); add(o, sweep(f, f * 1.8, .08, 28), R.uniform(0, d), R.uniform(.2, .6))
    return o
def water(d): return filt(noise(d), 500, 4200) * np.minimum(1, np.minimum(t(d) / .15, (d - t(d)) / .25)) * (.8 + .2 * np.sin(2 * np.pi * 7 * t(d))) * .5
def scrub(d, r=5.6): return filt(noise(d), 1200, 5000) * np.abs(np.sin(np.pi * r * t(d))) ** 1.5 * .6
def sparkle():
    o = np.zeros(int(SR * 1.3))
    for i, n in enumerate([86, 90, 93, 98, 102]): add(o, ding(note(n), .8), i * .07, .4)
    return o
shockhit = lambda: sweep(523, 180, .7, 3.2) * .5 + sweep(740, 250, .7, 3.2) * .4
hiss = lambda d: filt(noise(d), 3000) * np.sin(np.pi * t(d) / d) * .35
E = [(0.0, whoosh(), .4), (2.5, pop(900), .25), (2.68, pop(1000), .25), (2.86, pop(1100), .25), (3.04, pop(1200), .25), (4.1, whoosh(.6), .5), (5.18, splat(), 1.0), (5.3, boing(), .35), (6.1, whoosh(.3), .3), (6.6, scrub(1.45), .6), (6.8, bubblesfx(1.2, 14), .4), (8.05, whoosh(.3), .3), (9.66, shockhit(), .8),
 *[(11.9 + i * .16, pop(420 + 90 * i), .6) for i in range(4)], (15.2, boing(.4), .3), (15.9, whoosh(1.1), .9), (23.15, pop(520), .6), *[(20.3 + i * .09, pop(600 + i * 60), .3) for i in range(7)], (24.0, bubblesfx(4.5, 42), .45), (25.2, pop(), .5), *[(27.3 + i * .22, sweep(500, 240, .2, 12), .4) for i in range(5)],
 (29.8, whoosh(.4), .4), (30.6, pop(700), .5), (32.3, pop(), .5), (32.9, sweep(1500, 420, .5, 1.5), .22), (33.4, splat(), .8), *[(34.45 + i * .14, sweep(420, 900, .18, 12), .4) for i in range(5)], (35.1, sparkle(), .35), (35.7, pop(), .4), (39.15, buzz(.2), .25), (41.8, pop(330), .6), (44.3, whoosh(.9), .7),
 (45.2, ding(1047), .35), (45.3, scrub(1.7, 5.7), .45), (46.3, buzz(), .6), (47.3, whoosh(.3), .4), (47.65, sweep(300, 700, .4, 5), .35), (48.72, whoosh(.5), .6), (49.9, water(1.25), .8), (51.2, whoosh(.3), .4), (51.6, scrub(2.1, 3.5), .6), (52.4, buzz(), .55),
 (54.5, ding(1175), .35), (54.5, whoosh(.5), .5), (55.4, sweep(160, 420, .5, 2), .4), (55.9, bubblesfx(1.4, 16), .5), (56.9, pop(500), .6), *[(57.05 + i * .16, filt(noise(.03), 1800, 6000) * env(.03, .001, 120), .7) for i in range(8)], (58.3, ding(1568, .8), .35),
 (58.5, pop(), .5), (59.4, whoosh(.5), .4), (59.85, boing(.35), .4), *[(61.0 + i * .06, pop(800 + 70 * i), .35) for i in range(7)], (62.4, whoosh(.8), .5), (62.5, bubblesfx(2.8, 30), .45), (63.6, sweep(200, 800, 1.4, 1), .3), (65.0, pop(300), .5),
 (65.4, ding(1319), .35), (66.5, splat(), .5), (66.5, water(1.9), .8), (67.2, splat(), .45), (67.78, splat(), .45), (68.3, whoosh(.4), .4), (68.5, bubblesfx(1.6, 9), .3), (71.0, ding(1568), .35), (71.7, whoosh(.5), .4), (72.0, sparkle(), .4), (72.45, pop(300), .6),
 *[(75.95 + i * .1, sweep(2200, 700, .3, 6), .22) for i in range(7)], *[(76.75 + i * .1, pop(500 + 80 * i), .55) for i in range(7)], (78.85, sparkle(), .8), *[(80.6 + i * .15, pop(480 + 100 * i), .55) for i in range(3)], (82.5, whoosh(.7), .5), (83.2, hiss(1.7), .7), (83.9, buzz(), .7), (85.3, sweep(300, 110, .7, 3), .5),
 (86.95, pop(260), .7), (87.85, pop(420), .6), (88.45, pop(360), .6), (88.7, bubblesfx(.9, 8), .4), (89.15, buzz(.5), .8), (89.5, hiss(1.9), .8), (90.5, sweep(210, 70, 1.1, 2), .8), (86.6, sweep(75, 60, 2.6, .8), .4),
 (92.1, sparkle(), .8), (94.25, pop(600), .6), (95.2, whoosh(.5), .5), (96.0, splat(), 1.1), (96.1, shockhit(), .45), (97.0, sweep(330, 300, .25, 8), .5), (97.25, sweep(262, 200, .6, 4), .5), (98.0, whoosh(.5), .6), (98.5, pop(400), .5), (98.8, pop(520), .5), (99.1, pop(640), .5), (99.3, pop(760), .5), (100.45, ding(1760), .4), (101.9, sparkle(), .5)]
for at, x, g in E: add(fx, x, at, g)
# ---------- mix ----------
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', 'audio/voice.mp3', '-af', 'highpass=f=75,acompressor=threshold=-20dB:ratio=3:attack=8:release=120:makeup=2', '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
v = np.zeros(N); r = np.frombuffer(raw, np.float32); v[:min(N, len(r))] = r[:N]; v *= .8 / np.abs(v).max()
lvl = np.convolve(np.abs(v), np.ones(4410) / 4410, 'same'); k = int(.18 * SR); lvl = np.convolve(lvl, np.ones(k) / k, 'same'); duck = 1 - .55 * np.clip(lvl / .06, 0, 1)
music *= .40 / np.percentile(np.abs(music), 99.5); fx *= .27 / np.percentile(np.abs(fx), 99.9)
d = int(.011 * SR); ml = music + .25 * np.roll(music, d); mr = music + .25 * np.roll(music, int(d * 1.7))
fade = np.clip((DUR - np.arange(N) / SR) / .5, 0, 1)
L = (v + ml * duck * .62 + fx * (.45 + .55 * duck)) * fade; Rr = (v + mr * duck * .62 + np.roll(fx, 90) * (.45 + .55 * duck)) * fade
st = np.stack([L, Rr], 1).astype(np.float32).tobytes()
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-i', '-', '-af', 'loudnorm=I=-14:TP=-2:LRA=9,alimiter=limit=0.8:level=false', '-ar', '48000', '-c:a', 'aac', '-b:a', '192k', 'audio/mix.m4a'], input=st, check=True)
for n, x in (('voice', v), ('music', music * duck * .62), ('fx', fx)): print(n, 'rms dB', round(20 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-9), 1))
