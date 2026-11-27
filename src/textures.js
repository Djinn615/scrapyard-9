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
  // rust
  for (let i = 0; i < 120; i++) {
    const x = r() * W, y = r() < 0.6 ? H - r() * 60 : r() * H, rad = 3 + r() * 25;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, `rgba(110,55,25,${0.2 + r() * 0.4})`); g.addColorStop(1, 'rgba(110,55,25,0)');
    ctx.fillStyle = g; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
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
  ctx.font = '76px "Russo One", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = color; ctx.shadowBlur = 18; ctx.fillStyle = color; ctx.fillText(text, W / 2, H / 2 + 4);
  return tex(c);
}

// roughness map: asphalt with glossy rain puddles (green channel = roughness)
export function puddleRoughness(size, half, plazaHalf) {
  const N = 1024, [c, ctx] = canvas(N, N), r = rng(77), k = N / size;
  ctx.fillStyle = 'rgb(0,232,0)'; ctx.fillRect(0, 0, N, N);
  for (let i = 0; i < 6000; i++) { const v = 200 + r() * 55 | 0; ctx.fillStyle = `rgb(0,${v},0)`; ctx.fillRect(r() * N, r() * N, 2, 2); }
  for (let i = 0; i < 70; i++) {
    let x = (r() - 0.5) * size * 0.92, z = (r() - 0.5) * size * 0.92;
    if (Math.abs(x) < plazaHalf + 3 && Math.abs(z) < plazaHalf + 3) continue;
    const px = (x + size / 2) * k, pz = (z + size / 2) * k, rad = (2.5 + r() * 7) * k;
    for (let j = 0; j < 5; j++) {
      const ox = px + (r() - 0.5) * rad, oz = pz + (r() - 0.5) * rad, rr = rad * (0.5 + r() * 0.6);
      const g = ctx.createRadialGradient(ox, oz, 0, ox, oz, rr);
      g.addColorStop(0, 'rgba(0,30,0,1)'); g.addColorStop(0.6, 'rgba(0,50,0,0.9)'); g.addColorStop(1, 'rgba(0,232,0,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(ox, oz, rr, rr * (0.6 + r() * 0.5), r() * 3, 0, 7); ctx.fill();
    }
  }
  return tex(c, { srgb: false });
}
