#!/usr/bin/env python3
"""SCRAPYARD 9 clip editor: raw 720x1280 renders -> 1080x1920 TikTok clips with phone-safe overlays, posters, trailer."""
import json, os, subprocess, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter
ROOT = '/workspace/scrapyard-clips'; RAW = f'{ROOT}/raw'; OV = '/tmp/ov'
FONTS = '/workspace/car-combat/game/assets/fonts'
RUSSO = f'{FONTS}/russo-one-latin-400-normal.woff2'; RAJ = f'{FONTS}/rajdhani-latin-700-normal.woff2'
W, H = 1080, 1920
# TikTok-safe text area: keep clear of the top tabs (~0-170), right action rail (~x>900) and the bottom caption/UI (~y>1450)
SAFE_X0, SAFE_X1 = 70, 880
URL = 'djinn615.github.io/scrapyard-9'

def font(f, s): return ImageFont.truetype(f, s)
def hexrgb(h): h = h.lstrip('#'); return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))

def text_block(d, x, y, txt, f, fill, stroke=6, maxw=SAFE_X1 - SAFE_X0, anchor='la'):
    size = f.size
    while d.textlength(txt, font=f) > maxw and size > 20: size -= 4; f = font(f.path, size)
    d.text((x, y), txt, font=f, fill=fill, stroke_width=stroke, stroke_fill=(0, 0, 0, 255), anchor=anchor)
    return f

def title_png(path, title, color, sub, tag):
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    # soft dark band behind the title for legibility
    band = Image.new('RGBA', (W, H), (0, 0, 0, 0)); bd = ImageDraw.Draw(band)
    bd.rectangle((0, 200, W, 520), fill=(0, 0, 0, 120)); band = band.filter(ImageFilter.GaussianBlur(30)); im.alpha_composite(band)
    if tag: text_block(d, SAFE_X0, 215, tag, font(RAJ, 38), (255, 255, 255, 230), stroke=4)
    text_block(d, SAFE_X0, 262, title, font(RUSSO, 118), hexrgb(color) + (255,), stroke=8)
    if sub: text_block(d, SAFE_X0, 410, sub, font(RUSSO, 56), (255, 255, 255, 255), stroke=6)
    im.save(path)

def tag_png(path, tag):
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    text_block(d, SAFE_X0, 205, tag, font(RAJ, 34), (255, 255, 255, 200), stroke=4)
    im.save(path)

def pop_png(path, txt, color):
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    text_block(d, W // 2 - 90, 640, txt, font(RUSSO, 92), hexrgb(color) + (255,), stroke=8, anchor='ma', maxw=760)
    im.save(path)

def cta_png(path):
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    band = Image.new('RGBA', (W, H), (0, 0, 0, 0)); bd = ImageDraw.Draw(band)
    bd.rectangle((0, 1130, W, 1420), fill=(0, 0, 0, 150)); band = band.filter(ImageFilter.GaussianBlur(24)); im.alpha_composite(band)
    text_block(d, W // 2 - 90, 1160, 'SCRAPYARD 9', font(RUSSO, 96), (255, 58, 90, 255), stroke=8, anchor='ma', maxw=780)
    text_block(d, W // 2 - 90, 1290, 'PLAY FREE: ' + URL, font(RAJ, 50), (255, 255, 255, 255), stroke=5, anchor='ma', maxw=780)
    im.save(path)

def card_png(path, kind):
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    if kind == 'title':
        text_block(d, W // 2 - 50, 700, 'SCRAPYARD', font(RUSSO, 150), (255, 58, 90, 255), stroke=10, anchor='ma', maxw=900)
        text_block(d, W // 2 - 50, 870, '9', font(RUSSO, 300), (255, 255, 255, 255), stroke=12, anchor='ma', maxw=900)
        text_block(d, W // 2 - 50, 1200, 'CAR COMBAT · IN YOUR BROWSER', font(RAJ, 52), (255, 255, 255, 235), stroke=5, anchor='ma', maxw=860)
    else:
        text_block(d, W // 2 - 50, 640, 'SCRAPYARD 9', font(RUSSO, 140), (255, 58, 90, 255), stroke=10, anchor='ma', maxw=900)
        text_block(d, W // 2 - 50, 840, 'PLAY FREE', font(RUSSO, 100), (255, 255, 255, 255), stroke=8, anchor='ma', maxw=900)
        text_block(d, W // 2 - 50, 980, URL, font(RAJ, 64), (159, 232, 255, 255), stroke=5, anchor='ma', maxw=900)
        text_block(d, W // 2 - 50, 1100, 'phone · desktop · no install', font(RAJ, 48), (255, 255, 255, 220), stroke=4, anchor='ma', maxw=860)
    im.save(path)

def run(args): subprocess.run(['ffmpeg', '-y', '-loglevel', 'error'] + args, check=True)

def make_clip(c):
    cid = c['id']; src = f"{RAW}/{c['raw']}.mp4"; out = f"{ROOT}/{cid}.mp4"
    title_png(f'{OV}/{cid}-title.png', c['title'], c['color'], c.get('sub', ''), c.get('tag', ''))
    tag_png(f'{OV}/{cid}-tag.png', c.get('tag', ''))
    cta_png(f'{OV}/cta.png')
    ins = ['-ss', str(c.get('ss', 0)), '-t', str(c['dur']), '-i', src, '-loop', '1', '-i', f'{OV}/{cid}-title.png', '-loop', '1', '-i', f'{OV}/{cid}-tag.png', '-loop', '1', '-i', f'{OV}/cta.png']
    D = c['dur']; tt = c.get('title_t', 2.8)
    fc = [f"[0:v]scale={W}:{H}:flags=lanczos,setsar=1,fps=30[v0]",
          f"[1:v]format=rgba,fade=t=in:st=0:d=0.25:alpha=1,fade=t=out:st={tt - 0.35}:d=0.35:alpha=1[t1]",
          f"[v0][t1]overlay=0:0:enable='lt(t,{tt})':shortest=1[v1]",
          f"[v1][2:v]overlay=0:0:enable='between(t,{tt},{D - 2.4})':shortest=1[v2]",
          f"[3:v]format=rgba,fade=t=in:st={D - 2.4}:d=0.3:alpha=1[t3]",
          f"[v2][t3]overlay=0:0:enable='gte(t,{D - 2.4})':shortest=1[v3]"]
    last = 'v3'; n = 4
    for i, (t, txt) in enumerate(c.get('pops', [])):
        p = f'{OV}/{cid}-pop{i}.png'; pop_png(p, txt, c['color']); ins += ['-loop', '1', '-i', p]
        fc.append(f"[{n}:v]format=rgba,fade=t=in:st={t}:d=0.12:alpha=1,fade=t=out:st={t + 1.3}:d=0.3:alpha=1[p{i}]")
        fc.append(f"[{last}][p{i}]overlay=0:0:enable='between(t,{t},{t + 1.6})':shortest=1[q{i}]"); last = f'q{i}'; n += 1
    fc.append(f"[0:a]loudnorm=I=-14:TP=-1.5:LRA=11,afade=t=out:st={D - 0.6}:d=0.6[a]")
    run(ins + ['-filter_complex', ';'.join(fc), '-map', f'[{last}]', '-map', '[a]', '-t', str(D), '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-crf', '22', '-maxrate', '16M', '-bufsize', '32M', '-pix_fmt', 'yuv420p', '-r', '30',
               '-c:a', 'aac', '-b:a', '192k', '-ar', '44100', '-movflags', '+faststart', out])
    run(['-ss', str(c.get('poster', D / 2)), '-i', out, '-frames:v', '1', '-q:v', '3', f"{ROOT}/{cid}-poster.jpg"])
    return out

def make_trailer(segs, out):
    """segs: list of (raw, ss, dur). Title card over the first segment, end card on a blurred freeze."""
    card_png(f'{OV}/card-title.png', 'title'); card_png(f'{OV}/card-end.png', 'end')
    parts = []
    for i, (raw, ss, dur) in enumerate(segs):
        p = f'/tmp/tr-{i}.mp4'
        run(['-ss', str(ss), '-t', str(dur), '-i', f'{RAW}/{raw}.mp4', '-vf', f'scale={W}:{H}:flags=lanczos,setsar=1,fps=30', '-af', 'aresample=44100', '-c:v', 'libx264', '-preset', 'fast', '-crf', '16', '-c:a', 'aac', '-b:a', '256k', '-ar', '44100', '-ac', '2', p])
        parts.append(p)
    # end card: last frame of last segment, blurred + darkened, 3.5 s, with the last segment's tail audio faded
    run(['-sseof', '-0.1', '-i', parts[-1], '-frames:v', '1', '/tmp/tr-last.png'])
    run(['-loop', '1', '-t', '3.5', '-i', '/tmp/tr-last.png', '-loop', '1', '-t', '3.5', '-i', f'{OV}/card-end.png', '-f', 'lavfi', '-t', '3.5', '-i', 'anullsrc=r=44100:cl=stereo',
         '-filter_complex', '[0:v]scale=1080:1920,boxblur=18:2,eq=brightness=-0.25,fps=30[b];[1:v]format=rgba,fade=t=in:st=0:d=0.4:alpha=1[c];[b][c]overlay=0:0,format=yuv420p[v]',
         '-map', '[v]', '-map', '2:a', '-c:v', 'libx264', '-preset', 'fast', '-crf', '16', '-c:a', 'aac', '-b:a', '256k', '/tmp/tr-end.mp4'])
    parts.append('/tmp/tr-end.mp4')
    with open('/tmp/tr-list.txt', 'w') as f: f.writelines(f"file '{p}'\n" for p in parts)
    run(['-f', 'concat', '-safe', '0', '-i', '/tmp/tr-list.txt', '-c', 'copy', '/tmp/tr-cat.mp4'])
    T = float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', '/tmp/tr-cat.mp4']))
    run(['-i', '/tmp/tr-cat.mp4', '-loop', '1', '-i', f'{OV}/card-title.png', '-filter_complex',
         "[1:v]format=rgba,fade=t=in:st=0.2:d=0.4:alpha=1,fade=t=out:st=2.4:d=0.4:alpha=1[t];[0:v]eq=brightness=-0.0[v0];[v0][t]overlay=0:0:enable='lt(t,2.8)':shortest=1[v]",
         '-map', '[v]', '-map', '0:a', '-af', f'loudnorm=I=-14:TP=-1.5:LRA=11,afade=t=in:st=0:d=0.3,afade=t=out:st={T - 0.8}:d=0.8', '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-crf', '22', '-maxrate', '16M', '-bufsize', '32M', '-pix_fmt', 'yuv420p', '-r', '30',
         '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-t', str(T), out])
    run(['-ss', '1.5', '-i', out, '-frames:v', '1', '-q:v', '3', out.replace('.mp4', '-poster.jpg')])

if __name__ == '__main__':
    cfg = json.load(open(sys.argv[1]))
    for c in cfg['clips']:
        if os.path.exists(f"{RAW}/{c['raw']}.mp4") and (len(sys.argv) < 3 or c['id'] in sys.argv[2:]): print('clip', make_clip(c))
    if 'trailer' in cfg and (len(sys.argv) < 3 or 'trailer' in sys.argv[2:]):
        make_trailer([tuple(s) for s in cfg['trailer']], f"{ROOT}/{cfg['trailer_name']}.mp4"); print('trailer done')
