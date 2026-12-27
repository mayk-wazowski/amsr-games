// Smile Perfect's 3D side: the customer's face, the trip into the mouth, and the cleaning itself.
// React only sends it taps and tool choices, and shows the state it reports back.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { grainTexture } from '../ear/canal.js';
import { Touch } from '../touch.js';
import { warmUp } from '../warm.js';
import { makeTools as makeEarTools } from '../ear/tools3d.js';
import { rng, clamp, smooth } from '../ear/noise.js';
import { HeadStage } from './head.js';
import { makeTeeth, toothPoint, toothNormal, archAt, Paint, teethGeometry, teethMaterial, gumGeometry, gumMaterial, faceMaterial, tongueGeometry, faceGeometry, drapeGeometry, makeThroat } from './mouth.js';
import { TartarSet, LOOKS, makeFood, pickFood, makeSurprises, makeSmileTools } from './tartar.js';
import { KINDS, STAGES, STAGE_INFO, FREE_MAX, pickSurprise } from './cases.js';

const damp = THREE.MathUtils.damp;
const lerp = THREE.MathUtils.lerp;
const TONES = { light: '#f0c9b0', 'light-medium': '#e6b697', 'medium-light': '#e2b08e', medium: '#d9a27e', tan: '#c98f68', 'medium-deep': '#b67c57', deep: '#8a573b' };
/** Per step: how much of the mouth is in view (in centimetres) and how high the camera sits. */
const VIEW = { scrape: [3.3, 0], food: [3.3, 0], polish: [4.3, 0], rinse: [6.0, 1.0], suction: [7.2, 3.4], done: [7.4, 0.2] };
const POOL_LOW = -3.0;
const POOL_HIGH = -1.62;
const BUBBLES = 420;
const DROPS = 260;
const DUST = 150;
const PUFFS = 8;
const HIDDEN = ['gold', 'popcorn']; // these two are not inside the big piece

/** How each kind sounds. bed: the quiet loop under the hook. grain: the small pops in it, one every so many centimetres.
 *  crack: the lines jump further. off: the piece comes loose. rest: what is left of it lands. Each with its speed. */
const VOICES = {
  crusty: { bed: 'strip_peel_loop', bedRate: 1, level: 0.74, grain: 'strand_pull', grainRate: 1.05, every: 0.55, crack: 'smile_crack', crackRate: 1.12, off: 'smile_crunch', offRate: 1, rest: 'smile_crumbs' },
  coffee: { bed: 'strip_peel_loop', bedRate: 1.1, level: 0.6, grain: 'pore_tick', grainRate: 0.78, grainUp: 1.2, every: 0.42, crack: 'smile_crack', crackRate: 1.22, off: 'smile_flake', offRate: 1, offUp: 1.25, rest: 'smile_crumbs' },
  plaque: { bed: 'stretch_loop', bedRate: 0.92, level: 0.7, grain: 'squeeze_bit', grainRate: 1.1, every: 0.5, crack: 'wet_tail', crackRate: 1.2, off: 'smile_cream', offRate: 1, rest: 'wet_tail' },
  boulder: { bed: 'strip_peel_loop', bedRate: 0.76, level: 0.72, grain: 'strand_pull', grainRate: 0.7, every: 0.66, crack: 'smile_crack', crackRate: 0.78, off: 'smile_rock', offRate: 0.92, rest: 'smile_crumbs' },
  candy: { bed: 'strip_peel_loop', bedRate: 1.04, level: 0.62, grain: 'pore_tick', grainRate: 0.95, every: 0.46, crack: 'pop_small', crackRate: 0.86, off: 'smile_candy', offRate: 1, rest: 'smile_crumbs' },
  honey: { bed: 'stretch_loop', bedRate: 1.1, level: 0.66, grain: 'strand_pull', grainRate: 1.12, every: 0.6, crack: 'smile_crack', crackRate: 1, off: 'smile_honey', offRate: 1, rest: 'smile_crumbs' },
  stone: { bed: 'strip_peel_loop', bedRate: 0.86, level: 0.7, grain: 'strand_pull', grainRate: 0.82, every: 0.6, crack: 'smile_crack', crackRate: 0.9, off: 'smile_rock', offRate: 1.06, rest: 'smile_crumbs' },
};
/** Food: the loop while it is pulled, the little slips in it, and how it comes out. */
const FOOD_VOICES = {
  leaf: { bed: 'stretch_loop', bedRate: 1.12, level: 0.65, slip: 'stretch_bit', slipRate: 1.08, off: 'smile_leaf' },
  hull: { bed: 'strip_peel_loop', bedRate: 1.05, level: 0.55, slip: 'strand_pull', slipRate: 1.05, off: 'smile_hull' },
  seed: { bed: 'squeeze_loop', bedRate: 1.3, level: 1, slip: 'pore_tick', slipRate: 0.8, off: 'smile_seed' },
  berry: { bed: 'stretch_loop', bedRate: 0.85, level: 0.85, slip: 'squeeze_bit', slipRate: 0.95, off: 'smile_berry' },
};
const TAP_RATE = { scaler: 1.1, tweezers: 1.2, polish: 0.8, rinse: 1, suction: 0.86 };

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

function sprite(draw) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  draw(c.getContext('2d'));
  return new THREE.CanvasTexture(c);
}
const dropTexture = () =>
  sprite((g) => {
    const r = g.createRadialGradient(26, 24, 2, 32, 32, 30);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.35, 'rgba(225,245,250,0.6)');
    r.addColorStop(1, 'rgba(200,235,245,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  });
const glintTexture = () =>
  sprite((g) => {
    g.fillStyle = '#fff';
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const r = i % 2 ? 4.5 : 31;
      g.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r);
    }
    g.fill();
  });

export class SmileEngine {
  /** onState(patch): stage, progress, tool... onEvent(name, data): ouch, pop, done... fx: sounds. */
  constructor(canvas, { onState, onEvent, fx, reduceMotion = false, lite = false }) {
    this.canvas = canvas;
    this.onState = onState;
    this.onEvent = onEvent;
    this.fx = fx;
    this.touch = new Touch(fx);
    this.reduceMotion = reduceMotion;
    this.lite = lite; // phones: cheaper surfaces, and shadows drawn every other frame
    this.shadowEvery = lite ? 2 : 1;
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.gl.toneMapping = THREE.NeutralToneMapping;
    this.gl.toneMappingExposure = 1.05;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.gl.shadowMap.autoUpdate = false;
    canvas.addEventListener('webglcontextlost', (this.onLost = () => !this.disposed && this.onEvent('lost')));
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.03, 80);
    this.ray = new THREE.Raycaster();
    this.mode = 'head';
    this.time = 0;
    this.pointer = { x: 0, y: 0, down: false, dx: 0, dy: 0, inside: false, touch: false };
    this.last = {};
    this.zoom = 0;
    this.focus = new THREE.Vector3();
    this.width = 7;
    this.high = 0;
    this.tool = 'scaler';
    this.tip = new THREE.Vector3(0, 0, 3);
    this.dprMax = Math.min(window.devicePixelRatio || 1, 1.75);
    this.dpr = Math.min(this.dprMax, 1.5);
    this.frames = [];
    this.disposed = false;
  }

  // ---------------------------------------------------------------- setup

  async load(onProgress) {
    // lets the loading bar move, and stops here if the player already left
    const breathe = () => new Promise((r, no) => setTimeout(() => (this.disposed ? no(new Error('left')) : r()), 0));
    const pm = new THREE.PMREMGenerator(this.gl);
    this.env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    this.headStage = new HeadStage(this.gl, this.env, this.reduceMotion, this.lite);
    onProgress?.(0.1);
    await breathe();
    this.grain = { soft: grainTexture({ freq: 5, strength: 0.7, seed: 3 }), rough: grainTexture({ freq: 6, strength: 1.0, seed: 17 }) };
    onProgress?.(0.25);
    await breathe();
    this._buildMouth();
    onProgress?.(0.45);
    await breathe();
    this._buildExtras();
    onProgress?.(0.6);
    await breathe();
    if (this.lite) this._lighten();
    this._prepare({ kind: 'crusty', surprise: null, seed: 7, lengthMm: 10 }, TONES.medium);
    onProgress?.(0.75);
    await breathe();
    await this._warm(breathe, (k) => onProgress?.(0.75 + k * 0.2));
    onProgress?.(0.95);
    this.resize();
  }

  /** Drops the surface effects that cost a phone the most and show the least on a small screen. */
  _lighten() {
    this.scene.traverse((o) => o.material && 'sheen' in o.material && (o.material.sheen = 0));
    for (const m of [this.face, this.tongue]) m.material.clearcoat = 0;
    this.tongue.material.roughness = 0.42;
    this.drape.castShadow = false;
  }

  /** Builds every shader and sends every texture to the graphics chip now, so no tool stutters on first use. */
  async _warm(breathe, onStep) {
    const samples = Object.keys(LOOKS).map((k) => this.tartar.make(k, 0));
    const bits = ['leaf', 'hull', 'seed', 'berry'].map((k) => this.food.make(k));
    this.scene.add(...samples, ...bits);
    this.camera.position.set(0, 0, 14);
    try {
      await warmUp(this.gl, this.scene, this.camera, breathe, onStep);
    } finally {
      this.scene.remove(...samples, ...bits);
    }
  }

  _buildMouth() {
    const s = (this.scene = new THREE.Scene());
    s.background = new THREE.Color('#2b5b56');
    s.environment = this.env;
    s.environmentIntensity = 0.42;
    s.add(new THREE.HemisphereLight('#fff1e6', '#8a3a32', 0.5));
    s.add(this.camera);
    const lamp = new THREE.SpotLight('#fff4e6', 520, 40, 0.5, 0.7, 2);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(1024, 1024);
    lamp.shadow.camera.near = 4;
    lamp.shadow.camera.far = 30;
    lamp.shadow.bias = -0.0006;
    lamp.shadow.normalBias = 0.03;
    lamp.shadow.radius = 4;
    lamp.position.set(2.6, 5.2, 13);
    lamp.target.position.set(0, -0.2, -1);
    s.add(lamp, lamp.target);
    const fill = new THREE.DirectionalLight('#d8ecff', 0.55);
    fill.position.set(-5, 1, 9);
    s.add(fill);
    // warm light from deep inside, as if it came through the cheeks
    const glow = new THREE.PointLight('#ff6a50', 9, 9, 1.6);
    glow.position.set(0, 0.3, -4.2);
    s.add(glow);

    const add = (geo, mat, shadow = true) => {
      const m = new THREE.Mesh(geo, mat);
      m.receiveShadow = true;
      m.castShadow = shadow;
      s.add(m);
      return m;
    };
    this.paint = new Paint();
    this.teethMat = teethMaterial(this.paint);
    const empty = () => new THREE.BufferGeometry();
    this.teethMesh = add(empty(), this.teethMat);
    this.goldMesh = add(empty(), new THREE.MeshPhysicalMaterial({ color: '#f0b429', metalness: 1, roughness: 0.16, clearcoat: 1, envMapIntensity: 2, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.gumMat = gumMaterial(this.grain.soft, !this.lite);
    this.gums = ['upper', 'lower'].map((which) => {
      const m = add(empty(), this.gumMat);
      m.userData.which = which;
      return m;
    });
    const wet = { vertexColors: true, clearcoat: 0.7, clearcoatRoughness: 0.25, normalMap: this.grain.soft, envMapIntensity: 0.4 };
    this.tongue = add(tongueGeometry(), new THREE.MeshPhysicalMaterial({ ...wet, roughness: 0.55, normalScale: new THREE.Vector2(0.9, 0.9), sheen: 0.4, sheenColor: new THREE.Color('#ff9c90'), emissive: new THREE.Color('#5a1010'), emissiveIntensity: 0.15 }));
    this.tongue.position.set(0, -2.1, -3.5);
    this.face = add(empty(), faceMaterial(this.grain.soft, !this.lite));
    this.drape = add(drapeGeometry(), new THREE.MeshPhysicalMaterial({ color: '#9ccbc0', roughness: 0.95, normalMap: this.grain.rough, normalScale: new THREE.Vector2(0.35, 0.35), sheen: 0.5, sheenColor: new THREE.Color('#d8fff4'), side: THREE.DoubleSide }));

    s.add(makeThroat());

    // simple copies that are only used to find what the player points at
    const plain = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    this.aimTeeth = new THREE.Mesh(empty(), plain);
    this.aimGums = [new THREE.Mesh(empty(), plain), new THREE.Mesh(empty(), plain)];

    const pool = new THREE.CircleGeometry(1, 72).rotateX(-Math.PI / 2);
    this.poolMat = new THREE.MeshPhysicalMaterial({ color: '#3fb4d4', emissive: new THREE.Color('#1f8fb4'), emissiveIntensity: 0.35, roughness: 0.08, clearcoat: 1, transparent: true, opacity: 0.68, envMapIntensity: 0.6, normalMap: this.grain.soft, normalScale: new THREE.Vector2(0.25, 0.25), depthWrite: false });
    this.pool = add(pool, this.poolMat, false);
    this.pool.scale.set(2.3, 1, 2.5);
    this.pool.position.set(0, POOL_LOW, -2.9);
    this.pool.visible = false;
  }

  _buildExtras() {
    const s = this.scene;
    this.tartar = new TartarSet(this.grain.rough);
    this.food = makeFood();
    this.bitsGroup = new THREE.Group();
    s.add(this.bitsGroup);
    this.pieces = [];
    this.bits = [];
    this.surprises = makeSurprises();
    this.trophy = new THREE.Group();
    Object.values(this.surprises).forEach((g) => this.trophy.add(g));
    s.add(this.trophy);

    // scraper and polisher are new; tweezers, water and suction are Ear Perfect's
    const shared = makeEarTools();
    const steel = shared.pick.children[0].material;
    this.tools = { ...makeSmileTools(steel), tweezers: shared.tweezers, rinse: shared.rinse, suction: shared.suction };
    this.tools.rinse.scale.setScalar(1.7);
    this.tools.suction.scale.setScalar(1.9);
    Object.values(this.tools).forEach((t) => s.add(t));

    this.cue = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.36, 44), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, depthTest: false, depthWrite: false, toneMapped: false }));
    this.cue.renderOrder = 20;
    s.add(this.cue);

    const many = (geo, mat, n) => {
      const m = new THREE.InstancedMesh(geo, mat, n);
      m.frustumCulled = false;
      s.add(m);
      return m;
    };
    this.foam = many(new THREE.SphereGeometry(1, 10, 7), new THREE.MeshPhysicalMaterial({ color: '#e4fbf3', roughness: 0.18, clearcoat: 1, transparent: true, opacity: 0.8, envMapIntensity: 0.8 }), BUBBLES);
    this.bubbles = Array.from({ length: BUBBLES }, () => ({ on: false, k: 0, size: 0, p: new THREE.Vector3(), slide: 0 }));
    this.bubbleNext = 0;
    this.dust = many(this.tartar.crumbs.crusty, this.tartar.mats.crusty, DUST);
    this.dustBits = Array.from({ length: DUST }, () => ({ life: 0, size: 0, p: new THREE.Vector3(), v: new THREE.Vector3() }));
    this.dustNext = 0;
    const points = (n, mat) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3).fill(-60), 3));
      const m = new THREE.Points(g, mat);
      m.frustumCulled = false;
      s.add(m);
      return m;
    };
    this.water = points(DROPS, new THREE.PointsMaterial({ map: dropTexture(), size: 0.26, transparent: true, depthWrite: false, opacity: 0.85 }));
    this.waterBits = Array.from({ length: DROPS }, () => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3() }));
    this.waterNext = 0;
    // a little cloud of powder where a piece breaks off
    const cloud = dropTexture();
    this.puffs = Array.from({ length: PUFFS }, () => {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloud, transparent: true, depthWrite: false, opacity: 0 }));
      m.visible = false;
      m.userData = { t: 1, size: 1 };
      s.add(m);
      return m;
    });
    this.puffNext = 0;
    const glint = glintTexture();
    this.glints = Array.from({ length: 7 }, () => {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: glint, transparent: true, depthTest: false, blending: THREE.AdditiveBlending, toneMapped: false }));
      m.visible = false;
      m.renderOrder = 21;
      m.userData = { t: 9, from: 0 };
      s.add(m);
      return m;
    });
  }

  // ---------------------------------------------------------------- customer

  async showCustomer(customer) {
    await this.headStage.show(customer, this.camera);
    if (!this.disposed && this.headStage.customerId === customer.id) this.onEvent('customerReady', customer.id);
  }

  flyIn() {
    this.mode = 'head';
    return this.headStage.fly();
  }

  showHead(happy = false) {
    this.headStage.trip = null;
    this.headStage.happy = happy;
    this.mode = 'head';
    this._stopLoops();
  }

  // ---------------------------------------------------------------- one mouth

  _prepare(def, tone) {
    this.def = def;
    this.kind = KINDS[def.kind];
    const r = rng(def.seed + 3);
    const teeth = (this.teeth = makeTeeth(def.seed));
    // a gold tooth replaces one near the front; it stays hidden under tartar and stain
    const goldSide = r() < 0.5 ? -1 : 1;
    this.gold = def.surprise === 'gold' ? teeth.find((t) => t.which === 'upper' && t.i === 2 && t.side === goldSide) : null;
    const swap = (mesh, geo) => {
      mesh.geometry.dispose();
      mesh.geometry = geo;
    };
    swap(this.teethMesh, teethGeometry(teeth));
    swap(this.aimTeeth, teethGeometry(teeth, false));
    swap(this.goldMesh, teethGeometry(this.gold ? [this.gold] : [], true));
    this.goldMesh.visible = false;
    ['upper', 'lower'].forEach((which, i) => {
      swap(this.gums[i], gumGeometry(teeth, which, def.seed % 23));
      swap(this.aimGums[i], gumGeometry(teeth, which, def.seed % 23, false));
    });
    swap(this.face, faceGeometry(tone, def.seed % 19));
    this.paint.reset(teeth, this.kind.stain, def.seed);
    this.teethMat.userData.stain.value.set(LOOKS[def.kind].stain);
    this.teethMat.userData.white.value = 0;
    this.white = 0;
    this._dustLook(def.kind);

    this._placeTartar(r);
    this._placeFood(r);

    for (const b of [...this.dustBits, ...this.waterBits]) b.life = 0;
    this.bubbles.forEach((b) => (b.on = false));
    this.glints.forEach((g) => (g.visible = false));
    this.puffs.forEach((m) => (m.visible = false));
    this.slow = 0;
    this.streak = 0;
    this.rate = 0;
    this.kick = 0;
    this.shaved = 0;
    this.shine = null;
    this.glints.forEach((g) => (g.userData.once = false));
    this.level = 0;
    this.pool.visible = false;
    this.trophyT = -1;
    Object.values(this.surprises).forEach((g) => (g.visible = false));
    this.held = null;
    this.gumRub = 0;
    this.shake = 0;
    this.zoom = 0;
    this.mistakes = 0;
    this.stageAt = 0;
    this.stage = 'scrape';
    this.target = null;
  }

  /** In a mixed mouth the crumbs match the piece that broke last. */
  _dustLook(kind) {
    this.dust.geometry = this.tartar.crumbs[kind];
    this.dust.material = this.tartar.mats[kind];
  }

  _piece(kind, i, t, u, v, w, h, deep, big = false) {
    const mesh = this.tartar.make(kind, i, big);
    toothPoint(t, u, v, mesh.position);
    const n = toothNormal(t, u, v);
    n.y *= 0.45;
    n.normalize();
    mesh.position.addScaledVector(n, deep * 0.12);
    v1.crossVectors(UP, n).normalize();
    v2.crossVectors(n, v1);
    mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(v1, v2, n));
    mesh.scale.set(w, h, deep);
    this.bitsGroup.add(mesh);
    const p = { mesh, kind, n: n.clone(), size: Math.max(w, h), hp: 1, hard: KINDS[kind].hard, wob: 0, out: 0, home: mesh.position.clone(), turn: mesh.quaternion.clone(), full: mesh.scale.clone(), grow: 1, big, next: 1 };
    this.pieces.push(p);
    return p;
  }

  /** The kinds in a Freeplay list, one entry for each patch, in random order. */
  _patches(counts, r) {
    const list = Object.entries(counts).flatMap(([k, n]) => Array(n).fill(k));
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  _placeTartar(r) {
    this.pieces.forEach((p) => {
      this.bitsGroup.remove(p.mesh);
      this.tartar.drop(p.mesh, p.kind);
    });
    this.pieces = [];
    this.core = null;
    this._placeBig(r);
    if (this.def.free) this._placePatches(this._patches(this.def.counts, r), r);
    else this._placePatches(Array(this.kind.clusters).fill(this.def.kind), r);
    this.total = this.pieces.length;
  }

  /** The biggest piece lies across the lower front teeth, held by smaller ones round its edge. */
  _placeBig(r) {
    const kind = this.def.kind;
    const big = this.kind.big;
    const mid = this.teeth.find((t) => t.which === 'lower' && t.side === 1 && t.i === 0);
    const core = this._piece(kind, 0, mid, 0.42, nearGum(mid, 0.62), 0.62 * big + 0.12, 0.26 + 0.09 * big, 0.3 + 0.08 * big, true);
    core.mesh.position.x = 0.04;
    core.home.copy(core.mesh.position);
    core.hard = 2.2;
    core.guards = [];
    const guards = big > 1.3 ? 9 : 6;
    for (let i = 0; i < guards; i++) {
      const x = lerp(-1, 1, i / (guards - 1)) * (0.62 * big + 0.16);
      const t = this.teeth.filter((q) => q.which === 'lower').reduce((a, b) => (Math.abs(b.s - x) < Math.abs(a.s - x) ? b : a));
      const u = clamp(0.5 + ((x - t.s) / t.w) * 0.34, 0.3, 0.7);
      const g = this._piece(kind, i, t, u, nearGum(t, i % 2 ? 0.93 : 0.35), 0.15 + r() * 0.08, 0.12 + r() * 0.05, 0.16 + r() * 0.08);
      g.guard = true;
      core.guards.push(g);
    }
  }

  /** Patches sit along the gums of the other teeth. Once every tooth has one, they go higher up. */
  _placePatches(kinds, r) {
    const wideBig = this.kind.big > 1.3;
    const spots = this.teeth.filter((t) => t.i < 5 && (t.which === 'upper' || t.i > (wideBig ? 2 : 1)));
    for (let i = spots.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [spots[i], spots[j]] = [spots[j], spots[i]];
    }
    if (this.gold) spots.sort((a, b) => (b === this.gold) - (a === this.gold));
    const used = (t, low) => this.pieces.some((p) => !p.out && p.tooth === t && p.low === low);
    for (const kind of kinds) {
      const low = spots.find((t) => !used(t, true));
      const t = low || spots.find((q) => !used(q, false));
      if (!t) return;
      const patch = (this.patch = (this.patch || 0) + 1);
      const [lo, hi] = KINDS[kind].pieces;
      const n = lo + Math.floor(r() * (hi - lo + 1));
      const start = r();
      for (let i = 0; i < n; i++) {
        const u = 0.5 + (((i + start) / n) % 1 - 0.5) * 0.36;
        // follow the curved gum: higher in the middle of the tooth, lower at its sides
        const side = Math.abs(u - 0.5) / 0.18;
        const v = nearGum(t, low ? 0.88 - side * side * 0.2 - r() * 0.2 : 0.3 + r() * 0.25);
        const p = this._piece(kind, i + patch, t, u, v, 0.15 + r() * 0.12, 0.13 + r() * 0.09, 0.13 + r() * 0.1);
        Object.assign(p, { tooth: t, low: !!low, patch });
      }
    }
  }

  /** How many more patches fit in Freeplay right now. */
  room() {
    return FREE_MAX - new Set(this.pieces.filter((p) => p.patch && !p.out).map((p) => p.patch)).size;
  }

  /** Freeplay: more tartar grows on the teeth. A new big piece, with something new inside, comes when the old one is gone. */
  addTartar(counts, found) {
    if (!this.def?.free || this.stage !== 'scrape' || this.trophyT >= 0) return false;
    const r = rng(Math.floor(Math.random() * 1e9));
    const gone = this.pieces.filter((p) => p.out);
    gone.forEach((p) => {
      this.bitsGroup.remove(p.mesh);
      this.tartar.drop(p.mesh, p.kind);
    });
    const old = (this.pieces = this.pieces.filter((p) => !p.out));
    const before = new Set(old);
    if (!old.some((p) => p.big)) {
      this.core = null;
      this.def.kind = Object.keys(counts).reduce((a, k) => ((counts[k] || 0) > (counts[a] || 0) ? k : a));
      this.kind = KINDS[this.def.kind];
      this.def.lengthMm = Math.round((9 + r() * 6) * this.kind.big);
      if (!this.gold) this.def.surprise = r() < 0.75 ? pickSurprise(r, found, HIDDEN) : null;
      this._placeBig(r);
    }
    this._placePatches(this._patches(counts, r), r);
    for (const p of this.pieces) if (!before.has(p)) p.grow = -r() * 0.7;
    this.total = this.pieces.length;
    this.target = null;
    this._report(0, true);
    // it swells up out of nothing, a few small pops along the teeth
    this.fx.play('squelch', { volume: 0.5 });
    for (let k = 0; k < 5; k++) this.fx.play('pore_tick', { volume: 0.6, rate: 0.75 + k * 0.05, pan: Math.random() * 1.4 - 0.7, delay: 0.08 + k * 0.11 + Math.random() * 0.06, force: true, extra: true });
    return true;
  }

  /** Freeplay: the scraping is done, on to the food. */
  goOn() {
    if (this.stage === 'scrape' && this.pieces.every((p) => p.out)) this._nextStage();
  }

  _placeFood(r) {
    this.bits.forEach((b) => this.bitsGroup.remove(b.mesh));
    const spots = [];
    for (const which of ['upper', 'lower']) for (const side of [-1, 1]) for (let i = which === 'lower' ? 1 : 0; i < 3; i++) spots.push([which, side, i]);
    spots.sort(() => r() - 0.5);
    // keep them on different gaps, some up, some down
    this.bits = pickFood(this.def.seed, this.def.surprise === 'popcorn').map((id, k) => {
      const [which, side, i] = spots[k];
      const t = this.teeth.find((q) => q.which === which && q.side === side && q.i === i);
      const at = archAt(which, side * (Math.abs(t.s) + t.w / 2));
      const mesh = this.food.make(id);
      toothPoint(t, side > 0 ? 0.72 : 0.28, 0.5, mesh.position);
      const n = new THREE.Vector3(at.nx, 0, at.nz);
      mesh.position.set(at.x + n.x * t.d * 0.4, mesh.position.y, at.z + n.z * t.d * 0.4);
      mesh.quaternion.setFromUnitVectors(Z, n);
      mesh.rotateZ((r() - 0.5) * 1.1 + (which === 'upper' ? Math.PI : 0));
      if (id === 'leaf') mesh.rotateY(0.5);
      mesh.scale.setScalar({ leaf: 0.44, hull: 0.5, seed: 0.32, berry: 0.34 }[id] * (0.9 + r() * 0.25));
      this.bitsGroup.add(mesh);
      return { id, mesh, n, home: mesh.position.clone(), size: 0.3, pull: 0, shown: 0, out: 0, wob: 0 };
    });
  }

  startMouth(def, customer) {
    this._prepare(def, TONES[customer?.look?.skinTone] || TONES.medium);
    this.mode = 'mouth';
    this._particles(0);
    this._life(0);
    this.photos = { before: this._photo() };
    this.focus.set(0, -0.2, 0);
    this.width = 8.6;
    this.high = 0;
    this._setStage('scrape');
  }

  /** Carries on with a visit that was cut off: everything before `stage` is already done. */
  skipTo(stage, mistakes = 0) {
    const at = STAGES.indexOf(stage);
    if (at < 1) return;
    this.mistakes = mistakes;
    const gone = (x) => {
      x.out = 1;
      x.mesh.visible = false;
    };
    this.pieces.forEach(gone);
    if (at > STAGES.indexOf('food')) this.bits.forEach(gone);
    if (at > STAGES.indexOf('polish')) {
      this.paint.fill(0, 0);
      this.paint.fill(2, stage === 'rinse' ? 170 : 0); // foam still to wash off
    }
    if (stage === 'suction') this.level = this.levelStart = 0.85;
    this._setStage(stage);
  }

  _setStage(stage) {
    this.stage = stage;
    this.stageAt = this.time;
    this.zoom = Math.min(this.zoom, 0);
    this.target = null;
    this.gulped = false;
    this.pointer.down = false; // each step starts with a fresh touch
    this._stopLoops();
    const info = STAGE_INFO[stage];
    if (info) this.setTool(info.tool);
    this._report(0, true);
  }

  _nextStage() {
    this.fx.play('count_milestone', { volume: 0.7, delay: 0.45 }); // after the pop that ended the step
    this._setStage(STAGES[STAGES.indexOf(this.stage) + 1]);
  }

  _report(progress, force) {
    const v = Math.round(clamp(progress) * 100) / 100;
    if (!force && v === this.reported) return;
    this.reported = v;
    this.onState({ stage: this.stage, progress: v, mistakes: this.mistakes });
  }

  setTool(id) {
    this._stopLoops();
    this.tool = id;
    this._letGo();
    Object.entries(this.tools).forEach(([k, t]) => (t.visible = k === id));
    this.onState({ tool: id });
  }

  setZoom(z) {
    this.zoom = clamp(z, -1.4, 3);
  }

  /** Same place, same light, no tools: the before and after pictures. */
  _photo() {
    const keep = [this.tools[this.tool].visible, this.cue.visible, this.focus.clone(), this.width, this.high];
    this.tools[this.tool].visible = false;
    this.cue.visible = false;
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    this.focus.set(0, -0.15, 0);
    this.high = 0.2;
    // the square in the middle of the screen shows the same part of the mouth on any screen
    this.width = 7.4 * Math.max(1, w / h);
    this._placeCamera(0, true);
    this.gl.shadowMap.needsUpdate = true;
    this.gl.render(this.scene, this.camera);
    const src = this.gl.domElement;
    const side = Math.min(src.width, src.height);
    const c = document.createElement('canvas');
    c.width = c.height = Math.min(720, side);
    c.getContext('2d').drawImage(src, (src.width - side) / 2, (src.height - side) / 2, side, side, 0, 0, c.width, c.height);
    this.tools[this.tool].visible = keep[0];
    this.cue.visible = keep[1];
    this.focus.copy(keep[2]);
    this.width = keep[3];
    this.high = keep[4];
    return c.toDataURL('image/jpeg', 0.88);
  }

  // ---------------------------------------------------------------- input

  pointerMove(x, y) {
    const p = this.pointer;
    p.dx += x - p.x;
    p.dy += y - p.y;
    p.x = x;
    p.y = y;
    p.inside = true;
  }

  pointerDown(x, y, touch) {
    Object.assign(this.pointer, { x, y, dx: 0, dy: 0, down: true, fresh: true, inside: true, touch });
  }

  pointerUp() {
    const was = this.pointer.down && this.mode === 'mouth' && this.stage !== 'done' && this.trophyT < 0;
    this.pointer.down = false;
    this.upAt = this.time;
    if (this.held) {
      this.fx.play('tweezer_click', { volume: 0.4, pan: this.pan });
      if (this.held.pull > 0.1) this.fx.play('stretch_bit', { volume: 0.5, rate: 0.85, pan: this.pan, delay: 0.03 }); // it slips back
    } else if (was && this.aim?.on) this.fx.play(this.tool === 'polish' ? 'squelch' : 'squeeze_bit', { volume: 0.3, rate: 1.15, pan: this.pan, extra: true }); // a wet little un-stick
    this._letGo();
    this._stopLoops();
  }

  _letGo() {
    this.held = null;
  }

  _stopLoops() {
    this.touch.stop();
  }

  // ---------------------------------------------------------------- helpers

  _aim() {
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    this.ray.setFromCamera({ x: (this.pointer.x / w) * 2 - 1, y: -(this.pointer.y / h) * 2 + 1 }, this.camera);
    const hits = this.ray.intersectObjects([this.aimTeeth, ...this.aimGums], false);
    const hit = hits[0];
    const out = { on: null, point: null };
    if (hit) {
      out.on = hit.object === this.aimTeeth ? 'tooth' : 'gum';
      out.point = hit.point.clone();
    }
    if (this.pool.visible) {
      const y = this.pool.position.y;
      const k = (y - this.ray.ray.origin.y) / this.ray.ray.direction.y;
      const p = k > 0 ? this.ray.ray.at(k, new THREE.Vector3()) : null;
      const inside = p && ((p.x - this.pool.position.x) / this.pool.scale.x) ** 2 + ((p.z - this.pool.position.z) / this.pool.scale.z) ** 2 < 1;
      if (inside && (!hit || this.ray.ray.origin.distanceTo(p) < hit.distance)) return { on: 'pool', point: p };
    }
    // nothing solid there: stay on the plane of the front teeth
    out.point ||= this.ray.ray.at((0.4 - this.ray.ray.origin.z) / this.ray.ray.direction.z, new THREE.Vector3());
    return out;
  }

  /** The closest piece to the finger on screen, within reach (pixels) or its own size. */
  _near(list, reach) {
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    const perUnit = w / this._across();
    let best = null;
    let bestD = Infinity;
    for (const c of list) {
      if (c.out) continue;
      v1.copy(c.mesh.position).project(this.camera);
      const d = Math.hypot(((v1.x + 1) / 2) * w - this.pointer.x, ((1 - v1.y) / 2) * h - this.pointer.y);
      const over = d - c.size * perUnit * 0.75;
      if (over < reach && over < bestD) {
        best = c;
        bestD = over;
      }
    }
    return best;
  }

  /** How many centimetres of the mouth fit across the screen at the focus point. */
  _across() {
    const d = this.camera.position.distanceTo(this.focus);
    return 2 * d * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.aspect;
  }

  _every(key, sec) {
    if (this.time - (this.last[key] ?? -9) < sec) return false;
    this.last[key] = this.time;
    return true;
  }

  _hint(text) {
    if (this._every('hint', 1.6)) this.onEvent('hint', text);
  }

  _hurt(text, mood = 'ouch') {
    if (!this._every('ouch', 1.6)) return;
    this.mistakes += 1;
    this.shake = 1;
    this.onEvent('ouch', { text, mood });
    this.onState({ mistakes: this.mistakes });
  }

  /** Everything that happens when a piece breaks off: cracks, shards, powder and a blink of slow motion. */
  _break(c) {
    const quick = this.time - (this.brokeAt ?? -9) < 2.2;
    this.brokeAt = this.time;
    const rush = this.time - (this.lastBreak ?? -9) < 0.16; // two at almost the same moment share one pop's room
    this.lastBreak = this.time;
    this.streak = quick ? this.streak + 1 : 0;
    if (this.streak > 1) this.onEvent('streak', this.streak + 1);
    const rate = 1 + Math.min(8, this.streak) * 0.025; // pieces broken one after the other ring a little higher
    const soft = c.kind === 'plaque';
    const voice = VOICES[c.kind];
    if (this.dust.material !== this.tartar.mats[c.kind]) this._dustLook(c.kind);
    this.fx.play(voice.off, { volume: (rush ? 0.56 : 0.74) * (voice.offUp || 1), pan: this.pan, rate: rate * voice.offRate });
    // the loose bit lands somewhere on the teeth
    this.fx.play(voice.rest, { volume: soft ? 0.45 : 0.75, pan: clamp(this.pan + (Math.random() - 0.5) * 0.8, -1, 1), delay: 0.17 + Math.random() * 0.14, rate: rate * voice.offRate, extra: true });
    this._burst(c.mesh.position, 6);
    if (!soft) this._burst(c.mesh.position, 5, 0.9, true);
    this._puff(c.mesh.position, c.kind, c.size * 4.5);
    this.slow = 0.09;
    // the knock loosens its neighbours
    for (const o of this.pieces) {
      if (o.out || o.big || o.mesh.position.distanceTo(c.mesh.position) > 0.42) continue;
      o.wob = 1;
      o.hp = Math.max(0.12, o.hp - 0.18);
      this._cracked(o);
    }
  }

  _cracked(c, amount = clamp(1 - c.hp)) {
    this.tartar.crack(c.mesh, c.kind, amount, !c.big);
  }

  _puff(at, kind, size) {
    const m = this.puffs[this.puffNext++ % PUFFS];
    m.userData = { t: 0, size };
    m.position.copy(at).addScaledVector(v3.copy(this.camera.position).sub(at).normalize(), 0.3);
    m.material.color.set(LOOKS[kind].light);
    m.material.rotation = Math.random() * 6;
    m.visible = true;
  }

  _burst(at, n, power = 1, big = false) {
    for (let i = 0; i < n; i++) {
      const b = this.dustBits[this.dustNext++ % DUST];
      b.life = 0.7 + Math.random() * 0.5;
      b.size = big ? 0.045 + Math.random() * 0.06 : 0.015 + Math.random() * 0.04;
      b.p.copy(at);
      b.v.set((Math.random() - 0.5) * 3, Math.random() * 2.4, 0.8 + Math.random() * 2.2).multiplyScalar(power);
    }
  }

  // ---------------------------------------------------------------- the work

  _work(dt) {
    const p = this.pointer;
    const fresh = p.fresh;
    p.fresh = false;
    const moved = Math.hypot(p.dx, p.dy);
    p.dx = p.dy = 0;
    const aim = (this.aim = this._aim());
    this.pan = clamp(aim.point.x / 3, -1, 1) * 0.34; // a lean towards the hand: both ears always hear it
    // finger travel in centimetres, so rubbing feels the same on any screen
    const move = (moved / (this.canvas.clientWidth || 1)) * this._across();
    this.rate = p.down ? damp(this.rate, move / Math.max(dt, 0.004), 14, dt) : 0; // centimetres a second, for the sounds
    if (!p.down || this.stage === 'done') return;
    const work = { scaler: '_scrape', tweezers: '_pick', polish: '_polish', rinse: '_rinse', suction: '_suck' }[this.tool];
    this[work](aim, move, dt, fresh);
    if (fresh && !this.held) this._land(aim);
  }

  /** A tool comes down: something small is always heard, except in empty air. */
  _land(aim) {
    if (!aim.on) return;
    const o = { pan: this.pan, extra: true };
    if (aim.on === 'gum') this.fx.play('tissue_touch', { ...o, volume: 0.5, rate: TAP_RATE[this.tool] });
    else if (aim.on === 'pool') this.fx.play('squeeze_bit', { ...o, volume: 0.7 });
    else this.fx.play('smile_tap', { ...o, volume: 0.5, rate: TAP_RATE[this.tool] * (aim.piece ? 0.9 : 1) });
    if (this.tool === 'polish' && this.stage === 'polish') this.fx.play('squelch', { ...o, volume: 0.35 });
  }

  /** A tool that has nothing to do here still slides: lightly over a tooth, softer and slower over the gums, with a slosh in the water. */
  _glide(aim) {
    if (aim.on === 'gum') this.touch.play('squeeze_loop', this._hand(0.6), 1.2, this.pan);
    else if (aim.on === 'tooth') this.touch.play('tissue_loop', this._hand(0.65), 1.2, this.pan);
    else if (aim.on === 'pool') this.touch.play('smile_rinse_loop', this._hand(0.4), 0.85, this.pan);
  }

  /** How lively the hand is, 0 to 1. */
  _hand(k = 1) {
    return clamp(Math.pow(this.rate * 0.16, 0.6) * k);
  }

  /** The hook on a tooth: shaves the yellow film off in thin curls. */
  _shave(aim, move) {
    const film = move > 0.002 ? this.paint.shave(aim.point, 9 * move, 0.17) : 0;
    if (!film) return this._glide(aim);
    this.touch.play('tissue_loop', this._hand(0.75), 1, this.pan);
    if (this.touch.due('film', move, 0.45)) this.fx.play(Math.random() < 0.6 ? 'pore_tick' : 'peel_bit', { volume: 0.5 + Math.random() * 0.35, rate: 0.85 + Math.random() * 0.25, pan: this.pan, extra: true });
    this.shaved += film;
    if (this.shaved < 1.5) return;
    this.shaved = 0;
    this._burst(aim.point, 2, 0.3);
  }

  _scrape(aim, move) {
    if (this.stage !== 'scrape') {
      this._glide(aim);
      return this._hint('All the tartar is gone. On to the next step.');
    }
    const open = this.pieces.filter((c) => !c.big || c.guards.every((g) => g.out));
    let c = this._near(open, this.pointer.touch ? 28 : 12);
    if (!c) {
      const core = this._near(this.pieces.filter((x) => x.big), 0);
      if (core && move > 0.01) {
        core.wob = Math.max(core.wob, 0.25);
        this.touch.play('squeeze_loop', this._hand(0.9), 0.9, this.pan);
        if (this.touch.due('stuck', move, 0.9)) this.fx.play('smile_crack', { volume: 0.4, rate: 0.72, pan: this.pan, extra: true });
        return this._hint('It’s stuck. Clear the small pieces round its edge first.');
      }
      if (aim.on === 'gum') {
        this._glide(aim);
        this.gumRub += move;
        if (this.gumRub > 1.5) {
          this.gumRub = 0;
          this._hurt('Ouch! Careful with my gums!');
        }
      } else if (aim.on === 'tooth') this._shave(aim, move);
      return;
    }
    this.gumRub = Math.max(0, this.gumRub - move);
    // the hook rides over the piece under the finger instead of sitting still on its middle
    v3.subVectors(aim.point, c.mesh.position);
    v3.addScaledVector(c.n, -v3.dot(c.n)).clampLength(0, c.size * 0.75);
    aim.point.copy(c.mesh.position).add(v3).addScaledVector(c.n, c.mesh.scale.z * 0.62 * (1 - (v3.length() / c.size) ** 2 * 0.6));
    aim.piece = c;
    const paste = c.kind === 'plaque';
    const voice = VOICES[c.kind];
    const loose = 1 - c.hp; // the closer it is to breaking, the thicker the crackle
    const deep = c.big ? 0.84 : 1;
    // a quiet bed under the hand, and small pops on top that can be counted
    this.touch.play(voice.bed, this._hand(voice.level * (c.big ? 0.95 + loose * 0.6 : 0.9 + loose * 0.25)), voice.bedRate * deep + loose * (c.big ? 0.22 : 0.08), this.pan);
    if (this.touch.due('grain', move, voice.every * (1.5 - 0.65 * loose))) this.fx.play(voice.grain, { volume: (0.35 + loose * (c.big ? 0.5 : 0.25) + Math.random() * 0.3) * (voice.grainUp || 1), rate: voice.grainRate * deep * (0.88 + Math.random() * 0.24), pan: clamp(this.pan + (Math.random() - 0.5) * 0.6, -1, 1), extra: true });
    if (move < 0.0005) return;
    c.wob = Math.min(1, c.wob + move * 1.2);
    c.hp -= (move * 0.52) / c.hard;
    this._cracked(c);
    if (this.rate > 0.5 && this._every('scr', 0.09)) this._burst(aim.point, 1, 0.4);
    if (paste && this.touch.due('wet', move, 1.7)) this.fx.play('squelch', { volume: 0.3, rate: 1.15, pan: this.pan, extra: true });
    // a sharp little snap each time the cracks jump further
    const jump = c.hp > 0 && c.hp < c.next - 0.001;
    if (jump) this.fx.play(c.big ? voice.off : voice.crack, { volume: (c.big ? 0.45 : paste ? 0.35 : 0.5) + loose * 0.3, pan: this.pan, rate: c.big ? voice.offRate * 0.8 : voice.crackRate * (0.96 + loose * 0.1), extra: true });
    if (jump && !paste) {
      this._burst(aim.point, c.big ? 6 : 3, 0.7, true);
      c.wob = 1;
      if (c.big) {
        this.shake = Math.max(this.shake, 0.12);
        navigator.vibrate?.(8);
      }
    }
    const steps = c.big ? 5 : 3;
    c.next = Math.min(c.next, Math.floor(c.hp * steps) / steps);
    if (c.hp > 0) return;
    if (c.big) return this._pop(c);
    c.out = 0.001;
    c.from = c.mesh.position.clone();
    this._break(c);
    navigator.vibrate?.(12);
    if (c.guard && bigOne(this.pieces).guards.every((g) => g.out)) this._hint('The big one is free. Rub it hard!');
    this._scraped();
  }

  _scraped() {
    const left = this.pieces.filter((x) => !x.out).length;
    this._report(1 - left / this.total);
    if (left || this.trophyT >= 0) return;
    if (!this.def.free) return this._nextStage();
    this.pointer.down = false;
    this.fx.play('count_milestone', { volume: 0.7, delay: 0.45 });
    this.onEvent('clear');
  }

  _pick(aim, move, dt, fresh) {
    if (STAGES.indexOf(this.stage) > 1) {
      this._glide(aim);
      return this._hint('No food left. The teeth are clear.');
    }
    if (!this.held) {
      this._glide(aim);
      if (!fresh) return;
      const b = this._near(this.bits, this.pointer.touch ? 34 : 16);
      if (!b) {
        const c = this._near(this.pieces, 4);
        if (c) this._hint('Tartar is too hard for tweezers. Use the scraper.');
        return;
      }
      this.held = b;
      b.grab = this.pointer.y;
      b.grabX = this.pointer.x;
      b.base = b.pull;
      this.fx.play('tweezer_click', { pan: this.pan });
      return;
    }
    const b = this.held;
    const scale = this._across() / (this.canvas.clientWidth || 1);
    const drag = Math.hypot(this.pointer.x - b.grabX, this.pointer.y - b.grab) * scale;
    const want = clamp(b.base + drag / 1.5);
    b.wob = Math.min(1, b.wob + move);
    // it sticks and gives way a little at a time, however fast the drag is
    const had = b.pull;
    b.pull = Math.min(want, b.pull + dt * 1.15);
    b.lead = b.lead || new THREE.Vector2();
    b.lead.set((this.pointer.x - b.grabX) * scale, -(this.pointer.y - b.grab) * scale).clampLength(0, 1.2);
    const voice = FOOD_VOICES[b.id];
    this.touch.play(voice.bed, Math.max(this._hand(0.9), b.pull < want - 0.02 ? 0.45 : 0) * voice.level * (0.75 + b.pull * 0.35), voice.bedRate * (0.92 + b.pull * 0.25), this.pan);
    if (this.touch.due('slip', Math.max(0, b.pull - had), 0.15)) this.fx.play(voice.slip, { volume: 0.7 + b.pull * 0.4, rate: voice.slipRate * (0.92 + b.pull * 0.22), pan: this.pan, extra: true });
    const out = this.bits.filter((x) => x.out).length;
    if (this.stage === 'food') this._report((out + b.pull) / this.bits.length);
    if (b.pull < 1) return;
    b.out = 0.001;
    b.from = b.mesh.position.clone();
    this.held = null;
    this.touch.stop();
    this.fx.play(voice.off, { pan: this.pan });
    navigator.vibrate?.(20);
    if (b.id === 'hull' && this.def.surprise === 'popcorn') this.onEvent('surprise', 'popcorn');
    this._fed();
  }

  _fed() {
    if (this.stage === 'food' && this.bits.every((x) => x.out)) this._nextStage();
  }

  /** Each tooth that comes clean gets a glint and a small wet kiss of a pop, a little higher every time. */
  _shine(ch) {
    if (!this.shine || this.shine.ch !== ch) {
      this.shine = { ch, n: 0, todo: this.teeth.filter((t) => t.i < 5).map((t) => ({ t, from: this.paint.left(t, ch) })).filter((q) => q.from > 200) };
      return;
    }
    const q = this.shine.todo.find((x) => this.paint.left(x.t, ch) < x.from * 0.1);
    if (!q) return;
    this.shine.todo.splice(this.shine.todo.indexOf(q), 1);
    const g = this.glints[this.shine.n % this.glints.length];
    toothPoint(q.t, 0.45, 0.4, g.position).addScaledVector(v1.set(q.t.nx, 0, q.t.nz), 0.2);
    g.userData.t = 0;
    g.userData.once = true;
    this.fx.play('hole_close', { volume: 0.7, rate: 1 + Math.min(12, this.shine.n) * 0.02, pan: clamp(g.position.x / 3, -1, 1) * 0.4, force: true });
    navigator.vibrate?.(6);
    this.shine.n += 1;
  }

  _polish(aim, move, dt) {
    if (this.stage !== 'polish') {
      this._glide(aim);
      return this._hint({ scrape: 'Scrape off the tartar first.', food: 'Pick out the food first.' }[this.stage] || 'Polished already. Rinse the foam away.');
    }
    const onTooth = aim.on === 'tooth';
    this.touch.play('smile_polish', (onTooth ? 0.6 : aim.on ? 0.35 : 0.12) + this._hand(aim.on ? 0.4 : 0.05), (onTooth ? 0.94 : 1.06) + this._hand(0.1), this.pan);
    if (aim.on !== 'tooth' && aim.on !== 'gum') return;
    if (this.touch.due('lather', dt, 1.1)) this.fx.play('foam_lather', { volume: 0.3, pan: this.pan });
    const k = dt * (1 + Math.min(1, move * 6));
    this.paint.brush(aim.point, [-330 * k, 60 * k, 300 * k], 0.74);
    this.froth = (this.froth || 0) + dt * 34;
    while (this.froth > 1) {
      this.froth -= 1;
      this._bubble(aim.point);
    }
    if (!this._every('measure', 0.12)) return;
    this._shine(0);
    const left = this.paint.total(0) / this.paint.start;
    this._report((1 - left) / 0.88);
    if (left > 0.12) return;
    this.paint.fill(0, 0);
    this._nextStage();
  }

  _bubble(at) {
    // foam only sticks to the teeth: find a spot on the closest one
    let t = null;
    let best = 9;
    v1.copy(at).add(v2.set((Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.9, 0));
    for (const q of this.teeth) {
      if ((q.which === 'upper') !== v1.y > 0) continue;
      const d = Math.hypot(q.x + q.nx * q.d * 0.5 - v1.x, q.z + q.nz * q.d * 0.5 - v1.z);
      if (d < best) {
        best = d;
        t = q;
      }
    }
    if (!t || best > 0.8) return;
    const b = this.bubbles[this.bubbleNext++ % BUBBLES];
    b.on = true;
    b.k = 0;
    b.slide = 0;
    b.size = 0.035 + Math.random() ** 2 * 0.1;
    toothPoint(t, 0.5 + (Math.random() - 0.5) * 0.4, 0.14 + Math.random() * 0.56, b.p);
    b.p.x += t.nx * b.size * 0.4;
    b.p.z += t.nz * b.size * 0.4;
  }

  _rinse(aim, move, dt) {
    if (this.stage !== 'rinse') {
      this._glide(aim);
      return this._hint(this.stage === 'suction' ? 'Enough water. Suction it out.' : 'Save the water for after the polish.');
    }
    this.touch.play('smile_rinse_loop', (aim.on ? 0.8 : 0.55) + this._hand(0.2), aim.on === 'tooth' ? 1 : 0.9, this.pan);
    this._spray(aim.point, dt);
    this.level = Math.min(1, this.level + dt * 0.12);
    this.paint.brush(aim.point, [0, 500 * dt, -620 * dt], 1);
    for (const b of this.bubbles) if (b.on && !b.slide && b.p.distanceTo(aim.point) < 1 && Math.random() < dt * 9) b.slide = 0.01;
    if (!this._every('measure', 0.12)) return;
    this._shine(2);
    this.foamStart ||= Math.max(1, this.paint.total(2));
    const left = this.paint.total(2) / this.foamStart;
    this._report((1 - left) / 0.9);
    if (left > 0.1) return;
    this.paint.fill(2, 0);
    this.bubbles.forEach((b) => (b.slide ||= 0.01));
    this.level = Math.max(this.level, 0.85);
    this.levelStart = this.level;
    this.foamStart = 0;
    this._nextStage();
  }

  _spray(at, dt) {
    const from = this.tools.rinse.position;
    this.sprayDue = (this.sprayDue || 0) + dt * 210;
    while (this.sprayDue > 1) {
      this.sprayDue -= 1;
      const b = this.waterBits[this.waterNext++ % DROPS];
      if (Math.random() < 0.55) {
        b.p.lerpVectors(from, at, Math.random());
        b.v.subVectors(at, from).multiplyScalar(3);
        b.life = 0.2;
      } else {
        b.p.copy(at);
        b.v.set((Math.random() - 0.5) * 4, (Math.random() - 0.4) * 3, 0.6 + Math.random() * 2);
        b.life = 0.3 + Math.random() * 0.4;
      }
    }
  }

  _suck(aim, move, dt) {
    if (this.stage !== 'suction') {
      if (aim.on) this.touch.play('smile_suck_loop', 0.22, 1.25, this.pan); // only a little spit to drink
      this._glide(aim);
      return this._hint('Suction is for the water, after the rinse.');
    }
    const close = aim.on === 'pool' || Math.hypot(aim.point.x, (aim.point.y + 1.8) * 1.2) < 2.6;
    // deep water is full and low; as it runs out there is more and more air in it
    const dry = 1 - clamp(this.level / 0.45);
    this.touch.play('smile_suck_loop', close ? (this.gulped ? 0.3 : 1 - dry * 0.35) : aim.on ? 0.4 : 0.2, close ? 1.1 - this.level * 0.2 + dry * 0.1 : 1.22, this.pan);
    if (!close) return;
    this.level = Math.max(0, this.level - dt * 0.2);
    if (dry > 0 && !this.gulped && this.touch.due('slurp', dt, 0.5 - dry * 0.25)) this.fx.play('vacuum_slurp', { volume: 0.4 + dry * 0.3, rate: 0.92 + dry * 0.12, pan: this.pan });
    if (this.level < 0.13 && !this.gulped) {
      this.gulped = true; // the last gulps start now, so that the final swallow comes as the water goes
      this.fx.play('smile_gurgle', { pan: this.pan });
    }
    const start = this.levelStart || 1;
    this._report(1 - this.level / start);
    if (this.level <= 0) this._finish();
  }

  /** The big moment: the largest piece comes off and turns in front of the camera. */
  _pop(core) {
    core.out = 1;
    this.core = core;
    this._stopLoops();
    this.pointer.down = false;
    this.trophyT = 0;
    this.trophyFrom = core.mesh.position.clone();
    this.trophyTurn = core.mesh.quaternion.clone();
    this.trophyScale = core.mesh.scale.clone();
    this.fx.makeWay?.();
    const voice = VOICES[core.kind];
    this.fx.play(core.kind === 'plaque' ? 'pop_giant' : 'smile_big_break', { volume: 0.9, pan: this.pan * 0.6, rate: 1 + (voice.offRate - 1) * 0.8, force: true });
    this.fx.play(voice.off, { volume: 0.35, pan: -this.pan * 0.6, delay: 0.014, rate: 0.9, extra: true }); // what it is made of
    this.fx.play(voice.rest, { volume: 0.8, pan: 0.5, delay: 0.42, rate: 0.85, extra: true });
    this.fx.play('gunk_ooze', { volume: 0.45, pan: this.pan * 0.6, delay: 0.7, extra: true });
    this.kick = this.reduceMotion ? 0 : 1;
    this._cracked(core, 0.3); // the lines stay fine while it turns in front of the camera
    this._burst(core.mesh.position, 34, 1.2);
    this._burst(core.mesh.position, 22, 1.1, true);
    this._puff(core.mesh.position, core.kind, 2.6);
    this.slow = this.reduceMotion ? 0 : 0.34;
    this.shake = 0.35;
    this.tools[this.tool].visible = false;
    const hidden = this.surprises[this.def.surprise] ? this.def.surprise : null;
    this.onEvent('pop', { ...this.def, kindName: this.kind.chunk, hidden });
  }

  _stepTrophy(dt) {
    const t = (this.trophyT += dt);
    const m = this.core.mesh;
    const thing = this.surprises[this.def.surprise];
    const dist = 5.2;
    const size = 2 * dist * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * Math.min(1, this.aspect);
    const front = this.camera.localToWorld(v1.set(0, size * 0.04, -dist));
    m.position.lerpVectors(this.trophyFrom, front, smooth(0, 0.6, t));
    v2.set(0.3 * Math.sin(t * 1.1), 0.75 * Math.sin(t * 1.7), 0.06 * t);
    const q = (this.quat ||= new THREE.Quaternion()).setFromEuler((this.euler ||= new THREE.Euler()).set(v2.x, v2.y, v2.z)).premultiply(this.camera.quaternion);
    m.quaternion.slerpQuaternions(this.trophyTurn, q, smooth(0, 0.6, t));
    const k = lerp(1, (size * 0.3) / this.trophyScale.x, smooth(0, 0.65, t));
    const crack = thing ? smooth(1.5, 1.7, t) : 0;
    // rounder in front of the camera, so it looks like a real lump and not a flat scab
    m.scale.copy(this.trophyScale).multiplyScalar(Math.max(0.0001, k * (1 - crack)));
    if (thing) {
      if (t > 1.5 && !thing.visible) {
        thing.visible = true;
        this._burst(front, 26, 0.7);
        this._burst(front, 12, 0.7, true);
        this._puff(front, this.core.kind, size * 0.7);
        this.fx.play('pop_juicy', { force: true });
        this.fx.play(VOICES[this.core.kind].off, { volume: 0.5, delay: 0.012, extra: true });
        this.fx.play('sparkle', { volume: 0.45, delay: 0.16 });
        this.onEvent('surprise', this.def.surprise);
      }
      const g = smooth(1.5, 1.85, t);
      thing.position.copy(front);
      thing.scale.setScalar(Math.max(0.001, g * size * 0.85));
      thing.rotation.set(0.25, (t - 2.5) * 1.1, 0);
    }
    const end = thing ? 4.2 : 2.5;
    const leave = smooth(end - 0.4, end, t);
    m.position.y -= leave * size;
    if (thing) thing.position.y -= leave * size;
    if (t < end) return;
    this.trophyT = -1;
    m.visible = false;
    if (thing) thing.visible = false;
    this.tools[this.tool].visible = true;
    this._scraped();
  }

  _finish() {
    this._stopLoops();
    this.pointer.down = false;
    this.pool.visible = false;
    this.tools[this.tool].visible = false;
    this.cue.visible = false;
    this.stage = 'done';
    this.stageAt = this.time;
    this.paint.fill(1, 150);
    this.teethMat.userData.white.value = this.white = 1;
    if (this.gold) this.goldMesh.visible = true;
    this.bubbles.forEach((b) => (b.on = false));
    this._particles(0);
    this.photos.after = this._photo();
    this.white = 0;
    this.teethMat.userData.white.value = 0;
    this._report(1, true);
    this.glints.forEach((g, i) => (g.userData.t = -0.5 - i * 0.28));
    this.fx.play('stage_complete', { volume: 0.8, delay: 0.5 }); // the last swallow first
    if (this.gold) this.onEvent('surprise', 'gold');
    this.onEvent('done', { ...this.def, photos: this.photos, mistakes: this.mistakes });
  }

  // ---------------------------------------------------------------- per-frame placement

  /** Where the player should work next. */
  _next() {
    if (this.trophyT >= 0) return null;
    if (this.stage === 'scrape') {
      const open = this.pieces.filter((c) => !c.out && !c.big);
      // stay close to where the player already is; the big piece's edge comes last
      const pool = open.some((c) => !c.guard) ? open.filter((c) => !c.guard) : open;
      const from = this.target?.mesh.position || v3.set(0, 1.2, 0);
      if (this.target && !this.target.out && this.target.mesh) return this.target;
      return pool.reduce((a, b) => (!a || b.mesh.position.distanceTo(from) < a.mesh.position.distanceTo(from) ? b : a), null) || this.pieces.find((c) => c.big && !c.out);
    }
    if (this.stage === 'food') return this.target && !this.target.out ? this.target : this.bits.find((b) => !b.out);
    if (this.stage === 'polish' || this.stage === 'rinse') {
      if (this.target && !this._every('worst', 0.7)) return this.target;
      const t = this.paint.worst(this.stage === 'polish' ? 0 : 2);
      if (!t) return null;
      return { mesh: { position: toothPoint(t, 0.5, 0.45, new THREE.Vector3()) }, wide: true };
    }
    if (this.stage === 'suction') return { mesh: { position: v3.set(0, this.pool.position.y, -1.9) }, wide: true };
    return null;
  }

  _placeCamera(dt, still) {
    const cam = this.camera;
    if (cam.fov !== 30 || cam.view?.enabled) {
      cam.fov = 30;
      cam.clearViewOffset();
    }
    if (!still) {
      const [wide, high] = VIEW[this.stage] || VIEW.done;
      // tall phones look closer; wide screens are limited by their height
      const fit = Math.max(wide, wide * this.aspect * 0.98);
      const want = clamp(fit * Math.pow(0.74, this.zoom), 2.2, 13 * Math.max(1, this.aspect));
      this.width = damp(this.width, want, this.time - this.stageAt < 1.6 ? 2 : 4, dt);
      this.high = damp(this.high, high, 2, dt);
      const p = this.pointer;
      const w = this.canvas.clientWidth || 1;
      const h = this.canvas.clientHeight || 1;
      if (this.stage === 'done') {
        this.focus.x = damp(this.focus.x, 0, 2, dt);
        this.focus.y = damp(this.focus.y, -0.15, 2, dt);
      } else if (p.down && !this.held) {
        // working near the edge of the screen slides the view that way
        const ex = p.x / w - 0.5;
        const ey = 0.5 - p.y / h;
        const push = (q, from) => Math.sign(q) * smooth(from, 0.5, Math.abs(q));
        this.focus.x += push(ex, 0.3) * dt * 2.6;
        this.focus.y += push(ey, 0.22) * dt * 2.6;
      } else if (this.target && this.time - (this.upAt ?? -9) > 0.35) {
        const at = this.target.mesh.position;
        const k = this.target.wide ? 0.55 : 0.8;
        this.focus.x = damp(this.focus.x, at.x * k, 2.4, dt);
        this.focus.y = damp(this.focus.y, this.stage === 'suction' ? -1.2 : at.y * (this.target.wide ? 0.7 : 0.8), 2.4, dt);
      }
      this.focus.x = clamp(this.focus.x, -2.7, 2.7);
      this.focus.y = clamp(this.focus.y, -2.4, 2.4);
    }
    // look at the side teeth from their own side
    this.focus.z = -0.17 * this.focus.x * this.focus.x;
    const dist = this.width / this.aspect / 2 / Math.tan(THREE.MathUtils.degToRad(15));
    const yaw = this.focus.x * 0.2;
    const pitch = this.high * 0.07 - this.focus.y * 0.03;
    cam.position.set(this.focus.x + Math.sin(yaw) * Math.cos(pitch) * dist, this.focus.y + Math.sin(pitch) * dist, this.focus.z + Math.cos(yaw) * Math.cos(pitch) * dist);
    v1.copy(this.focus);
    if (!still) {
      const m = this.reduceMotion ? 0 : 1;
      cam.position.x += Math.sin(this.time * 0.6) * 0.05 * m;
      cam.position.y += Math.sin(this.time * 0.8 + 1) * 0.05 * m;
      this.shake = damp(this.shake, 0, 5, dt);
      this.kick = damp(this.kick || 0, 0, 4, dt);
      cam.position.addScaledVector(v2.subVectors(cam.position, this.focus).normalize(), this.kick * 0.5);
      v1.x += Math.sin(this.time * 47) * 0.07 * this.shake * m;
      v1.y += Math.sin(this.time * 39) * 0.09 * this.shake * m;
      // keep the work clear of the tool buttons at the bottom
      v1.y -= (this.width / this.aspect) * 0.035;
    }
    cam.up.copy(UP);
    cam.lookAt(v1);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
  }

  _placeTool(dt) {
    const t = this.tools[this.tool];
    if (!t.visible || !this.aim) return;
    const p = this.pointer;
    const target = v1.copy(this.aim.point);
    const back = v2.copy(this.camera.position).sub(target).normalize();
    const off = { scaler: 0.02, tweezers: 0.04, polish: 0.08, rinse: 1.5, suction: 0.02 }[this.tool];
    if (!p.down && (p.touch || !p.inside)) {
      // no finger on the screen: wait at the lower right, out of the way
      const across = this._across();
      target.copy(v3.set(across * 0.24, (-across / this.aspect) * 0.16, 0).applyQuaternion(this.camera.quaternion)).add(this.focus).addScaledVector(back, 2);
    } else target.addScaledVector(back, off + (p.down ? 0 : 0.35));
    if (this.held) target.copy(this.held.mesh.position).addScaledVector(back, 0.12);
    if (this.tool === 'rinse') target.y += this.aim.point.y > 0 ? -0.5 : 0.5;
    this.tip.lerp(target, 1 - Math.exp(-dt * (p.down ? 26 : 12)));
    t.position.copy(this.tip);
    // the handle leaves at the lower right, like a hand holding it
    v3.set(this.aspect < 1 ? 0.62 : 0.8, -0.85, 0.1).applyQuaternion(this.camera.quaternion).addScaledVector(back, this.tool === 'polish' ? 1.5 : 0.75).normalize();
    t.quaternion.setFromUnitVectors(Z, v3);
    if (this.tool === 'polish') t.userData.spin.rotation.z += dt * (p.down ? 26 : 5);
    if (this.tool === 'tweezers') {
      this.jaw = damp(this.jaw ?? 1, p.down ? (this.held ? 0.55 : 0.05) : 1.4, 14, dt);
      t.userData.setOpen(this.jaw);
    }
  }

  _placeCue() {
    this.target = this._next();
    const show = this.target && this.trophyT < 0 && !this.auto && this.tool === STAGE_INFO[this.stage]?.tool && !(this.pointer.down && this.stage !== 'scrape');
    this.cue.visible = !!show;
    if (!show) return;
    this.cue.position.copy(this.target.mesh.position);
    this.cue.quaternion.copy(this.camera.quaternion);
    const k = (this.time * 0.9) % 1;
    this.cue.scale.setScalar((this.target.big ? 1.7 : 1) * (0.85 + k * 0.6) * clamp(this.width / this.aspect / 7, 0.8, 1.5));
    this.cue.material.opacity = 0.9 * (1 - k * k);
  }

  /** Everything that moves by itself: wobbling pieces, flying bits, foam, water, sparkles. */
  _life(dt) {
    const fly = (c, turn) => {
      c.out = Math.min(1, c.out + dt * 1.5);
      const k = c.out;
      // hop towards the camera, then drop out of view
      c.mesh.position.copy(c.from).addScaledVector(c.n, k * 2.6);
      c.mesh.position.y += Math.sin(k * 2.2) * 0.9 - k * k * k * 7;
      c.mesh.rotation.x += dt * turn;
      c.mesh.rotation.z += dt * turn * 0.7;
      if (c.out >= 1) c.mesh.visible = false;
    };
    for (const c of this.pieces) {
      if (c === this.core && c.out) continue;
      if (c.out) {
        if (c.out < 1) fly(c, 8);
        continue;
      }
      if (c.grow < 1) {
        // new tartar swells up out of nothing
        c.grow = Math.min(1, c.grow + dt * 1.8);
        const g = smooth(0, 1, c.grow);
        c.mesh.scale.copy(c.full).multiplyScalar(Math.max(0.001, g + Math.sin(g * Math.PI) * 0.18));
      }
      c.wob = damp(c.wob, 0, 5, dt);
      const loose = 1 - c.hp;
      if (c.wob < 0.004 && loose === 0) continue;
      const j = Math.sin(this.time * 38 + c.home.x * 9) * c.wob;
      c.mesh.position.copy(c.home).addScaledVector(c.n, loose * 0.06);
      c.mesh.position.x += j * 0.018;
      c.mesh.quaternion.copy(c.turn);
      c.mesh.rotateZ(j * 0.08 + loose * 0.12);
      c.mesh.rotateX(-loose * 0.22);
    }
    for (const b of this.bits) {
      if (b.out) {
        if (b.out < 1) fly(b, 5);
        continue;
      }
      if (this.held !== b) b.pull = Math.max(0, b.pull - dt * 0.5);
      b.shown = damp(b.shown, b.pull, 12, dt);
      b.wob = damp(b.wob, 0, 4, dt);
      const s = b.shown;
      b.mesh.position.copy(b.home).addScaledVector(b.n, s * 0.7);
      if (b.lead) {
        b.mesh.position.x += b.lead.x * s * 0.45;
        b.mesh.position.y += b.lead.y * s * 0.45;
      }
      b.mesh.position.x += Math.sin(this.time * 30) * 0.02 * b.wob;
    }

    // the tongue breathes, and dips out of the way when the mouth fills with water
    const breath = this.reduceMotion ? 0 : Math.sin(this.time * 1.1);
    this.tongue.position.y = -2.1 + breath * 0.04 - (this.shownLevel || 0) * 0.95;
    this.tongue.scale.set(1, 1 + breath * 0.015, 1);
    this.shownLevel = dt ? damp(this.shownLevel ?? 0, this.level, 5, dt) : this.level;
    this.pool.visible = this.shownLevel > 0.02;
    this.pool.position.y = lerp(POOL_LOW, POOL_HIGH, this.shownLevel) + Math.sin(this.time * 2.3) * 0.012;
    this.poolMat.normalScale.setScalar(0.2 + 0.12 * Math.sin(this.time * 3));

    if (this.stage !== 'done') {
      for (const g of this.glints) {
        const u = g.userData;
        if (!u.once) continue;
        u.t += dt;
        g.visible = u.once = u.t < 0.7;
        g.scale.setScalar(Math.max(0.001, Math.sin(clamp(u.t / 0.7) * Math.PI) * 0.95));
        g.material.rotation = u.t * 0.9;
      }
    }
    if (this.stage === 'done') {
      this.white = damp(this.white, 1, 1.6, dt);
      this.teethMat.userData.white.value = this.white;
      for (const g of this.glints) {
        const u = g.userData;
        const before = u.t;
        u.t += dt;
        if (before < 0 && u.t >= 0) {
          const t = this.teeth.filter((q) => q.i < 5)[Math.floor(Math.random() * 20)];
          toothPoint(t, 0.44, 0.35, g.position).addScaledVector(v1.set(t.nx, 0, t.nz), 0.15);
          if (this._every('glint', 0.9)) this.fx.play('sparkle', { volume: 0.16, rate: 0.9 + Math.random() * 0.25, pan: clamp(g.position.x / 3, -1, 1) * 0.4 });
        }
        g.visible = u.t >= 0 && u.t < 0.8;
        if (u.t > 0.8) u.t = -Math.random() * 1.2;
        const s = Math.sin(clamp(u.t / 0.8) * Math.PI);
        g.scale.setScalar(Math.max(0.001, s * 1.15));
        g.material.rotation = u.t * 0.9;
      }
    }
  }

  _particles(dt) {
    for (const m of this.puffs) {
      if (!m.visible) continue;
      const t = (m.userData.t += dt * 2.2);
      m.visible = t < 1;
      m.scale.setScalar(m.userData.size * (0.35 + 0.65 * Math.sqrt(Math.min(1, t))));
      m.material.opacity = 0.55 * (1 - t) ** 2;
    }
    const o = (this.dummy ||= new THREE.Object3D());
    let n = 0; // only live bubbles and crumbs are sent to the graphics chip
    for (const b of this.bubbles) {
      if (!b.on) continue;
      b.k = Math.min(1, b.k + dt * 4);
      if (b.slide) {
        b.slide += dt * 2.4;
        b.p.y -= dt * (0.6 + b.slide * 1.6);
        b.p.z += dt * 0.25;
        if (b.slide > 1) {
          b.on = false;
          continue;
        }
      }
      o.position.copy(b.p);
      o.rotation.set(0, 0, 0);
      o.scale.setScalar(Math.max(0.0001, b.size * smooth(0, 1, b.k) * (1 - Math.min(1, b.slide) * 0.7)));
      o.updateMatrix();
      this.foam.setMatrixAt(n++, o.matrix);
    }
    this.foam.count = n;
    this.foam.instanceMatrix.needsUpdate = true;
    n = 0;
    this.dustBits.forEach((b, i) => {
      if (b.life <= 0) return;
      b.life -= dt;
      b.v.y -= dt * 9;
      b.p.addScaledVector(b.v, dt);
      o.position.copy(b.p);
      o.rotation.set(i, b.life * 5, i * 2);
      o.scale.setScalar(Math.max(0.0001, b.size * clamp(b.life * 4)));
      o.updateMatrix();
      this.dust.setMatrixAt(n++, o.matrix);
    });
    this.dust.count = n;
    this.dust.instanceMatrix.needsUpdate = true;
    const wp = this.water.geometry.attributes.position;
    this.waterBits.forEach((b, i) => {
      b.life -= dt;
      if (b.life <= 0) return wp.setXYZ(i, 0, 0, -60);
      b.v.y -= dt * 9;
      b.p.addScaledVector(b.v, dt);
      return wp.setXYZ(i, b.p.x, b.p.y, b.p.z);
    });
    wp.needsUpdate = true;
  }

  // ---------------------------------------------------------------- just watch

  /** An invisible hand that uses the same finger moves as a player. */
  _autoplay(dt) {
    const p = this.pointer;
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    const a = (this.hand ||= { x: w * 0.6, y: h * 0.6, turn: 0, wait: 1, stage: '' });
    if (a.stage !== this.stage) {
      a.stage = this.stage;
      a.wait = 1.6;
      if (p.down) this.pointerUp();
    }
    a.wait -= dt;
    a.turn += dt;
    const t = this.held || this.target;
    if (!t || this.trophyT >= 0 || this.stage === 'done') {
      if (p.down) this.pointerUp();
      return;
    }
    v3.copy(t.mesh.position).project(this.camera);
    const x = ((v3.x + 1) / 2) * w;
    const y = ((1 - v3.y) / 2) * h;
    const cm = w / this._across();
    let to;
    let press = a.wait <= 0;
    if (this.held) {
      // pull the food slowly down and out
      to = [a.x + cm * dt * 0.5, a.y + cm * dt * 1.3];
      if (this.held.grab !== undefined && to[1] > h * 0.92) press = false;
    } else {
      // lift the hand when the work is near the edge, so the view can follow
      const seen = x > w * 0.12 && x < w * 0.88 && y > h * 0.16 && y < h * 0.78;
      if (!seen && a.wait <= 0) {
        press = false;
        a.wait = 0.7;
      }
      const wide = { scrape: 0.13, food: 0, polish: 0.42, rinse: 0.5, suction: 0.3 }[this.stage] * cm;
      const pace = this.stage === 'scrape' ? 13 : 4.2;
      to = [x + Math.sin(a.turn * pace) * wide, y + Math.cos(a.turn * pace * 0.61) * wide * 0.55];
      if (this.stage === 'scrape' || this.stage === 'food') press &&= Math.hypot(x - a.x, y - a.y) < cm * 0.3;
    }
    const k = this.held ? 1 : 1 - Math.exp(-dt * (this.stage === 'scrape' && p.down ? 22 : 6));
    a.x = clamp(lerp(a.x, to[0], k), 4, w - 4);
    a.y = clamp(lerp(a.y, to[1], k), 4, h - 4);
    this.pointerMove(a.x, a.y);
    if (press && !p.down) this.pointerDown(a.x, a.y, true);
    else if (!press && p.down) {
      this.pointerUp();
      a.wait = Math.max(a.wait, 0.5);
    }
  }

  setAuto(on) {
    if (this.auto && !on) this.pointerUp();
    this.auto = on;
    this.hand = null;
  }

  // ---------------------------------------------------------------- loop

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.gl.setPixelRatio(this.dpr);
    this.gl.setSize(w, h, false);
    this.aspect = w / h;
    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
  }

  /** Lowers or raises the sharpness so the frame rate stays smooth. */
  _pace(dt) {
    this.frames.push(dt);
    if (this.frames.length < 70) return;
    const mid = this.frames.sort((a, b) => a - b)[35];
    this.frames = [];
    const next = mid > 0.0215 ? Math.max(0.75, this.dpr * 0.85) : mid < 0.0172 ? Math.min(this.dprMax, this.dpr * 1.07) : this.dpr;
    // already at the lowest sharpness and still slow: refresh shadows less often
    if (mid > 0.0215 && this.dpr <= 0.76) this.shadowEvery = 4;
    if (Math.abs(next - this.dpr) < 0.03) return;
    this.dpr = next;
    this.resize();
  }

  step(dt) {
    const real = dt; // sounds don't slow down with the picture
    if (this.slow > 0) {
      this.slow -= dt;
      dt *= 0.3;
    }
    this.time += dt;
    this.touch.step(real);
    if (this.mode === 'head') {
      this.headStage.step(dt, this.time, this.camera, this.canvas.clientWidth || 1, this.canvas.clientHeight || 1);
      return;
    }
    this._placeCamera(dt);
    if (this.auto) this._autoplay(dt);
    if (this.trophyT >= 0) this._stepTrophy(dt);
    else this._work(dt);
    this._life(dt);
    if (this.stage !== 'done') {
      this._placeTool(dt);
      this._placeCue();
    }
    this._particles(dt);
  }

  render() {
    this.drawn = (this.drawn || 0) + 1;
    if (this.drawn % this.shadowEvery === 0) this.gl.shadowMap.needsUpdate = true;
    this.gl.render(this.mode === 'head' ? this.headStage.scene : this.scene, this.camera);
  }

  start() {
    let prev = performance.now();
    this.gl.setAnimationLoop(() => {
      const t = performance.now();
      const raw = (t - prev) / 1000;
      prev = t;
      if (raw < 0.2) this._pace(raw);
      this.step(Math.min(0.05, raw));
      this.render();
    });
  }

  stop() {
    this.gl.setAnimationLoop(null);
  }

  dispose() {
    this.disposed = true;
    this.stop();
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    this._stopLoops();
    this.headStage?.dispose();
    this.scene?.traverse((o) => {
      o.geometry?.dispose();
      for (const m of [].concat(o.material || [])) {
        for (const v of Object.values(m)) if (v?.isTexture) v.dispose();
        m.dispose();
      }
    });
    this.tartar?.dispose();
    this.food?.dispose();
    this.aimTeeth?.geometry.dispose();
    this.aimGums?.forEach((m) => m.geometry.dispose());
    this.paint?.tex.dispose();
    this.face?.material.userData.pores.dispose();
    this.env?.dispose();
    this.gl.dispose();
  }
}

/** v of the gum line on a tooth, a little above it. */
const nearGum = (t, up) => 0.2 + (0.8 * (t.h * up - 0.13)) / (t.h + 0.27);
const bigOne = (pieces) => pieces.find((p) => p.big);
