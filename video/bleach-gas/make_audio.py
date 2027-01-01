"""Synthesises the backing groove and sound effects, ducks them under the voice -> audio/mix.m4a"""
import numpy as np, subprocess
SR, DUR = 44100, 51.0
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
SP = 1.08; MICRO = [(12.25 / SP, 27.7 / SP), (38.2 / SP, 46.5 / SP)]; HOLD = [(0, 1.0), (9.5 / SP, 12.25 / SP), (18.9 / SP, 20 / SP), (38.2 / SP, 41 / SP)]
inside = lambda x, L: any(a <= x < b for a, b in L)
bar = 0; x0 = 0.
while x0 < 49.4:
    for i in range(16):
        at = x0 + i * S16 + (S16 * .12 if i % 2 else 0)
        if inside(at, HOLD) or at > 49.4: continue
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
for k, n in enumerate([62, 66, 69, 74]): add(music, pluck(note(n), 1.6), 49.5 + k * .07, .7)
# ---------- effects (times are on the raw voice clock) ----------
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
alarm = lambda d: np.sin(2 * np.pi * np.cumsum(620 + 180 * np.sign(np.sin(2 * np.pi * 2.2 * t(d)))) / SR) * np.minimum(1, (d - t(d)) / .2) * .35
cough = lambda: filt(noise(.18), 250, 1600) * env(.18, .008, 16) * 1.3
E = [(.05, shockhit(), .9), (.06, buzz(.45), .8), (.1, splat(), .7), (1.0, whoosh(.3), .3), (2.46, buzz(.35), .7), (3.5, whoosh(.4), .5), (3.75, water(1.0), .8), (4.05, hiss(2.0), 1.1), (4.1, sweep(200, 55, 1.2, 2), .9), (4.66, splat(), .5),
 (6.1, whoosh(.4), .5), (6.4, boing(.35), .35), (7.4, pop(480), .5), (7.7, pop(620), .5), (8.56, sparkle(), .7), (9.55, shockhit(), .7), (9.6, alarm(2.5), .5), (9.7, hiss(2.4), .6), (11.04, splat(), .9), (11.05, sweep(140, 45, .8, 4), 1.1),
 (12.1, whoosh(.7), .9), (12.5, bubblesfx(4.5, 24), .4), (12.65, sweep(300, 90, .25, 14), .9), (13.9, pop(260), .6), (14.42, ding(880), .3), *[(15.0 + i * .2, sweep(900, 700, .06, 40), .35) for i in range(6)], (16.0, ding(1568), .5), *[(17.3 + i * .18, pop(520 + 90 * i), .6) for i in range(4)], (17.2, whoosh(.5), .5), (18.08, boing(.35), .4), (18.85, whoosh(.4), .7), (19.28, splat(), 1.0), (19.29, ding(2200, .5), .7), (19.3, sweep(1400, 300, .3, 10), .5), (20.05, hiss(1.7), 1.2), (20.1, sweep(90, 260, .9, 2), .8), (20.56, sweep(160, 45, 1.0, 3), 1.0),
 (21.74, whoosh(.3), .4), (22.2, hiss(1.2), .6), (22.5, bubblesfx(1.0, 10), .4), (23.64, whoosh(.8), .6), (24.9, sweep(700, 200, .6, 3), .4), *[(24.95 + i * .09, pop(300 + 40 * i), .5) for i in range(8)], *[(t0, cough(), 1.0) for t0 in (26.35, 26.95, 27.3)],
 (27.9, pop(450), .5), (28.3, boing(.35), .3), (29.12, ding(1047), .45), (29.3, whoosh(.35), .4), *[(30.5 + i * .13, pop(380 - i * 30), .45) for i in range(5)], (31.2, sparkle(), .6), (32.04, ding(1175), .45), (32.85, sweep(600, 300, .1, 18), .6), (32.95, water(1.9), 1.2), (33.1, bubblesfx(1.6, 30), .6), (34.5, sparkle(), .6), (35.16, ding(1319), .45), (35.95, sweep(180, 420, .3, 8), .5), (36.0, whoosh(.6), .6), (36.5, filt(noise(1.6), 150, 1400) * np.minimum(1, t(1.6)) * np.minimum(1, (1.6 - t(1.6)) / .3), .45),
 (38.2, hiss(2.6), .7), (38.25, shockhit(), .5), (39.93, buzz(.4), .9), (40.95, whoosh(.5), .8), *[(41.1 + i * .185, sweep(170, 80, .09, 26), .8) for i in range(8)], (42.5, sparkle(), .6), *[(t0, cough(), .9) for t0 in (43.45, 43.95, 44.35)], (44.55, whoosh(.35), .5), *[(t0, ding(f, .25), .35) for t0, f in ((44.86, 697), (45.06, 697), (45.26, 770))], *[(45.75 + i * .12, ding(1480, .12), .3) for i in range(4)],
 (46.52, whoosh(.5), .6), (47.0, pop(420), .5), (47.2, pop(520), .5), (47.9, buzz(.2), .3), (48.86, ding(1760), .45), (49.0, sparkle(), .5), (51.6, pop(600), .6), (51.65, ding(1976), .4), (52.9, sparkle(), .5)]
for at, x, g in E: add(fx, x, at / SP, g)
# ---------- mix ----------
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', 'audio/voice.mp3', '-af', 'atempo=1.08,highpass=f=75,acompressor=threshold=-20dB:ratio=3:attack=8:release=120:makeup=2', '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
v = np.zeros(N); r = np.frombuffer(raw, np.float32); v[:min(N, len(r))] = r[:N]; v *= .8 / np.abs(v).max()
lvl = np.convolve(np.abs(v), np.ones(4410) / 4410, 'same'); k = int(.18 * SR); lvl = np.convolve(lvl, np.ones(k) / k, 'same'); duck = 1 - .55 * np.clip(lvl / .06, 0, 1)
music *= .40 / np.percentile(np.abs(music), 99.5); fx *= .27 / np.percentile(np.abs(fx), 99.9)
d = int(.011 * SR); ml = music + .25 * np.roll(music, d); mr = music + .25 * np.roll(music, int(d * 1.7))
fade = np.clip((DUR - np.arange(N) / SR) / .5, 0, 1)
L = (v + ml * duck * .62 + fx * (.45 + .55 * duck)) * fade; Rr = (v + mr * duck * .62 + np.roll(fx, 90) * (.45 + .55 * duck)) * fade
st = np.stack([L, Rr], 1).astype(np.float32).tobytes()
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-i', '-', '-af', 'loudnorm=I=-14:TP=-2:LRA=9,alimiter=limit=0.8:level=false', '-ar', '48000', '-c:a', 'aac', '-b:a', '192k', 'audio/mix.m4a'], input=st, check=True)
for n, x in (('voice', v), ('music', music * duck * .62), ('fx', fx)): print(n, 'rms dB', round(20 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-9), 1))
