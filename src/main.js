import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { World, ZONE_MOODS } from './world.js?v=15';
import { FX } from './fx.js?v=15';
import { Car, buildPlayerModel, buildEnemyModel, buildDriverModel, buildMercyModel, buildWidowModel, buildHushModel, buildMarrowModel, buildJuggernautModel, STATS } from './cars.js?v=15';
import { DRIVERS, GOONS, BOSS, driverById } from './drivers.js?v=15';
import { CLASSES, DRIVER_CLASS, GOON_CLASS, applyClass } from './classes.js?v=15';
import { Weapons, Pickups } from './weapons.js?v=15';
import { Props } from './props.js?v=15';
import { HUD } from './hud.js?v=15';
import { Audio } from './audio.js?v=15';
import { Input } from './input.js?v=15';
import { TouchControls } from './touch.js?v=15';
import { TIERS, ORDER, isTouchDevice } from './quality.js?v=15';
import * as T from './textures.js?v=15';
import { Kit } from './kit.js?v=15';
import { Leaderboard } from './leaderboard.js?v=15';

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
  easy: { name: 'EASY', desc: '3 waves · forgiving aim · no boss', enemies: 6, dmg: 0.7, hp: 0.85, playerHp: 200, maxHunters: 2, playerBias: 10, sight: 90, aimCone: 0.16, aimDot: 0.975, spread: 0.08, mgRange: 50, missileCd: [9, 7], burst: [0.5, 0.6], pause: [1.0, 1.0], grace: 5, retreatAt: 0.3, dodge: 0.2, flank: 0.4, hunt: 0.2, ram: 0.7, infight: 0.8, boss: 0, spRate: 0.4 },
  normal: { name: 'NORMAL', desc: '3 waves + JUGGERNAUT boss · they flank & hunt', enemies: 7, dmg: 1.1, hp: 1.0, playerHp: 160, maxHunters: 4, playerBias: 60, sight: 135, aimCone: 0.22, aimDot: 0.96, spread: 0.05, mgRange: 62, missileCd: [5, 5], burst: [0.8, 1.0], pause: [0.5, 0.8], grace: 3, retreatAt: 0.35, dodge: 0.5, flank: 1, hunt: 0.62, ram: 1.0, infight: 0.45, boss: 3, spRate: 0.55 },
  hard: { name: 'HARD', desc: '3 tougher waves + boss · sharp aim · dodge missiles', enemies: 8, dmg: 1.35, hp: 1.2, playerHp: 160, maxHunters: 5, playerBias: 75, sight: 150, aimCone: 0.26, aimDot: 0.95, spread: 0.035, mgRange: 70, missileCd: [3.5, 3.5], burst: [1.0, 1.2], pause: [0.35, 0.5], grace: 2, retreatAt: 0.4, dodge: 0.75, flank: 1, hunt: 0.7, ram: 1.15, infight: 0.38, boss: 3, spRate: 0.8 },
  twisted: { name: 'TWISTED', desc: '3 brutal waves + boss · everyone wants you dead', enemies: 8, dmg: 1.8, hp: 1.4, playerHp: 140, maxHunters: 6, playerBias: 100, sight: 180, aimCone: 0.3, aimDot: 0.94, spread: 0.022, mgRange: 80, missileCd: [2.2, 2.5], burst: [1.4, 1.4], pause: [0.25, 0.3], grace: 4, retreatAt: 0.45, dodge: 0.95, flank: 1, hunt: 0.8, ram: 1.3, infight: 0.35, boss: 2, spRate: 1.0 },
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
  uniforms: { tDiffuse: { value: null }, amount: { value: 0.38 }, aberr: { value: 0.0 }, sat: { value: 1.08 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float amount; uniform float aberr; uniform float sat; varying vec2 vUv;
    void main(){ vec2 d = vUv-0.5; float r = dot(d,d);
      vec2 off = d * aberr * r * 1.8;
      vec3 c = vec3(texture2D(tDiffuse, vUv+off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv-off).b);
      float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(lum), c, sat);
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.14);
      c *= 1.0 - amount * smoothstep(0.14, 0.62, r);
      gl_FragColor = vec4(max(c, 0.0), 1.0); }`,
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
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.24;
    r.outputColorSpace = THREE.SRGBColorSpace; r.info.autoReset = false;

    const scene = this.scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x382c46, 0.0032);
    this.baseFogDensity = 0.0032;
    this.camera = new THREE.PerspectiveCamera(68, this.vw / this.vh, 0.45, 950);
    this.camera.position.set(0, 12, -100);
    this.buildSky();
    const pmrem = new THREE.PMREMGenerator(r);
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), this.sky.material));
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshBasicMaterial({ color: 0x1b1720 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -2; envScene.add(floor);
    for (const [x, z, c] of [[30, 10, 0xff2a8a], [-25, -30, 0x2ae8ff], [10, -35, 0xffffff], [-35, 20, 0xffa858], [5, 40, 0xffd090], [40, -20, 0x7c5eff]]) {
      const pnl = new THREE.Mesh(new THREE.PlaneGeometry(14, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.8), side: THREE.DoubleSide }));
      pnl.position.set(x, 8, z); pnl.lookAt(0, 0, 0); envScene.add(pnl);
    }
    scene.environment = pmrem.fromScene(envScene, 0.02, 0.1, 200).texture;
    pmrem.dispose();
    scene.environmentIntensity = 1.05;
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
    this.lb = new Leaderboard(); this.lbOpen = false; this._lbToastT = null;

    let ft = 0, at = 0;
    this.fx.addEmitter(dt => { ft -= dt; if (ft > 0) return; ft = 0.06 / Math.max(0.4, this.fx.q); const pp = this.player?.pos || this.camera.position; for (const p of this.world.fireSpots) if (Math.abs(p.x - pp.x) + Math.abs(p.z - pp.z) < 170) this.fx.fire(p, 0.8); });
    this.fx.addEmitter(dt => { at -= dt; if (at > 0) return; at = 0.055; if (this.fx.q < 0.9 || this.state === 'title') return; const pp = this.player?.pos || this.camera.position; const zn = this.world.zoneAt(pp.x, pp.z)?.name || ''; this.fx.ambientAsh(pp, zn); });

    this.frameTimes = []; this.adaptHold = 3; this.lastUp = 0;
    this.buildComposer();
    this.applyTier(true);
    this.onResize();
    addEventListener('resize', () => this.onResize());
    visualViewport?.addEventListener('resize', () => this.onResize());
    addEventListener('orientationchange', () => setTimeout(() => this.onResize(), 250));
    this.setupUI();
    this.camLook = new THREE.Vector3(); this.camHeading = 0; this.camDriftX = 0;
    this._v = new THREE.Vector3(); this._v2 = new THREE.Vector3(); this._v3 = new THREE.Vector3();
    this._fogTarget = new THREE.Color(0x382c46); this._skyTarget = new THREE.Color(0x7888d4); this._gndTarget = new THREE.Color(0x352a30);
    this.load();
  }

  buildSky() {
    const geo = new THREE.SphereGeometry(900, 32, 16);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        sunDir: { value: new THREE.Vector3(-0.55, 0.32, 0.8).normalize() },
        moonDir: { value: new THREE.Vector3(0.42, 0.38, -0.82).normalize() },
        uTime: { value: 0 },
      },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform vec3 sunDir; uniform vec3 moonDir; uniform float uTime; varying vec3 vDir;
        float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
        float vnoise(vec2 p){
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
                     mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        float fbm(vec2 p){
          float v = 0.0, a = 0.52;
          for (int i = 0; i < 4; i++) { v += a * vnoise(p); p = p * 2.07 + vec2(17.3, 9.1); a *= 0.5; }
          return v;
        }
        void main(){
          vec3 d = normalize(vDir); float h = d.y;
          vec3 top = vec3(0.024, 0.036, 0.105);
          vec3 mid = vec3(0.18, 0.11, 0.25);
          vec3 hor = vec3(0.38, 0.19, 0.29);
          vec3 low = vec3(0.09, 0.07, 0.11);
          vec3 c = mix(low, hor, smoothstep(-0.08, 0.02, h));
          c = mix(c, mid, smoothstep(0.01, 0.20, h));
          c = mix(c, top, smoothstep(0.18, 0.58, h));
          // Dying dusk glow + distant burning city smog along horizon
          float s = max(dot(d, sunDir), 0.0);
          float band = exp(-abs(h - 0.04) * 8.5);
          c += vec3(0.78, 0.30, 0.18) * pow(s, 2.8) * band * 0.62;
          c += vec3(0.95, 0.44, 0.20) * pow(s, 10.0) * 0.24 + vec3(1.3, 0.78, 0.45) * pow(s, 280.0) * 0.85;
          // Subtle warm fire-smog pockets along industrial horizon (east/southeast)
          float fireDir = smoothstep(-0.1, 0.9, dot(normalize(vec2(d.x, d.z)), normalize(vec2(0.72, 0.68))));
          float fireHaze = exp(-abs(h - 0.02) * 14.0) * fireDir;
          c += vec3(0.55, 0.16, 0.06) * fireHaze * (0.45 + 0.12 * sin(uTime * 1.4 + d.z * 6.0));
          // Brooding apocalyptic storm clouds projected onto upper sky plane
          float cloudVis = smoothstep(0.02, 0.22, h);
          vec2 cuv = d.xz / (max(h, 0.04) + 0.28) * 1.55 + vec2(uTime * 0.008, -uTime * 0.004);
          float cl = fbm(cuv);
          float cl2 = fbm(cuv * 2.1 - vec2(uTime * 0.012, 3.4));
          float cloudMask = smoothstep(0.38, 0.78, cl * 0.75 + cl2 * 0.35) * cloudVis;
          // Dark storm cloud bellies backlit by magenta/orange city neon & dusk glow
          vec3 cloudDark = vec3(0.045, 0.042, 0.075);
          vec3 cloudLit = mix(vec3(0.32, 0.14, 0.28), vec3(0.68, 0.28, 0.20), pow(s, 1.8));
          float rim = smoothstep(0.35, 0.72, cl2) * (0.45 + 0.55 * (1.0 - smoothstep(0.05, 0.45, h)));
          vec3 cloudCol = mix(cloudDark, cloudLit, rim);
          c = mix(c, cloudCol, cloudMask * 0.82);
          // Pale haunting moon + atmospheric corona breaking through clouds
          float md = max(dot(d, moonDir), 0.0);
          float moonDisc = smoothstep(0.9988, 0.9994, md);
          float moonHalo = pow(md, 48.0) * 0.34 + pow(md, 14.0) * 0.10;
          float mCrater = 0.86 + 0.14 * vnoise(d.xy * 110.0);
          c += vec3(0.75, 0.82, 0.98) * moonHalo * (1.0 - cloudMask * 0.45);
          c = mix(c, vec3(1.15, 1.18, 1.28) * mCrater, moonDisc * (1.0 - cloudMask * 0.55));
          // Stars peeking through clear breaks in the upper storm deck
          float star = step(0.9984, fract(sin(dot(floor(d * 420.0), vec3(12.9898, 78.233, 45.164))) * 43758.5453));
          c += vec3(0.88, 0.88, 1.0) * star * smoothstep(0.20, 0.55, h) * (1.0 - cloudMask * 0.85) * 0.75;
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.sky = new THREE.Mesh(geo, mat); this.sky.renderOrder = -1; this.scene.add(this.sky);
  }
  buildLights() {
    const s = this.scene;
    s.add(this.hemi = new THREE.HemisphereLight(0x7888d4, 0x352a30, 0.95));
    const sun = this.sun = new THREE.DirectionalLight(0xffbd8a, 3.6);
    this.sunDir = new THREE.Vector3(-0.55, 0.44, 0.8).normalize();
    this.sunOffset = this.sunDir.clone().multiplyScalar(120);
    // Light-space orthogonal basis for texel-aligned shadow snapping (eliminates 4m shadow jumps)
    this.sunRight = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), this.sunDir).normalize();
    this.sunUp = new THREE.Vector3().crossVectors(this.sunDir, this.sunRight).normalize();
    sun.castShadow = true;
    sun.shadow.mapSize.set(this.tier.shadowSize, this.tier.shadowSize);
    const c = sun.shadow.camera; c.left = -60; c.right = 60; c.top = 60; c.bottom = -60; c.near = 10; c.far = 300;
    c.layers.enableAll(); // sees the world's layer-1 shadow casters as well as cars/props
    sun.shadow.bias = -0.00035; sun.shadow.normalBias = 0.035;
    s.add(sun); s.add(sun.target);
    // Cool grazing rim fill (adds silhouette separation without flattening shadow depth)
    const fill = this.fill = new THREE.DirectionalLight(0x6b82e8, 0.58); fill.position.set(70, 28, -45); s.add(fill);
    // neon accent lights around the plaza (high quality only; repurposed as showroom hero lights on driver select)
    this.accents = [];
    this.plazaAccentSpecs = [[18, 6, 0, 0xff2a8a, 65, 42], [-18, 6, 0, 0x2ae8ff, 65, 42]];
    this.plazaLights = [];
    for (const [x, y, z, col, inten, dist] of this.plazaAccentSpecs) {
      const l = new THREE.PointLight(col, inten, dist, 1.55); l.position.set(x, y, z); s.add(l); this.accents.push(l); this.plazaLights.push(l);
    }
    // two roaming dynamic lights that snap to the nearest streetlamps, scrapyard fires, or tunnel strips (high tier only)
    this.lampLights = [];
    for (let i = 0; i < 2; i++) { const l = new THREE.PointLight(0xffc27a, 42, 26, 1.55); l.position.set(0, -50, 0); s.add(l); this.accents.push(l); this.lampLights.push(l); }
  }
  updateSunShadow(focus) {
    const sc = this.sun.shadow.camera;
    const texel = (sc.right - sc.left) / Math.max(1, this.sun.shadow.mapSize.x);
    const rx = Math.round(focus.dot(this.sunRight) / texel) * texel;
    const ry = Math.round(focus.dot(this.sunUp) / texel) * texel;
    const rz = focus.dot(this.sunDir);
    this.sun.target.position
      .copy(this.sunRight).multiplyScalar(rx)
      .addScaledVector(this.sunUp, ry)
      .addScaledVector(this.sunDir, rz);
    this.sun.position.copy(this.sun.target.position).add(this.sunOffset);
  }
  updateAtmosphere(dt) {
    const p = this.state === 'intro' || this.state === 'title' ? this.camLook : (this.player?.pos || this.camera.position);
    const z = this.world.zoneAt(p.x, p.z);
    const moods = ZONE_MOODS || {};
    const m = moods[z ? z.name : 'STREETS'] || moods.STREETS || { fog: 0x382c46, hemiSky: 0x7888d4, hemiGround: 0x352a30, fogMul: 1 };
    const k = Math.min(1, dt * 2.2);
    this._fogTarget.setHex(m.fog); this.scene.fog.color.lerp(this._fogTarget, k);
    this.scene.fog.density += (this.baseFogDensity * (m.fogMul || 1) - this.scene.fog.density) * k;
    this._skyTarget.setHex(m.hemiSky); this.hemi.color.lerp(this._skyTarget, k);
    this._gndTarget.setHex(m.hemiGround); this.hemi.groundColor.lerp(this._gndTarget, k);
    this.fx.setFog?.(this.scene.fog.color, this.scene.fog.density);
    // Showroom hero lighting on driver select (reuses the 2 plaza PointLights at zero shader cost)
    if (this.tier.lights && this.plazaLights.length >= 2) {
      if (this.state === 'select' && this.player) {
        const pp = this.player.pos, a = this.player.heading;
        const dcol = new THREE.Color(this.player.color || '#ff2a4a');
        this.plazaLights[0].position.set(pp.x + Math.sin(a + 0.7) * 5.2, pp.y + 3.4, pp.z + Math.cos(a + 0.7) * 5.2);
        this.plazaLights[0].color.setHex(0xffe4c4); this.plazaLights[0].intensity = 55; this.plazaLights[0].distance = 22;
        this.plazaLights[1].position.set(pp.x - Math.sin(a + 0.4) * 5.5, pp.y + 2.6, pp.z - Math.cos(a + 0.4) * 5.5);
        this.plazaLights[1].color.copy(dcol); this.plazaLights[1].intensity = 60; this.plazaLights[1].distance = 22;
        this._showroomLit = true;
      } else if (this._showroomLit) {
        for (let i = 0; i < this.plazaAccentSpecs.length; i++) {
          const [x, y, z0, col, inten, dist] = this.plazaAccentSpecs[i];
          this.plazaLights[i].position.set(x, y, z0); this.plazaLights[i].color.setHex(col); this.plazaLights[i].intensity = inten; this.plazaLights[i].distance = dist;
        }
        this._showroomLit = false;
      }
    }
  }

  buildComposer() {
    const r = this.renderer;
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: this.tier.msaa });
    this.composer?.dispose?.();
    this.composer = new EffectComposer(r, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(this.vw, this.vh), 0.36, 0.45, 1.16);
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
    this.baseFogDensity = { high: 0.0031, medium: 0.0040, low: 0.0052 }[this.tierName];
    this.scene.fog.density = this.baseFogDensity;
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
    const [cityScene, carsScene, wreckScene, roadster, mercyV2, widowV2, hushV2, marrowV2, juggV2, driversScene, mapPropsScene] = await Promise.all([
      get('assets/models/kit-city.glb?v=15'), get('assets/models/kit-cars.glb?v=15'), get('assets/models/kit-wrecks.glb?v=15'),
      get('assets/models/roadster.glb?v=15'), get('assets/models/mother-mercy-v2.glb?v=15'), get('assets/models/widow-v2.glb?v=15'),
      get('assets/models/hush-v2.glb?v=15'), get('assets/models/marrow-v2.glb?v=15'), get('assets/models/juggernaut-v2.glb?v=15'),
      get('assets/models/drivers-showroom.glb?v=15'), get('assets/models/map-props.glb?v=15'),
    ]);
    let K = null;
    try { if (cityScene && carsScene) K = { city: new Kit(cityScene), cars: new Kit(wreckScene || carsScene, { car: { mul: 0.3, sat: 0.22 } }) }; } catch (e) { console.warn('kit failed', e); }
    this.kit = K;
    this.world.dress(K, { lite: this.tierName !== 'high', mapProps: mapPropsScene });
    if (K) this.props.useKit(K, this.tierName !== 'high');
    this.roadsterTpl = roadster;
    this.carTpls = { roadster };
    this.mercyTpl = mercyV2; this.widowTpl = widowV2;
    this.hushTpl = hushV2; this.marrowTpl = marrowV2; this.juggTpl = juggV2;
    this.driverChars = {};
    this.showroomDriver = new THREE.Group();
    this.showroomDriver.visible = false;
    this.scene.add(this.showroomDriver);
    if (driversScene) {
      const aoMat = new THREE.MeshBasicMaterial({ map: T.contactShadowTex(), color: 0x000000, transparent: true, opacity: 0.62, depthWrite: false });
      const aoGeo = new THREE.PlaneGeometry(1.35, 1.35); aoGeo.rotateX(-Math.PI / 2);
      for (const ch of driversScene.children) {
        if (!ch.name.startsWith('drv__')) continue;
        const id = ch.name.slice(5);
        const wrap = new THREE.Group();
        const clone = ch.clone(true);
        clone.position.set(0, 0, 0);
        clone.traverse(o => {
          if (o.isMesh) {
            o.castShadow = true; o.receiveShadow = true;
            if (o.material && 'envMapIntensity' in o.material) o.material.envMapIntensity = 1.05;
          }
        });
        const ao = new THREE.Mesh(aoGeo, aoMat); ao.position.y = 0.03; ao.userData.noShadow = true; ao.renderOrder = 1;
        wrap.add(clone, ao);
        wrap.userData.head = clone.getObjectByName(id + '_head') || null;
        wrap.userData.body = clone.getObjectByName(id + '_body') || null;
        this.driverChars[id] = wrap;
      }
    }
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
    $('loading').classList.add('hidden'); $('startBtn').classList.remove('hidden'); $('lbBtn')?.classList.remove('hidden');
    this.lb?.refreshRemote()?.then(() => this.lb?.paintStatus());
    this.renderer.compile(this.scene, this.camera);
    if (params.has('reel')) {
      try { const m = await import('./reels.js?v=15'); this.reel = m.makeReel(params.get('reel'), this); this.reel?.begin(); } catch (e) { console.warn('reel failed', e); }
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
    if (d.model === 'hush-v2' && this.hushTpl) return buildHushModel(this.hushTpl);
    if (d.model === 'marrow-v2' && this.marrowTpl) return buildMarrowModel(this.marrowTpl);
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
  // v8: headlight beam on flat ground plane (never clips ramps) + Spotlight always created (toggled by tier.lights)
  addHeadlights(car) {
    const M = car.model, L = M.halfL;
    this.beamTex ||= (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 128; const x = c.getContext('2d');
      const g = x.createRadialGradient(32, 0, 2, 32, 0, 128); g.addColorStop(0, 'rgba(255,244,220,0.75)'); g.addColorStop(0.45, 'rgba(255,228,185,0.24)'); g.addColorStop(1, 'rgba(255,220,170,0)');
      x.fillStyle = g; x.beginPath(); x.moveTo(24, 0); x.lineTo(40, 0); x.lineTo(64, 128); x.lineTo(0, 128); x.fill(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 10.5), new THREE.MeshBasicMaterial({ map: this.beamTex, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, fog: true }));
    beam.rotation.x = -Math.PI / 2; beam.position.set(0, 0.06, L + 5.0); beam.renderOrder = 2; beam.userData.noShadow = true; beam.castShadow = false; car.flat.add(beam);
    const sp = new THREE.SpotLight(0xfff0d8, 72, 45, 0.44, 0.72, 1.5); sp.position.set(0, 0.35, L - 0.1); sp.target.position.set(0, -1.2, L + 16);
    sp.visible = this.tier.lights;
    car.body.add(sp); car.body.add(sp.target); car.headSpot = sp;
  }
  setupMatch() {
    for (const c of this.cars) c.dispose();
    this.cars = []; this.player = null;
    this.fx.reset(); this.weapons.reset(); this.pickups.reset(); this.hud.reset(); this.props.reset();
    const D = this.diff = DIFFS[this.diffName];
    const ps = this.world.spawns.find(s => s.player);
    this.makePlayer(ps);
    // rival drivers (everyone you didn't pick) + generic goons; spawn them well away from you
    // escalating waves: goons, then rivals mixed in, then the JUGGERNAUT
    const rivals = DRIVERS.filter(d => d.id !== this.driverId).sort(() => Math.random() - 0.5), goons = GOONS.slice().sort(() => Math.random() - 0.5);
    const ng = D.enemies >= 8 ? 1 : 0;
    this.waves = [
      { label: 'WAVE 1 — GOONS', goons: goons.slice(0, 3 + ng) },
      { label: 'WAVE 2 — RIVALS', rivals: rivals.slice(0, 2), goons: goons.slice(3, 5 + ng) },
      { label: 'WAVE 3 — FINAL WAVE', rivals: rivals.slice(2), goons: goons.slice(5, 6) },
    ];
    if (D.boss) this.waves.push({ label: 'BOSS — JUGGERNAUT', boss: true });
    this.wave = 0; this.waveTimer = null; this.nextWaveLabel = ''; this.waveBannerTimer = null;
    this.endTimer = null; this.endWin = false; this.stragglerTick = 0;
    this.spawnWave();
    this.score = 0; this.combo = 1; this.comboT = 0; this.comboMaxT = 8;
    this.maxCombo = 1; this.ramKills = 0; this.specialKills = 0; this.airStunts = 0; this.driftStunts = 0;
    this.lb?.resetMatchTracking(); this.lb?.cancelEntry();
    this.lb?.refreshRemote();
    this.best = +(localStorage.getItem('sy9best_' + this.diffName) || localStorage.getItem('sy9best') || 0);
    this.hitstop = 0;
    this.bossSpawned = false; this.boss = null; this.bossTimer = null;
    this.time = 0; this.camHeading = ps.heading || 0; this.camDriftX = 0;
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
    for (const c of nu) c.rush = this.time + 16; // new arrivals actively seek the player
    if (this.state === 'play' || this.state === 'countdown') { this.hud.big(w.label || `WAVE ${this.wave + 1}`, '', 1400); this.audio.play('lock'); }
  }
  addScore(pts, label) {
    this.score += pts;
    this.hud.pop(`+${pts}${label ? ' ' + label : ''}`);
    if (this.state === 'play' && !this.reel && !this.autopilot && this.lb) {
      const pass = this.lb.checkLivePass(this.score);
      if (pass) {
        this.hud.toast(pass.text, pass.color);
        this.audio.play(pass.record ? 'win' : 'pickup', pass.record ? 0.75 : 0.6);
      }
    }
  }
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
    const model = (e.model === 'juggernaut-v2' && this.juggTpl)
      ? buildJuggernautModel(this.juggTpl, len || 8.4)
      : (tpl ? buildDriverModel(tpl, e, len || (e.kind === 'truck' ? 5.6 : 4.8), true) : buildPlayerModel(null));
    const cls = GOON_CLASS[e.name] || 'bruiser', base = e.kind === 'boss' ? 'boss' : 'police', es = this.enemyStats(base);
    const c = new Car(this, { ...e, cls, model, x: spot.x, z: spot.z, heading: Math.random() * 6.28, stats: { ...es, ...applyClass({ ...STATS[base], hp: es.hp }, cls) } });
    this.cars.push(c); return c;
  }
  spawnBoss() {
    if (this.bossSpawned || !this.diff.boss) return;
    this.bossSpawned = true;
    const p = this.player.pos;
    // Dramatic mid-far spawn (90–160 m) so the boss enters the fight quickly instead of stranding 450 m away
    const dist = s => Math.hypot(s.x - p.x, s.z - p.z);
    let candidates = this.world.spawns.filter(s => !s.player && dist(s) >= 90 && dist(s) <= 165);
    if (!candidates.length) candidates = this.world.spawns.filter(s => !s.player && dist(s) > 75).sort((a, b) => dist(a) - dist(b));
    const spot = candidates[0] || this.world.spawns.find(s => !s.player);
    const b = this.boss = this.spawnEnemy(BOSS, spot, 8.4);
    b.boss = true; b.rush = Infinity;
    if (!this.reel) this.audio.music('m_boss', { fade: 0.8 });
    this.hud.big('JUGGERNAUT INCOMING', 'kill', 2600);
    this.hud.feed('<b style="color:#ff2020">JUGGERNAUT</b> has entered the city');
    this.audio.play('lock'); this.audio.play('turbo', 0.8);
  }
  onBossEnrage(b) {
    if (this.state !== 'play') return;
    this.hud.big('JUGGERNAUT OVERDRIVE!', 'kill', 1900);
    this.hud.feed('<b style="color:#ff2020">JUGGERNAUT</b> entered <b style="color:#ff9a3a">OVERDRIVE</b>!');
    this.fx.shake = Math.max(this.fx.shake, 0.85);
    this.audio.play('turbo', 0.95);
  }
  onStunt(kind, val = 0) {
    if (this.state !== 'play' || !this.player?.alive) return;
    const P = this.player;
    if (kind === 'drift') {
      this.driftStunts++;
      this.addScore(25, 'DRIFT');
      if (this.comboT > 0) this.comboT = Math.min(this.comboMaxT, this.comboT + 0.9);
    } else if (kind === 'air') {
      this.airStunts++;
      const pts = val > 1.3 ? 125 : 75;
      this.addScore(pts, val > 1.3 ? 'MEGA AIR!' : 'BIG AIR');
      P.turbo = Math.min(1, P.turbo + 0.25);
      if (this.comboT > 0) this.comboT = Math.min(this.comboMaxT, this.comboT + 1.5);
      this.audio.play('pickup', 0.5);
    }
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
    if (this.lb?.editing) { this.lb.confirmEntry(); return; }
    if (this.lbOpen) { this.openLeaderboard(false); return; }
    if (this.state === 'title') this.openSelect();
    else if (this.state === 'select') this.confirmSelect();
    else if (this.state === 'intro') this.endIntro();
    else if (this.state === 'over') this.restart();
    else if (this.paused) this.togglePause(false);
  }
  openLeaderboard(force) {
    this.lbOpen = force ?? !this.lbOpen;
    if (this.lbOpen) {
      this.lb?.renderTable($('lbModalList'));
      this.lb?.paintStatus();
      $('lbModal')?.classList.remove('hidden');
      this.audio.play('lock');
      this.lb?.refreshRemote()?.then(() => {
        if (this.lbOpen) this.lb?.renderTable($('lbModalList'));
      });
    } else {
      $('lbModal')?.classList.add('hidden');
    }
  }
  showLbToast(text, color = '#ffd84d') {
    const el = $('lbToast');
    if (!el) return;
    el.textContent = text;
    el.style.setProperty('--tc', color);
    el.classList.remove('hidden', 'on');
    void el.offsetWidth;
    el.classList.add('on');
    clearTimeout(this._lbToastT);
    this._lbToastT = setTimeout(() => { el.classList.remove('on'); el.classList.add('hidden'); }, 3400);
  }
  // ---- driver select ----
  openSelect() {
    this.paused = false; this.endTimer = null; this.openLeaderboard(false); this.lb?.cancelEntry();
    this.audio.music('m_select'); this.audio.init(); this.audio.prefetchMusic(['m_battle1', 'm_battle2']);
    if (this.touch && !params.has('nofs')) { const el = document.documentElement; (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el, { navigationUI: 'hide' })?.catch?.(() => {}); screen.orientation?.lock?.('landscape').catch(() => {}); }
    $('title').classList.add('hidden'); $('over').classList.add('hidden'); $('pause').classList.add('hidden'); $('hud').classList.add('hidden'); $('touch').classList.add('hidden');
    $('select').classList.remove('hidden');
    this.state = 'select'; this.selAngle = 0; this.showDriver();
  }
  showDriver() {
    const d = driverById(this.driverId), i = DRIVERS.indexOf(d);
    const ps = this.world.spawns.find(s => s.player);
    this.makePlayer(ps);
    for (const c of this.cars) if (!c.isPlayer) c.group.visible = false;
    // Place the full-body 3D driver standing proudly beside the front-right flank of their car
    if (this.showroomDriver) {
      while (this.showroomDriver.children.length) this.showroomDriver.remove(this.showroomDriver.children[0]);
      const drv = this.driverChars?.[d.id];
      if (drv) {
        const h = ps.heading || 0, fx = Math.sin(h), fz = Math.cos(h), rx = Math.cos(h), rz = -Math.sin(h);
        const sideDist = (this.player?.model?.halfW || 1.1) + 1.05;
        const fy = this.world.floorAt(ps.x - rx * sideDist + fx * 0.85, ps.z - rz * sideDist + fz * 0.85, 5);
        this.showroomDriver.position.set(ps.x - rx * sideDist + fx * 0.85, fy, ps.z - rz * sideDist + fz * 0.85);
        this.showroomDriver.rotation.set(0, h - 0.35, 0);
        this.showroomDriver.add(drv);
        this.showroomDriver.visible = true;
      } else this.showroomDriver.visible = false;
    }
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
    if (this.showroomDriver) this.showroomDriver.visible = false;
    $('select').classList.add('hidden');
    this.setupMatch();
    this.startIntro();
  }
  backToTitle() { if (this.state !== 'select') return; if (this.showroomDriver) this.showroomDriver.visible = false; $('select').classList.add('hidden'); $('title').classList.remove('hidden'); this.state = 'title'; this.audio.music('m_title'); }
  goToTitle() {
    this.paused = false; this.endTimer = null; this.toggleMap(false); this.openLeaderboard(false); this.lb?.cancelEntry();
    if (this.showroomDriver) this.showroomDriver.visible = false;
    $('pause').classList.add('hidden'); $('over').classList.add('hidden'); $('hud').classList.add('hidden'); $('touch').classList.add('hidden'); $('select').classList.add('hidden');
    $('title').classList.remove('hidden');
    this.setupMatch();
    this.state = 'title';
    this.audio.music('m_title');
  }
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
  }
  start() {
    if (this.showroomDriver) this.showroomDriver.visible = false;
    this.openLeaderboard(false); this.lb?.cancelEntry();
    this.audio.init(); $('select').classList.add('hidden'); $('introSkip').classList.add('hidden');
    if (this.touch && !params.has('nofs')) { const el = document.documentElement; (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el, { navigationUI: 'hide' })?.catch?.(() => {}); screen.orientation?.lock?.('landscape').catch(() => {}); }
    $('title').classList.add('hidden'); $('over').classList.add('hidden'); $('pause').classList.add('hidden');
    $('hud').classList.remove('hidden'); if (this.touchUI) { $('touch').classList.remove('hidden'); this.touchUI.home(); }
    this.state = 'countdown'; this.countdown = 3.0; this.lastCount = 4; this.paused = false;
    if (!this.reel) { const k = +(localStorage.getItem('sy9bt') || 0); localStorage.setItem('sy9bt', k + 1); this.audio.music(k % 2 ? 'm_battle2' : 'm_battle1'); this.audio.prefetchMusic(['m_boss', 'm_win', 'm_lose']); } // battle tracks rotate per match
  }
  restart() { this.setupMatch(); this.start(); this.countdown = 1.5; this.lastCount = 2; }
  resetPlayer() { if (this.state === 'play' && this.player?.alive) { this.player.resetCar(); this.player.stuckT = 0; } }

  onKill(victim, killer, src = null) {
    const k = killer ? `<b style="color:${killer.color}">${killer.name}</b>` : (src === 'barrel' ? '<b style="color:#ff8a3a">BARREL BLAST</b>' : '<b>THE ARENA</b>');
    this.hud.feed(`${k} wrecked <b style="color:${victim.color}">${victim.name}</b>`);
    if (killer === this.player) {
      const P = this.player;
      this.combo = this.comboT > 0 ? Math.min(5, this.combo + 1) : 1;
      this.comboT = this.comboMaxT;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      let pts = (victim.boss ? 1000 : victim.rival ? 250 : 150) * this.combo, tags = [];
      if (P.mode !== 'drive' || !P.onGround) { pts += 150; tags.push('AIRBORNE'); }
      if (P.turboOn) { pts += 50; tags.push('BOOST'); }
      if (src === 'ram') { pts += 75; tags.push('RAM KILL'); this.ramKills++; }
      else if (src === 'special') { pts += 60; tags.push('SPECIAL'); this.specialKills++; }
      else if (src === 'barrel') { pts += 100; tags.push('BOOM!'); }
      this.addScore(pts, (this.combo > 1 ? `x${this.combo} ` : '') + tags.join(' '));
      this.hud.big(`${victim.name} DESTROYED`, 'kill', 1400);
      this.hud.hitMark('kill');
      this.input.rumble(0.8, 250);
      if (!this.reel) this.hitstop = 0.09;
      this.fx.shake = Math.max(this.fx.shake, 0.9);
      P.turbo = Math.min(1, P.turbo + 0.35);
      // Aggressive kill salvage: small armor & MG top-up keeps the combat loop flowing
      const heal = victim.boss ? 40 : victim.rival ? 18 : 12;
      const prevHp = P.hp;
      P.hp = Math.min(P.stats.hp, P.hp + heal);
      P.mg = Math.min(500, P.mg + 30);
      if (P.hp - prevHp >= 1 && !victim.boss) this.hud.toast(`+${Math.round(P.hp - prevHp)} SALVAGE · +30 MG`, '#7dffb8');
    }
    if (victim === this.player) {
      this.input.rumble(1, 600);
      this.endTimer = 1.2; this.endWin = false;
    } else if (this.state === 'play' && !this.reel) {
      const left = this.cars.filter(c => !c.isPlayer && c.alive).length;
      if (left === 0 && this.waveTimer == null && this.endTimer == null) {
        if (this.wave + 1 < this.waves.length) {
          this.waveTimer = 3.4;
          this.nextWaveLabel = this.waves[this.wave + 1]?.label || `WAVE ${this.wave + 2}`;
          this.addScore(250 * (this.wave + 1), 'WAVE CLEAR');
          const P = this.player;
          P.hp = Math.min(P.stats.hp, P.hp + P.stats.hp * 0.35);
          P.missiles = Math.max(P.missiles, 4);
          P.mg = Math.max(P.mg, 200);
          P.turbo = 1;
          this.waveBannerTimer = 0.55;
          this.hud.toast('RESTOCKED: +35% ARMOR · FULL TURBO · AMMO', '#7dffb8');
          this.audio.play('pickup', 0.85);
        } else {
          this.endTimer = 1.8; this.endWin = true;
        }
      }
    }
  }
  gameOver(win) {
    if (this.state === 'over') return;
    if (!win && this.player.alive) return;
    this.state = 'over'; this.endTimer = null; this.toggleMap(false);
    $('overTitle').innerHTML = `<span>${win ? 'VICTORY' : 'WRECKED'}</span>`;
    $('overTitle').className = 'logo' + (win ? '' : ' lose');
    const t = this.time;
    if (win) this.score += Math.round(this.player.hp) * 5;
    const bestKey = 'sy9best_' + this.diffName;
    const best = this.score > this.best;
    if (best) { this.best = this.score; localStorage.setItem(bestKey, this.score); localStorage.setItem('sy9best', Math.max(this.score, +(localStorage.getItem('sy9best') || 0))); }
    const rank = win ? (this.score >= 5200 ? 'S' : this.score >= 3400 ? 'A' : this.score >= 2200 ? 'B' : 'C') : (this.wave >= 2 ? 'B' : 'C');
    const rEl = $('overRank');
    if (rEl) { rEl.textContent = rank; rEl.className = 'rank-' + rank; }
    const gEl = $('overGrid');
    const timeStr = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
    const dObj = driverById(this.driverId), dName = dObj.name;
    if (gEl) {
      gEl.innerHTML = [
        ['SCORE', `${this.score}${best ? ' ★' : ''}`],
        ['BEST (' + this.diff.name + ')', `${this.best}`],
        ['WAVE', `${Math.min(this.wave + 1, this.waves.length)}/${this.waves.length}`],
        ['KILLS', `${this.player.kills}`],
        ['MAX COMBO', `x${this.maxCombo}`],
        ['TIME', timeStr],
      ].map(([k, v]) => `<div class="ostat"><span>${k}</span><b>${v}</b></div>`).join('');
    }
    $('overStats').textContent = (win ? `LAST CAR STANDING · ${dName}` : `YOUR RIDE IS SCRAP · ${dName}`) + (best ? ' · NEW BEST!' : '');
    const official = !this.autopilot && !this.reel && !params.has('rec');
    const runData = {
      score: this.score,
      driver: dName,
      color: dObj.color,
      diff: this.diff.name,
      car: this.driverId,
      difficulty: this.diffName,
      kills: this.player.kills,
      badge: win ? 'WIN' : 'W' + Math.min(this.wave + 1, this.waves.length),
      official: true,
    };
    const startEntry = () => {
      if (this.state !== 'over') return;
      this.lb?.beginEntry($('overEntry'), $('overBoard'), runData, (res, note) => {
        this.audio.play(res.rank === 1 ? 'win' : 'lock');
        this.showLbToast(note, res.rank === 1 ? '#ffd84d' : '#5ee0ff');
      });
    };
    if (official) {
      // Refresh the global board before qualifying; netboard times out quickly so this never hangs the over screen.
      Promise.resolve(this.lb?.refreshRemote()).then(startEntry, startEntry);
    } else {
      this.lb?.cancelEntry();
      this.lb?.renderTable($('overBoard'), null);
      const entry = $('overEntry');
      if (entry) {
        entry.classList.remove('hidden');
        entry.innerHTML = '<div class="lbEntryHead">DEMO / AUTOPILOT — SCORE NOT SAVED</div>';
      }
    }
    $('hud').classList.add('hidden'); $('over').classList.remove('hidden'); $('touch').classList.add('hidden');
    this.audio.play(win ? 'win' : 'lose'); if (!this.reel) this.audio.music(win ? 'm_win' : 'm_lose', { loop: false });
  }
  togglePause(force) {
    if (this.state !== 'play' && this.state !== 'countdown') return;
    this.paused = force ?? !this.paused;
    $('pause').classList.toggle('hidden', !this.paused);
  }

  setupUI() {
    $('startBtn').onclick = () => this.openSelect();
    if ($('lbBtn')) $('lbBtn').onclick = e => { e.stopPropagation(); this.openLeaderboard(true); };
    if ($('lbCloseBtn')) $('lbCloseBtn').onclick = () => this.openLeaderboard(false);
    $('title').addEventListener('pointerup', e => { if (this.state === 'title' && this.touch && !e.target.closest('#diffSel, #lbBtn')) this.openSelect(); });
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
    if ($('pauseDriverBtn')) $('pauseDriverBtn').onclick = () => this.openSelect();
    if ($('pauseTitleBtn')) $('pauseTitleBtn').onclick = () => this.goToTitle();
    if ($('overDriverBtn')) $('overDriverBtn').onclick = () => this.openSelect();
    if ($('overTitleBtn')) $('overTitleBtn').onclick = () => this.goToTitle();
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
    const info = this.weapons.findTargetInfo
      ? this.weapons.findTargetInfo(p.pos, fwd, p, 0.8, 120)
      : { target: this.weapons.findTarget(p.pos, fwd, p, 0.8, 120), blocked: false, dot: 0 };
    if (info.target && !info.blocked && info.target !== p.aimTarget) this.audio.play('lock');
    p.aimTarget = info.target;
    p.aimBlocked = !!info.blocked;
    p.aimLead = !!(info.target && !info.blocked && info.dot > 0.975);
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
    // half-res bloom on ALL tiers: softer neon glow + major GPU savings
    this.bloom.setSize(Math.max(1, Math.round(w * this.pixelRatio * 0.5)), Math.max(1, Math.round(h * this.pixelRatio * 0.5)));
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
      cam.position.set(Math.sin(a) * 230, 115, Math.cos(a) * 230); this.camLook.set(0, 0, 0); cam.lookAt(this.camLook); return;
    }
    if (this.state === 'select') { // showroom orbit framing both car and standing driver cleanly clear of left UI card
      this.selAngle = (this.selAngle || 0) + dt * 0.28;
      const a = this.selAngle + p.heading - 0.45;
      const cx = this.showroomDriver?.visible ? (p.pos.x * 0.65 + this.showroomDriver.position.x * 0.35) : p.pos.x;
      const cz = this.showroomDriver?.visible ? (p.pos.z * 0.65 + this.showroomDriver.position.z * 0.35) : p.pos.z;
      const rx = Math.cos(a), rz = -Math.sin(a);
      cam.position.set(cx + Math.sin(a) * 8.1 - rx * 1.15, p.pos.y + 2.2, cz + Math.cos(a) * 8.1 - rz * 1.15);
      this.camLook.set(cx - rx * 1.35, p.pos.y + 1.0, cz - rz * 1.35);
      cam.lookAt(this.camLook);
      if (this.showroomDriver?.visible && this.showroomDriver.children[0]) {
        const drv = this.showroomDriver.children[0], t = this.clockT;
        if (drv.userData.body) drv.userData.body.scale.y = 1 + Math.sin(t * 2.2) * 0.012;
        if (drv.userData.head) { drv.userData.head.rotation.y = Math.sin(t * 0.85) * 0.18; drv.userData.head.rotation.z = Math.sin(t * 1.1) * 0.04; }
        drv.rotation.z = Math.sin(t * 1.1) * 0.012;
      }
      return;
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
    let dist = 9 + sp * 0.055 - (p.turboOn ? 0.65 : 0), hgt = 3.55 + sp * 0.018 - (p.turboOn ? 0.22 : 0);
    if (this.touch) { dist += 1; hgt += 0.6; }
    if (this.vh > this.vw * 1.2) { dist += 4.5; hgt += 3.2; } // tall (9:16 capture) view: pull back and up so the fight fits
    if (!p.alive) { dist = 14 + Math.min(10, p.deadTime * 3); hgt = 7; }
    const dir = back ? -1 : 1;
    // subtle lateral drift sway so powerslides feel kinetic
    const targetDrift = p.drifting && !back ? Math.max(-1.2, Math.min(1.2, (p.vrCached || 0) * 0.12)) : 0;
    this.camDriftX += (targetDrift - this.camDriftX) * Math.min(1, dt * 5);
    const rx = Math.cos(this.camHeading), rz = -Math.sin(this.camHeading);
    const want = this._v2.copy(p.pos).addScaledVector(f, -dist * dir);
    want.x += rx * this.camDriftX; want.z += rz * this.camDriftX;
    want.y += hgt;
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
    if (sh > 0) {
      const ct = this.clockT;
      cam.position.x += (Math.sin(ct * 53) * 0.6 + Math.sin(ct * 97) * 0.4) * sh * 0.45;
      cam.position.y += (Math.cos(ct * 47) * 0.6 + Math.sin(ct * 83) * 0.4) * sh * 0.45;
      cam.rotation.z += Math.sin(ct * 61) * sh * 0.032;
    }
    const fov = this.baseFov + Math.min(1, sp / 45) * 8 + (p.turboOn ? 6 : 0);
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 4); cam.updateProjectionMatrix(); this.fx.setScale(this.vh * this.pixelRatio / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2))); }
    this.vignette.uniforms.aberr.value = (p.turboOn ? 0.005 : 0) + Math.min(0.007, sh * 0.0055);
  }

  step(dt) {
    if (this.state === 'intro') { this.introT += dt; if (this.introT >= INTRO_SEG * (INTRO.length - 1)) this.endIntro(); }
    if (this.state === 'countdown') {
      this.countdown -= dt;
      const n = Math.ceil(this.countdown);
      if (n !== this.lastCount && n > 0) { this.lastCount = n; this.hud.big(String(n), '', 700); this.audio.play('beep'); }
      if (this.countdown <= 0) {
        this.state = 'play';
        this.hud.big('WRECK EM!', '', 900);
        this.audio.play('go');
        if (!this.reel && this.waves?.[0]?.label) this.hud.toast(this.waves[0].label, '#9fdcff');
      }
    }
    if (this.reel) this.reel.update(dt);
    if (this.state === 'play') {
      this.time += dt;
      if (!this.autopilot) this.updatePlayerInput(dt);
      // Simulation-clock timers (pause-safe and deterministic for ?rec=1)
      if (this.waveBannerTimer != null && (this.waveBannerTimer -= dt) <= 0) { this.waveBannerTimer = null; this.hud.big('WAVE CLEAR', '', 1500); }
      if (this.waveTimer != null && (this.waveTimer -= dt) <= 0) { this.waveTimer = null; this.nextWaveLabel = ''; this.wave++; this.spawnWave(); }
      if (this.endTimer != null && (this.endTimer -= dt) <= 0) { const win = this.endWin; this.endTimer = null; this.gameOver(win); }
      // Slow combo decay slightly while travelling between distant fights
      if (this.comboT > 0) {
        let near = false;
        const pp = this.player?.pos;
        if (pp) for (const c of this.cars) if (!c.isPlayer && c.alive && Math.hypot(c.pos.x - pp.x, c.pos.z - pp.z) < 95) { near = true; break; }
        this.comboT -= dt * (near ? 1 : 0.55);
        if (this.comboT <= 0) { this.comboT = 0; this.combo = 1; }
      }
      // Straggler anti-stall: keep final 1–2 wave enemies actively hunting instead of wandering across the 560 m map
      if (!this.reel && (this.stragglerTick += dt) > 1.2) {
        this.stragglerTick = 0;
        const alive = this.cars.filter(c => !c.isPlayer && c.alive);
        if (alive.length > 0 && alive.length <= 2 && this.player?.alive) {
          const pp = this.player.pos;
          for (const c of alive) {
            if (Math.hypot(c.pos.x - pp.x, c.pos.z - pp.z) > 115 && (!c.rush || c.rush <= this.time)) c.rush = this.time + 16;
          }
        }
      }
    } else if (this.player) { this.input.poll(); const i = this.player.input; i.throttle = i.steer = 0; i.mg = i.missile = i.special = i.turbo = false; }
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
          if (a.ritesT > 0 || b.ritesT > 0) for (const [x, y] of [[a, b], [b, a]]) if (x.ritesT > 0) { y.damage(30 + sp * 1.5, x, p, 0.3, 'special'); y.burning = Math.max(y.burning, 3); y.burnBy = x; y.launch(5 / Math.sqrt(y.stats.mass), 3, this._v2.set(nz, 0, -nx)); }
          const ca = CLASSES[a.cls] || CLASSES.bruiser, cb = CLASSES[b.cls] || CLASSES.bruiser; // class ram contest
          const cap = c => c.stats.hp * 0.34; // one ram can't take more than about a third of a bar (no one-shots)
          const dmgToB = Math.min(cap(b), base * (aAgg / (aAgg + bAgg)) * 1.3 * ma * ca.ramDmg * cb.ramTaken * (b.isPlayer ? this.diff.ram : 1));
          const dmgToA = Math.min(cap(a), base * (bAgg / (aAgg + bAgg)) * 1.3 * mb * cb.ramDmg * ca.ramTaken * (a.isPlayer ? this.diff.ram : 1));
          const bWasAlive = b.alive, aWasAlive = a.alive;
          b.damage(dmgToB, a, p, 0.2, 'ram');
          a.damage(dmgToA, b, p, 0.2, 'ram');
          this.fx.sparks(p, 20); this.audio.play('crash', this.volAt(p));
          // Reward heavy player rams with impact juice, special charge, and combo extension
          const playerHitEnemy = (a.isPlayer && bWasAlive && dmgToB > 18) || (b.isPlayer && aWasAlive && dmgToA > 18);
          if (playerHitEnemy && this.state === 'play') {
            const P = this.player;
            if (!this.reel) this.hitstop = Math.max(this.hitstop, 0.04);
            this.addScore(sp > 22 ? 100 : 50, sp > 22 ? 'T-BONE!' : 'RAM!');
            P.spCharge = Math.min(1, P.spCharge + 0.1);
            if (this.comboT > 0) this.comboT = Math.min(this.comboMaxT, this.comboT + 1.5);
          }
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

  // cheaper distant cars: no shadow casting past 60 m, never cast shadows from transparent glow/beam/decal quads
  lodCars() {
    const cp = this.camera.position, far = (this.world.drawDist || 400) * 0.85;
    for (const c of this.cars) {
      const d = c.pos.distanceTo(cp), lv = d > far ? 3 : d > 110 ? 2 : d > 60 ? 1 : 0;
      if (c.lod === lv) continue; c.lod = lv;
      c._meshes ||= (() => { const a = []; c.group.traverse(o => { if (o.isMesh) a.push(o); }); return a; })();
      for (const m of c._meshes) m.castShadow = lv === 0 && !m.userData.noShadow;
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
      if ((this.cullN = (this.cullN || 0) + 1) % 6 === 0) {
        this.world.cull(this.camera.position);
        this.lodCars();
        if (this.tier.lights && this.player) this.props.nearLamps?.(this.player.pos, this.lampLights, this.world.fireSpots, this.world.tunnelLights, this.clockT);
      }
      if (this.player) {
        this.updateCamera(dt);
        this.updateAtmosphere(dt);
        const focus = (this.state === 'title' || this.state === 'intro') ? this.camLook : this.player.pos;
        this.updateSunShadow(focus);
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
    if (this.sky.material.uniforms?.uTime) this.sky.material.uniforms.uTime.value = this.clockT;
    if (!render) return;
    this.renderer.info.reset();
    const R = Math.random; Math.random = RAND0;
    if (this.tier.bloom) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
    Math.random = R;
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
