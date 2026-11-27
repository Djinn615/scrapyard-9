import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { World } from './world.js';
import { FX } from './fx.js';
import { Car, buildPlayerModel, buildEnemyModel, STATS } from './cars.js';
import { Weapons, Pickups } from './weapons.js';
import { Props } from './props.js';
import { HUD } from './hud.js';
import { Audio } from './audio.js';
import { Input } from './input.js';
import { TouchControls } from './touch.js';
import { TIERS, ORDER, isTouchDevice } from './quality.js';
import * as T from './textures.js';

const params = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);

const ROSTER = [
  { kind: 'truck', name: 'BOXCUTTER', color: '#ffb02a', fuel: 60 },
  { kind: 'police', name: 'BADGE 13', color: '#3aa0ff' },
  { kind: 'police', name: 'RED SIREN', color: '#ff3a4a', tint: [1, 0.42, 0.4] },
  { kind: 'police', name: 'NIGHTSHADE', color: '#b066ff', tint: [0.55, 0.45, 0.95], mines: 3 },
  { kind: 'truck', name: 'BULLDOZER', color: '#7dff5a', tint: [0.6, 1, 0.5], mines: 2 },
  { kind: 'police', name: 'HALO', color: '#f2f2f2', tint: [1.35, 1.35, 1.35] },
  { kind: 'police', name: 'VIPER', color: '#2affc8', tint: [0.4, 1, 0.8], fuel: 40 },
  { kind: 'truck', name: 'RUST BUCKET', color: '#c87a3a', tint: [0.9, 0.55, 0.35] },
];
const BOSS = { kind: 'boss', name: 'JUGGERNAUT', color: '#ff2020', tint: [0.32, 0.3, 0.3], mines: 4, supers: 1 };
// enemy damage multiplies the (already v1+) base STATS; hunters = how many AIs may chase the player at once
export const DIFFS = {
  easy: { name: 'EASY', desc: '6 rivals · forgiving aim · no boss', enemies: 6, dmg: 0.7, hp: 0.85, playerHp: 200, maxHunters: 2, playerBias: 10, sight: 90, aimCone: 0.16, aimDot: 0.975, spread: 0.08, mgRange: 50, missileCd: [9, 7], burst: [0.5, 0.6], pause: [1.0, 1.0], grace: 5, retreatAt: 0.3, dodge: 0.2, flank: 0.4, hunt: 0.2, ram: 0.7, infight: 0.8, boss: 0 },
  normal: { name: 'NORMAL', desc: '7 rivals · they flank & hunt · boss after 3 kills', enemies: 7, dmg: 1.1, hp: 1.0, playerHp: 160, maxHunters: 4, playerBias: 60, sight: 135, aimCone: 0.22, aimDot: 0.96, spread: 0.05, mgRange: 62, missileCd: [5, 5], burst: [0.8, 1.0], pause: [0.5, 0.8], grace: 3, retreatAt: 0.35, dodge: 0.5, flank: 1, hunt: 0.62, ram: 1.0, infight: 0.45, boss: 3 },
  hard: { name: 'HARD', desc: '8 rivals · sharp aim · dodge missiles · boss', enemies: 8, dmg: 1.35, hp: 1.2, playerHp: 160, maxHunters: 5, playerBias: 75, sight: 150, aimCone: 0.26, aimDot: 0.95, spread: 0.035, mgRange: 70, missileCd: [3.5, 3.5], burst: [1.0, 1.2], pause: [0.35, 0.5], grace: 2, retreatAt: 0.4, dodge: 0.75, flank: 1, hunt: 0.7, ram: 1.15, infight: 0.38, boss: 3 },
  twisted: { name: 'TWISTED', desc: '8 rivals · everyone wants you dead · early boss', enemies: 8, dmg: 1.8, hp: 1.4, playerHp: 140, maxHunters: 6, playerBias: 100, sight: 180, aimCone: 0.3, aimDot: 0.94, spread: 0.022, mgRange: 80, missileCd: [2.2, 2.5], burst: [1.4, 1.4], pause: [0.25, 0.3], grace: 4, retreatAt: 0.45, dodge: 0.95, flank: 1, hunt: 0.8, ram: 1.3, infight: 0.35, boss: 2 },
};
const DORDER = ['easy', 'normal', 'hard', 'twisted'];

const VignetteShader = {
  uniforms: { tDiffuse: { value: null }, amount: { value: 0.9 }, aberr: { value: 0.0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float amount; uniform float aberr; varying vec2 vUv;
    void main(){ vec2 d = vUv-0.5; float r = dot(d,d);
      vec2 off = d * aberr * r;
      vec3 c = vec3(texture2D(tDiffuse, vUv+off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv-off).b);
      c *= 1.0 - amount * r * 1.1;
      gl_FragColor = vec4(c, 1.0); }`,
};

class Game {
  constructor() {
    this.state = 'loading'; this.paused = false; this.time = 0; this.clockT = 0;
    this.touch = params.has('touch') || isTouchDevice();
    if (this.touch) document.body.classList.add('touch');
    this.tierName = params.get('q') || (this.touch ? 'medium' : 'high');
    if (!TIERS[this.tierName]) this.tierName = 'high';
    this.autoQ = !params.has('noauto');
    this.tier = TIERS[this.tierName];
    this.pixelRatio = Math.min(devicePixelRatio, params.has('pr') ? +params.get('pr') : this.tier.prMax);
    this.vw = innerWidth; this.vh = innerHeight;

    const canvas = $('c');
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    r.setPixelRatio(this.pixelRatio);
    r.setSize(this.vw, this.vh);
    r.shadowMap.enabled = this.tier.shadows; r.shadowMap.type = this.tier.soft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    r.outputColorSpace = THREE.SRGBColorSpace; r.info.autoReset = false;

    const scene = this.scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x4a3248, 0.0036);
    this.camera = new THREE.PerspectiveCamera(68, this.vw / this.vh, 0.1, 950);
    this.camera.position.set(0, 12, -100);
    this.buildSky();
    const pmrem = new THREE.PMREMGenerator(r);
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), this.sky.material));
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshBasicMaterial({ color: 0x15131a }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -2; envScene.add(floor);
    for (const [x, z, c] of [[30, 10, 0xff2a8a], [-25, -30, 0x2ae8ff], [10, -35, 0xffffff]]) {
      const pnl = new THREE.Mesh(new THREE.PlaneGeometry(14, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(2), side: THREE.DoubleSide }));
      pnl.position.set(x, 8, z); pnl.lookAt(0, 0, 0); envScene.add(pnl);
    }
    scene.environment = pmrem.fromScene(envScene, 0.02, 0.1, 200).texture;
    scene.environmentIntensity = 1.0;
    this.buildLights();
    this.glowTex = T.radial('rgba(255,255,255,0.9)', 'rgba(255,255,255,0)');

    this.world = new World(scene);
    this.fx = new FX(scene, this.world);
    this.weapons = new Weapons(this);
    this.pickups = new Pickups(this);
    this.hud = new HUD(this);
    this.audio = new Audio();
    this.input = new Input(this);
    if (this.touch) { this.input.touch = this.touchUI = new TouchControls(this); $('touch').classList.add('hidden'); }
    this.cars = [];
    this.props = new Props(this);
    this.diffName = DIFFS[params.get('diff')] ? params.get('diff') : (localStorage.getItem('sy9diff') || 'normal');
    if (!DIFFS[this.diffName]) this.diffName = 'normal';
    this.diff = DIFFS[this.diffName]; this.huntersOnPlayer = 0; this.mapOpen = false;

    let ft = 0;
    this.fx.addEmitter(dt => { ft -= dt; if (ft > 0) return; ft = 0.06 / Math.max(0.4, this.fx.q); const pp = this.player?.pos || this.camera.position; for (const p of this.world.fireSpots) if (Math.abs(p.x - pp.x) + Math.abs(p.z - pp.z) < 170) this.fx.fire(p, 0.8); });

    this.frameTimes = []; this.adaptHold = 3; this.lastUp = 0;
    this.buildComposer();
    this.applyTier(true);
    this.onResize();
    addEventListener('resize', () => this.onResize());
    visualViewport?.addEventListener('resize', () => this.onResize());
    addEventListener('orientationchange', () => setTimeout(() => this.onResize(), 250));
    this.setupUI();
    this.camLook = new THREE.Vector3(); this.camHeading = 0;
    this.frameTimes = []; this.adaptHold = 3; this.lastUp = 0;
    this._v = new THREE.Vector3(); this._v2 = new THREE.Vector3(); this._v3 = new THREE.Vector3();
    this.load();
  }

  buildSky() {
    const geo = new THREE.SphereGeometry(900, 32, 16);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { sunDir: { value: new THREE.Vector3(-0.55, 0.18, 0.8).normalize() } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform vec3 sunDir; varying vec3 vDir;
        void main(){ float h = vDir.y;
          vec3 top = vec3(0.05,0.06,0.16), mid = vec3(0.42,0.2,0.36), hor = vec3(1.0,0.48,0.25), low = vec3(0.12,0.08,0.1);
          vec3 c = h > 0.0 ? mix(hor, mid, smoothstep(0.0, 0.18, h)) : mix(hor, low, smoothstep(0.0, -0.08, h));
          c = h > 0.18 ? mix(mid, top, smoothstep(0.18, 0.6, h)) : c;
          float s = max(dot(normalize(vDir), sunDir), 0.0);
          c += vec3(1.0,0.55,0.25) * pow(s, 8.0) * 0.6 + vec3(1.6,1.0,0.6) * pow(s, 400.0) * 3.0;
          gl_FragColor = vec4(c, 1.0); }`,
    });
    this.sky = new THREE.Mesh(geo, mat); this.sky.renderOrder = -1; this.scene.add(this.sky);
  }
  buildLights() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0x8aa0ff, 0x3a2a24, 0.9));
    const sun = this.sun = new THREE.DirectionalLight(0xffc49a, 3.2);
    this.sunOffset = new THREE.Vector3(-0.55, 0.55, 0.8).normalize().multiplyScalar(120);
    sun.castShadow = true;
    sun.shadow.mapSize.set(this.tier.shadowSize, this.tier.shadowSize);
    const c = sun.shadow.camera; c.left = -60; c.right = 60; c.top = 60; c.bottom = -60; c.near = 10; c.far = 300;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
    s.add(sun); s.add(sun.target);
    const fill = new THREE.DirectionalLight(0x6a8cff, 0.6); fill.position.set(50, 40, -60); s.add(fill);
    // neon accent lights around the plaza (high quality only)
    this.accents = [];
    for (const [x, z, col] of [[18, 0, 0xff2a8a], [-18, 0, 0x2ae8ff]]) {
      const l = new THREE.PointLight(col, 60, 40, 1.6); l.position.set(x, 6, z); s.add(l); this.accents.push(l);
    }
  }

  buildComposer() {
    const r = this.renderer;
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: this.tier.msaa });
    this.composer?.dispose?.();
    this.composer = new EffectComposer(r, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(this.vw, this.vh), 0.5, 0.45, 0.92);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.vignette = new ShaderPass(VignetteShader);
    this.composer.addPass(this.vignette);
  }
  applyTier(initial = false) {
    const t = this.tier = TIERS[this.tierName], r = this.renderer;
    const prCap = Math.min(devicePixelRatio, params.has('pr') ? +params.get('pr') : t.prMax);
    this.pixelRatio = Math.min(this.pixelRatio, prCap);
    if (!initial) this.pixelRatio = prCap;
    const shadowsChanged = r.shadowMap.enabled !== t.shadows;
    r.shadowMap.enabled = t.shadows; r.shadowMap.type = t.soft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    if (this.sun.shadow.mapSize.x !== t.shadowSize) { this.sun.shadow.mapSize.set(t.shadowSize, t.shadowSize); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    for (const l of this.accents) l.visible = t.lights;
    if (shadowsChanged || !initial) this.scene.traverse(o => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => (m.needsUpdate = true)); });
    const samples = t.msaa;
    for (const rt of [this.composer.renderTarget1, this.composer.renderTarget2]) if (rt.samples !== samples) { rt.samples = samples; rt.dispose(); }
    this.bloom.enabled = t.bloom;
    this.fx.q = t.particles;
    this.scene.fog.density = { high: 0.0032, medium: 0.0042, low: 0.0054 }[this.tierName];
    this.world.setDrawDistance({ high: 560, medium: 400, low: 290 }[this.tierName]);
    document.querySelectorAll('.qbtn').forEach(b => b.classList.toggle('on', b.dataset.q === this.tierName));
    if (!initial) this.onResize();
    this.adaptHold = 3; this.frameTimes.length = 0;
  }
  setTier(name, auto = false) {
    if (!TIERS[name] || name === this.tierName) return;
    this.tierName = name; this.applyTier();
    this.hud.toast(`GRAPHICS: ${TIERS[name].name}${auto ? ' (auto)' : ''}`, '#9fdcff');
  }

  async load() {
    const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
    const get = f => new Promise(res => loader.load(f, g => res(g.scene), undefined, e => { console.warn('model load failed', f, e); res(null); }));
    const debrisNames = ['debris-door', 'debris-bumper', 'debris-plate-a', 'debris-spoiler-a', 'debris-tire'];
    const [police, truck, roadster, ...debris] = await Promise.all([
      get('assets/models/car_police_hd.glb'), get('assets/models/car_van_hd.glb'), get('assets/models/roadster.glb'),
      ...debrisNames.map(n => get(`assets/models/kenney/${n}.glb`)),
    ]);
    this.policeTpl = police; this.truckTpl = truck; this.roadsterTpl = roadster;
    const parts = [];
    for (const d of debris) {
      if (!d) continue;
      d.updateMatrixWorld(true);
      const geos = []; let mat = null;
      d.traverse(o => { if (o.isMesh) { const gg = o.geometry.clone().applyMatrix4(o.matrixWorld); for (const k of Object.keys(gg.attributes)) if (!['position', 'normal', 'uv'].includes(k)) gg.deleteAttribute(k); geos.push(gg); mat ||= o.material; } });
      if (!geos.length) continue;
      const geometry = geos.length > 1 ? mergeGeometries(geos) : geos[0];
      const m2 = mat.clone(); m2.color?.multiplyScalar(0.55);
      parts.push({ geometry, material: m2 });
    }
    if (parts.length) this.fx.setPartTemplates(parts);
    await document.fonts.ready.catch(() => {});
    this.setupMatch();
    this.state = 'title';
    $('loading').classList.add('hidden'); $('startBtn').classList.remove('hidden');
    this.renderer.compile(this.scene, this.camera);
    if (params.has('autostart')) this.start();
    window.__ready = true;
  }

  setupMatch() {
    for (const c of this.cars) c.dispose();
    this.cars = [];
    this.fx.reset(); this.weapons.reset(); this.pickups.reset(); this.hud.reset(); this.props.reset();
    const D = this.diff = DIFFS[this.diffName];
    const ps = this.world.spawns.find(s => s.player);
    this.player = new Car(this, { isPlayer: true, kind: 'player', name: 'REAPER', color: '#ff2a4a', model: buildPlayerModel(this.roadsterTpl), x: ps.x, z: ps.z, heading: 0, mines: 2, stats: { hp: D.playerHp } });
    this.player.stuckT = 0;
    this.cars.push(this.player);
    const spots = this.world.spawns.filter(s => !s.player).sort(() => Math.random() - 0.5);
    for (let i = 0; i < D.enemies; i++) this.spawnEnemy(ROSTER[i], spots[i % spots.length]);
    this.bossSpawned = false; this.boss = null; this.bossTimer = null;
    this.time = 0; this.kills = 0; this.camHeading = 0;
    this.camera.position.set(ps.x, 6, ps.z - 12);
    this.camLook.set(ps.x, 1, ps.z + 10);
  }
  enemyStats(kind) {
    const D = this.diff, b = STATS[kind];
    return { hp: Math.round(b.hp * D.hp), mgDmg: b.mgDmg * D.dmg, missileDmg: b.missileDmg * D.dmg, aimDot: D.aimDot, spread: D.spread };
  }
  spawnEnemy(e, spot, len) {
    const isTruck = e.kind !== 'police', tpl = isTruck ? this.truckTpl : this.policeTpl;
    const model = tpl ? buildEnemyModel(tpl, isTruck ? 'truck' : 'police', e.tint, len) : buildPlayerModel(null);
    const c = new Car(this, { ...e, model, x: spot.x, z: spot.z, heading: Math.random() * 6.28, stats: this.enemyStats(e.kind) });
    this.cars.push(c); return c;
  }
  spawnBoss() {
    if (this.bossSpawned || !this.diff.boss) return;
    this.bossSpawned = true;
    const p = this.player.pos;
    const spot = this.world.spawns.filter(s => !s.player).sort((a, b) => Math.hypot(b.x - p.x, b.z - p.z) - Math.hypot(a.x - p.x, a.z - p.z))[0];
    const b = this.boss = this.spawnEnemy(BOSS, spot, 8.4); b.boss = true;
    this.hud.big('JUGGERNAUT INCOMING', 'kill', 2600);
    this.hud.feed('<b style="color:#ff2020">JUGGERNAUT</b> has entered the city');
    this.audio.play('lock'); this.audio.play('turbo', 0.8);
  }
  setDiff(name) {
    if (!DIFFS[name]) return;
    this.diffName = name; this.diff = DIFFS[name]; localStorage.setItem('sy9diff', name);
    document.querySelectorAll('.dbtn').forEach(b => b.classList.toggle('on', b.dataset.d === name));
    const d = $('diffDesc'); if (d) d.textContent = DIFFS[name].desc;
  }
  cycleDiff(dir) { const i = DORDER.indexOf(this.diffName); this.setDiff(DORDER[(i + dir + 4) % 4]); }
  toggleMap(force) { this.mapOpen = force ?? !this.mapOpen; $('bigmap').classList.toggle('hidden', !this.mapOpen); }

  primary() { if (this.state === 'title') this.start(); else if (this.state === 'over') this.restart(); else if (this.paused) this.togglePause(false); }
  start() {
    this.audio.init();
    if (this.touch && !params.has('nofs')) { const el = document.documentElement; (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el, { navigationUI: 'hide' })?.catch?.(() => {}); screen.orientation?.lock?.('landscape').catch(() => {}); }
    $('title').classList.add('hidden'); $('over').classList.add('hidden'); $('pause').classList.add('hidden');
    $('hud').classList.remove('hidden'); if (this.touchUI) { $('touch').classList.remove('hidden'); this.touchUI.home(); }
    this.state = 'countdown'; this.countdown = 3.0; this.lastCount = 4; this.paused = false;
  }
  restart() { this.setupMatch(); this.start(); }
  resetPlayer() { if (this.state === 'play' && this.player?.alive) { this.player.resetCar(); this.player.stuckT = 0; } }

  onKill(victim, killer) {
    const k = killer ? `<b style="color:${killer.color}">${killer.name}</b>` : '<b>THE ARENA</b>';
    this.hud.feed(`${k} wrecked <b style="color:${victim.color}">${victim.name}</b>`);
    if (killer === this.player) { this.hud.big(`${victim.name} DESTROYED`, 'kill', 1400); this.kills++; this.input.rumble(0.8, 250); }
    if (victim === this.player) { this.input.rumble(1, 600); setTimeout(() => this.gameOver(false), 2200); }
    else if (this.state === 'play') {
      const left = this.cars.filter(c => !c.isPlayer && c.alive).length;
      if (!this.bossSpawned && this.diff.boss && (this.player.kills >= this.diff.boss || left <= 1)) { if (this.bossTimer == null) this.bossTimer = 2.5; }
      else if (left === 0 && (this.bossSpawned || !this.diff.boss)) setTimeout(() => this.gameOver(true), 1800);
    }
  }
  gameOver(win) {
    if (this.state === 'over') return;
    if (!win && this.player.alive) return;
    this.state = 'over';
    $('overTitle').innerHTML = `<span>${win ? 'VICTORY' : 'WRECKED'}</span>`;
    $('overTitle').className = 'logo' + (win ? '' : ' lose');
    const t = this.time;
    $('overStats').textContent = (win ? 'LAST CAR STANDING' : 'YOUR RIDE IS SCRAP') + `\n${this.diff.name}   ·   KILLS ${this.player.kills}   ·   TIME ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` + (win ? `   ·   ARMOR LEFT ${Math.ceil(this.player.hp)}` : '');
    $('over').classList.remove('hidden'); $('touch').classList.add('hidden');
    this.audio.play(win ? 'win' : 'lose');
  }
  togglePause(force) {
    if (this.state !== 'play' && this.state !== 'countdown') return;
    this.paused = force ?? !this.paused;
    $('pause').classList.toggle('hidden', !this.paused);
  }

  setupUI() {
    $('startBtn').onclick = () => this.start();
    $('title').addEventListener('pointerup', e => { if (this.state === 'title' && this.touch && !e.target.closest('#diffSel')) this.start(); });
    document.querySelectorAll('.dbtn').forEach(b => b.addEventListener('pointerup', e => { e.stopPropagation(); this.setDiff(b.dataset.d); }));
    this.setDiff(this.diffName);
    $('minimap').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); this.toggleMap(); });
    $('bigmap').addEventListener('pointerdown', e => { e.preventDefault(); this.toggleMap(false); });
    $('restartBtn').onclick = () => this.restart();
    $('restartBtn2').onclick = () => this.restart();
    $('resumeBtn').onclick = () => this.togglePause(false);
    document.querySelectorAll('.qbtn').forEach(b => (b.onclick = () => this.setTier(b.dataset.q)));
    $('autoQ').checked = this.autoQ; $('autoQ').onchange = e => (this.autoQ = e.target.checked);
    // no pinch zoom / double-tap zoom / scroll bounce on iOS
    for (const ev of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(ev, e => e.preventDefault(), { passive: false });
    document.addEventListener('touchmove', e => { if (e.touches.length > 1 || !e.target.closest?.('.screen')) e.preventDefault(); }, { passive: false });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'play') this.togglePause(true); });
  }

  updatePlayerInput(dt) {
    const p = this.player, i = p.input, a = this.input.poll();
    i.throttle = a.throttle; i.steer = a.steer; i.mg = a.mg; i.missile = a.missile; i.special = a.special; i.turbo = a.turbo; i.handbrake = a.handbrake;
    this.lookBack = a.lookBack;
    if (i.turbo && p.turbo > 0.05 && i.throttle >= 0 && p.mode === 'drive') this.audio.play('turbo', 0.6);
    const fwd = p.forward(this._v);
    const t = this.weapons.findTarget(p.pos, fwd, p, 0.8, 120);
    if (t && t !== p.aimTarget) this.audio.play('lock');
    p.aimTarget = t;
    if (p.mode === 'drive' && i.throttle !== 0 && Math.abs(p.vfCached) < 1.2) p.stuckT += dt; else p.stuckT = 0;
  }

  volAt(pos) { const d = pos.distanceTo(this.player ? this.player.pos : this.camera.position); return Math.max(0, Math.min(1, 18 / (d + 6))); }

  onResize() {
    const vv = window.visualViewport;
    const w = Math.round(vv ? vv.width : innerWidth), h = Math.round(vv ? vv.height : innerHeight);
    this.vw = w; this.vh = h;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(this.pixelRatio);
    this.composer.setSize(w, h);
    // lighter bloom on mobile tiers
    if (this.tierName !== 'high') this.bloom.setSize(Math.round(w * this.pixelRatio * 0.5), Math.round(h * this.pixelRatio * 0.5));
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 1.3 ? 78 : 68; this.baseFov = this.camera.fov - 2;
    this.camera.updateProjectionMatrix();
    this.fx.setScale(h * this.pixelRatio / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2)));
    this.touchUI?.home();
    if (this.touch && h > w && this.state === 'play') this.togglePause(true);
  }

  updateCamera(dt) {
    const p = this.player, cam = this.camera;
    if (this.state === 'title') {
      const a = this.clockT * 0.12;
      cam.position.set(Math.sin(a) * 70, 26, Math.cos(a) * 70); cam.lookAt(0, 4, 0); return;
    }
    // camera follows a smoothed heading so tumbles don't whip it around
    const dh = Math.atan2(Math.sin(p.heading - this.camHeading), Math.cos(p.heading - this.camHeading));
    this.camHeading += dh * Math.min(1, dt * (p.mode === 'drive' ? 8 : 1.2));
    const back = this.lookBack;
    const f = this._v.set(Math.sin(this.camHeading), 0, Math.cos(this.camHeading));
    const sp = Math.abs(p.vfCached || 0);
    let dist = 9 + sp * 0.06, hgt = 3.6 + sp * 0.02;
    if (this.touch) { dist += 1; hgt += 0.6; }
    if (!p.alive) { dist = 14 + Math.min(10, p.deadTime * 3); hgt = 7; }
    const dir = back ? -1 : 1;
    const want = this._v2.copy(p.pos).addScaledVector(f, -dist * dir); want.y += hgt;
    // keep the camera out of walls and under deck ceilings (garage, tunnel, freeway)
    const W = this.world, head = this._v3.set(p.pos.x, p.pos.y + 1.7, p.pos.z);
    const ceil = Math.min(W.ceilAt(want.x, want.z, p.pos.y + 0.6), W.ceilAt(p.pos.x, p.pos.z, p.pos.y + 0.6));
    if (want.y > ceil - 0.45) want.y = Math.max(p.pos.y + 1.0, ceil - 0.45);
    let pulled = false;
    for (let i = 1; i <= 8; i++) { const t = i / 8; if (W.solidAt(head.x + (want.x - head.x) * t, head.y + (want.y - head.y) * t, head.z + (want.z - head.z) * t)) { want.lerpVectors(head, want, Math.max(0.12, (i - 1.5) / 8)); pulled = true; break; } }
    const gh = W.floorAt(want.x, want.z, want.y);
    if (want.y < gh + 1.5) want.y = gh + 1.5;
    const k = back ? 1 : pulled ? 1 - Math.exp(-dt * 25) : 1 - Math.exp(-dt * 7);
    cam.position.lerp(want, k);
    if (cam.position.y < p.pos.y + 1.2) cam.position.y = p.pos.y + 1.2;
    const look = this._v2.copy(p.pos).addScaledVector(f, 5 * dir); look.y += 1.4;
    this.camLook.lerp(look, back ? 1 : 1 - Math.exp(-dt * 12));
    cam.lookAt(this.camLook);
    const sh = this.fx.shake;
    if (sh > 0) { cam.position.x += (Math.random() - 0.5) * sh; cam.position.y += (Math.random() - 0.5) * sh; cam.rotation.z += (Math.random() - 0.5) * sh * 0.05; }
    const fov = this.baseFov + Math.min(1, sp / 45) * 8 + (p.turboOn ? 6 : 0);
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 4); cam.updateProjectionMatrix(); this.fx.setScale(this.vh * this.pixelRatio / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2))); }
    this.vignette.uniforms.aberr.value = (p.turboOn ? 0.03 : 0) + sh * 0.025;
  }

  step(dt) {
    if (this.state === 'countdown') {
      this.countdown -= dt;
      const n = Math.ceil(this.countdown);
      if (n !== this.lastCount && n > 0) { this.lastCount = n; this.hud.big(String(n), '', 700); this.audio.play('beep'); }
      if (this.countdown <= 0) { this.state = 'play'; this.hud.big('WRECK EM!', '', 900); this.audio.play('go'); }
    }
    if (this.state === 'play') { this.time += dt; this.updatePlayerInput(dt); if (this.bossTimer != null && (this.bossTimer -= dt) <= 0) { this.bossTimer = null; this.spawnBoss(); } }
    else if (this.player) { this.input.poll(); const i = this.player.input; i.throttle = i.steer = 0; i.mg = i.missile = i.special = i.turbo = false; }
    let h = 0; for (const c of this.cars) if (!c.isPlayer && c.alive && c.ai?.target === this.player && c.ai.state === 'hunt') h++;
    this.huntersOnPlayer = h;
    for (const c of this.cars) c.update(dt);
    this.collideCars();
    this.props.update();
    this.weapons.update(dt);
  }

  collideCars() {
    const cs = this.cars;
    for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
      const a = cs[i], b = cs[j];
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, dy = Math.abs(b.pos.y - a.pos.y);
      const r = a.radius + b.radius;
      if (dy > 1.8) continue;
      const d2 = dx * dx + dz * dz; if (d2 > r * r || d2 < 1e-6) continue;
      const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, pen = r - d;
      const ma = a.alive ? a.stats.mass : 4, mb = b.alive ? b.stats.mass : 4, tot = ma + mb;
      const ax = a.pos.x - nx * pen * (mb / tot), az = a.pos.z - nz * pen * (mb / tot);
      if (!a.blockedAt(ax, az, false)) { a.pos.x = ax; a.pos.z = az; }
      const bx = b.pos.x + nx * pen * (ma / tot), bz = b.pos.z + nz * pen * (ma / tot);
      if (!b.blockedAt(bx, bz, false)) { b.pos.x = bx; b.pos.z = bz; }
      const rv = (b.vel.x - a.vel.x) * nx + (b.vel.z - a.vel.z) * nz;
      if (rv < 0) {
        const jimp = -(1.35) * rv / (1 / ma + 1 / mb);
        a.vel.x -= jimp / ma * nx; a.vel.z -= jimp / ma * nz;
        b.vel.x += jimp / mb * nx; b.vel.z += jimp / mb * nz;
        const sp = -rv;
        if (sp > 8) {
          const av = a.vel.x * nx + a.vel.z * nz, bv = -(b.vel.x * nx + b.vel.z * nz);
          const base = (sp - 8) * 1.0;
          const aAgg = Math.max(0, av) + 1, bAgg = Math.max(0, bv) + 1;
          const p = this._v.set(a.pos.x + nx * a.radius, a.pos.y + 0.8, a.pos.z + nz * a.radius);
          b.damage(base * (aAgg / (aAgg + bAgg)) * 1.3 * ma * (b.isPlayer ? this.diff.ram : 1), a, p, 0.2);
          a.damage(base * (bAgg / (aAgg + bAgg)) * 1.3 * mb * (a.isPlayer ? this.diff.ram : 1), b, p, 0.2);
          this.fx.sparks(p, 20); this.audio.play('crash', this.volAt(p));
          // hard T-bones roll the lighter car
          if (sp > 22) {
            const light = ma < mb ? a : b, s2 = light === a ? -1 : 1;
            light.launch(2.5, Math.min(5, (sp - 18) * 0.35) / light.stats.mass, this._v2.set(nz * s2, 0, -nx * s2));
          }
          if (a.isPlayer || b.isPlayer) { this.fx.shake = Math.max(this.fx.shake, Math.min(0.8, sp / 30)); this.input.rumble(Math.min(1, sp / 30)); }
        }
      }
    }
  }

  adapt(dt) {
    if (!this.autoQ || (this.state !== 'play' && this.state !== 'countdown') || this.paused) return;
    if (this.adaptHold > 0) { this.adaptHold -= dt; return; }
    this.frameTimes.push(dt);
    if (this.frameTimes.length < 120) return;
    const sorted = this.frameTimes.slice().sort((x, y) => x - y);
    const med = sorted[sorted.length >> 1];
    this.frameTimes.length = 0;
    const fps = 1 / med, t = this.tier;
    if (fps < 45) {
      if (this.pixelRatio > t.prMin + 0.05) { this.pixelRatio = Math.max(t.prMin, this.pixelRatio - 0.15); this.onResize(); this.adaptHold = 1.5; }
      else { const idx = ORDER.indexOf(this.tierName); if (idx < ORDER.length - 1) this.setTier(ORDER[idx + 1], true); }
    } else if (fps > 58 && this.clockT - this.lastUp > 5) {
      const cap = Math.min(devicePixelRatio, t.prMax);
      if (this.pixelRatio < cap - 0.05) { this.pixelRatio = Math.min(cap, this.pixelRatio + 0.1); this.onResize(); this.lastUp = this.clockT; }
    }
  }

  frame(dtRaw) {
    const dt = Math.min(dtRaw, 1 / 20);
    this.clockT += dt;
    if (!this.paused && this.state !== 'loading') {
      const n = dt > 1 / 50 ? 2 : 1;
      for (let i = 0; i < n; i++) this.step(dt / n);
      this.fx.update(dt);
      this.pickups.update(dt, this.clockT);
      this.world.update(this.clockT);
      if ((this.cullN = (this.cullN || 0) + 1) % 6 === 0) this.world.cull(this.camera.position);
      if (this.player) {
        this.updateCamera(dt);
        const p = this.player.pos;
        this.sun.position.set(Math.round(p.x / 4) * 4, 0, Math.round(p.z / 4) * 4).add(this.sunOffset);
        this.sun.target.position.set(Math.round(p.x / 4) * 4, 0, Math.round(p.z / 4) * 4);
        this.audio.engine(Math.min(1, Math.abs(this.player.vfCached || 0) / 45), Math.max(0, this.player.input.throttle), this.state === 'play' || this.state === 'countdown');
        this.audio.tick();
        if (this.state !== 'title') { this.hud.update(dt); this.touchUI?.update(); }
      }
    } else if (this.state !== 'loading') this.input.poll();
    this.sky.position.copy(this.camera.position);
    this.renderer.info.reset();
    this.composer.render();
    this.drawCalls = this.renderer.info.render.calls; this.drawTris = this.renderer.info.render.triangles;
    this.adapt(dtRaw);
  }
}

const game = window.game = new Game();
let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = (now - last) / 1000; last = now;
  game.frame(Math.max(0, dt));
}
requestAnimationFrame(loop);
