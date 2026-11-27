import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { World } from './world.js?v=9';
import { FX } from './fx.js?v=9';
import { Car, buildPlayerModel, buildEnemyModel, buildDriverModel, buildMercyModel, buildWidowModel, STATS } from './cars.js?v=9';
import { DRIVERS, GOONS, BOSS, driverById } from './drivers.js?v=9';
import { CLASSES, DRIVER_CLASS, GOON_CLASS, applyClass } from './classes.js?v=9';
import { Weapons, Pickups } from './weapons.js?v=9';
import { Props } from './props.js?v=9';
import { HUD } from './hud.js?v=9';
import { Audio } from './audio.js?v=9';
import { Input } from './input.js?v=9';
import { TouchControls } from './touch.js?v=9';
import { TIERS, ORDER, isTouchDevice } from './quality.js?v=9';
import * as T from './textures.js?v=9';
import { Kit } from './kit.js?v=9';

const params = new URLSearchParams(location.search);
// hidden capture flags (not linked anywhere in the UI): ?seed=N makes a run reproducible, ?rec=1 lets a recorder step frames,
// ?clean=1 hides the DOM HUD, ?autopilot=1 lets the AI drive your car, ?reel=<name> stages a scripted highlight
const REC = params.has('rec');
const RAND0 = Math.random;
if (params.has('seed')) { let s = (+params.get('seed') || 1) >>> 0; Math.random = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
if (params.has('clean')) { const st = document.createElement('style'); st.textContent = '#hud,#touch,#introSkip,#zoneBanner,#rotate,#loading{display:none!important}'; document.head.appendChild(st); }
const $ = id => document.getElementById(id);

// enemy damage multiplies the (already v1+) base STATS; hunters = how many AIs may chase the player at once
export const DIFFS = {
  easy: { name: 'EASY', desc: '6 rivals · forgiving aim · no boss', enemies: 6, dmg: 0.7, hp: 0.85, playerHp: 200, maxHunters: 2, playerBias: 10, sight: 90, aimCone: 0.16, aimDot: 0.975, spread: 0.08, mgRange: 50, missileCd: [9, 7], burst: [0.5, 0.6], pause: [1.0, 1.0], grace: 5, retreatAt: 0.3, dodge: 0.2, flank: 0.4, hunt: 0.2, ram: 0.7, infight: 0.8, boss: 0, spRate: 0.4 },
  normal: { name: 'NORMAL', desc: '7 rivals · they flank & hunt · boss after 3 kills', enemies: 7, dmg: 1.1, hp: 1.0, playerHp: 160, maxHunters: 4, playerBias: 60, sight: 135, aimCone: 0.22, aimDot: 0.96, spread: 0.05, mgRange: 62, missileCd: [5, 5], burst: [0.8, 1.0], pause: [0.5, 0.8], grace: 3, retreatAt: 0.35, dodge: 0.5, flank: 1, hunt: 0.62, ram: 1.0, infight: 0.45, boss: 3, spRate: 0.55 },
  hard: { name: 'HARD', desc: '8 rivals · sharp aim · dodge missiles · boss', enemies: 8, dmg: 1.35, hp: 1.2, playerHp: 160, maxHunters: 5, playerBias: 75, sight: 150, aimCone: 0.26, aimDot: 0.95, spread: 0.035, mgRange: 70, missileCd: [3.5, 3.5], burst: [1.0, 1.2], pause: [0.35, 0.5], grace: 2, retreatAt: 0.4, dodge: 0.75, flank: 1, hunt: 0.7, ram: 1.15, infight: 0.38, boss: 3, spRate: 0.8 },
  twisted: { name: 'TWISTED', desc: '8 rivals · everyone wants you dead · early boss', enemies: 8, dmg: 1.8, hp: 1.4, playerHp: 140, maxHunters: 6, playerBias: 100, sight: 180, aimCone: 0.3, aimDot: 0.94, spread: 0.022, mgRange: 80, missileCd: [2.2, 2.5], burst: [1.4, 1.4], pause: [0.25, 0.3], grace: 4, retreatAt: 0.45, dodge: 0.95, flank: 1, hunt: 0.8, ram: 1.3, infight: 0.35, boss: 2, spRate: 1.0 },
};
const DORDER = ['easy', 'normal', 'hard', 'twisted'];
// intro flyover keyframes: camera c, look-at l, zone banner
const INTRO_SEG = 1.35;
const INTRO = [
  { c: [0, 190, -330], l: [0, 0, 0], zone: 'SCRAPYARD 9', sub: '560 M OF CITY · SIX ZONES' },
  { c: [-120, 70, 20], l: [-160, 0, 160], zone: 'DOWNTOWN', sub: 'BLOCKS · ALLEYS · ROOFTOPS' },
  { c: [60, 55, 120], l: [170, 0, 200], zone: 'SCRAPYARD', sub: 'CONTAINER MAZE' },
  { c: [70, 40, -90], l: [170, 8, -150], zone: 'FREEWAY', sub: 'OVERPASS · GAP JUMP' },
  { c: [-70, 38, -110], l: [-160, 6, -155], zone: 'PARKING GARAGE', sub: 'THREE LEVELS' },
  { c: [-90, 22, 30], l: [-160, 2, 0], zone: 'TUNNEL', sub: '' },
  { c: [-60, 40, 0], l: [-99, 0, 60], zone: 'HUNT OR BE HUNTED', sub: 'LAST CAR STANDING WINS' },
  { c: [0, 0, 0], l: [0, 0, 0] },
];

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
    this.state = 'loading'; this.paused = false; this.time = 0; this.clockT = 0; this.vclock = 0; this.timeScale = 1;
    this.autopilot = params.has('autopilot') || params.has('reel');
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
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.45; // v7.2: brighter dusk (Josh: too dark on phone)
    r.outputColorSpace = THREE.SRGBColorSpace; r.info.autoReset = false;

    const scene = this.scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x46354f, 0.0034); // v7.2: lighter dusk haze
    this.camera = new THREE.PerspectiveCamera(68, this.vw / this.vh, 0.1, 950);
    this.camera.position.set(0, 12, -100);
    this.buildSky();
    const pmrem = new THREE.PMREMGenerator(r);
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), this.sky.material));
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshBasicMaterial({ color: 0x15131a }));
    floor.material.color.set(0x2a2530); floor.rotation.x = -Math.PI / 2; floor.position.y = -2; envScene.add(floor);
    for (const [x, z, c] of [[30, 10, 0xff2a8a], [-25, -30, 0x2ae8ff], [10, -35, 0xffffff], [-35, 20, 0xffb060], [5, 40, 0xffd8a0], [40, -20, 0x8a66ff]]) {
      const pnl = new THREE.Mesh(new THREE.PlaneGeometry(14, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(2), side: THREE.DoubleSide }));
      pnl.position.set(x, 8, z); pnl.lookAt(0, 0, 0); envScene.add(pnl);
    }
    scene.environment = pmrem.fromScene(envScene, 0.02, 0.1, 200).texture;
    scene.environmentIntensity = 1.45;
    this.buildLights();
    this.glowTex = T.radial('rgba(255,255,255,0.9)', 'rgba(255,255,255,0)');

    this.world = new World(scene);
    for (const [x, y, z] of this.world.garageLights || []) { const l = new THREE.PointLight(0xfff0d8, 35, 38, 1.5); l.position.set(x, y, z); scene.add(l); this.accents.push(l); }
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
    this.driverId = driverById(params.get('driver') || localStorage.getItem('sy9driver') || 'reaper').id;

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
          vec3 top = vec3(0.045,0.06,0.15), mid = vec3(0.32,0.17,0.3), hor = vec3(0.9,0.45,0.28), low = vec3(0.12,0.09,0.11);
          vec3 c = h > 0.0 ? mix(hor, mid, smoothstep(0.0, 0.18, h)) : mix(hor, low, smoothstep(0.0, -0.08, h));
          c = h > 0.12 ? mix(mid, top, smoothstep(0.12, 0.5, h)) : c;
          c += vec3(0.9,0.85,1.0) * step(0.9985, fract(sin(dot(floor(vDir*420.0), vec3(12.9898,78.233,45.164)))*43758.5453)) * smoothstep(0.15, 0.5, h) * 0.7;
          float s = max(dot(normalize(vDir), sunDir), 0.0);
          c += vec3(1.0,0.55,0.25) * pow(s, 8.0) * 0.25 + vec3(1.6,1.0,0.6) * pow(s, 400.0) * 1.2; // v7.2: smaller sun glare
          gl_FragColor = vec4(c, 1.0); }`,
    });
    this.sky = new THREE.Mesh(geo, mat); this.sky.renderOrder = -1; this.scene.add(this.sky);
  }
  buildLights() {
    const s = this.scene;
    s.add(this.hemi = new THREE.HemisphereLight(0x9aa8ff, 0x6a5850, 1.9)); // v7.2: dusk ambient, lifts the shadow floor
    const sun = this.sun = new THREE.DirectionalLight(0xffc49a, 4.4);
    this.sunOffset = new THREE.Vector3(-0.55, 0.55, 0.8).normalize().multiplyScalar(120);
    sun.castShadow = true;
    sun.shadow.mapSize.set(this.tier.shadowSize, this.tier.shadowSize);
    const c = sun.shadow.camera; c.left = -60; c.right = 60; c.top = 60; c.bottom = -60; c.near = 10; c.far = 300;
    c.layers.enableAll(); // sees the world's layer-1 shadow casters as well as cars/props
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
    s.add(sun); s.add(sun.target);
    const fill = new THREE.DirectionalLight(0x8a9cff, 1.4); fill.position.set(50, 40, -60); s.add(fill);
    // neon accent lights around the plaza (high quality only)
    this.accents = [];
    for (const [x, z, col] of [[18, 0, 0xff2a8a], [-18, 0, 0x2ae8ff]]) {
      const l = new THREE.PointLight(col, 60, 40, 1.6); l.position.set(x, 6, z); s.add(l); this.accents.push(l);
    }
    // v7: two warm streetlamp lights that follow you to the nearest lamp posts (high tier only; phones get the painted pools)
    this.lampLights = [];
    for (let i = 0; i < 2; i++) { const l = new THREE.PointLight(0xffc27a, 9, 18, 1.6); l.position.set(0, -50, 0); s.add(l); this.accents.push(l); this.lampLights.push(l); }
  }

  buildComposer() {
    const r = this.renderer;
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: this.tier.msaa });
    this.composer?.dispose?.();
    this.composer = new EffectComposer(r, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(this.vw, this.vh), 0.42, 0.4, 0.95); // v7: neon + headlights glow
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
    if (this.player?.headSpot) this.player.headSpot.visible = t.lights;
    { const sc = this.sun.shadow.camera, e = t.lights ? 60 : 42; sc.left = sc.bottom = -e; sc.right = sc.top = e; sc.updateProjectionMatrix(); } // phones: shadows only close to the car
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
    // v5: Kenney CC0 kits (city/props + cars) bundled into two GLBs; CarConcept roadster (CC BY 4.0) for REAPER
    const [cityScene, carsScene, wreckScene, roadster, mercyV2, widowV2] = await Promise.all([get('assets/models/kit-city.glb?v=9'), get('assets/models/kit-cars.glb?v=9'), get('assets/models/kit-wrecks.glb?v=9'), get('assets/models/roadster.glb?v=9'), get('assets/models/mother-mercy-v2.glb?v=9'), get('assets/models/widow-v2.glb?v=9')]);
    let K = null;
    try { if (cityScene && carsScene) K = { city: new Kit(cityScene), cars: new Kit(wreckScene || carsScene, { car: { mul: 0.3, sat: 0.22 } }) }; } catch (e) { console.warn('kit failed', e); }
    this.kit = K;
    this.world.dress(K, { lite: this.tierName !== 'high' });
    if (K) this.props.useKit(K, this.tierName !== 'high');
    this.roadsterTpl = roadster;
    this.carTpls = { roadster };
    this.mercyTpl = mercyV2; this.widowTpl = widowV2; // v7.2: WIDOW v2 (falls back to the Kenney race-future)
    // v7: Blender-built MOTHER MERCY (falls back to the Kenney SUV if it fails to load)
    if (carsScene) for (const h of carsScene.children) this.carTpls[h.name.replace('car__', '')] = h;
    const debris = debrisNames.map(n => this.carTpls[n] || null);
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
    if (params.has('reel')) {
      try { const m = await import('./reels.js?v=9'); this.reel = m.makeReel(params.get('reel'), this); this.reel?.begin(); } catch (e) { console.warn('reel failed', e); }
    } else if (params.has('autostart')) this.start();
    window.__ready = true;
  }

  // stats for a driver: multipliers on a base car (player base for the human, police/truck base for AI)
  driverStats(d, base, hpBase) { // v6: class table drives every multiplier (src/classes.js)
    const b = STATS[base];
    return applyClass({ hp: hpBase, max: b.max, turboMax: b.turboMax, accel: b.accel, grip: b.grip, turn: b.turn, mass: b.mass, radius: b.radius }, DRIVER_CLASS[d.id]);
  }
  driverModel(d, enemy) {
    const tpl = this.carTpls?.[d.car];
    if (d.model === 'mercy-v2' && this.mercyTpl) return buildMercyModel(this.mercyTpl);
    if (d.model === 'widow-v2' && this.widowTpl) return buildWidowModel(this.widowTpl);
    if (d.car === 'roadster' || !tpl) return buildPlayerModel(this.roadsterTpl, d.trim);
    return buildDriverModel(tpl, d, DRIVER_CLASS[d.id] === 'tank' ? 5.2 : 4.8, enemy);
  }
  makePlayer(ps) {
    const D = this.diff, d = driverById(this.driverId);
    if (this.player) { this.player.dispose(); this.cars = this.cars.filter(c => c !== this.player); }
    this.player = new Car(this, { isPlayer: true, kind: 'player', cls: DRIVER_CLASS[d.id], name: d.name, color: d.color, driver: d, model: this.driverModel(d, false), x: ps.x, z: ps.z, heading: ps.heading || 0, mines: 2, stats: this.driverStats(d, 'player', D.playerHp) });
    this.player.stuckT = 0; this.addHeadlights(this.player);
    this.cars.unshift(this.player);
    document.querySelector('#bl .pname').innerHTML = `${d.name} <small>// ${d.special.name}</small>`;
  }
  // v7: headlight beam on the road for your car (painted cone on every tier, a real spotlight on high)
  addHeadlights(car) {
    const M = car.model, L = M.halfL, y0 = -car.ch + 0.05;
    this.beamTex ||= (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 128; const x = c.getContext('2d');
      const g = x.createRadialGradient(32, 0, 2, 32, 0, 128); g.addColorStop(0, 'rgba(255,240,215,0.6)'); g.addColorStop(0.5, 'rgba(255,225,180,0.18)'); g.addColorStop(1, 'rgba(255,220,170,0)');
      x.fillStyle = g; x.beginPath(); x.moveTo(26, 0); x.lineTo(38, 0); x.lineTo(64, 128); x.lineTo(0, 128); x.fill(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 8.5), new THREE.MeshBasicMaterial({ map: this.beamTex, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, fog: true }));
    beam.rotation.x = -Math.PI / 2; beam.position.set(0, y0, L + 4.1); beam.renderOrder = 2; car.body.add(beam);
    if (this.tier.lights) {
      const sp = new THREE.SpotLight(0xfff0d8, 22, 32, 0.36, 0.75, 1.5); sp.position.set(0, 0.3, L - 0.2); sp.target.position.set(0, -1.2, L + 14);
      car.body.add(sp); car.body.add(sp.target); car.headSpot = sp;
    }
  }
  setupMatch() {
    for (const c of this.cars) c.dispose();
    this.cars = []; this.player = null;
    this.fx.reset(); this.weapons.reset(); this.pickups.reset(); this.hud.reset(); this.props.reset();
    const D = this.diff = DIFFS[this.diffName];
    const ps = this.world.spawns.find(s => s.player);
    this.makePlayer(ps);
    // rival drivers (everyone you didn't pick) + generic goons; spawn them well away from you
    // v6: escalating waves instead of the whole field at once: goons, then rivals mixed in, then the JUGGERNAUT
    const rivals = DRIVERS.filter(d => d.id !== this.driverId).sort(() => Math.random() - 0.5), goons = GOONS.slice().sort(() => Math.random() - 0.5);
    const ng = D.enemies >= 8 ? 1 : 0;
    this.waves = [{ goons: goons.slice(0, 3 + ng) }, { rivals: rivals.slice(0, 2), goons: goons.slice(3, 5 + ng) }, { rivals: rivals.slice(2), goons: goons.slice(5, 6) }];
    if (D.boss) this.waves.push({ boss: true });
    this.wave = 0; this.waveTimer = null; this.spawnWave();
    this.score = 0; this.combo = 1; this.comboT = 0; this.best = +(localStorage.getItem('sy9best') || 0); this.hitstop = 0;
    this.bossSpawned = false; this.boss = null; this.bossTimer = null;
    this.time = 0; this.kills = 0; this.camHeading = ps.heading || 0;
    this.camera.position.set(ps.x, 6, ps.z - 12);
    this.camLook.set(ps.x, 1, ps.z + 10);
  }
  spawnWave() {
    const w = this.waves[this.wave], p = this.player.pos;
    if (!w) return;
    if (w.boss) { this.spawnBoss(); return; }
    let spots = this.world.spawns.filter(s => !s.player && Math.hypot(s.x - p.x, s.z - p.z) > 55 && Math.hypot(s.x - p.x, s.z - p.z) < 130);
    if (spots.length < 3) spots = this.world.spawns.filter(s => !s.player).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)).slice(2, 8);
    spots.sort(() => Math.random() - 0.5);
    let i = 0;
    const nu = [];
    for (const d of w.rivals || []) nu.push(this.spawnDriver(d, spots[i++ % spots.length]));
    for (const e of w.goons || []) nu.push(this.spawnEnemy(e, spots[i++ % spots.length]));
    for (const c of nu) c.rush = this.time + 14; // new arrivals come looking for you instead of wandering off
    if (this.state === 'play' || this.state === 'countdown') { this.hud.big(`WAVE ${this.wave + 1}`, '', 1300); this.audio.play('lock'); }
  }
  addScore(pts, label) { this.score += pts; this.hud.pop(`+${pts}${label ? ' ' + label : ''}`); }
  spawnDriver(d, spot) {
    const D = this.diff, heavy = DRIVER_CLASS[d.id] === 'tank', st = this.driverStats(d, 'police', STATS.police.hp * D.hp * 1.15);
    const e = this.enemyStats(heavy ? 'truck' : 'police');
    const c = new Car(this, { kind: heavy ? 'truck' : 'police', cls: DRIVER_CLASS[d.id], name: d.name, color: d.color, driver: d, model: this.driverModel(d, true), x: spot.x, z: spot.z, heading: Math.random() * 6.28, stats: { ...st, mgDmg: e.mgDmg, missileDmg: e.missileDmg, aimDot: e.aimDot, spread: e.spread }, mines: heavy ? 1 : 0 });
    c.rival = true; this.cars.push(c); return c;
  }
  enemyStats(kind) {
    const D = this.diff, b = STATS[kind];
    return { hp: Math.round(b.hp * D.hp), mgDmg: b.mgDmg * D.dmg, missileDmg: b.missileDmg * D.dmg, aimDot: D.aimDot, spread: D.spread };
  }
  spawnEnemy(e, spot, len) {
    const tpl = this.carTpls?.[e.car];
    const model = tpl ? buildDriverModel(tpl, e, len || (e.kind === 'truck' ? 5.6 : 4.8), true) : buildPlayerModel(null);
    const cls = GOON_CLASS[e.name] || 'bruiser', base = e.kind === 'boss' ? 'boss' : 'police', es = this.enemyStats(base); // v6: goons = police base x class
    const c = new Car(this, { ...e, cls, model, x: spot.x, z: spot.z, heading: Math.random() * 6.28, stats: { ...es, ...applyClass({ ...STATS[base], hp: es.hp }, cls) } });
    this.cars.push(c); return c;
  }
  spawnBoss() {
    if (this.bossSpawned || !this.diff.boss) return;
    this.bossSpawned = true;
    const p = this.player.pos;
    const spot = this.world.spawns.filter(s => !s.player).sort((a, b) => Math.hypot(b.x - p.x, b.z - p.z) - Math.hypot(a.x - p.x, a.z - p.z))[0];
    const b = this.boss = this.spawnEnemy(BOSS, spot, 8.4); b.boss = true; if (!this.reel) this.audio.music('m_boss', { fade: 0.8 });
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

  primary() {
    if (this.state === 'title') this.openSelect();
    else if (this.state === 'select') this.confirmSelect();
    else if (this.state === 'intro') this.endIntro();
    else if (this.state === 'over') this.restart();
    else if (this.paused) this.togglePause(false);
  }
  // ---- driver select ----
  openSelect() {
    this.audio.music('m_select'); this.audio.init(); this.audio.prefetchMusic(['m_battle1', 'm_battle2']);
    if (this.touch && !params.has('nofs')) { const el = document.documentElement; (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el, { navigationUI: 'hide' })?.catch?.(() => {}); screen.orientation?.lock?.('landscape').catch(() => {}); }
    $('title').classList.add('hidden'); $('select').classList.remove('hidden');
    this.state = 'select'; this.selAngle = 0; this.showDriver();
  }
  showDriver() {
    const d = driverById(this.driverId), i = DRIVERS.indexOf(d);
    const ps = this.world.spawns.find(s => s.player);
    this.makePlayer(ps);
    for (const c of this.cars) if (!c.isPlayer) c.group.visible = false;
    $('selName').textContent = d.name; $('selName').style.color = d.color;
    $('selBio').textContent = d.bio;
    $('selSpecial').innerHTML = `<b style="color:${d.color}">${d.special.name}</b> — ${d.special.desc}`;
    const C = CLASSES[DRIVER_CLASS[d.id]];
    $('selBars').innerHTML = `<div class="sclass" style="--cc:${C.color}"><b>${C.icon}</b> ${C.name}<small>${C.blurb}</small></div>` +
      ['hp', 'armor', 'speed', 'handling', 'ram'].map(k => `<div class="sbar"><span>${k === 'hp' ? 'HP' : k.toUpperCase()}</span><i>${'<em></em>'.repeat(C.bars[k])}${'<u></u>'.repeat(5 - C.bars[k])}</i></div>`).join('');
    $('selChips').innerHTML = DRIVERS.map((x, j) => `<button class="chip${j === i ? ' on' : ''}" data-id="${x.id}" style="--c:${x.color}">${x.name}</button>`).join('');
    $('selChips').querySelectorAll('.chip').forEach(b => b.addEventListener('pointerup', e => { e.stopPropagation(); this.pickDriver(b.dataset.id); }));
  }
  pickDriver(id) {
    this.selAngle = 0; if (id === this.driverId) return; this.driverId = id; localStorage.setItem('sy9driver', id); this.showDriver(); this.audio.play('lock'); }
  cycleDriver(dir) { const i = DRIVERS.findIndex(d => d.id === this.driverId); this.pickDriver(DRIVERS[(i + dir + DRIVERS.length) % DRIVERS.length].id); }
  confirmSelect() {
    $('select').classList.add('hidden');
    this.setupMatch();
    this.startIntro();
  }
  backToTitle() { if (this.state !== 'select') return; $('select').classList.add('hidden'); $('title').classList.remove('hidden'); this.state = 'title'; this.audio.music('m_title'); }
  // ---- intro flyover: shows off the size of the city, tap / any key skips ----
  startIntro() {
    this.state = 'intro'; this.introT = 0; this.introZone = -1;
    $('hud').classList.add('hidden'); $('introSkip').classList.remove('hidden');
    if (params.has('nointro')) this.endIntro();
  }
  endIntro() {
    if (this.state !== 'intro') return;
    $('introSkip').classList.add('hidden'); $('zoneBanner').classList.remove('on');
    const p = this.player; this.camHeading = p.heading;
    this.start();
    this.hud.big(driverById(this.driverId).name, '', 1100);
  }
  start() {
    this.audio.init(); $('select').classList.add('hidden'); $('introSkip').classList.add('hidden');
    if (this.touch && !params.has('nofs')) { const el = document.documentElement; (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el, { navigationUI: 'hide' })?.catch?.(() => {}); screen.orientation?.lock?.('landscape').catch(() => {}); }
    $('title').classList.add('hidden'); $('over').classList.add('hidden'); $('pause').classList.add('hidden');
    $('hud').classList.remove('hidden'); if (this.touchUI) { $('touch').classList.remove('hidden'); this.touchUI.home(); }
    this.state = 'countdown'; this.countdown = 3.0; this.lastCount = 4; this.paused = false;
    if (!this.reel) { const k = +(localStorage.getItem('sy9bt') || 0); localStorage.setItem('sy9bt', k + 1); this.audio.music(k % 2 ? 'm_battle2' : 'm_battle1'); this.audio.prefetchMusic(['m_boss', 'm_win', 'm_lose']); } // battle tracks rotate per match
  }
  restart() { this.setupMatch(); this.start(); this.countdown = 1.5; this.lastCount = 2; }
  resetPlayer() { if (this.state === 'play' && this.player?.alive) { this.player.resetCar(); this.player.stuckT = 0; } }

  onKill(victim, killer) {
    const k = killer ? `<b style="color:${killer.color}">${killer.name}</b>` : '<b>THE ARENA</b>';
    this.hud.feed(`${k} wrecked <b style="color:${victim.color}">${victim.name}</b>`);
    if (killer === this.player) {
      const P = this.player;
      this.combo = this.comboT > 0 ? Math.min(5, this.combo + 1) : 1; this.comboT = 6;
      let pts = (victim.boss ? 1000 : victim.rival ? 250 : 150) * this.combo, tags = [];
      if (P.mode !== 'drive' || !P.onGround) { pts += 150; tags.push('AIRBORNE'); }
      if (P.turboOn) { pts += 50; tags.push('BOOST'); }
      this.addScore(pts, (this.combo > 1 ? `x${this.combo} ` : '') + tags.join(' '));
      this.hud.big(`${victim.name} DESTROYED`, 'kill', 1400); this.kills++; this.input.rumble(0.8, 250);
      if (!this.reel) this.hitstop = 0.09;
      this.fx.shake = Math.max(this.fx.shake, 0.9); P.turbo = Math.min(1, P.turbo + 0.35);
    }
    if (victim === this.player) { this.input.rumble(1, 600); setTimeout(() => this.gameOver(false), 1200); }
    else if (this.state === 'play' && !this.reel) {
      const left = this.cars.filter(c => !c.isPlayer && c.alive).length;
      if (left === 0 && this.waveTimer == null) {
        if (this.wave + 1 < this.waves.length) {
          this.waveTimer = 3.2; this.addScore(250 * (this.wave + 1), 'WAVE CLEAR');
          const P = this.player; P.hp = Math.min(P.stats.hp, P.hp + P.stats.hp * 0.35); P.missiles = Math.max(P.missiles, 4); P.mg = Math.max(P.mg, 200); P.turbo = 1;
          setTimeout(() => this.hud.big('WAVE CLEAR', '', 1500), 600);
        } else setTimeout(() => this.gameOver(true), 1800);
      }
    }
  }
  gameOver(win) {
    if (this.state === 'over') return;
    if (!win && this.player.alive) return;
    this.state = 'over';
    $('overTitle').innerHTML = `<span>${win ? 'VICTORY' : 'WRECKED'}</span>`;
    $('overTitle').className = 'logo' + (win ? '' : ' lose');
    const t = this.time;
    if (win) this.score += Math.round(this.player.hp) * 5;
    const best = this.score > this.best; if (best) { this.best = this.score; localStorage.setItem('sy9best', this.score); }
    $('overStats').textContent = (win ? 'LAST CAR STANDING' : 'YOUR RIDE IS SCRAP') + `\nSCORE ${this.score}${best ? '   ·   NEW BEST!' : `   ·   BEST ${this.best}`}\n${this.diff.name}   ·   WAVE ${Math.min(this.wave + 1, this.waves.length)}/${this.waves.length}   ·   KILLS ${this.player.kills}   ·   TIME ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
    $('over').classList.remove('hidden'); $('touch').classList.add('hidden');
    this.audio.play(win ? 'win' : 'lose'); if (!this.reel) this.audio.music(win ? 'm_win' : 'm_lose', { loop: false });
  }
  togglePause(force) {
    if (this.state !== 'play' && this.state !== 'countdown') return;
    this.paused = force ?? !this.paused;
    $('pause').classList.toggle('hidden', !this.paused);
  }

  setupUI() {
    $('startBtn').onclick = () => this.openSelect();
    $('title').addEventListener('pointerup', e => { if (this.state === 'title' && this.touch && !e.target.closest('#diffSel')) this.openSelect(); });
    $('selGo').addEventListener('pointerup', e => { e.stopPropagation(); this.confirmSelect(); });
    $('selPrev').addEventListener('pointerup', e => { e.stopPropagation(); this.cycleDriver(-1); });
    $('selNext').addEventListener('pointerup', e => { e.stopPropagation(); this.cycleDriver(1); });
    $('selBack').addEventListener('pointerup', e => { e.stopPropagation(); this.backToTitle(); });
    // tap anywhere (not on a button) during the flyover skips it
    addEventListener('pointerdown', e => { if (this.state === 'intro') { e.preventDefault(); this.endIntro(); } });
    document.querySelectorAll('.dbtn').forEach(b => b.addEventListener('pointerup', e => { e.stopPropagation(); this.setDiff(b.dataset.d); }));
    this.setDiff(this.diffName);
    $('minimap').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); this.toggleMap(); });
    $('bigmap').addEventListener('pointerdown', e => { e.preventDefault(); this.toggleMap(false); });
    $('restartBtn').onclick = () => this.restart();
    $('restartBtn2').onclick = () => this.restart();
    $('resumeBtn').onclick = () => this.togglePause(false);
    document.querySelectorAll('.qbtn').forEach(b => (b.onclick = () => this.setTier(b.dataset.q)));
    $('autoQ').checked = this.autoQ; $('autoQ').onchange = e => (this.autoQ = e.target.checked);
    // v6 sound settings (pause menu): separate music / SFX volume + mute, saved in localStorage
    const A = this.audio, mv = $('musVol'), sv = $('sfxVol'), mu = $('muteChk');
    if (mv) { mv.value = Math.round(A.musVol * 100); sv.value = Math.round(A.sfxVol * 100); mu.checked = A.muted;
      mv.oninput = () => A.setVolumes(mv.value / 100, A.sfxVol); sv.oninput = () => { A.setVolumes(A.musVol, sv.value / 100); A.play('hit', 0.6); };
      mu.onchange = () => A.setMuted(mu.checked); }
    // title music needs one user gesture to unlock audio: the first tap/key on the title starts it
    const unlock = () => { if (this.state === 'title') { this.audio.music('m_title'); this.audio.init(); } removeEventListener('pointerdown', unlock); removeEventListener('keydown', unlock); };
    addEventListener('pointerdown', unlock); addEventListener('keydown', unlock);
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

  volAt(pos) { // distance falloff + stereo pan relative to the camera (consumed by the next audio.play)
    const d = pos.distanceTo(this.player ? this.player.pos : this.camera.position), c = this.camera;
    const e = c.matrixWorld.elements, dx = pos.x - c.position.x, dz = pos.z - c.position.z, L = Math.hypot(dx, dz) || 1;
    this.audio.setPan(((dx * e[0] + dz * e[2]) / L) * Math.min(1, L / 8) * 0.85);
    return Math.max(0, Math.min(1, 18 / (d + 6)));
  }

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
    if (this.camOverride && this.camOverride(cam, dt)) return;
    if (this.state === 'title') { // slow high orbit over the whole city
      const a = this.clockT * 0.05;
      cam.position.set(Math.sin(a) * 230, 115, Math.cos(a) * 230); cam.lookAt(0, 0, 0); return;
    }
    if (this.state === 'select') { // showroom orbit around your car
      this.selAngle = (this.selAngle || 0) + dt * 0.35;
      const a = this.selAngle + p.heading - 0.6;
      cam.position.set(p.pos.x + Math.sin(a) * 7.5, p.pos.y + 2.4, p.pos.z + Math.cos(a) * 7.5);
      cam.lookAt(p.pos.x, p.pos.y + 0.9, p.pos.z); return;
    }
    if (this.state === 'intro') {
      const P = INTRO, T = this.introT, n = P.length - 1;
      const k = Math.min(n - 1e-4, T / INTRO_SEG), i = Math.floor(k), f = k - i, e = f * f * (3 - 2 * f);
      // last leg lands behind the player car
      const pl = p.pos, ph = p.heading, end = { c: [pl.x - Math.sin(ph) * 9, pl.y + 3.6, pl.z - Math.cos(ph) * 9], l: [pl.x + Math.sin(ph) * 5, pl.y + 1.4, pl.z + Math.cos(ph) * 5] };
      const A = P[i], B = i + 1 === n ? end : P[i + 1];
      cam.position.set(A.c[0] + (B.c[0] - A.c[0]) * e, A.c[1] + (B.c[1] - A.c[1]) * e, A.c[2] + (B.c[2] - A.c[2]) * e);
      this.camLook.set(A.l[0] + (B.l[0] - A.l[0]) * e, A.l[1] + (B.l[1] - A.l[1]) * e, A.l[2] + (B.l[2] - A.l[2]) * e);
      cam.lookAt(this.camLook);
      if (i !== this.introZone) { this.introZone = i; const zn = A.zone; const zb = $('zoneBanner'); if (zn) { zb.innerHTML = `<span>${zn}</span><small>${A.sub || ''}</small>`; zb.classList.remove('on'); void zb.offsetWidth; zb.classList.add('on'); } }
      return;
    }
    // camera follows a smoothed heading so tumbles don't whip it around
    const dh = Math.atan2(Math.sin(p.heading - this.camHeading), Math.cos(p.heading - this.camHeading));
    this.camHeading += dh * Math.min(1, dt * (p.mode === 'drive' ? 8 : 1.2));
    const back = this.lookBack;
    const f = this._v.set(Math.sin(this.camHeading), 0, Math.cos(this.camHeading));
    const sp = Math.abs(p.vfCached || 0);
    let dist = 9 + sp * 0.06, hgt = 3.6 + sp * 0.02;
    if (this.touch) { dist += 1; hgt += 0.6; }
    if (this.vh > this.vw * 1.2) { dist += 4.5; hgt += 3.2; } // tall (9:16 capture) view: pull back and up so the fight fits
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
    const look = this._v2.copy(p.pos).addScaledVector(f, (this.vh > this.vw * 1.2 ? 9 : 5) * dir); look.y += 1.4;
    this.camLook.lerp(look, back ? 1 : 1 - Math.exp(-dt * 12));
    cam.lookAt(this.camLook);
    const sh = this.fx.shake;
    if (sh > 0) { cam.position.x += (Math.random() - 0.5) * sh; cam.position.y += (Math.random() - 0.5) * sh; cam.rotation.z += (Math.random() - 0.5) * sh * 0.05; }
    const fov = this.baseFov + Math.min(1, sp / 45) * 8 + (p.turboOn ? 6 : 0);
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 4); cam.updateProjectionMatrix(); this.fx.setScale(this.vh * this.pixelRatio / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2))); }
    this.vignette.uniforms.aberr.value = (p.turboOn ? 0.03 : 0) + sh * 0.025;
  }

  step(dt) {
    if (this.state === 'intro') { this.introT += dt; if (this.introT >= INTRO_SEG * (INTRO.length - 1)) this.endIntro(); }
    if (this.state === 'countdown') {
      this.countdown -= dt;
      const n = Math.ceil(this.countdown);
      if (n !== this.lastCount && n > 0) { this.lastCount = n; this.hud.big(String(n), '', 700); this.audio.play('beep'); }
      if (this.countdown <= 0) { this.state = 'play'; this.hud.big('WRECK EM!', '', 900); this.audio.play('go'); }
    }
    if (this.reel) this.reel.update(dt);
    if (this.state === 'play') { this.time += dt; if (!this.autopilot) this.updatePlayerInput(dt); if (this.waveTimer != null && (this.waveTimer -= dt) <= 0) { this.waveTimer = null; this.wave++; this.spawnWave(); } if (this.comboT > 0 && (this.comboT -= dt) <= 0) this.combo = 1; }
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
          if (a.ritesT > 0 || b.ritesT > 0) for (const [x, y] of [[a, b], [b, a]]) if (x.ritesT > 0) { y.damage(30 + sp * 1.5, x, p, 0.3); y.burning = Math.max(y.burning, 3); y.burnBy = x; y.launch(5 / Math.sqrt(y.stats.mass), 3, this._v2.set(nz, 0, -nx)); }
          const ca = CLASSES[a.cls] || CLASSES.bruiser, cb = CLASSES[b.cls] || CLASSES.bruiser; // class ram contest
          const cap = c => c.stats.hp * 0.34; // one ram can't take more than about a third of a bar (no one-shots)
          b.damage(Math.min(cap(b), base * (aAgg / (aAgg + bAgg)) * 1.3 * ma * ca.ramDmg * cb.ramTaken * (b.isPlayer ? this.diff.ram : 1)), a, p, 0.2, 'ram');
          a.damage(Math.min(cap(a), base * (bAgg / (aAgg + bAgg)) * 1.3 * mb * cb.ramDmg * ca.ramTaken * (a.isPlayer ? this.diff.ram : 1)), b, p, 0.2, 'ram');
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

  // cheaper distant cars: no shadow casting past 60 m, no trim/guns past 110 m, hidden past the draw distance
  lodCars() {
    const cp = this.camera.position, far = (this.world.drawDist || 400) * 0.85;
    for (const c of this.cars) {
      const d = c.pos.distanceTo(cp), lv = d > far ? 3 : d > 110 ? 2 : d > 60 ? 1 : 0;
      if (c.lod === lv) continue; c.lod = lv;
      c._meshes ||= (() => { const a = []; c.group.traverse(o => { if (o.isMesh) a.push(o); }); return a; })();
      for (const m of c._meshes) m.castShadow = lv === 0;
      for (const m of c.model.detail || []) m.visible = lv < 2 && (c.alive || !m.material.isMeshBasicMaterial);
      c.group.visible = lv < 3;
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

  frame(dtRaw, render = true) {
    this.vclock += dtRaw;
    let hs = 1; if (this.hitstop > 0) { this.hitstop -= dtRaw; hs = 0.08; }
    const dt = Math.min(dtRaw, 1 / 20) * this.timeScale * hs;
    this.clockT += dt;
    if (!this.paused && this.state !== 'loading') {
      const n = dt > 1 / 50 ? 2 : 1;
      for (let i = 0; i < n; i++) this.step(dt / n);
      this.fx.update(dt);
      this.pickups.update(dt, this.clockT);
      this.world.update(this.clockT);
      if ((this.cullN = (this.cullN || 0) + 1) % 6 === 0) { this.world.cull(this.camera.position); this.lodCars(); if (this.tier.lights && this.player) this.props.nearLamps?.(this.player.pos, this.lampLights); }
      if (this.player) {
        this.updateCamera(dt);
        const p = this.player.pos;
        this.sun.position.set(Math.round(p.x / 4) * 4, 0, Math.round(p.z / 4) * 4).add(this.sunOffset);
        this.sun.target.position.set(Math.round(p.x / 4) * 4, 0, Math.round(p.z / 4) * 4);
        this.audio.engine(Math.min(1, Math.abs(this.player.vfCached || 0) / 45), Math.max(0, this.player.input.throttle), this.state === 'play' || this.state === 'countdown');
        this.audio.tick();
        { const P = this.player, ing = this.state === 'play' || this.state === 'countdown';
          const vr = P.vrCached ?? 0, skid = P.onGround === false ? 0 : Math.min(1, Math.max(P.drifting ? 0.8 : 0, (Math.abs(vr) - 4) / 8, P.input.handbrake && Math.abs(P.vfCached || 0) > 8 ? 0.6 : 0));
          let nd = 999; for (const c of this.cars) if (c !== P && c.alive) nd = Math.min(nd, Math.hypot(c.pos.x - P.pos.x, c.pos.z - P.pos.z));
          this.audio.intensity(ing ? Math.max(0.15, Math.min(1, (100 - nd) / 60)) : 1);
          this.audio.state({ skid: Math.max(0, skid), low: P.alive && P.hp / P.stats.hp < 0.3 ? 1 - P.hp / P.stats.hp / 0.3 * 0.6 : 0, zone: this.world.zoneAt(P.pos.x, P.pos.z)?.name || '', heavy: P.stats.mass >= 1.8 ? 1 : 0, boost: P.turboOn ? 1 : 0, inGame: ing }); }
        if (this.state !== 'title' && this.state !== 'select' && this.state !== 'intro') { this.hud.update(dt); this.touchUI?.update(); }
      }
    } else if (this.state !== 'loading') this.input.poll();
    this.sky.position.copy(this.camera.position);
    if (!render) return;
    this.renderer.info.reset();
    const R = Math.random; Math.random = RAND0; this.composer.render(); Math.random = R;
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
if (!REC) requestAnimationFrame(loop);
// recorder hooks (?rec=1): step the simulation at a fixed dt, render only the frames we keep
else window.__rec = {
  step(n, dt = 1 / 30) { for (let i = 0; i < n; i++) game.frame(dt, false); },
  shot(dt = 1 / 30, q = 0.92) { game.frame(dt, true); return game.renderer.domElement.toDataURL('image/jpeg', q); },
};
