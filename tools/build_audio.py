#!/usr/bin/env python3
"""Rebuild game/assets/audio/*.mp3 from the CC0 source packs (see assets/licenses/AUDIO-CREDITS.md).
usage: build_audio.py <src dir with kenney packs + bsb/ + oga/> <out dir>"""
import subprocess, sys, numpy as np, os
SRC, OUT = sys.argv[1], sys.argv[2]
SR = 44100
def load(f, sr=SR):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(SRC, f), '-ac', '1', '-ar', str(sr), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).copy()
def cut(x, a, b): return x[int(a * SR):int(b * SR)]
def fade(x, fi=0.003, fo=0.01):
    x = x.copy(); n, m = int(fi * SR), int(fo * SR)
    if n: x[:n] *= np.linspace(0, 1, n)
    if m: x[-m:] *= np.linspace(1, 0, m)
    return x
def loop(x, xf=0.25):  # seamless loop: crossfade the tail into the head (equal power)
    n = int(xf * SR); t = np.linspace(0, np.pi / 2, n)
    head, tail = x[:n], x[-n:]
    y = x[n:].copy(); y[-n:] = tail * np.cos(t) + head * np.sin(t)
    return y
def norm(x, peak=0.89): m = np.abs(x).max() or 1; return x * (peak / m)
def hp(x, f): return x - np.convolve(x, np.ones(int(SR / f)) / int(SR / f), 'same')  # crude rumble cut
def save(name, x, kbps=64, sr=SR):
    p = os.path.join(OUT, name + '.mp3')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-ar', str(sr), '-ac', '1', '-codec:a', 'libmp3lame', '-b:a', f'{kbps}k', p], input=norm(x).astype(np.float32).tobytes(), check=True)
    print(f'{name:12s} {len(x) / SR:5.2f}s {os.path.getsize(p) // 1024:4d} KB')
K1, K2, K3 = 'impact-sounds/Audio/', 'sci-fi-sounds/Audio/', 'interface-sounds/Audio/'
# engine layers (Joseph SARDIN, AC Cobra V8 + big diesel); pitch is driven at runtime from RPM
cob = load('bsb/0534.ogg')
save('eng_lo', loop(cut(cob, 13.0, 17.3), 0.3), 56)
save('eng_hi', loop(cut(cob, 5.4, 9.8), 0.3), 56)
save('eng_heavy', loop(cut(load('bsb/0967.ogg'), 10, 14.3), 0.3), 48)
# tyre squeal loop (Dorian CLAIR screeching tires 1 + 4)
sq = np.concatenate([cut(load('bsb/2368.ogg'), 0.12, 1.5), cut(load('bsb/2371.ogg'), 4.6, 6.1)])
save('skid', loop(sq, 0.2), 56)
# machine gun single shots cut from the Beretta M12 burst
mg = load('bsb/0437.ogg')
save('gun1', fade(cut(mg, 0.072, 0.2), 0.001, 0.03), 64); save('gun2', fade(cut(mg, 0.205, 0.33), 0.001, 0.03), 64)
# explosions: Kenney low-frequency boom + crunch layered with a far-away blast tail
lf, cr, far = load(K2 + 'lowFrequency_explosion_000.ogg'), load(K2 + 'explosionCrunch_000.ogg'), load('bsb/1023.ogg')
n = max(len(lf), len(cr), int(2.2 * SR)); boom = np.zeros(n)
boom[:len(lf)] += lf * 1.0; boom[:len(cr)] += cr * 0.8; f2 = far[:n]; boom[:len(f2)] += f2 * 0.6
save('boom', fade(boom[:int(2.2 * SR)], 0, 0.5), 64)
save('boom_s', fade(load(K2 + 'explosionCrunch_002.ogg'), 0, 0.2), 64)
# impacts / debris
for i in range(3): save(f'crash{i}', load(K1 + f'impactMetal_heavy_00{i}.ogg'), 56)
for i in range(3): save(f'hit{i}', load(K1 + f'impactMetal_light_00{i}.ogg'), 48)
save('debris', fade(np.concatenate([cut(load('bsb/1776.ogg'), 0, 1.6), np.zeros(1)]), 0, 0.3), 56)
save('glass', fade(cut(load('bsb/0771.ogg'), 0, 1.2), 0, 0.3), 56)
# weapons / boost / pickups / UI (Kenney)
save('missile', fade(cut(load(K2 + 'thrusterFire_000.ogg'), 0, 1.4), 0.005, 0.5), 56)
save('turbo', fade(cut(load(K2 + 'thrusterFire_002.ogg'), 0, 1.2), 0.005, 0.5), 56)
save('mine', load(K1 + 'impactPlate_heavy_001.ogg'), 48)
save('pickup', load(K3 + 'confirmation_002.ogg'), 56)
save('lock', load(K3 + 'select_003.ogg'), 48)
save('empty', load(K3 + 'error_004.ogg'), 48)
save('beep', load(K3 + 'select_002.ogg'), 48)
save('go', load(K3 + 'maximize_006.ogg'), 48)
save('click', load(K3 + 'select_001.ogg'), 48)
save('win', load(K3 + 'confirmation_004.ogg'), 56)
save('lose', load(K3 + 'error_008.ogg'), 56)
save('heart', loop(cut(load('bsb/0218.ogg'), 0.5, 3.0), 0.05), 40)
# zone ambience beds (Joseph SARDIN field recordings), 16 s loops at low bitrate
save('amb_city', loop(cut(load('bsb/0680.ogg'), 20, 36.5), 1.0), 40, 22050)
save('amb_scrap', loop(cut(load('bsb/0616.ogg'), 10, 26.5), 1.0), 40, 22050)
save('amb_free', loop(cut(load('bsb/0146.ogg'), 20, 36.5) * 0.6 + cut(load('bsb/0122.ogg'), 20, 36.5) * 0.6, 1.0), 40, 22050)


