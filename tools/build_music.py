#!/usr/bin/env python3
"""Josh's Gemini soundtrack -> seamless loops + stings (Ogg Opus + MP3 fallback).
usage: build_music.py <dir with track1-7.mp4> <out dir>"""
import subprocess, sys, os, numpy as np
SRC, OUT = sys.argv[1], sys.argv[2]; SR = 48000
def load(i):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{SRC}/track{i}.mp4', '-vn', '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).copy()
def feat(x, t, w=1.0):  # log-magnitude spectrum of a 1 s window (mono): what "sounds the same" at a loop seam
    s = x[int(t * SR):int((t + w) * SR)].mean(1); return np.log1p(np.abs(np.fft.rfft(s * np.hanning(len(s))))[:6000])
def best_end(x, a, target, slack=6.0):
    fa = feat(x, a); best = None
    for b in np.arange(target - slack, target + slack, 0.02):
        if (a + b + 1.0) * SR >= len(x): break
        fb = feat(x, a + b); c = float(np.dot(fa, fb) / (np.linalg.norm(fa) * np.linalg.norm(fb)))
        if not best or c > best[0]: best = (c, b)
    return best
def loop(x, a, target, xf=1.2):
    c, L = best_end(x, a, target)
    n, N = int(xf * SR), int(L * SR); s0 = int(a * SR)
    body = x[s0:s0 + N].copy(); tail = x[s0 + N:s0 + N + n]  # material right after the loop end crossfades into the head
    t = np.linspace(0, np.pi / 2, n)[:, None]; body[:n] = body[:n] * np.sin(t) + tail * np.cos(t)
    return body, c, L
def env(x, fi, fo):
    x = x.copy(); a, b = int(fi * SR), int(fo * SR)
    if a: x[:a] *= np.linspace(0, 1, a)[:, None]
    if b: x[-b:] *= np.linspace(1, 0, b)[:, None]
    return x
def save(name, x, note=''):
    pk = np.abs(x).max(); x = x * (0.89 / pk) if pk > 0.89 else x
    pcm = x.astype(np.float32).tobytes()
    for ext, args in (('ogg', ['-c:a', 'libopus', '-b:a', '80k', '-vbr', 'on']), ('mp3', ['-c:a', 'libmp3lame', '-b:a', '112k'])):
        p = f'{OUT}/{name}.{ext}'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', *args, p], input=pcm, check=True)
    print(f'{name:12s} {len(x) / SR:6.2f}s ogg {os.path.getsize(f"{OUT}/{name}.ogg") // 1024:4d} KB mp3 {os.path.getsize(f"{OUT}/{name}.mp3") // 1024:4d} KB {note}')
os.makedirs(OUT, exist_ok=True)
# (track, name, loop start s, target loop length s)
for i, name, a, L in [(1, 'm_title', 20, 60), (7, 'm_select', 12, 48), (2, 'm_battle1', 40, 80), (3, 'm_battle2', 10, 64), (4, 'm_boss', 2, 44)]:
    x = load(i); y, c, LL = loop(x, a, L); save(name, y, f'(track{i} {a}-{a + LL:.2f}s, seam match {c:.3f})')
x = load(5); save('m_win', env(x[int(165.0 * SR):int(174.45 * SR)], 0.25, 0.25), '(track5 165.0-174.45s, the track\'s own ending)')
x = load(6); save('m_lose', env(x[:int(12.0 * SR)], 0.0, 1.6), '(track6 0-12s, first phrase, faded)')
