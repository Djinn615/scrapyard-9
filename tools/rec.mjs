// SCRAPYARD 9 deterministic recorder. Usage:
//   node rec.mjs probe  "<query>" <seconds>                      -> kill/event log (no rendering)
//   node rec.mjs record "<query>" <start> <dur> <name> [w] [h]   -> raw/<name>.mp4 (+ .wav), frames rendered at fixed 30 fps
import { chromium } from 'playwright';
import fs from 'fs'; import { execFileSync } from 'child_process';
const [mode, query, a1, a2, name, W = '1080', H = '1920'] = process.argv.slice(2);
const FPS = 30, BASE = process.env.BASE || 'http://localhost:8765/';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await b.newContext({ viewport: { width: +W, height: +H }, deviceScaleFactor: 1 });
const p = await ctx.newPage(); const errs = [];
p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push('console: ' + m.text()); });
await p.goto(BASE + '?rec&clean&nofs&noauto&pr=1&' + query);
await p.waitForFunction('window.__ready', null, { timeout: 180000 });
await p.evaluate(() => { window.__ev = []; const ok = game.onKill.bind(game); game.onKill = (v, k) => { window.__ev.push({ t: +game.vclock.toFixed(2), victim: v.name, killer: k?.name || null, byPlayer: k === game.player, php: Math.round(game.player.hp) }); ok(v, k); }; });
const stepTo = async T => { while (true) { const left = await p.evaluate(T => { const n = Math.min(300, Math.round((T - game.vclock) * 30)); if (n > 0) __rec.step(n); return n; }, T); if (left <= 0) break; } };
if (mode === 'stills') { // a2 = comma list of times; writes a contact sheet /tmp/sheet-<name>.jpg
  const ts = a1.split(',').map(Number), files = [];
  for (const T of ts) { await stepTo(T - 1 / 30); const d = await p.evaluate(() => __rec.shot(1 / 30, 0.85)); const f = `/tmp/still-${name}-${T}.jpg`; fs.writeFileSync(f, Buffer.from(d.slice(d.indexOf(',') + 1), 'base64')); files.push(f); }
  execFileSync('python3', ['-c', `import sys\nfrom PIL import Image, ImageDraw\nfs=sys.argv[1:]\nims=[Image.open(f) for f in fs]\nw,h=ims[0].size\ncols=min(len(ims),5)\nrows=(len(ims)+cols-1)//cols\nS=Image.new('RGB',(w*cols,h*rows))\nfor i,im in enumerate(ims):\n  S.paste(im,((i%cols)*w,(i//cols)*h)); ImageDraw.Draw(S).text(((i%cols)*w+8,(i//cols)*h+8),fs[i].split('-')[-1],fill=(255,255,0))\nS.save('/tmp/sheet-${name}.jpg',quality=80)`, ...files]);
  const info = await p.evaluate(() => ({ ev: __ev, t: game.vclock, cars: game.cars.map(c => [c.name, Math.round(c.hp), c.alive, +c.pos.x.toFixed(1), +c.pos.z.toFixed(1)]) }));
  console.log(JSON.stringify(info), 'errs', JSON.stringify(errs.slice(0, 5)));
} else if (mode === 'probe') {
  const t0 = Date.now(); await stepTo(+a1);
  const info = await p.evaluate(() => ({ ev: __ev, state: game.state, php: Math.round(game.player.hp), kills: game.player.kills, alive: game.player.alive, t: game.vclock }));
  console.log(JSON.stringify(info)); console.log('sim secs', ((Date.now() - t0) / 1000).toFixed(1), 'errs', JSON.stringify(errs.slice(0, 5)));
} else {
  const start = +a1, dur = +a2, dir = `/tmp/rec-${name}`; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
  await stepTo(start);
  await p.evaluate(dur => { const t0 = game.vclock; game.audio.muted = false; game.audio.initOffline(dur + 0.5, () => Math.max(0, game.vclock - t0)); }, dur);
  const N = Math.round(dur * FPS), t0 = Date.now();
  for (let i = 0; i < N; i++) {
    const d = await p.evaluate(() => __rec.shot(1 / 30, 0.93));
    fs.writeFileSync(`${dir}/${String(i).padStart(5, '0')}.jpg`, Buffer.from(d.slice(d.indexOf(',') + 1), 'base64'));
    if (i % 60 === 0) console.log('frame', i, '/', N, ((Date.now() - t0) / (i + 1)).toFixed(0), 'ms/f');
  }
  const wav = await p.evaluate(() => game.audio.renderOffline());
  const out = '/workspace/scrapyard-clips/raw'; fs.writeFileSync(`${out}/${name}.wav`, Buffer.from(wav, 'base64'));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', `${dir}/%05d.jpg`, '-i', `${out}/${name}.wav`, '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-t', String(dur), `${out}/${name}.mp4`]);
  const ev = await p.evaluate(() => __ev);
  console.log('done', name, 'events', JSON.stringify(ev), 'errs', JSON.stringify(errs.slice(0, 5)));
}
await b.close();
