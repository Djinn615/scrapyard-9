import * as THREE from 'three';

export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function tex(c, { repeat = null, srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}

function grain(ctx, w, h, amt, r) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * amt;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

function grainAlpha(ctx, w, h, amt, r) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 8) continue;
    const n = (r() - 0.5) * amt;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

function strHash(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

function roundRectPath(ctx, x, y, w, h, rad) {
  const rr = Math.min(rad, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

// Ground covering the arena. size = world size in metres, mapped to canvas.
export function groundTexture(size, half, plazaHalf) {
  const N = 2048, S = N / size, r = rng(7);
  const [c, ctx] = canvas(N, N);
  const P = (x, z) => [(x + size / 2) * S, (z + size / 2) * S];
  ctx.fillStyle = '#34373c'; ctx.fillRect(0, 0, N, N);
  // large blotches of wear
  for (let i = 0; i < 900; i++) {
    const x = r() * N, y = r() * N, rad = 10 + r() * 90;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    const l = r() < 0.5 ? '20,22,25' : '80,82,86';
    g.addColorStop(0, `rgba(${l},${0.05 + r() * 0.12})`); g.addColorStop(1, `rgba(${l},0)`);
    ctx.fillStyle = g; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // concrete slab seams
  ctx.strokeStyle = 'rgba(15,15,18,0.55)'; ctx.lineWidth = 2;
  for (let v = -size / 2; v <= size / 2; v += 16) {
    let [a] = P(v, 0); ctx.beginPath(); ctx.moveTo(a, 0); ctx.lineTo(a, N); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, a); ctx.lineTo(N, a); ctx.stroke();
  }
  // cracks
  ctx.strokeStyle = 'rgba(10,10,12,0.6)'; ctx.lineWidth = 1.2;
  for (let i = 0; i < 160; i++) {
    let x = r() * N, y = r() * N, ang = r() * 6.28;
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let k = 0; k < 14; k++) { ang += (r() - 0.5) * 1.2; x += Math.cos(ang) * 7; y += Math.sin(ang) * 7; ctx.lineTo(x, y); }
    ctx.stroke();
  }
  // big painted ring around the plaza
  const [cx, cy] = P(0, 0);
  ctx.lineWidth = 0.7 * S; ctx.strokeStyle = 'rgba(235,190,40,0.75)';
  ctx.setLineDash([4 * S, 3 * S]);
  ctx.beginPath(); ctx.arc(cx, cy, 40 * S, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(220,220,220,0.55)'; ctx.lineWidth = 0.4 * S;
  ctx.beginPath(); ctx.arc(cx, cy, 62 * S, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 64 * S, 0, Math.PI * 2); ctx.stroke();
  // red danger square under plaza edge
  ctx.strokeStyle = 'rgba(200,40,40,0.7)'; ctx.lineWidth = 1.2 * S;
  const ps = (plazaHalf + 3) * S; ctx.strokeRect(cx - ps, cy - ps, ps * 2, ps * 2);
  // hazard stripes along walls
  const stripe = (x0, y0, w, h) => {
    ctx.save(); ctx.beginPath(); ctx.rect(x0, y0, w, h); ctx.clip();
    ctx.fillStyle = 'rgba(230,180,20,0.8)'; ctx.fillRect(x0, y0, w, h);
    ctx.fillStyle = 'rgba(20,20,20,0.9)';
    for (let k = -N; k < N * 2; k += 3 * S) {
      ctx.beginPath(); ctx.moveTo(k, y0 - 10); ctx.lineTo(k + 1.5 * S, y0 - 10);
      ctx.lineTo(k + 1.5 * S + (h + 20), y0 + h + 10); ctx.lineTo(k + (h + 20), y0 + h + 10); ctx.fill();
    }
    ctx.restore();
  };
  const [w0] = P(-half, 0), [w1] = P(half, 0), sw = 2.5 * S;
  stripe(w0, w0, w1 - w0, sw); stripe(w0, w1 - sw, w1 - w0, sw);
  stripe(w0, w0, sw, w1 - w0); stripe(w1 - sw, w0, sw, w1 - w0);
  // arrows on the ring track
  ctx.fillStyle = 'rgba(230,230,230,0.5)';
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2, rr = 52 * S;
    ctx.save(); ctx.translate(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); ctx.rotate(a + Math.PI);
    ctx.beginPath(); ctx.moveTo(0, -3 * S); ctx.lineTo(1.6 * S, 0); ctx.lineTo(0.6 * S, 0); ctx.lineTo(0.6 * S, 3 * S);
    ctx.lineTo(-0.6 * S, 3 * S); ctx.lineTo(-0.6 * S, 0); ctx.lineTo(-1.6 * S, 0); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  // tyre marks
  for (let i = 0; i < 70; i++) {
    let x = r() * N, y = r() * N, ang = r() * 6.28, curv = (r() - 0.5) * 0.08;
    ctx.strokeStyle = `rgba(8,8,8,${0.15 + r() * 0.25})`; ctx.lineWidth = 0.3 * S;
    for (const off of [-0.8, 0.8]) {
      let px = x, py = y, a = ang; ctx.beginPath();
      ctx.moveTo(px + Math.cos(a + 1.57) * off * S, py + Math.sin(a + 1.57) * off * S);
      for (let k = 0; k < 40; k++) { a += curv; px += Math.cos(a) * 6; py += Math.sin(a) * 6; ctx.lineTo(px + Math.cos(a + 1.57) * off * S, py + Math.sin(a + 1.57) * off * S); }
      ctx.stroke();
    }
  }
  // oil stains
  for (let i = 0; i < 60; i++) {
    const x = r() * N, y = r() * N, rad = 4 + r() * 18;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, 'rgba(5,5,8,0.55)'); g.addColorStop(1, 'rgba(5,5,8,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, rad, rad * (0.5 + r() * 0.5), r() * 3, 0, 7); ctx.fill();
  }
  // painted text readable from the south spawn (rotated 180deg)
  const text = (s, x, z, sizeM, col) => {
    const [px, py] = P(x, z);
    ctx.save(); ctx.translate(px, py); ctx.rotate(Math.PI);
    ctx.font = `${sizeM * S}px "Russo One", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = col; ctx.fillText(s, 0, 0); ctx.restore();
  };
  text('SCRAPYARD 9', 0, -82, 6, 'rgba(230,230,230,0.55)');
  text('NO MERCY ZONE', 0, 82, 5, 'rgba(220,60,50,0.55)');
  grain(ctx, N, N, 22, r);
  return tex(c, { aniso: 16 });
}

export function asphaltNormal() {
  const N = 256, r = rng(3);
  const h = new Float32Array(N * N);
  for (let i = 0; i < h.length; i++) h[i] = r();
  const [c, ctx] = canvas(N, N);
  const img = ctx.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    const dx = h[y * N + ((x + 1) % N)] - h[y * N + ((x - 1 + N) % N)];
    const dy = h[((y + 1) % N) * N + x] - h[((y - 1 + N) % N) * N + x];
    const o = i * 4;
    img.data[o] = 128 + dx * 60; img.data[o + 1] = 128 + dy * 60; img.data[o + 2] = 255; img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return tex(c, { repeat: [60, 60], srgb: false });
}

export function concreteTexture(seed = 11, tint = '#7c7d80') {
  const N = 512, r = rng(seed);
  const [c, ctx] = canvas(N, N);
  ctx.fillStyle = tint; ctx.fillRect(0, 0, N, N);
  for (let i = 0; i < 300; i++) {
    const x = r() * N, y = r() * N, rad = 5 + r() * 60;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    const l = r() < 0.6 ? '30,30,30' : '200,200,200';
    g.addColorStop(0, `rgba(${l},${r() * 0.12})`); g.addColorStop(1, `rgba(${l},0)`);
    ctx.fillStyle = g; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // drips
  for (let i = 0; i < 40; i++) {
    const x = r() * N; ctx.fillStyle = `rgba(20,18,15,${0.05 + r() * 0.12})`;
    ctx.fillRect(x, 0, 2 + r() * 5, r() * N * 0.7);
  }
  ctx.strokeStyle = 'rgba(30,30,30,0.5)'; ctx.lineWidth = 3;
  ctx.strokeRect(0, 0, N, N);
  grain(ctx, N, N, 26, r);
  return tex(c);
}

export function containerTexture(color, label, seed) {
  const W = 1024, H = 256, r = rng(seed);
  const [c, ctx] = canvas(W, H);
  ctx.fillStyle = color; ctx.fillRect(0, 0, W, H);
  for (let x = 0; x < W; x += 16) {
    const g = ctx.createLinearGradient(x, 0, x + 16, 0);
    g.addColorStop(0, 'rgba(0,0,0,0.25)'); g.addColorStop(0.5, 'rgba(255,255,255,0.12)'); g.addColorStop(1, 'rgba(0,0,0,0.25)');
    ctx.fillStyle = g; ctx.fillRect(x, 0, 16, H);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(0, 0, W, 10); ctx.fillRect(0, H - 10, W, 10);
  ctx.fillRect(0, 0, 10, H); ctx.fillRect(W - 10, 0, 10, H);
  // Heavy corner-post and lower-sill soot grime shading
  const botGrime = ctx.createLinearGradient(0, H - 64, 0, H);
  botGrime.addColorStop(0, 'rgba(10,8,7,0)');
  botGrime.addColorStop(1, 'rgba(10,8,7,0.48)');
  ctx.fillStyle = botGrime; ctx.fillRect(0, H - 64, W, 64);
  for (const [gx0, gx1] of [[0, 74], [W, W - 74]]) {
    const cg = ctx.createLinearGradient(gx0, 0, gx1, 0);
    cg.addColorStop(0, 'rgba(32,14,7,0.52)');
    cg.addColorStop(1, 'rgba(32,14,7,0)');
    ctx.fillStyle = cg; ctx.fillRect(Math.min(gx0, gx1), 0, 74, H);
  }
  // Distressed yellow/black stencil warning stripes at bottom-left & bottom-right corners
  const drawWarnBand = (bx, by, bw, bh) => {
    ctx.save();
    ctx.beginPath(); ctx.rect(bx, by, bw, bh); ctx.clip();
    ctx.fillStyle = 'rgba(222,168,26,0.72)'; ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = 'rgba(16,16,18,0.82)';
    for (let k = bx - bh; k < bx + bw + bh; k += 22) {
      ctx.beginPath();
      ctx.moveTo(k, by); ctx.lineTo(k + 11, by);
      ctx.lineTo(k + 11 - bh, by + bh); ctx.lineTo(k - bh, by + bh);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 1.5;
    ctx.strokeRect(bx, by, bw, bh);
  };
  drawWarnBand(14, H - 32, 168, 18);
  drawWarnBand(W - 182, H - 32, 168, 18);
  // Small industrial stencil weight/zone bars on upper right
  ctx.fillStyle = 'rgba(235,232,222,0.52)';
  ctx.font = 'bold 16px monospace'; ctx.textBaseline = 'top';
  ctx.fillText('MAX 30480 KG', W - 184, 20);
  ctx.fillText('HAZ-09 // STEEL', W - 184, 40);
  // Broad rust blotches
  for (let i = 0; i < 120; i++) {
    const x = r() * W, y = r() < 0.6 ? H - r() * 60 : r() * H, rad = 3 + r() * 25;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, `rgba(110,55,25,${0.2 + r() * 0.4})`); g.addColorStop(1, 'rgba(110,55,25,0)');
    ctx.fillStyle = g; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // Heavier vertical corner & top-rail rust drips cascading down corrugation channels
  for (let i = 0; i < 64; i++) {
    const inCorner = i < 38;
    const x = inCorner
      ? (r() < 0.5 ? 6 + r() * 88 : W - 94 + r() * 88)
      : (16 + r() * (W - 32));
    const y0 = inCorner ? (6 + r() * 48) : (8 + r() * 18);
    const len = inCorner ? (65 + r() * 165) : (28 + r() * 110);
    const dw = inCorner ? (3 + r() * 9) : (2 + r() * 5);
    const dg = ctx.createLinearGradient(x, y0, x, y0 + len);
    const alpha = inCorner ? (0.34 + r() * 0.36) : (0.20 + r() * 0.28);
    dg.addColorStop(0, `rgba(92,36,14,${alpha})`);
    dg.addColorStop(0.55, `rgba(128,58,22,${alpha * 0.65})`);
    dg.addColorStop(1, 'rgba(92,36,14,0)');
    ctx.fillStyle = dg;
    ctx.fillRect(x - dw * 0.5, y0, dw, len);
  }
  ctx.font = '84px "Russo One", sans-serif'; ctx.fillStyle = 'rgba(240,240,240,0.8)';
  ctx.textBaseline = 'middle'; ctx.fillText(label, 60, H / 2);
  grain(ctx, W, H, 18, r);
  return tex(c);
}

export function windowsTexture(seed) {
  const W = 256, H = 512, r = rng(seed);
  const [c, ctx] = canvas(W, H);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  for (let y = 8; y < H; y += 16) for (let x = 6; x < W; x += 14) {
    if (r() < 0.35) {
      const warm = r() < 0.7;
      const b = 0.4 + r() * 0.6;
      ctx.fillStyle = warm ? `rgba(255,${180 + r() * 50},${100 + r() * 40},${b})` : `rgba(140,200,255,${b})`;
      ctx.fillRect(x, y, 8, 9);
    }
  }
  return tex(c);
}

export function softDot() {
  const N = 64; const [c, ctx] = canvas(N, N);
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.75)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.2)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, N, N);
  return tex(c, { srgb: false });
}

export function smokePuff() {
  const N = 128, r = rng(5); const [c, ctx] = canvas(N, N);
  for (let i = 0; i < 40; i++) {
    const a = r() * 6.28, d = r() * 26, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, rad = 14 + r() * 22;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    const l = 190 + r() * 65;
    g.addColorStop(0, `rgba(${l},${l},${l},0.22)`); g.addColorStop(1, `rgba(${l},${l},${l},0)`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, N, N);
  }
  return tex(c, { srgb: false });
}

export function radial(inner, outer) {
  const N = 128; const [c, ctx] = canvas(N, N);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, inner); g.addColorStop(1, outer);
  ctx.fillStyle = g; ctx.fillRect(0, 0, N, N);
  return tex(c, { srgb: false });
}

export function scorch() {
  const N = 128, r = rng(9); const [c, ctx] = canvas(N, N);
  for (let i = 0; i < 30; i++) {
    const a = r() * 6.28, d = r() * 20, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, rad = 20 + r() * 34;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, 'rgba(0,0,0,0.35)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, N, N);
  }
  return tex(c, { srgb: false });
}

export function iconTexture(kind) {
  const N = 256; const [c, ctx] = canvas(N, N);
  const col = { health: '#2bff88', missile: '#ff8a1f', ammo: '#ffd22b', turbo: '#33c8ff', mine: '#ff3a5a', flame: '#ff6a00', super: '#c49bff' }[kind];
  ctx.fillStyle = '#121418'; ctx.fillRect(0, 0, N, N);
  ctx.strokeStyle = col; ctx.lineWidth = 14; ctx.strokeRect(14, 14, N - 28, N - 28);
  ctx.fillStyle = col; ctx.strokeStyle = col;
  ctx.save(); ctx.translate(128, 128);
  if (kind === 'health') { ctx.fillRect(-26, -78, 52, 156); ctx.fillRect(-78, -26, 156, 52); }
  else if (kind === 'missile') {
    ctx.rotate(-Math.PI / 4);
    ctx.beginPath(); ctx.moveTo(0, -90); ctx.lineTo(22, -50); ctx.lineTo(22, 50); ctx.lineTo(45, 80); ctx.lineTo(-45, 80); ctx.lineTo(-22, 50); ctx.lineTo(-22, -50); ctx.closePath(); ctx.fill();
  } else if (kind === 'ammo') {
    for (const x of [-55, 0, 55]) { ctx.fillRect(x - 17, -30, 34, 100); ctx.beginPath(); ctx.ellipse(x, -30, 17, 45, 0, Math.PI, 0); ctx.fill(); }
  } else if (kind === 'mine') {
    ctx.beginPath(); ctx.ellipse(0, 30, 85, 34, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(-28, -30, 56, 50); ctx.beginPath(); ctx.arc(0, -55, 16, 0, 7); ctx.fill();
    ctx.fillStyle = '#121418'; ctx.fillRect(-60, 24, 120, 10);
  } else if (kind === 'flame') {
    ctx.beginPath(); ctx.moveTo(0, -100); ctx.bezierCurveTo(70, -30, 75, 40, 0, 95); ctx.bezierCurveTo(-75, 40, -60, -20, -10, -40);
    ctx.bezierCurveTo(-5, -10, 10, 10, 5, -20); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#121418'; ctx.beginPath(); ctx.ellipse(0, 45, 25, 38, 0, 0, 7); ctx.fill();
  } else if (kind === 'super') {
    ctx.beginPath(); for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, r = i % 2 ? 40 : 98; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#121418'; ctx.beginPath(); ctx.arc(0, 0, 26, 0, 7); ctx.fill();
  } else {
    ctx.beginPath(); ctx.moveTo(20, -95); ctx.lineTo(-55, 15); ctx.lineTo(-5, 15); ctx.lineTo(-25, 95); ctx.lineTo(55, -20); ctx.lineTo(5, -20); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  return tex(c);
}

export function skylineSign(text, color) {
  const W = 512, H = 128; const [c, ctx] = canvas(W, H);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  // Subtle dark steel mounting bars + glowing neon border frame (TM2 arcade grit)
  ctx.strokeStyle = color; ctx.globalAlpha = 0.42; ctx.lineWidth = 5;
  ctx.shadowColor = color; ctx.shadowBlur = 12;
  ctx.strokeRect(10, 10, W - 20, H - 20);
  ctx.globalAlpha = 1;
  let fs = 72;
  ctx.font = `${fs}px "Russo One", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const tw = ctx.measureText(text).width;
  if (tw > W - 52) { fs = Math.max(36, Math.floor(fs * (W - 52) / tw)); ctx.font = `${fs}px "Russo One", sans-serif`; }
  // Outer bloom pass + crisp bright neon tube core
  ctx.shadowColor = color; ctx.shadowBlur = 22; ctx.fillStyle = color;
  ctx.fillText(text, W / 2, H / 2 + 4);
  ctx.shadowBlur = 6; ctx.fillStyle = 'rgba(255,255,255,0.48)';
  ctx.fillText(text, W / 2, H / 2 + 4);
  // Subtle horizontal neon-housing scan lines for realistic weathered signage
  ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(0,0,0,0.18)';
  for (let y = 0; y < H; y += 6) ctx.fillRect(0, y, W, 2);
  return tex(c);
}

// Permanent battle-scarred scorch & cracked asphalt blast crater decal (deterministic)
export function craterDecal() {
  const N = 256, r = rng(131); const [c, ctx] = canvas(N, N);
  const cx = N / 2, cy = N / 2;
  // Layered pure-black soot blast blotches (no pale halo on dark night asphalt)
  for (let i = 0; i < 42; i++) {
    const a = r() * 6.28, d = r() * 44, x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d, rad = 22 + r() * 52;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, `rgba(0,0,0,${0.26 + r() * 0.24})`);
    g.addColorStop(0.6, 'rgba(0,0,0,0.08)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // Deep charred impact core
  const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, 48);
  cg.addColorStop(0, 'rgba(0,0,0,0.92)'); cg.addColorStop(0.55, 'rgba(0,0,0,0.55)'); cg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(cx, cy, 48, 0, 6.29); ctx.fill();
  // Organic irregular forked asphalt cracks
  ctx.strokeStyle = 'rgba(0,0,0,0.88)';
  for (let i = 0; i < 9; i++) {
    let ang = r() * 6.28;
    let x = cx + Math.cos(ang) * (10 + r() * 10), y = cy + Math.sin(ang) * (10 + r() * 10);
    ctx.lineWidth = 1.6 + r() * 1.4;
    ctx.beginPath(); ctx.moveTo(x, y);
    const steps = 4 + Math.floor(r() * 4);
    for (let k = 0; k < steps; k++) {
      ang += (r() - 0.5) * 0.9;
      const step = 9 + r() * 12;
      x += Math.cos(ang) * step; y += Math.sin(ang) * step;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  return tex(c, { srgb: false, aniso: 4 });
}

// Rusted cast-iron street storm-drain grate texture (deterministic)
export function grateTexture() {
  const N = 64, r = rng(211); const [c, ctx] = canvas(N, N);
  ctx.fillStyle = '#09090b'; ctx.fillRect(0, 0, N, N);
  // Outer rusted cast-iron rim
  ctx.strokeStyle = '#3a322c'; ctx.lineWidth = 7; ctx.strokeRect(3, 3, N - 6, N - 6);
  // Slotted iron drain bars
  for (let x = 9; x < N - 8; x += 8) {
    ctx.fillStyle = r() < 0.4 ? '#4a3326' : '#35373c';
    ctx.fillRect(x, 6, 4, N - 12);
  }
  ctx.fillStyle = '#3c342e'; ctx.fillRect(6, N / 2 - 2, N - 12, 4);
  return tex(c, { aniso: 4 });
}

// roughness map: seamless organic rain-damp asphalt patches (green channel = roughness in 0.36..0.90)
export function puddleRoughness(size, half, plazaHalf) {
  const N = 512, [c, ctx] = canvas(N, N), r = rng(77);
  // 1) soft wrapped elliptical rain-damp basins on a mask canvas (3x3 toroidal wrap for seamless tiling)
  const [mc, mctx] = canvas(N, N);
  mctx.fillStyle = '#000'; mctx.fillRect(0, 0, N, N);
  mctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 26; i++) {
    const cx = r() * N, cy = r() * N;
    const rx = N * (0.09 + r() * 0.16), ry = rx * (0.42 + r() * 0.48);
    const ang = r() * Math.PI, str = 0.28 + r() * 0.34;
    for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
      const px = cx + ox * N, py = cy + oy * N;
      if (px + rx < 0 || px - rx > N || py + rx < 0 || py - rx > N) continue;
      mctx.save();
      mctx.translate(px, py); mctx.rotate(ang); mctx.scale(1, ry / rx);
      const g = mctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      g.addColorStop(0, `rgba(255,255,255,${str})`);
      g.addColorStop(0.5, `rgba(255,255,255,${str * 0.45})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      mctx.fillStyle = g;
      mctx.beginPath(); mctx.arc(0, 0, rx, 0, Math.PI * 2); mctx.fill();
      mctx.restore();
    }
  }
  const maskData = mctx.getImageData(0, 0, N, N).data;

  // 2) seamless periodic multi-octave value noise to organically break up patch edges
  const octs = [[4, 0.48], [8, 0.27], [16, 0.16], [32, 0.09]].map(([G, w]) => {
    const g = new Float32Array(G * G);
    for (let i = 0; i < g.length; i++) g[i] = r();
    return { G, w, g };
  });
  const img = ctx.createImageData(N, N), d = img.data;
  const k = size / N;
  for (let y = 0; y < N; y++) {
    const wy = y * k - size * 0.5;
    for (let x = 0; x < N; x++) {
      let fbm = 0;
      for (let o = 0; o < octs.length; o++) {
        const { G, w, g } = octs[o];
        const u = (x / N) * G, v = (y / N) * G;
        const x0 = u | 0, y0 = v | 0, x1 = (x0 + 1) % G, y1 = (y0 + 1) % G;
        const fx = u - x0, fy = v - y0;
        const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
        const a = g[y0 * G + x0], b = g[y0 * G + x1], c0 = g[y1 * G + x0], d0 = g[y1 * G + x1];
        fbm += (a + (b - a) * sx + ((c0 + (d0 - c0) * sx) - (a + (b - a) * sx)) * sy) * w;
      }
      const idx = (y * N + x) * 4;
      const m = maskData[idx] / 255;
      // blend basins with smooth noise into organic wetness (no rings, no harsh mirror edges)
      let wet = (m * 0.72 + fbm * 0.58 - 0.46) / 0.52;
      if (plazaHalf > 0) {
        const wx = x * k - size * 0.5;
        if (Math.abs(wx) < plazaHalf + 3 && Math.abs(wy) < plazaHalf + 3) wet *= 0.25;
      }
      wet = Math.max(0, Math.min(1, wet));
      wet = wet * wet * (3 - 2 * wet);
      // map strictly to 0.36..0.90 roughness with subtle asphalt micro-variation
      let rough = 0.90 - wet * 0.54 + (r() - 0.5) * 0.03;
      rough = Math.max(0.36, Math.min(0.90, rough));
      const gv = Math.round(rough * 255);
      d[idx] = 0; d[idx + 1] = gv; d[idx + 2] = 0; d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return tex(c, { srgb: false });
}

// soft dark radial oval texture for under-car AO contact shadows
export function contactShadowTex() {
  const N = 128, [c, ctx] = canvas(N, N);
  ctx.save();
  ctx.translate(N / 2, N / 2);
  ctx.scale(0.92, 0.96);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, N * 0.48);
  g.addColorStop(0, 'rgba(0,0,0,0.88)');
  g.addColorStop(0.38, 'rgba(0,0,0,0.76)');
  g.addColorStop(0.68, 'rgba(0,0,0,0.34)');
  g.addColorStop(0.88, 'rgba(0,0,0,0.08)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-N / 2 - 4, -N / 2 - 4, N + 8, N + 8);
  ctx.restore();
  return tex(c, { srgb: false, aniso: 4 });
}

// Weathered faded white zebra crosswalk stripes with chipped paint & tire wear tracks (transparent background)
export function crosswalkTex() {
  const W = 128, H = 256, r = rng(311);
  const [c, ctx] = canvas(W, H);
  // 6 weathered off-white zebra stripes stacked along H
  const stripes = 6, pitch = H / stripes, barH = 24, padX = 8, barW = W - padX * 2;
  for (let i = 0; i < stripes; i++) {
    const y0 = Math.round(i * pitch + (pitch - barH) * 0.5);
    const g = ctx.createLinearGradient(padX, y0, padX + barW, y0 + barH);
    const v1 = 212 + Math.floor(r() * 14), v2 = 194 + Math.floor(r() * 14);
    g.addColorStop(0, `rgba(${v1},${v1 - 4},${v1 - 12},0.88)`);
    g.addColorStop(0.5, `rgba(${v2 + 12},${v2 + 8},${v2},0.92)`);
    g.addColorStop(1, `rgba(${v2},${v2 - 4},${v2 - 12},0.85)`);
    ctx.fillStyle = g;
    ctx.fillRect(padX, y0, barW, barH);
    // Subtle paint roller streaks along the stripe
    for (let k = 0; k < 5; k++) {
      ctx.fillStyle = `rgba(240,236,226,${0.06 + r() * 0.1})`;
      ctx.fillRect(padX + r() * 12, y0 + 2 + r() * (barH - 6), barW - r() * 24, 2 + r() * 3);
    }
  }
  // Dark rubber tire wear tracks & road grime running across the painted stripes only
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  const trackYs = [46, 86, 168, 208];
  for (const ty of trackYs) {
    const th = 14 + r() * 6;
    const tg = ctx.createLinearGradient(0, ty - th, 0, ty + th);
    tg.addColorStop(0, 'rgba(14,14,16,0)');
    tg.addColorStop(0.5, `rgba(14,14,16,${0.44 + r() * 0.14})`);
    tg.addColorStop(1, 'rgba(14,14,16,0)');
    ctx.fillStyle = tg;
    ctx.fillRect(0, ty - th, W, th * 2);
    // Fine tread drag marks inside wheel rut
    for (let s = 0; s < 5; s++) {
      ctx.fillStyle = `rgba(10,10,12,${0.18 + r() * 0.16})`;
      ctx.fillRect(0, ty - 7 + r() * 14, W, 1.5 + r() * 2);
    }
  }
  // Oil & street grime blotches on paint
  for (let i = 0; i < 36; i++) {
    const x = r() * W, y = r() * H, rad = 4 + r() * 14;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, `rgba(22,20,18,${0.15 + r() * 0.25})`);
    g.addColorStop(1, 'rgba(22,20,18,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  ctx.restore();
  // Chipped paint edges & asphalt-peeking wear troughs via destination-out
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 180; i++) {
    const isEdge = i < 95;
    const stripeIdx = Math.floor(r() * stripes);
    const y0 = Math.round(stripeIdx * pitch + (pitch - barH) * 0.5);
    const x = isEdge
      ? (r() < 0.35 ? (r() < 0.5 ? padX + r() * 8 : W - padX - r() * 8) : padX + r() * barW)
      : padX + r() * barW;
    const y = isEdge
      ? (r() < 0.5 ? y0 + r() * 4 : y0 + barH - r() * 4)
      : y0 + r() * barH;
    const rw = 1.5 + r() * 5.5, rh = 1.2 + r() * 3.8;
    ctx.fillStyle = `rgba(0,0,0,${0.35 + r() * 0.55})`;
    ctx.beginPath();
    ctx.ellipse(x, y, rw, rh, r() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  // Worn rubber abrasion eating through paint along wheel tracks
  for (const ty of trackYs) {
    for (let k = 0; k < 22; k++) {
      ctx.fillStyle = `rgba(0,0,0,${0.18 + r() * 0.34})`;
      ctx.fillRect(r() * W, ty - 7 + r() * 14, 6 + r() * 18, 1.5 + r() * 3);
    }
  }
  ctx.restore();
  grainAlpha(ctx, W, H, 18, r);
  return tex(c, { aniso: 8 });
}

// Detailed circular rusted cast-iron city manhole cover (transparent corners)
export function manholeTex() {
  const N = 128, cx = 64, cy = 64, r = rng(317);
  const [c, ctx] = canvas(N, N);
  // Soft dark rim shadow on asphalt
  const sh = ctx.createRadialGradient(cx, cy, 48, cx, cy, 63);
  sh.addColorStop(0, 'rgba(0,0,0,0.85)');
  sh.addColorStop(0.55, 'rgba(0,0,0,0.68)');
  sh.addColorStop(0.85, 'rgba(0,0,0,0.22)');
  sh.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sh;
  ctx.beginPath(); ctx.arc(cx, cy, 63, 0, Math.PI * 2); ctx.fill();
  // Outer cast-iron collar frame
  const collar = ctx.createLinearGradient(10, 10, 118, 118);
  collar.addColorStop(0, '#4a4c52');
  collar.addColorStop(0.5, '#303238');
  collar.addColorStop(1, '#1d1e22');
  ctx.fillStyle = collar;
  ctx.beginPath(); ctx.arc(cx, cy, 56, 0, Math.PI * 2); ctx.fill();
  // Dark recessed seam groove
  ctx.strokeStyle = '#090a0c'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(cx, cy, 51, 0, Math.PI * 2); ctx.stroke();
  // Inner lid clipped
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, 49.5, 0, Math.PI * 2); ctx.clip();
  const baseG = ctx.createRadialGradient(cx - 12, cy - 12, 4, cx, cy, 52);
  baseG.addColorStop(0, '#44464c');
  baseG.addColorStop(0.65, '#2e3036');
  baseG.addColorStop(1, '#1e1f24');
  ctx.fillStyle = baseG;
  ctx.fillRect(0, 0, N, N);
  // Raised diamond tread grid
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(Math.PI / 4);
  for (let gx = -56; gx <= 56; gx += 10) {
    for (let gy = -56; gy <= 56; gy += 10) {
      ctx.fillStyle = 'rgba(0,0,0,0.48)';
      ctx.fillRect(gx - 2, gy - 1.5, 5.5, 4);
      ctx.fillStyle = 'rgba(155,158,168,0.24)';
      ctx.fillRect(gx - 2.5, gy - 2.5, 4.5, 3);
    }
  }
  ctx.restore();
  // 8 radial structural ribs between middle and outer rings
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.strokeStyle = 'rgba(12,12,14,0.65)'; ctx.lineWidth = 4.2;
    ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * 16, cy + Math.sin(a) * 16);
    ctx.lineTo(cx + Math.cos(a) * 46, cy + Math.sin(a) * 46); ctx.stroke();
    ctx.strokeStyle = 'rgba(130,132,140,0.34)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * 16 - 0.6, cy + Math.sin(a) * 16 - 0.6);
    ctx.lineTo(cx + Math.cos(a) * 46 - 0.6, cy + Math.sin(a) * 46 - 0.6); ctx.stroke();
  }
  // Concentric cast-iron ribs
  for (const rad of [46, 33, 18]) {
    ctx.strokeStyle = 'rgba(8,8,10,0.72)'; ctx.lineWidth = 4.2;
    ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(145,148,156,0.32)'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(cx - 0.6, cy - 0.6, rad, 0, Math.PI * 2); ctx.stroke();
  }
  // Center cast boss & cross bolt mark
  ctx.fillStyle = '#36383e';
  ctx.beginPath(); ctx.arc(cx, cy, 13, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(12,12,14,0.7)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(cx - 7, cy); ctx.lineTo(cx + 7, cy);
  ctx.moveTo(cx, cy - 7); ctx.lineTo(cx, cy + 7); ctx.stroke();
  // Two recessed pry-bar lift slots
  for (const sx of [cx - 39, cx + 39]) {
    ctx.fillStyle = '#08090b';
    ctx.fillRect(sx - 3.5, cy - 6, 7, 12);
    ctx.strokeStyle = 'rgba(140,120,105,0.3)'; ctx.lineWidth = 1;
    ctx.strokeRect(sx - 3.5, cy - 6, 7, 12);
  }
  // Rust oxidation patina pooled along ribs and lid
  for (let i = 0; i < 42; i++) {
    const a = r() * Math.PI * 2, d = r() * 48;
    const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d, rad = 4 + r() * 14;
    const rg = ctx.createRadialGradient(x, y, 0, x, y, rad);
    const hot = r() < 0.55;
    rg.addColorStop(0, hot ? `rgba(116,56,24,${0.28 + r() * 0.34})` : `rgba(74,38,18,${0.25 + r() * 0.3})`);
    rg.addColorStop(1, 'rgba(90,42,18,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  ctx.restore();
  // Subtle metallic bevel highlight on top-left rim
  ctx.strokeStyle = 'rgba(200,205,215,0.22)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, 55, Math.PI * 0.85, Math.PI * 1.65); ctx.stroke();
  grainAlpha(ctx, N, N, 20, r);
  return tex(c, { aniso: 4 });
}

// Gritty weathered rooftop helipad circle with bold yellow/white H & soot/oil stains (transparent outside ring)
export function helipadTex() {
  const N = 512, cx = 256, cy = 256, r = rng(409);
  const [c, ctx] = canvas(N, N);
  // Subtle weathered circular tarmac/soot pad wash inside outer ring
  const padBg = ctx.createRadialGradient(cx, cy, 30, cx, cy, 244);
  padBg.addColorStop(0, 'rgba(18,20,24,0.34)');
  padBg.addColorStop(0.78, 'rgba(22,24,28,0.26)');
  padBg.addColorStop(0.95, 'rgba(16,18,22,0.12)');
  padBg.addColorStop(1, 'rgba(16,18,22,0)');
  ctx.fillStyle = padBg;
  ctx.beginPath(); ctx.arc(cx, cy, 244, 0, Math.PI * 2); ctx.fill();
  // Dashed outer safety yellow ring
  ctx.save();
  ctx.strokeStyle = 'rgba(228,176,34,0.9)';
  ctx.lineWidth = 16;
  ctx.setLineDash([32, 16]);
  ctx.beginPath(); ctx.arc(cx, cy, 224, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  // Solid inner weathered white boundary ring
  ctx.strokeStyle = 'rgba(222,218,206,0.88)';
  ctx.lineWidth = 18;
  ctx.beginPath(); ctx.arc(cx, cy, 184, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(20,20,24,0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx, cy, 174, 0, Math.PI * 2); ctx.stroke();
  // 4 alignment ticks between inner & outer rings
  ctx.fillStyle = 'rgba(222,218,206,0.82)';
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(i * Math.PI * 0.5);
    ctx.fillRect(-7, -214, 14, 20);
    ctx.restore();
  }
  // Bold helipad H (weathered white outer keyline + high-contrast safety-yellow core)
  const drawH = (pad) => {
    const halfW = 72 + pad, halfH = 96 + pad, bar = 32 + pad * 2, cross = 30 + pad * 2;
    ctx.fillRect(cx - halfW, cy - halfH, bar, halfH * 2);
    ctx.fillRect(cx + halfW - bar, cy - halfH, bar, halfH * 2);
    ctx.fillRect(cx - halfW + bar - 2, cy - cross * 0.5, (halfW - bar) * 2 + 4, cross);
  };
  ctx.fillStyle = 'rgba(228,224,212,0.86)';
  drawH(5);
  ctx.fillStyle = 'rgba(235,184,36,0.94)';
  drawH(0);
  ctx.restore();
  // Clip stains strictly within the helipad circle so outside stays clean transparent
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, 240, 0, Math.PI * 2); ctx.clip();
  // Turbine exhaust soot & landing-skid oil stains
  for (let i = 0; i < 65; i++) {
    const a = r() * Math.PI * 2, d = r() * 205;
    const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d, rad = 14 + r() * 48;
    const sg = ctx.createRadialGradient(x, y, 0, x, y, rad);
    sg.addColorStop(0, `rgba(8,8,10,${0.14 + r() * 0.28})`);
    sg.addColorStop(1, 'rgba(8,8,10,0)');
    ctx.fillStyle = sg;
    ctx.beginPath(); ctx.ellipse(x, y, rad, rad * (0.45 + r() * 0.55), r() * Math.PI, 0, Math.PI * 2); ctx.fill();
  }
  // Skid scuff tracks
  ctx.strokeStyle = 'rgba(12,12,14,0.42)';
  for (const sx of [-58, 58]) {
    ctx.lineWidth = 7 + r() * 4;
    ctx.beginPath();
    ctx.moveTo(cx + sx + (r() - 0.5) * 14, cy - 115 + r() * 24);
    ctx.lineTo(cx + sx + (r() - 0.5) * 14, cy + 95 + r() * 28);
    ctx.stroke();
  }
  ctx.restore();
  // Chipped paint & cracked weathering via destination-out
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 240; i++) {
    const a = r() * Math.PI * 2, d = 18 + r() * 224;
    const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
    ctx.fillStyle = `rgba(0,0,0,${0.25 + r() * 0.6})`;
    ctx.beginPath();
    ctx.ellipse(x, y, 2 + r() * 8, 1.5 + r() * 5, r() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 16; i++) {
    let ang = r() * Math.PI * 2, d = 30 + r() * 140;
    let x = cx + Math.cos(ang) * d, y = cy + Math.sin(ang) * d;
    ctx.strokeStyle = `rgba(0,0,0,${0.55 + r() * 0.35})`;
    ctx.lineWidth = 1.6 + r() * 2.2;
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let k = 0; k < 7; k++) {
      ang += (r() - 0.5) * 1.1; x += Math.cos(ang) * (10 + r() * 16); y += Math.sin(ang) * (10 + r() * 16);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
  grainAlpha(ctx, N, N, 20, r);
  return tex(c, { aniso: 8 });
}

// Faded blood-red & bone-white Twisted Metal skull-and-crosshair arena floor decal (transparent background)
export function arenaEmblemTex() {
  const N = 512, cx = 256, cy = 256, r = rng(666);
  const [c, ctx] = canvas(N, N);
  // Subtle crimson spray-paint overspray halo around battle ring
  for (let i = 0; i < 85; i++) {
    const a = r() * Math.PI * 2, d = 165 + r() * 76;
    const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d, rad = 8 + r() * 24;
    const og = ctx.createRadialGradient(x, y, 0, x, y, rad);
    og.addColorStop(0, `rgba(150,24,24,${0.12 + r() * 0.16})`);
    og.addColorStop(1, 'rgba(150,24,24,0)');
    ctx.fillStyle = og;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // Outer & inner weathered blood-red spray-paint rings
  ctx.strokeStyle = 'rgba(168,26,26,0.88)';
  ctx.lineWidth = 15;
  ctx.beginPath(); ctx.arc(cx, cy, 228, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(115,16,18,0.72)';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(cx, cy, 217, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(175,30,28,0.82)';
  ctx.lineWidth = 6;
  ctx.beginPath(); ctx.arc(cx, cy, 170, 0, Math.PI * 2); ctx.stroke();
  // Crosshair reticle axes (N/S/E/W) + 45-degree tactical brackets
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(i * Math.PI * 0.5);
    ctx.fillStyle = 'rgba(178,28,28,0.9)';
    ctx.fillRect(-5, -248, 10, 104);
    // Bone-white range ticks along reticle axis
    ctx.fillStyle = 'rgba(226,218,200,0.78)';
    ctx.fillRect(-13, -184, 26, 4);
    ctx.fillRect(-9, -158, 18, 3);
    ctx.restore();
    // Diagonal corner brackets
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(i * Math.PI * 0.5 + Math.PI * 0.25);
    ctx.strokeStyle = 'rgba(222,214,196,0.68)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, 0, 152, -0.18, 0.18); ctx.stroke();
    ctx.restore();
  }
  // Arched stencil lettering along ring band (SCRAPYARD 9 top, NO MERCY bottom)
  const drawArcText = (str, radius, centerAng, step, bottom) => {
    ctx.save();
    ctx.font = 'bold 28px "Russo One", "Impact", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const start = centerAng - ((str.length - 1) * step) * 0.5;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (ch === ' ') continue;
      const ang = start + i * step;
      ctx.save();
      ctx.translate(cx + Math.cos(ang) * radius, cy + Math.sin(ang) * radius);
      ctx.rotate(ang + (bottom ? -Math.PI * 0.5 : Math.PI * 0.5));
      ctx.fillStyle = 'rgba(130,18,18,0.78)';
      ctx.fillText(ch, 2, 2);
      ctx.fillStyle = 'rgba(228,220,202,0.86)';
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  };
  drawArcText('SCRAPYARD 9', 199, -Math.PI * 0.5, 0.145, false);
  drawArcText('NO MERCY', 199, Math.PI * 0.5, -0.155, true);
  // Stylized Twisted Metal skull centerpiece
  ctx.save();
  ctx.translate(cx, cy + 4);
  // Blood-red spray shadow behind skull
  const skBg = ctx.createRadialGradient(0, -4, 18, 0, 0, 128);
  skBg.addColorStop(0, 'rgba(155,20,20,0.48)');
  skBg.addColorStop(0.7, 'rgba(120,14,16,0.22)');
  skBg.addColorStop(1, 'rgba(120,14,16,0)');
  ctx.fillStyle = skBg;
  ctx.beginPath(); ctx.arc(0, 0, 128, 0, Math.PI * 2); ctx.fill();
  // Bone-white cranium & cheekbones silhouette
  ctx.fillStyle = 'rgba(228,220,200,0.92)';
  ctx.strokeStyle = 'rgba(150,22,22,0.85)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, -108);
  ctx.bezierCurveTo(72, -108, 96, -54, 92, -6);
  ctx.bezierCurveTo(90, 20, 74, 34, 62, 42);
  ctx.lineTo(54, 68);
  ctx.lineTo(44, 102);
  ctx.lineTo(-44, 102);
  ctx.lineTo(-54, 68);
  ctx.lineTo(-62, 42);
  ctx.bezierCurveTo(-74, 34, -90, 20, -92, -6);
  ctx.bezierCurveTo(-96, -54, -72, -108, 0, -108);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Menacing brow ridge & cheekbone shadows
  ctx.fillStyle = 'rgba(42,20,20,0.38)';
  ctx.beginPath();
  ctx.moveTo(-68, -28); ctx.lineTo(-14, -14); ctx.lineTo(0, -24); ctx.lineTo(14, -14); ctx.lineTo(68, -28);
  ctx.lineTo(58, -38); ctx.lineTo(0, -34); ctx.lineTo(-58, -38); ctx.closePath(); ctx.fill();
  // Hollow angled eye sockets
  ctx.fillStyle = 'rgba(14,10,12,0.95)';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * 14, -8);
    ctx.lineTo(s * 58, -22);
    ctx.lineTo(s * 64, 8);
    ctx.lineTo(s * 42, 24);
    ctx.lineTo(s * 18, 16);
    ctx.closePath();
    ctx.fill();
    // Subtle crimson eye glint rim
    ctx.strokeStyle = 'rgba(165,24,24,0.65)'; ctx.lineWidth = 2.5; ctx.stroke();
  }
  // Sharp nasal cavity
  ctx.fillStyle = 'rgba(14,10,12,0.94)';
  ctx.beginPath();
  ctx.moveTo(0, 14); ctx.lineTo(16, 46); ctx.lineTo(4, 42); ctx.lineTo(0, 48); ctx.lineTo(-4, 42); ctx.lineTo(-16, 46);
  ctx.closePath(); ctx.fill();
  // Cheekbone hollow cuts
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * 58, 38); ctx.lineTo(s * 76, 18); ctx.lineTo(s * 68, 44); ctx.closePath();
    ctx.fillStyle = 'rgba(14,10,12,0.85)'; ctx.fill();
  }
  // Clenched teeth jaw grid
  ctx.fillStyle = 'rgba(14,10,12,0.92)';
  ctx.fillRect(-40, 62, 80, 32);
  ctx.fillStyle = 'rgba(226,218,198,0.9)';
  for (let tx = -36; tx <= 28; tx += 13) {
    ctx.fillRect(tx, 64, 9, 12);
    ctx.fillRect(tx, 80, 9, 12);
  }
  // Jagged forehead battle crack
  ctx.strokeStyle = 'rgba(18,10,12,0.92)'; ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(-26, -104); ctx.lineTo(-18, -80); ctx.lineTo(-30, -64); ctx.lineTo(-16, -44); ctx.lineTo(-24, -28);
  ctx.stroke();
  ctx.restore();
  // Blood-red spray-paint splatters & tire-skid weathering across the emblem
  for (let i = 0; i < 65; i++) {
    const a = r() * Math.PI * 2, d = r() * 238;
    const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
    ctx.fillStyle = r() < 0.65 ? `rgba(158,22,22,${0.25 + r() * 0.45})` : `rgba(224,216,198,${0.18 + r() * 0.3})`;
    ctx.beginPath(); ctx.arc(x, y, 1.2 + r() * 4.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 28; i++) {
    const x = r() * N, y = r() * N, rad = 18 + r() * 54;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, `rgba(12,10,10,${0.18 + r() * 0.28})`);
    g.addColorStop(1, 'rgba(12,10,10,0)');
    ctx.fillStyle = g; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  ctx.restore();
  // Cracked weathered paint erosion via destination-out so plaza floor shows through
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 24; i++) {
    let ang = r() * Math.PI * 2, d = 20 + r() * 195;
    let x = cx + Math.cos(ang) * d, y = cy + Math.sin(ang) * d;
    ctx.strokeStyle = `rgba(0,0,0,${0.55 + r() * 0.35})`;
    ctx.lineWidth = 1.6 + r() * 2.6;
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let k = 0; k < 8; k++) {
      ang += (r() - 0.5) * 1.15; x += Math.cos(ang) * (10 + r() * 18); y += Math.sin(ang) * (10 + r() * 18);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  for (let i = 0; i < 320; i++) {
    const a = r() * Math.PI * 2, d = r() * 246;
    const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
    ctx.fillStyle = `rgba(0,0,0,${0.22 + r() * 0.58})`;
    ctx.beginPath();
    ctx.ellipse(x, y, 1.5 + r() * 7, 1 + r() * 4.5, r() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  grainAlpha(ctx, N, N, 22, r);
  return tex(c, { aniso: 8 });
}

// Distressed yellow-and-black diagonal industrial warning stripes (seamless repeat-wrapping friendly)
export function hazardChevronTex() {
  const W = 256, H = 64, r = rng(521);
  const [c, ctx] = canvas(W, H);
  // Base industrial weathered safety yellow
  ctx.fillStyle = '#cf971a';
  ctx.fillRect(0, 0, W, H);
  // 45-degree black diagonal stripes with 64px period (exact divisor of W=256 and H=64 for seamless tiling)
  const period = 64, halfP = 32;
  ctx.fillStyle = '#17181b';
  for (let k = -2; k <= 6; k++) {
    const x0 = k * period;
    ctx.beginPath();
    ctx.moveTo(x0, 0);
    ctx.lineTo(x0 + halfP, 0);
    ctx.lineTo(x0 + halfP - H, H);
    ctx.lineTo(x0 - H, H);
    ctx.closePath();
    ctx.fill();
  }
  // Subtle edge wear darkening along top and bottom rails
  const topG = ctx.createLinearGradient(0, 0, 0, 8);
  topG.addColorStop(0, 'rgba(0,0,0,0.42)'); topG.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = topG; ctx.fillRect(0, 0, W, 8);
  const botG = ctx.createLinearGradient(0, H - 10, 0, H);
  botG.addColorStop(0, 'rgba(0,0,0,0)'); botG.addColorStop(1, 'rgba(0,0,0,0.48)');
  ctx.fillStyle = botG; ctx.fillRect(0, H - 10, W, 10);
  // Toroidally wrapped oil smudges & grime blotches
  const wrapDraw = (fn) => {
    for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) fn(ox * W, oy * H);
  };
  for (let i = 0; i < 42; i++) {
    const x = r() * W, y = r() * H, rad = 5 + r() * 18, al = 0.16 + r() * 0.28;
    wrapDraw((ox, oy) => {
      const px = x + ox, py = y + oy;
      if (px + rad < 0 || px - rad > W || py + rad < 0 || py - rad > H) return;
      const g = ctx.createRadialGradient(px, py, 0, px, py, rad);
      g.addColorStop(0, `rgba(10,10,12,${al})`); g.addColorStop(1, 'rgba(10,10,12,0)');
      ctx.fillStyle = g; ctx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
    });
  }
  // Toroidally wrapped rust chips & bare-metal scrapes
  for (let i = 0; i < 75; i++) {
    const x = r() * W, y = r() * H, rw = 2 + r() * 7, rh = 1.5 + r() * 4, ang = r() * Math.PI;
    const col = r() < 0.72
      ? `rgba(${94 + Math.floor(r() * 34)},${42 + Math.floor(r() * 20)},${18 + Math.floor(r() * 12)},${0.45 + r() * 0.4})`
      : `rgba(82,85,90,${0.35 + r() * 0.35})`;
    wrapDraw((ox, oy) => {
      const px = x + ox, py = y + oy;
      if (px + 10 < 0 || px - 10 > W || py + 10 < 0 || py - 10 > H) return;
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.ellipse(px, py, rw, rh, ang, 0, Math.PI * 2); ctx.fill();
    });
  }
  grain(ctx, W, H, 20, r);
  return tex(c, { repeat: [1, 1], aniso: 8 });
}

// Realistic battered dark-green interstate highway overhead gantry sign
export function highwayGantryTex(line1, line2, accent = '#ffb02a') {
  const W = 512, H = 192;
  const t1 = String(line1 ?? '').toUpperCase();
  const t2 = String(line2 ?? '').toUpperCase();
  const r = rng(strHash(`${t1}|${t2}|${accent}`));
  const [c, ctx] = canvas(W, H);
  // Battered interstate dark-green aluminum panel base
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#144932');
  bg.addColorStop(0.55, '#0e3a27');
  bg.addColorStop(1, '#09281b');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  // Horizontal aluminum slat seams + rivets
  for (const sy of [48, 96, 144]) {
    ctx.fillStyle = 'rgba(0,0,0,0.34)'; ctx.fillRect(0, sy, W, 2);
    ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.fillRect(0, sy + 2, W, 1);
    for (let rx = 24; rx < W - 16; rx += 48) {
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath(); ctx.arc(rx, sy - 5, 2.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(210,220,215,0.18)';
      ctx.beginPath(); ctx.arc(rx - 0.5, sy - 5.5, 1.2, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Subtle weathering blotches across green enamel
  for (let i = 0; i < 48; i++) {
    const x = r() * W, y = r() * H, rad = 12 + r() * 44;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    const dark = r() < 0.65;
    g.addColorStop(0, dark ? `rgba(6,16,11,${0.12 + r() * 0.22})` : `rgba(180,210,192,${0.04 + r() * 0.08})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // Crisp white reflective rounded border
  ctx.strokeStyle = 'rgba(232,236,230,0.88)';
  ctx.lineWidth = 6;
  roundRectPath(ctx, 10, 10, W - 20, H - 20, 14);
  ctx.stroke();
  // Glowing accent stripe across upper inner band
  ctx.save();
  ctx.shadowColor = accent; ctx.shadowBlur = 12;
  ctx.fillStyle = accent;
  ctx.fillRect(22, 22, W - 44, 7);
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.fillRect(22, 24, W - 44, 2);
  ctx.restore();
  // Crisp uppercase highway route text (line1 large, line2 smaller + directional arrow)
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(240,244,238,0.95)';
  ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 2;
  ctx.font = 'bold 52px "Russo One", "Arial Narrow", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(t1, W * 0.5, 78, W - 60);
  // Subtle thin divider under line1
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.fillStyle = 'rgba(232,236,230,0.22)';
  ctx.fillRect(36, 112, W - 72, 2);
  const hasArrow = /[←→↑↓↘↙]/.test(t2);
  ctx.font = 'bold 28px "Russo One", "Arial Narrow", sans-serif';
  ctx.fillStyle = 'rgba(234,238,232,0.9)';
  ctx.textAlign = 'center';
  ctx.fillText(t2, hasArrow ? W * 0.5 : W * 0.44, 144, hasArrow ? W - 64 : W - 138);
  // Bold highway directional arrow icon (drawn when line2 does not already include an arrow glyph)
  if (!hasArrow) {
    ctx.save();
    ctx.translate(W - 64, 144);
    ctx.fillStyle = accent;
    ctx.shadowColor = accent; ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.moveTo(-22, -7); ctx.lineTo(2, -7); ctx.lineTo(2, -16);
    ctx.lineTo(24, 0); ctx.lineTo(2, 16); ctx.lineTo(2, 7); ctx.lineTo(-22, 7);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
  // Rainwater grime streaks running down from top frame
  for (let i = 0; i < 28; i++) {
    const x = 18 + r() * (W - 36), len = 20 + r() * 88, dw = 2 + r() * 5;
    const dg = ctx.createLinearGradient(x, 12, x, 12 + len);
    dg.addColorStop(0, `rgba(14,12,10,${0.22 + r() * 0.25})`);
    dg.addColorStop(1, 'rgba(14,12,10,0)');
    ctx.fillStyle = dg; ctx.fillRect(x, 12, dw, len);
  }
  // Charred scorch marks near edges/corners
  for (let i = 0; i < 3; i++) {
    const sx = r() < 0.5 ? (16 + r() * 90) : (W - 106 + r() * 90);
    const sy = r() < 0.5 ? (16 + r() * 60) : (H - 76 + r() * 60);
    const rad = 26 + r() * 34;
    const sg = ctx.createRadialGradient(sx, sy, 2, sx, sy, rad);
    sg.addColorStop(0, 'rgba(8,6,5,0.78)');
    sg.addColorStop(0.55, 'rgba(20,14,10,0.34)');
    sg.addColorStop(1, 'rgba(10,8,6,0)');
    ctx.fillStyle = sg; ctx.fillRect(sx - rad, sy - rad, rad * 2, rad * 2);
  }
  // Rusted bullet holes with chipped metal rims & rust oxidation drips
  const holes = 6 + Math.floor(r() * 4);
  for (let i = 0; i < holes; i++) {
    const bx = 26 + r() * (W - 52), by = 24 + r() * (H - 48), br = 2.6 + r() * 3.4;
    // Rust drip below hole
    const dlen = 16 + r() * 38;
    const rd = ctx.createLinearGradient(bx, by, bx, by + dlen);
    rd.addColorStop(0, 'rgba(118,48,18,0.62)'); rd.addColorStop(1, 'rgba(118,48,18,0)');
    ctx.fillStyle = rd; ctx.fillRect(bx - br * 0.7, by, br * 1.4, dlen);
    // Rust oxidation halo
    const rh = ctx.createRadialGradient(bx, by, br * 0.8, bx, by, br * 3.4);
    rh.addColorStop(0, 'rgba(126,52,20,0.72)'); rh.addColorStop(1, 'rgba(126,52,20,0)');
    ctx.fillStyle = rh; ctx.beginPath(); ctx.arc(bx, by, br * 3.4, 0, Math.PI * 2); ctx.fill();
    // Chipped bare-aluminum ring + dark puncture core
    ctx.fillStyle = 'rgba(182,188,192,0.75)';
    ctx.beginPath(); ctx.arc(bx, by, br * 1.38, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#070809';
    ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill();
  }
  grain(ctx, W, H, 16, r);
  return tex(c, { aniso: 8 });
}

// Dark rusted corrugated steel blast shutter / boarded-up storefront (wrapping friendly)
export function shutterTex() {
  const W = 256, H = 256, r = rng(733);
  const [c, ctx] = canvas(W, H);
  // Repeating 16px vertical corrugated steel slats (16 exact slats across 256px)
  for (let x = 0; x < W; x += 16) {
    const g = ctx.createLinearGradient(x, 0, x + 16, 0);
    g.addColorStop(0, '#14161a');
    g.addColorStop(0.18, '#2d3138');
    g.addColorStop(0.42, '#3d424b');
    g.addColorStop(0.68, '#25282e');
    g.addColorStop(0.92, '#181a1f');
    g.addColorStop(1, '#101215');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 16, H);
  }
  // Horizontal riveted reinforcement straps
  for (const sy of [44, 124, 204]) {
    ctx.fillStyle = 'rgba(0,0,0,0.52)'; ctx.fillRect(0, sy + 10, W, 5);
    const sg = ctx.createLinearGradient(0, sy, 0, sy + 11);
    sg.addColorStop(0, '#3a3e46'); sg.addColorStop(0.5, '#282b31'); sg.addColorStop(1, '#181a1e');
    ctx.fillStyle = sg; ctx.fillRect(0, sy, W, 11);
    for (let rx = 8; rx < W; rx += 16) {
      ctx.fillStyle = '#111215';
      ctx.beginPath(); ctx.arc(rx, sy + 5.5, 2.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(185,192,202,0.34)';
      ctx.beginPath(); ctx.arc(rx - 0.6, sy + 4.9, 1.1, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Horizontally wrapped rust corrosion blotches & vertical oxide drips
  const wrapX = (fn) => { for (let ox = -1; ox <= 1; ox++) fn(ox * W); };
  for (let i = 0; i < 65; i++) {
    const x = r() * W, y = r() * H, rad = 6 + r() * 24, al = 0.22 + r() * 0.36;
    const warm = r() < 0.6;
    wrapX((ox) => {
      const px = x + ox;
      if (px + rad < 0 || px - rad > W) return;
      const rg = ctx.createRadialGradient(px, y, 0, px, y, rad);
      rg.addColorStop(0, warm ? `rgba(118,52,20,${al})` : `rgba(76,34,14,${al})`);
      rg.addColorStop(1, 'rgba(90,40,16,0)');
      ctx.fillStyle = rg; ctx.fillRect(px - rad, y - rad, rad * 2, rad * 2);
    });
  }
  for (let i = 0; i < 38; i++) {
    const x = r() * W, y0 = r() * 200, len = 22 + r() * 84, dw = 1.5 + r() * 4, al = 0.24 + r() * 0.32;
    wrapX((ox) => {
      const px = x + ox;
      if (px + dw < 0 || px - dw > W) return;
      const dg = ctx.createLinearGradient(px, y0, px, y0 + len);
      dg.addColorStop(0, `rgba(104,44,16,${al})`); dg.addColorStop(1, 'rgba(104,44,16,0)');
      ctx.fillStyle = dg; ctx.fillRect(px, y0, dw, len);
    });
  }
  // Gritty spray-painted graffiti tag streaks + drips (wrapped horizontally)
  const tagCols = ['rgba(196,38,38,0.58)', 'rgba(218,148,28,0.52)', 'rgba(214,210,198,0.44)'];
  for (let t = 0; t < 4; t++) {
    const col = tagCols[t % tagCols.length];
    const pts = [];
    let gx = r() * W, gy = 68 + r() * 110;
    const segs = 5 + Math.floor(r() * 4);
    for (let k = 0; k < segs; k++) {
      pts.push([gx, gy]);
      gx += (r() - 0.25) * 44; gy += (r() - 0.5) * 32;
    }
    const lw = 3.5 + r() * 4;
    wrapX((ox) => {
      ctx.save();
      ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.shadowColor = col; ctx.shadowBlur = 7;
      ctx.beginPath();
      pts.forEach(([px, py], idx) => idx === 0 ? ctx.moveTo(px + ox, py) : ctx.lineTo(px + ox, py));
      ctx.stroke();
      // Spray drips from tag nodes
      ctx.shadowBlur = 0; ctx.fillStyle = col;
      for (let k = 0; k < pts.length; k += 2) {
        ctx.fillRect(pts[k][0] + ox - 1, pts[k][1], 2, 10 + (k * 7) % 22);
      }
      ctx.restore();
    });
  }
  // Top header shadow & heavy soot / street grime along bottom
  const topS = ctx.createLinearGradient(0, 0, 0, 18);
  topS.addColorStop(0, 'rgba(6,6,8,0.68)'); topS.addColorStop(1, 'rgba(6,6,8,0)');
  ctx.fillStyle = topS; ctx.fillRect(0, 0, W, 18);
  const botS = ctx.createLinearGradient(0, H - 90, 0, H);
  botS.addColorStop(0, 'rgba(8,7,6,0)');
  botS.addColorStop(0.55, 'rgba(8,7,6,0.46)');
  botS.addColorStop(1, 'rgba(6,5,5,0.86)');
  ctx.fillStyle = botS; ctx.fillRect(0, H - 90, W, 90);
  grain(ctx, W, H, 20, r);
  return tex(c, { repeat: [1, 1], aniso: 8 });
}

// Soft vertical volumetric searchlight cone gradient (bright core at bottom -> 0 alpha at top & horizontal edges)
export function searchlightBeamTex() {
  const W = 128, H = 256;
  const [c, ctx] = canvas(W, H);
  const img = ctx.createImageData(W, H), d = img.data;
  for (let y = 0; y < H; y++) {
    // Three.js CanvasTexture uses flipY=true: y=H-1 maps to UV v=0 (bottom), y=0 maps to UV v=1 (top)
    const t = y / (H - 1); // 0 at top -> 1 at bottom
    const vert = y === 0 ? 0 : Math.pow(t, 1.55);
    const sigCore = 0.17 + (1 - t) * 0.14;
    const sigHaze = 0.33 + (1 - t) * 0.17;
    const invCore = 1 / (2 * sigCore * sigCore);
    const invHaze = 1 / (2 * sigHaze * sigHaze);
    for (let x = 0; x < W; x++) {
      const u = (x / (W - 1)) * 2 - 1; // -1..+1 across width
      const u2 = u * u;
      let a = 0;
      if (x > 0 && x < W - 1 && y > 0) {
        const gCore = Math.exp(-u2 * invCore);
        const gHaze = Math.exp(-u2 * invHaze);
        const edge = Math.pow(Math.max(0, 1 - u2), 1.4);
        a = Math.min(1, vert * (0.68 * gCore + 0.32 * gHaze) * edge * 1.06);
      }
      const o = (y * W + x) * 4;
      d[o] = 255; d[o + 1] = 255; d[o + 2] = 255; d[o + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return tex(c, { srgb: false, aniso: 4 });
}


