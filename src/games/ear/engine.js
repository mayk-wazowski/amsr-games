// Ear Perfect's 3D side: the customer's head, the trip into the ear, and the cleaning itself.
// React only sends it taps and tool choices, and shows the state it reports back.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { assetUrl } from '../../app/assetUrl.js';
import { dressHead, calmHair, lightHead } from '../../game/character/dressHead.js';
import { center, wall, radius, LENGTH, canalGeometry, canalMaterial, grainTexture, skinTexture, Film, makeDrum, makeHairs, placeHairs, DRUM_S, PLUG_S } from './canal.js';
import { WaxSet, LOOKS, makeSurprises } from './wax.js';
import { makeTools } from './tools3d.js';
import { KINDS, STAGES, STAGE_INFO } from './cases.js';
import { rng, clamp, smooth } from './noise.js';
import { Touch } from '../touch.js';
import { warmUp } from '../warm.js';

const TAU = Math.PI * 2;
const damp = THREE.MathUtils.damp;
const lerp = THREE.MathUtils.lerp;
const TONES = { light: '#f0c9b0', 'light-medium': '#e6b697', 'medium-light': '#e2b08e', medium: '#d9a27e', tan: '#c98f68', 'medium-deep': '#b67c57', deep: '#8a573b' };
/** Head models with no ear showing under the hair. */
const HAIR_OVER_EARS = new Set(['customer_f03', 'customer_f05']);
/** How deep the camera sits in each step (before the player zooms). */
const VIEW = { drops: 2.0, loosen: 2.75, pull: 1.9, crumbs: 2.3, rinse: 2.9, dry: 2.9, fluff: 2.6, done: 1.9 };
const PHOTO_S = 1.9;
const FIT = 1.2; // a stuck plug is a little wider than the tunnel
const STRINGS = { sticky: 22, gum: 20, peel: 12, layered: 10, flaky: 5, rock: 0 }; // sticky strings between the plug and the wall
const STRANDS = 22;
const LIFT = 46;
const CRUMB_TOOLS = new Set(['pick', 'tweezers', 'suction']);
// How each kind of wax sounds. bed: the loop under the hand and its speed. tick: the small slips. free: a piece lets go. shed: a lump or crumb comes off.
// ooze: what comes now and then in a pull. Each is [sound, speed, volume].
const VOICE = {
  sticky: { bed: ['stretch_loop', 0.84], tick: ['strand_pull', 0.84, 0.65], free: [['pop', 0.86, 0.85], ['squelch', 0.9, 0.9]], shed: [['pop_small', 0.9, 0.9], ['wet_tail', 0.95, 0.7]], ooze: [['gunk_ooze', 0.92, 1.1], ['squelch', 0.8, 0.8]], last: ['gunk_ooze', 0.85, 0.9] },
  gum: { bed: ['stretch_loop', 1.1], tick: ['squeeze_bit', 1.3, 1.1], free: [['ear_gum', 1, 1]], shed: [['ear_gum', 1.25, 0.8]], ooze: [['ear_gum', 0.88, 0.75], ['squelch', 1.15, 0.8]], last: ['ear_gum', 0.72, 0.8] },
  flaky: { bed: ['strip_peel_loop', 1.08], tick: ['pore_tick', 0.7, 0.95], free: [['ear_crack', 1.05, 0.7], ['ear_crumb', 1, 0.9]], shed: [['ear_crumb', 1.1, 1]], ooze: [['ear_crumb', 0.92, 0.9]], last: ['ear_crumb', 0.8, 0.9] },
  rock: { bed: ['squeeze_loop', 0.84], tick: [['ear_rock', 1.5, 0.45], ['strand_pull', 0.78, 0.6]], free: [['ear_crack', 0.75, 0.72], ['ear_rock', 0.8, 0.9]], shed: [['ear_rock', 1.2, 0.95], ['ear_crumb', 0.85, 0.4]], ooze: [['ear_rock', 0.78, 1], ['squeeze', 0.85, 1.1]], last: ['ear_rock', 0.7, 0.9] },
  layered: { bed: ['strip_peel_loop', 0.76], tick: [['squeeze_bit', 0.86, 1.2], ['strand_pull', 0.66, 0.5]], free: [['ear_layer', 0.95, 1]], shed: [['ear_layer', 1.3, 0.85]], ooze: [['ear_layer', 0.82, 0.8]], last: ['ear_layer', 0.72, 0.9] },
  peel: { bed: ['strip_peel_loop', 0.9], tick: ['stretch_bit', 0.95, 1], free: [['strand_long', 0.95, 1]], shed: [['pop_small', 0.85, 1], ['peel_bit', 0.9, 0.8]], ooze: [['strip_peel', 0.85, 0.85], ['ear_layer', 1.2, 0.6]], last: ['strand_long', 0.75, 0.9] },
};
const SOFT_TOOLS = new Set(['swab', 'brush']);
const SCRAPED = 0.42; // how much of the wax on the walls may be left for the water

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

function dotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(26, 24, 2, 32, 32, 30);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.35, 'rgba(225,245,250,0.6)');
  r.addColorStop(1, 'rgba(200,235,245,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export class EarEngine {
  /** onState(patch): stage, progress, tool... onEvent(name, data): ouch, pop, earDone... fx: sounds. */
  constructor(canvas, { onState, onEvent, fx, reduceMotion = false }) {
    this.canvas = canvas;
    this.onState = onState;
    this.onEvent = onEvent;
    this.fx = fx;
    this.touch = new Touch(fx);
    this.reduceMotion = reduceMotion;
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.gl.toneMapping = THREE.NeutralToneMapping;
    this.gl.toneMappingExposure = 1.05;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.04, 40);
    this.ray = new THREE.Raycaster();
    this.mode = 'head';
    this.time = 0;
    this.pointer = { x: 0, y: 0, down: false, dx: 0, dy: 0, inside: false, touch: false };
    this.zoom = 0;
    this.camS = 1.2;
    this.tool = 'drops';
    this.tip = new THREE.Vector3(0, 0, -2);
    this.last = {};
    this.dprMax = Math.min(window.devicePixelRatio || 1, 1.75);
    this.phone = !!window.matchMedia?.('(pointer: coarse)').matches;
    this.dpr = Math.min(this.dprMax, this.phone ? 1.25 : 1.5);
    this.lift = 0; // how far above the finger the tool works, in pixels
    this.frame = 0;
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
    onProgress?.(0.1);
    await breathe();
    this._buildHeadScene();
    const grains = { skin: grainTexture({ freq: 5, strength: 0.7, seed: 3 }), soft: grainTexture({ freq: 3, strength: 1.4, seed: 9 }), rough: grainTexture({ freq: 6, strength: 1.0, seed: 17 }) };
    grains.skin.repeat.set(3, 5);
    this.grains = grains;
    onProgress?.(0.3);
    await breathe();
    this._buildCanalScene();
    onProgress?.(0.55);
    await breathe();
    this._prepareEar({ side: 'left', kind: 'sticky', surprise: null, seed: 7 }, TONES.medium);
    await breathe();
    await this._warm(breathe, (k) => onProgress?.(0.6 + k * 0.35));
    this.resize();
  }

  /** Builds every shader and sends every texture to the graphics chip now, so no tool stutters on first use. */
  async _warm(breathe, onStep) {
    this.camera.position.set(0, 0, 0);
    await warmUp(this.gl, this.canal, this.camera, breathe, onStep);
  }

  _buildHeadScene() {
    const s = (this.head = new THREE.Scene());
    s.environment = this.env;
    lightHead(s, { back: '#16302f', edge: '#8ff0da' });
    this.headRoot = new THREE.Group();
    s.add(this.headRoot);
    const draco = new DRACOLoader().setDecoderPath(assetUrl('/draco/'));
    this.draco = draco;
    this.gltf = new GLTFLoader().setDRACOLoader(draco);
  }

  _buildCanalScene() {
    const s = (this.canal = new THREE.Scene());
    s.background = new THREE.Color('#1c0806');
    s.fog = new THREE.Fog('#2a0c08', 5, 15);
    s.environment = this.env;
    s.environmentIntensity = 0.3;
    s.add(new THREE.HemisphereLight('#ffe6dc', '#8a4a3c', 0.5));
    s.add(this.camera);
    const lamp = new THREE.SpotLight('#fff6ec', 6.8, 20, 1.2, 0.85, 0.85);
    lamp.position.set(0.22, 0.4, 0.15);
    lamp.target.position.set(0, 0, -5);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(1024, 1024);
    lamp.shadow.camera.near = 0.2;
    lamp.shadow.camera.far = 13;
    lamp.shadow.bias = -0.0008;
    lamp.shadow.normalBias = 0.02;
    lamp.shadow.radius = 4;
    this.camera.add(lamp, lamp.target);
    this.lamp = lamp;
    // warm light that seems to come through the thin skin deep inside
    this.glow = new THREE.PointLight('#ff6a48', 1.6, 5, 1.6);
    s.add(this.glow);

    this.film = new Film();
    this.wallMat = canalMaterial(this.grains.skin, this.film);
    this.wallMesh = new THREE.Mesh(new THREE.BufferGeometry(), this.wallMat);
    this.wallMesh.receiveShadow = true;
    this.proxy = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    this.drum = makeDrum();
    this.drum.receiveShadow = true;
    this.hairs = makeHairs();
    s.add(this.wallMesh, this.drum, this.hairs);

    this.wax = new WaxSet(this.grains);
    s.add(this.wax.group);
    this.crumbs = [];
    this.crumbGroup = new THREE.Group();
    s.add(this.crumbGroup);
    this.surprises = makeSurprises();
    this.trophy = new THREE.Group();
    this.trophy.position.set(0, 0.02, -1.25);
    this.camera.add(this.trophy);
    Object.values(this.surprises).forEach((g) => this.trophy.add(g));

    // sticky threads between the plug and the wall
    const threadGeo = new THREE.CylinderGeometry(1, 1, 1, 7, 6, true);
    const p = threadGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = 0.42 + Math.pow(Math.abs(p.getY(i)) * 2, 2) * 0.9;
      p.setX(i, p.getX(i) * k);
      p.setZ(i, p.getZ(i) * k);
    }
    threadGeo.computeVertexNormals();
    this.threadMat = new THREE.MeshPhysicalMaterial({ color: '#d28a28', roughness: 0.25, clearcoat: 0.9, emissive: new THREE.Color('#5a2600'), emissiveIntensity: 0.4 });
    // lumps that pack the gap between the plug and the wall until the pick frees them
    this.bridges = Array.from({ length: 10 }, (_, i) => {
      const m = new THREE.Mesh(this.wax.crumbGeos[i % 3], this.wax.crumbMats.sticky);
      m.castShadow = m.receiveShadow = true;
      return m;
    });
    this.strands = Array.from({ length: STRANDS }, () => new THREE.Mesh(threadGeo, this.threadMat));
    // what the pick has gathered: it grows on the loop until it falls off
    this.scoop = new THREE.Mesh(this.wax.crumbGeos[1], this.wax.crumbMats.sticky);
    this.scoop.castShadow = true;
    this.scoop.visible = false;
    this.gathered = 0;
    s.add(this.scoop);
    s.add(...this.bridges, ...this.strands);

    this.tools = makeTools();
    Object.values(this.tools).forEach((t) => s.add(t));

    // where to work next
    this.cue = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.125, 40), new THREE.MeshBasicMaterial({ color: '#fff7e0', transparent: true, opacity: 0.8, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
    this.cue.renderOrder = 20;
    s.add(this.cue);

    // drops, foam and water
    const wet = new THREE.MeshPhysicalMaterial({ color: '#f6d58a', roughness: 0.06, clearcoat: 1, transparent: true, opacity: 0.8 });
    this.drops = Array.from({ length: 5 }, () => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.075, 20, 14), wet);
      m.visible = false;
      m.userData.t = 1;
      s.add(m);
      return m;
    });
    this.foam = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshPhysicalMaterial({ color: '#fff3d6', roughness: 0.12, clearcoat: 1, transparent: true, opacity: 0.55, depthWrite: false }), 90);
    this.foam.frustumCulled = false;
    this.foamBits = Array.from({ length: 90 }, () => ({ life: 0, max: 1, size: 0, p: new THREE.Vector3() }));
    this.wax.group.add(this.foam);
    const N = 420;
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3).fill(99), 3));
    this.water = new THREE.Points(pg, new THREE.PointsMaterial({ map: dotTexture(), size: 0.075, transparent: true, depthWrite: false, opacity: 0.9 }));
    this.water.frustumCulled = false;
    this.waterBits = Array.from({ length: N }, () => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3() }));
    this.waterNext = 0;
    s.add(this.water);
    // the jet itself: a thin clear stream from the nozzle to the wall
    this.jet = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.55, 1, 14, 1, true), new THREE.MeshPhysicalMaterial({ color: '#dff4fb', roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.42, depthWrite: false, envMapIntensity: 1.6 }));
    this.jet.visible = false;
    s.add(this.jet);
    // crumbs that fly when the edge breaks loose
    this.dust = new THREE.InstancedMesh(this.wax.crumbGeos[0], this.wax.crumbMats.sticky, 60);
    this.dust.frustumCulled = false;
    this.dustBits = Array.from({ length: 60 }, () => ({ life: 0, size: 0, p: new THREE.Vector3(), v: new THREE.Vector3() }));
    this.dustNext = 0;
    s.add(this.dust);
  }

  // ---------------------------------------------------------------- customer's head

  async _manifest() {
    this.manifest ||= await fetch(assetUrl('/assets/characters/manifest.json')).then((r) => r.json());
    return this.manifest;
  }

  async showCustomer(customer) {
    if (this.customerId === customer.id) return;
    this.customerId = customer.id;
    try {
      const m = await this._manifest();
      const id = m.customerModels?.[customer.id] || 'head';
      const entry = { ...(m[id] || {}), ...(m.models?.[id] || {}) };
      if (this.modelId !== id) {
        const g = await this.gltf.loadAsync(assetUrl(entry.url));
        if (this.disposed || this.customerId !== customer.id) return;
        this._disposeHead();
        const obj = g.scene;
        const skins = dressHead(obj, entry);
        calmHair(obj);
        this.headRoot.add(obj);
        this.headRoot.updateMatrixWorld(true);
        this.modelId = id;
        this.morphs = [];
        obj.traverse((o) => o.morphTargetDictionary && this.morphs.push(o));
        this.earAt = this._findEar(skins);
        await this.gl.compileAsync(this.head, this.camera).catch(() => {});
      }
      this.onEvent('customerReady', customer.id);
    } catch (e) {
      console.warn('[ear] face did not load', e);
      this.earAt ||= new THREE.Vector3(0.08, 0, 0);
      this.onEvent('customerReady', customer.id);
    }
  }

  /** The point that sticks out furthest to the side at eye-to-nose height is the ear. */
  _findEar(skins) {
    const box = new THREE.Box3();
    skins.forEach((m) => box.expandByObject(m));
    const top = box.max.y;
    const best = new THREE.Vector3(0.05, 0.01, -0.01);
    skins.forEach((m) => {
      const p = m.geometry.attributes.position;
      for (let i = 0; i < p.count; i += 1) {
        v1.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
        if (v1.y < top - 0.17 || v1.y > top - 0.08 || Math.abs(v1.z) > 0.09) continue;
        if (v1.x > best.x) best.copy(v1);
      }
    });
    return best;
  }

  _disposeHead() {
    this.headRoot?.children.slice().forEach((c) => {
      c.traverse((o) => {
        o.geometry?.dispose();
        for (const m of [].concat(o.material || [])) {
          for (const v of Object.values(m)) if (v?.isTexture) v.dispose();
          m.dispose();
        }
      });
      this.headRoot.remove(c);
    });
  }

  /** A tiny tap from the phone, only when the player's own hand did it. */
  _buzz(ms) {
    if (!this.auto && !this.reduceMotion) navigator.vibrate?.(ms);
  }

  _express(name, w) {
    for (const m of this.morphs || []) {
      const i = m.morphTargetDictionary[name];
      if (i != null) m.morphTargetInfluences[i] = w;
    }
  }

  /** Glides from the face to the ear. Resolves when the camera reaches the ear. */
  flyToEar(side) {
    // hair hangs over the ear: stay back and let the dark iris close sooner
    this.earCovered = HAIR_OVER_EARS.has(this.modelId);
    this.gl.toneMappingExposure = 1.05;
    this.mode = 'head';
    this.fly = { t: 0, side: side === 'left' ? 1 : -1 };
    return new Promise((r) => (this.fly.done = r));
  }

  showHead() {
    this.gl.toneMappingExposure = 1.05;
    this.fly = null;
    this.mode = 'head';
    this._stopLoops();
  }

  // ---------------------------------------------------------------- one ear

  _prepareEar(def, tone) {
    this.def = def;
    this.kind = KINDS[def.kind];
    this.mirror = def.side === 'left' ? -1 : 1;
    this.pan = def.side === 'left' ? -0.3 : 0.3; // it leans to that ear, but both ears hear it
    const seed = def.seed % 97;
    this.wallMesh.geometry.dispose();
    this.wallMesh.geometry = canalGeometry(this.mirror, seed);
    this.proxy.geometry.dispose();
    this.proxy.geometry = canalGeometry(this.mirror, seed, true);
    this.wallMat.map?.dispose();
    this.wallMat.map = skinTexture(tone, seed);
    this.wallMat.userData.wax.value.set(LOOKS[def.kind].film);
    this.wallMat.userData.waxDeep.value.set(LOOKS[def.kind].deep).lerp(this.wallMat.userData.wax.value, 0.35);
    this.wallMat.userData.waxWet.value = Math.max(0.2, LOOKS[def.kind].coat);
    this.film.reset(seed);
    placeHairs(this.hairs, this.mirror, seed);
    center(DRUM_S, this.mirror, this.drum.position);
    this.drum.scale.set(this.mirror * 1.15, 1.22, 1);
    center(7.6, this.mirror, this.glow.position).y += 0.3;

    this.wax.show(def.kind);
    this.wax.setStretch(0, 0, 0);
    this.wax.group.visible = true;
    this.wax.group.scale.setScalar(radius(PLUG_S) * FIT);
    this.wax.group.rotation.set(0, 0, 0);
    this.threadMat.color.set(LOOKS[def.kind].mid);
    this.dust.material = this.wax.crumbMats[def.kind];
    for (const list of [this.foamBits, this.dustBits, this.waterBits]) list.forEach((b) => (b.life = 0));
    this.drops.forEach((d) => {
      d.userData.t = 1;
      d.visible = false;
    });

    const r = rng(def.seed + 3);
    this.crumbs.forEach((c) => this.crumbGroup.remove(c.mesh));
    this.crumbs = [];
    const n = 8;
    for (let i = 0; i < n; i++) {
      const s = i < 4 ? 2.9 + r() * 1.5 : 5.4 + r() * 2.2;
      const a = ((i + r() * 0.6) / 4) * TAU;
      const size = 0.075 + r() * 0.075;
      const mesh = this.wax.makeCrumb(def.kind, i, size);
      wall(s, a, this.mirror, 0.06, mesh.position);
      mesh.rotation.set(0, 0, a);
      this.crumbGroup.add(mesh);
      this.crumbs.push({ mesh, size, hp: 2, out: 0, next: 0, wob: 0, rub: 0 });
    }
    this.sectors = Array.from({ length: this.kind.sectors }, () => 0);
    this.bridges.forEach((b, i) => {
      b.material = this.wax.crumbMats[def.kind];
      b.visible = i < this.kind.sectors;
    });
    this.strandSnap = this.strands.map((m, i) => {
      m.visible = false;
      return { a: (i / Math.max(1, STRINGS[def.kind])) * TAU + r() * 0.5, at: 0.16 + r() ** 1.4 * 0.62, thick: 0.5 + r() ** 2 * 0.9, up: r() * 0.75, skew: (r() - 0.5) * 0.8, gone: i >= STRINGS[def.kind], back: 1 };
    });
    this.wet = def.kind === 'sticky' || def.kind === 'gum';
    this.scoop.material = this.wax.crumbMats[def.kind];
    this.scoop.visible = false;
    this.gathered = 0;
    this.slow = 0;
    this.kick = 0;
    this.rate = 0;
    this.soft = 0;
    this.softShown = 0;
    this.pull = 0;
    this.pullShown = 0;
    this.grabbed = false;
    this.speed = 0;
    this.lean = new THREE.Vector2();
    this.wobble = 0;
    this.plugGone = false;
    this.trophyT = -1;
    this.trophy.visible = false;
    Object.values(this.surprises).forEach((g) => (g.visible = false));
    this.shake = 0;
    this.zoom = 0;
    this.mistakes = 0;
    this.stageAt = 0;
    this.camS = 0.4;
  }

  startEar(def, customer, relax = false) {
    this.relax = relax;
    this.gl.toneMappingExposure = relax ? 0.86 : 1.05; // softer light to relax in
    this._prepareEar(def, TONES[customer?.look?.skinTone] || TONES.medium);
    this.mode = 'canal';
    this.stage = 'drops';
    const p = this.pointer;
    if (!p.inside || p.touch) {
      // nobody is pointing at the ear yet: rest the tool in the middle, not in a corner by the camera
      p.x = this.canvas.clientWidth / 2;
      p.y = this.canvas.clientHeight / 2;
      p.dx = p.dy = 0;
      this.lift = 0;
    }
    this._particles(0); // clears foam, dust and water left from the last ear
    this.photos = {};
    this.photos.before = this._photo();
    this._setStage('drops');
    this.onEvent('earStart', def);
  }

  /** Carries on with a visit that was cut off: everything before `stage` is already done. */
  skipTo(stage, mistakes = 0) {
    const at = STAGES.indexOf(stage);
    if (at < 1) return;
    this.mistakes = mistakes;
    this.soft = this.softShown = 1;
    if (at > STAGES.indexOf('loosen')) this.sectors.fill(1);
    if (at > STAGES.indexOf('pull')) {
      this.pull = this.pullShown = 1;
      this.plugGone = true;
      this.wax.group.visible = false;
      this.strands.forEach((m) => (m.visible = false));
    }
    if (at > STAGES.indexOf('crumbs')) {
      this.crumbs.forEach((c) => {
        c.out = 1;
        c.mesh.visible = false;
      });
      this.film.fade(0, SCRAPED);
    }
    if (at > STAGES.indexOf('rinse')) this.film.fade(0, 0);
    this.fluff = 0;
    this._setStage(stage);
  }

  _setStage(stage) {
    this.stage = stage;
    this.stageAt = this.time;
    this.spot = null;
    this.aside = null;
    const info = STAGE_INFO[stage];
    if (info) this.setTool(info.tool);
    if (stage === 'crumbs') this.film.mark();
    if (stage === 'rinse') {
      this.zoom = 0;
      this.film.mark();
    }
    if (stage === 'dry') this.film.wetAll();
    this._report(0, true);
  }

  _report(progress, force) {
    const v = Math.round(progress * 100) / 100;
    if (!force && v === this.reported) return;
    this.reported = v;
    this.onState({ stage: this.stage, progress: v, mistakes: this.mistakes });
  }

  setTool(id) {
    if (this.tool === id && this.toolShown) return;
    this._stopLoops();
    this.tool = id;
    this.toolShown = true;
    this.grabbed = false;
    Object.entries(this.tools || {}).forEach(([k, t]) => (t.visible = k === id));
    this.onState({ tool: id });
  }

  setZoom(z) {
    this.zoomedAt = this.time;
    this.zoom = clamp(z, -1.6, 3.2);
  }

  /** Same place, same light, no tools: the before and after pictures. */
  _photo() {
    const keep = { s: this.camS, tool: this.tools[this.tool].visible, cue: this.cue.visible };
    this.camS = PHOTO_S;
    this.tools[this.tool].visible = false;
    this.cue.visible = false;
    this.lean.set(0, 0);
    this._placePlug(0);
    this._placeCamera(0, true);
    this.gl.shadowMap.autoUpdate = true;
    this.gl.render(this.canal, this.camera);
    const src = this.gl.domElement;
    const side = Math.min(src.width, src.height);
    const c = document.createElement('canvas');
    c.width = c.height = Math.min(720, side);
    c.getContext('2d').drawImage(src, (src.width - side) / 2, (src.height - side) / 2, side, side, 0, 0, c.width, c.height);
    this.camS = keep.s;
    this.tools[this.tool].visible = keep.tool;
    this.cue.visible = keep.cue;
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
    const p = this.pointer;
    p.x = x;
    p.y = y;
    p.dx = p.dy = 0;
    p.down = true;
    p.fresh = true;
    p.inside = true;
    p.touch = touch;
    p.travel = 0;
    this.lift = 0;
  }

  pointerUp() {
    this.pointer.down = false;
    if (this.grabbed) this.fx.play('tweezer_click', { volume: 0.4, pan: this.pan });
    else this._letGo();
    this.grabbed = false;
    this._stopLoops();
  }

  _stopLoops() {
    this.touch.stop();
    this.fx.stop('suction');
  }

  // ---------------------------------------------------------------- helpers

  _aim() {
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    this.ray.setFromCamera({ x: (this.pointer.x / w) * 2 - 1, y: -((this.pointer.y - this.lift) / h) * 2 + 1 }, this.camera);
    const out = { drum: false, plug: false, point: null, uv: null, plane: null };
    this.proxy.updateMatrixWorld();
    const wallHit = this.ray.intersectObject(this.proxy, false)[0];
    const drumHit = this.ray.intersectObject(this.drum, false)[0];
    if (!this.plugGone) {
      const g = this.wax.group;
      const z = g.position.z + 0.45;
      const k = (z - this.ray.ray.origin.z) / this.ray.ray.direction.z;
      if (k > 0) out.plane = this.ray.ray.at(k, new THREE.Vector3());
      const hit = this.ray.intersectObject(this.wax.plugs[this.def.kind], false)[0];
      if (hit && (!wallHit || hit.distance < wallHit.distance + 0.3)) {
        out.plug = true;
        out.point = hit.point.clone();
      }
    }
    if (!out.point && drumHit && (!wallHit || drumHit.distance < wallHit.distance)) {
      out.drum = true;
      out.point = drumHit.point.clone();
      const a = Math.atan2(out.point.y - this.drum.position.y, out.point.x - this.drum.position.x);
      out.uv = { x: (a / TAU + 1) % 1, y: 0.86 };
    }
    if (!out.point && wallHit) {
      out.point = wallHit.point.clone();
      out.uv = { x: wallHit.uv.x, y: wallHit.uv.y };
    }
    out.point ||= this.ray.ray.at(5, new THREE.Vector3());
    return out;
  }

  _nearCrumb(reach = 30) {
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    let best = null;
    let bestD = Infinity;
    for (const c of this.crumbs) {
      if (c.out) continue;
      const z = c.mesh.position.z;
      if (!this.plugGone && z < this.wax.group.position.z + 0.2) continue; // still behind the plug
      v1.copy(c.mesh.position).project(this.camera);
      if (v1.z > 1) continue;
      const d = Math.hypot(((v1.x + 1) / 2) * w - this.pointer.x, ((1 - v1.y) / 2) * h - (this.pointer.y - this.lift));
      const size = (c.size / Math.max(0.5, this.camera.position.z - z)) * h * 0.9;
      if (d < Math.max(reach, size) && d < bestD) {
        best = c;
        bestD = d;
      }
    }
    return best;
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
    if (this.relax) return; // nothing can go wrong in Freeplay
    if (!this._every('ouch', 1.3)) return;
    this.mistakes += 1;
    this.shake = 1;
    this.onEvent('ouch', { text, mood });
    this.onState({ mistakes: this.mistakes });
  }

  _burst(at, n, power = 1) {
    for (let i = 0; i < n; i++) {
      const b = this.dustBits[this.dustNext++ % this.dustBits.length];
      b.life = 0.9 + Math.random() * 0.5;
      b.size = 0.012 + Math.random() * 0.03;
      b.p.copy(at);
      b.v.set((Math.random() - 0.5) * 1.1, Math.random() * 0.9, 0.3 + Math.random() * 1.1).multiplyScalar(power);
    }
  }

  // ---------------------------------------------------------------- how it feels, for the ears

  /** One small sound of this wax: which is 'tick', 'free', 'shed', 'ooze' or 'last'. Takes turns where there are several. */
  _voice(which, volume = 1, rate = 1, opts) {
    const v = VOICE[this.def.kind][which];
    const one = ([id, r, vol], more) => this.fx.play(id, { volume: vol * volume, rate: r * rate, pan: this.pan, ...opts, ...more });
    if (typeof v[0] === 'string') return one(v);
    if (which === 'ooze' || which === 'tick') return one(v[(this.voiceTurn = (this.voiceTurn || 0) + 1 + (Math.random() < 0.3)) % v.length]);
    // the second part comes just behind the first, so that both are heard
    v.forEach((x, i) => one(x, i ? { delay: (opts?.delay || 0) + 0.045 } : null));
  }

  /** What the tool is on now: 'wax', 'drum', 'water' or 'skin'. */
  _on(aim) {
    if (this.tool === 'rinse' && this.plugGone) return 'water';
    if (aim.plug || (CRUMB_TOOLS.has(this.tool) && this._nearCrumb()) || (aim.uv && !aim.drum && this.film.at(aim.uv) > 0.25)) return 'wax';
    return aim.drum ? 'drum' : 'skin';
  }

  /** The tool is set down: always a small sound, never as loud as the work itself. */
  _land(on) {
    const at = { pan: this.pan };
    if (on === 'water') return this.fx.play('wet_tail', { ...at, volume: 0.8, rate: 1.1 });
    if (SOFT_TOOLS.has(this.tool)) return this.fx.play('tissue_touch', { ...at, volume: this.tool === 'brush' ? 0.55 : 0.8, rate: this.tool === 'brush' ? 0.8 : 0.95 });
    if (on === 'drum') return this.fx.play('ear_drum', { ...at, volume: 0.5 });
    this.fx.play('ear_tap', { ...at, volume: on === 'wax' ? 0.65 : 0.7, rate: on === 'wax' ? 0.85 : 1.1 });
    if (on === 'wax') this.fx.play('squeeze_bit', { ...at, volume: 0.45, rate: VOICE[this.def.kind].bed[1], delay: 0.03 });
  }

  /** The tool lifts off again: wax holds on to it for a moment, water drips after. */
  _letGo() {
    const on = this.contact;
    this.contact = null;
    if (!on) return;
    const at = { pan: this.pan };
    if (on === 'water') this.fx.play('wet_tail', { ...at, volume: 0.6, rate: 0.85, delay: 0.05 });
    else if (this.tool === 'suction') this.fx.play('pore_suck', { ...at, volume: 0.8, rate: 0.75 });
    else if (SOFT_TOOLS.has(this.tool)) this.fx.play('tissue_touch', { ...at, volume: 0.4, rate: 1.15 });
    else if (on === 'wax') this.fx.play('stretch_bit', { ...at, volume: 0.7, rate: VOICE[this.def.kind].bed[1] });
    else this.fx.play('ear_tap', { ...at, volume: 0.45, rate: 1.4 });
  }

  /** The tool moves over something that doesn't give: stiff wax creaks, skin only whispers. */
  _rub(on, move) {
    if (this.tool === 'suction') this.touch.play('vacuum_loop', 0.75, on === 'wax' ? 0.84 : 1 + this._hand(0.12), this.pan);
    if (!move) return;
    if (this.tool === 'swab') this.touch.play('ear_swab_loop', this._hand(0.7), on === 'wax' ? 0.88 : 1, this.pan);
    else if (this.tool === 'brush') this._stroke();
    else if (on === 'wax') {
      this.touch.play('squeeze_loop', this._hand(0.75), VOICE[this.def.kind].bed[1] * 1.05, this.pan);
      if (this.touch.due('stiff', move, 0.11)) this._voice('tick', 0.35, 0.92);
    } else {
      this.touch.play('tissue_loop', this._hand(0.8), 1.05, this.pan);
      if (on === 'drum' && this.touch.due('drum', move, 0.3)) this.fx.play('ear_drum', { volume: 0.35, pan: this.pan });
    }
  }

  /** A brush stroke is heard where the brush is: a little further left or right. */
  _stroke() {
    const side = clamp((this.pointer.x / (this.canvas.clientWidth || 1) - 0.5) * 0.9, -0.45, 0.45);
    this.touch.play('ear_brush_loop', this._hand(1.15), 0.92 + this._hand() * 0.14, clamp(this.pan * 0.7 + side, -1, 1));
  }

  /** The big piece on its way out. go: how fast, 0 to 1. went: how far since the last frame. The closer to the end, the fuller, higher and quicker it gets. */
  _drag(go, went) {
    const k = this.pull;
    const [bed, rate] = VOICE[this.def.kind].bed;
    this.touch.play(bed, go * (0.7 + 0.3 * k), rate * (0.88 + 0.34 * k), this.pan);
    // the long peel and hard plugs also strain under the hand
    if (!this.wet) this.touch.play('stretch_loop', go * (this.def.kind === 'peel' ? 0.12 + 0.35 * k : 0.25 * k), 0.75 + 0.35 * k, this.pan);
    if (this.touch.due('drag', went, lerp(0.022, 0.011, k))) this._voice('tick', 0.5 + 0.35 * k, 0.86 + 0.34 * k + Math.random() * 0.12, { pan: clamp(this.pan + (Math.random() - 0.5) * 0.4, -1, 1) });
  }

  /** The bell at the end of a step waits until the last pop has been heard. */
  _chime() {
    this.fx.play('count_milestone', { volume: 0.7, delay: 0.38 });
  }

  // ---------------------------------------------------------------- the work

  _work(dt) {
    const p = this.pointer;
    const fresh = p.fresh;
    p.fresh = false;
    const moved = Math.hypot(p.dx, p.dy);
    const dy = p.dy;
    p.dx = p.dy = 0;
    // A tap lands exactly under the finger. Once the finger drags, the tool slides up out from under it.
    if (p.touch && p.down) {
      p.travel += moved;
      this.lift = this.tool === 'drops' ? 0 : LIFT * smooth(8, 90, p.travel);
    }
    const aim = this._aim();
    this.aim = aim;
    if (!p.down) this.rate = 0;
    if (!p.down) this.contact = null;
    if (!p.down || this.trophyT >= 0 || this.stage === 'done') return;
    const h = this.canvas.clientHeight || 1;
    const move = moved / Math.min(h, this.canvas.clientWidth || h);
    this.rate = damp(this.rate, move / Math.max(dt, 0.004), 14, dt); // screens a second: the same on any screen and at any frame rate

    if (this.tool !== 'drops') {
      this.contact = this._on(aim);
      if (fresh && !(this.tool === 'tweezers' && this.stage === 'pull' && aim.plug)) this._land(this.contact);
    }

    if (this.tool === 'drops') {
      if (!fresh && !this._every('drip', 0.55)) return;
      if (fresh) this.last.drip = this.time;
      if (this.plugGone) this.fx.play('ear_tap', { volume: 0.7, pan: this.pan });
      if (this.plugGone) return this._hint('The big piece is out. No more drops needed.');
      const d = this.drops.find((x) => x.userData.t >= 1);
      if (!d) return;
      d.userData.t = 0;
      d.userData.from = this.tools.drops.position.clone();
      d.userData.to = aim.plug ? aim.point : this.wax.group.position.clone().add(v1.set(0, 0.3, 0.7));
      d.visible = true;
      this.fx.play('dropper_squeeze', { volume: 0.7, pan: this.pan });
      return;
    }

    if (CRUMB_TOOLS.has(this.tool)) {
      const c = this._nearCrumb(this.tool === 'suction' ? 40 : p.touch ? 36 : 26);
      const busy = this.grabbed || (this.stage === 'loosen' && this.tool === 'pick' && aim.plug) || (this.stage === 'pull' && aim.plug);
      if (c && !busy) {
        aim.point.copy(c.mesh.position);
        c.rub += move;
        if (this.tool === 'suction') this.touch.play('vacuum_loop', 0.75, 0.9, this.pan);
        else this.touch.play(this._bed(), this._hand(0.75), VOICE[this.def.kind].bed[1] * 1.1, this.pan);
        if (this.time > c.next && (fresh || c.rub > 0.005 || this.tool === 'suction')) {
          c.next = this.time + 0.14;
          c.rub = 0;
          c.hp -= this.tool === 'pick' ? 1 : 2;
          c.wob = 1;
          if (c.hp <= 0) {
            c.out = 0.001;
            this.last.crumb = this.time;
            c.from = c.mesh.position.clone();
            // the bigger the crumb, the deeper it sounds
            if (this.tool === 'suction') this.fx.play('vacuum_slurp', { pan: this.pan, rate: 1.05 - c.size * 1.2 });
            else this._voice('shed', 1, 1.2 - c.size * 1.8);
            this._buzz(10);
            this._burst(c.mesh.position, 5, 0.5);
          } else this._voice('tick', 0.8);
        }
        return;
      }
    }

    // a finger still resting where a crumb just came off is not a mistake
    if (this.plugGone && aim.drum && CRUMB_TOOLS.has(this.tool)) this._rub('drum', move);
    if (this.plugGone && aim.drum && this.time - (this.last.crumb ?? -9) < 0.5) return;
    if (this.plugGone && aim.drum && CRUMB_TOOLS.has(this.tool)) return this._hurt('Ouch! That’s my eardrum!');

    if (this.tool === 'pick') {
      if (this.plugGone) return this._shave(aim, move);
      if (this.soft < 0.99 || this.stage !== 'loosen' || !aim.plane) this._rub(this.contact, move);
      if (this.soft < 0.99) return this._hint('Too stiff. Soften it with drops first.');
      if (this.stage !== 'loosen' || !aim.plane) return;
      const c = this.wax.group.position;
      const x = aim.plane.x - c.x;
      const y = aim.plane.y - c.y;
      const r = Math.hypot(x, y) / radius(PLUG_S);
      if (r < 0.42) this._rub('wax', move);
      if (r < 0.42) return this._hint('Work around the edge, not the middle.');
      if (r > 1.35) return this._shave(aim, move);
      const n = this.sectors.length;
      const i = Math.floor(((Math.atan2(y, x) / TAU + 1) % 1) * n) % n;
      if (!move) return;
      this._cling(this.sectors[i] < 1 ? 1 - this.sectors[i] * 0.45 : 0.35, move); // stuck fast at first, easier as it frees
      this.wobble = Math.min(1, this.wobble + move * 3);
      this.lean.lerp(v1.set(-x, -y, 0), 0.05);
      if (this.sectors[i] >= 1) return;
      this.sectors[i] = Math.min(1, this.sectors[i] + move * (this.def.kind === 'rock' ? 4.2 : 6));
      if (this.sectors[i] >= 1) {
        wall(PLUG_S - 0.4, ((i + 0.5) / n) * TAU, this.mirror, 0.12, v2);
        this._burst(v2, this.def.kind === 'sticky' ? 5 : 11);
        // this part of the edge pops free
        this._voice('free', 1, 0.95 + Math.random() * 0.12);
        this.wobble = 1;
        this._buzz(14);
      }
      const done = this.sectors.reduce((a, b) => a + b, 0) / n;
      this._report(done);
      if (this.sectors.every((s) => s >= 1)) {
        this._chime();
        this._setStage('pull');
      }
      return;
    }

    if (this.tool === 'tweezers' || this.tool === 'suction') {
      const near = aim.plane && Math.hypot(aim.plane.x - this.wax.group.position.x, aim.plane.y - this.wax.group.position.y) < 1.05;
      if (!this.grabbed && (this.plugGone || this.soft < 0.99 || this.stage === 'loosen' || !near || (this.tool === 'suction' && !this.kind.suction))) this._rub(this.contact, move);
      if (this.plugGone) return;
      if (this.soft < 0.99) return this._hint('It won’t move yet. Soften it with drops first.');
      if (this.stage === 'loosen') return this._hint('Still stuck to the walls. Loosen the edge with the pick.');
      if (this.tool === 'suction') {
        if (!near) return;
        if (!this.kind.suction) return this._hint('Too hard for suction. Use the tweezers.');
        this.touch.play('vacuum_loop', 0.7, 0.8 + this.pull * 0.35, this.pan);
        this.pull = Math.min(1, this.pull + dt * (0.1 + 0.16 * this.pull));
        this._drag(0.45 + this.pull * 0.4, dt * 0.13);
        if (this._every('ooze', 1.15)) this._voice('ooze', 0.55 + this.pull * 0.4, 0.92 + this.pull * 0.16);
        this.wobble = Math.max(this.wobble, 0.35);
      } else {
        if (!this.grabbed) {
          if (!near) return;
          this.grabbed = true;
          this.speed = 0;
          this.fx.play('tweezer_click', { pan: this.pan });
          this._buzz(10);
          this.fx.play('squelch', { volume: 0.5, pan: this.pan });
          return;
        }
        this.speed = damp(this.speed, dy / h / Math.max(dt, 0.004), 9, dt);
        if (this.speed > 1.5 && this.pull < 0.8 && !this.relax) {
          this.grabbed = false;
          p.down = false;
          this.pull = Math.max(0, this.pull - 0.14);
          this.fx.play('hair_slip', { pan: this.pan });
          this.fx.play('strand_long', { pan: this.pan });
          return this._hurt('Too fast! Slowly, please.', 'wince');
        }
        this.pull = clamp(this.pull + (dy / h) * (p.touch ? 1.6 : 1.15) * this.kind.pullSpeed);
        // the slower the pull, the fewer strings let go: you can almost count them
        this._drag(clamp(Math.pow(Math.abs(this.speed) * 1.9, 0.6)), Math.abs(dy) / h);
        if (dy > 0 && this._every('ooze', lerp(1.35, 0.8, this.pull))) {
          this._voice('ooze', 0.6 + this.pull * 0.45, 0.92 + this.pull * 0.18);
          this._buzz(9);
        }
      }
      this._report(this.pull);
      if (this.pull >= 1) this._pop();
      return;
    }

    if (this.tool === 'rinse') {
      if (!this.plugGone) this._rub(this.contact, move);
      if (!this.plugGone) return this._hint('Take the big piece out first.');
      // the stream sounds rounder deep inside, and livelier while it sweeps
      this.touch.play('ear_rinse_loop', 0.75 + this._hand(0.25), 1.06 - 0.16 * (aim.uv?.y ?? 0.5) + this._hand(0.06), this.pan);
      this._spray(aim.point, dt);
      if (!aim.uv || this.stage !== 'rinse') return;
      this.film.brush(aim.uv, 0, -760 * dt, 0.95);
      this.film.brush(aim.uv, 1, 900 * dt, 0.9);
      if (!this._every('measure', 0.12)) return;
      const left = this.film.total(0) / this.film.start;
      this._report(clamp((1 - left) / 0.82));
      if (left < 0.18) {
        this.film.fade(0, 0);
        this.touch.stop();
        this.fx.play('vacuum_slurp', { pan: this.pan, rate: 0.75 });
        this._chime();
        this._setStage('dry');
      }
      return;
    }

    if (this.tool === 'swab') {
      if (this.stage !== 'dry') this._rub(this.contact, move);
      if (this.stage !== 'dry') return this._hint(this.plugGone ? 'Rinse first, then dry.' : 'Take the big piece out first.');
      if (!aim.uv || !move) return;
      // wet cotton is heavy and squishy; it gets lighter as the wall dries
      const damp_ = 1 - (this.reported || 0);
      this.touch.play('ear_swab_loop', this._hand(0.95), 1.06 - 0.18 * damp_, this.pan);
      if (this.touch.due('swab', move, 0.13) && this._every('roll', 0.12)) this.fx.play('swab_roll', { volume: 0.55 + 0.4 * damp_, rate: 1.1 - 0.2 * damp_, pan: this.pan });
      this.film.brush(aim.uv, 1, -move * 1500 - 60 * dt, 0.8);
      if (!this._every('measure', 0.12)) return;
      const left = this.film.total(1) / this.film.wetStart;
      this._report(clamp((1 - left) / 0.84));
      if (left < 0.16) {
        this.film.fade(1, 0);
        this.fluff = 0;
        this._chime();
        this._setStage('fluff');
      }
      return;
    }

    if (this.tool === 'brush') {
      if (!move) return;
      this._stroke();
      if (this._every('fluffbit', 0.16)) this._burst(aim.point, 1, 0.25);
      if (this.stage !== 'fluff') return;
      this.fluff = Math.min(1, this.fluff + Math.min(move, 0.03) / 5);
      this._report(this.fluff);
      if (this.fluff >= 1) this._finish();
    }
  }

  /** How fast the hand goes, as loudness: 0 at rest, 1 for a quick rub. */
  _hand(k = 1) {
    return clamp(Math.pow(this.rate * 0.9, 0.6) * k);
  }

  /** What holds the wax: glue that stretches when it is wet, dry glue that slips when it is not. */
  _bed() {
    return VOICE[this.def.kind].bed[0];
  }

  /** The pick working wax loose: a quiet sticky bed, and small pops you can count. k: how much wax it meets. The more there is, the fuller and slower it goes. */
  _cling(k, move) {
    this.touch.play(this._bed(), this._hand(1.15 * k), VOICE[this.def.kind].bed[1] * (1.24 - 0.2 * k), this.pan);
    if (k < 0.6) this.touch.play('tissue_loop', this._hand(0.8 * (1 - k)), 1.05, this.pan);
    if (k < 0.3 || !this.touch.due('cling', move, 0.05 + 0.04 * k)) return;
    this._voice('tick', (0.45 + Math.random() * 0.45) * (0.5 + 0.5 * k), 1.2 - 0.25 * k + Math.random() * 0.2, { pan: clamp(this.pan + (Math.random() - 0.5) * 0.7, -1, 1) });
  }

  /** The pick over the walls: it shaves the wax off, and what comes off gathers on the loop. */
  _shave(aim, move) {
    if (!move) return;
    const wax = aim.uv && !aim.drum ? this.film.at(aim.uv) : 0;
    this._cling(wax < 0.04 ? 0.3 : 0.8 + 0.35 * smooth(0.04, 0.6, wax), move);
    if (wax < 0.04) return;
    const got = this.film.scrape(aim.uv, Math.min(1, move * 26), 0.4);
    this.gathered += got / 2.6;
    if (this._every('shavebit', 0.07) && got > 0.004) this._burst(aim.point, 1, 0.35);
    if (this.gathered > 1) {
      // the loop is full: the lump drops off
      this.gathered = 0;
      this._voice('shed', 1, 0.9);
      this._burst(this.tools.pick.position, 9, 0.8);
      this._buzz(10);
    }
  }

  _spray(at, dt) {
    const from = this.tools.rinse.position;
    this.sprayDue = (this.sprayDue || 0) + dt * 420;
    while (this.sprayDue > 1) {
      this.sprayDue -= 1;
      const b = this.waterBits[this.waterNext++ % this.waterBits.length];
      if (Math.random() < 0.25) {
        b.p.lerpVectors(from, at, Math.random());
        b.v.subVectors(at, from).multiplyScalar(2.6);
        b.life = 0.22;
      } else {
        b.p.copy(at);
        center(-at.z, this.mirror, v1).sub(at).normalize();
        b.v.set((Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 1.6, Math.random() * 0.9).addScaledVector(v1, 0.9);
        b.life = 0.35 + Math.random() * 0.35;
      }
    }
  }

  /** The big moment: the plug leaves the ear and turns in front of the camera. */
  _pop() {
    this.plugGone = true;
    this.grabbed = false;
    this.contact = null;
    this._stopLoops();
    this.strands.forEach((m) => (m.visible = false));
    this.trophyT = 0;
    this.trophy.visible = true;
    this.trophyFrom = this.wax.group.position.clone();
    this.wax.setStretch(0, 0, 0);
    this.fx.makeWay?.();
    this.fx.play('ear_release', { volume: 1.15, pan: this.pan * 0.4, rate: { rock: 0.86, layered: 0.93, flaky: 1.05, gum: 1.08 }[this.def.kind] ?? 1, force: true });
    // the last of it lets go behind the pop, each kind in its own way
    this._voice('last', 1.5, 1, { pan: this.pan * 0.6, delay: 0.16 });
    this.fx.play('gunk_ooze', { volume: this.wet ? 1 : 0.65, rate: 0.9, pan: this.pan * 0.6, delay: 0.6 });
    this.slow = this.reduceMotion ? 0 : 0.3;
    this.kick = this.reduceMotion ? 0 : 1;
    this.film.smear(PLUG_S / LENGTH);
    this.toolShown = false;
    this.tools[this.tool].visible = false;
    this.onEvent('pop', { ...this.def, kindName: this.kind.name });
  }

  _stepTrophy(dt) {
    const t = (this.trophyT += dt);
    const g = this.wax.group;
    const surprise = this.def.surprise && this.surprises[this.def.surprise];
    const inFront = this.trophy.localToWorld(v1.set(0, 0, 0));
    g.position.lerpVectors(this.trophyFrom, inFront, smooth(0, 0.55, t));
    const size = lerp(radius(PLUG_S), 0.36, smooth(0, 0.6, t));
    // the long peel turns side-on, so all of it can be seen
    const yaw = this.def.kind === 'peel' ? smooth(0.1, 0.9, t) * 1.2 + 0.2 * Math.sin(t * 1.7) : 0.85 * Math.sin(t * 1.7);
    g.rotation.set(0.35 * Math.sin(t * 1.1), yaw, 0.5 + t * 0.12);
    const crack = surprise ? smooth(1.5, 1.72, t) : 0;
    g.scale.setScalar(Math.max(0.0001, size * (1 - crack)));
    if (surprise) {
      if (t > 1.5 && !surprise.visible) {
        surprise.visible = true;
        this._burst(inFront, 26, 1.3);
        // the shell opens at once; the sparkle waits until it can be seen
        this.fx.play('pop_juicy', { rate: 0.95, force: true });
        this._voice('shed', 0.7, 0.95, { delay: 0.09 });
        this.fx.play('sparkle', { volume: 0.4, delay: 0.22 });
        this.onEvent('surprise', this.def.surprise);
      }
      const k = smooth(1.5, 1.85, t);
      surprise.scale.setScalar(Math.max(0.001, k * (1 + Math.sin(k * Math.PI) * 0.25)) * 0.95);
      surprise.rotation.set(0.35 + Math.sin(t * 1.4) * 0.15, (t - 2.3) * 1.2, // faces the player first
         Math.sin(t * 2) * 0.08);
    }
    const end = surprise ? 4.4 : 2.6;
    const leave = smooth(end - 0.4, end, t);
    this.trophy.position.y = 0.02 - leave * 1.4;
    if (t >= end) {
      this.trophyT = -1;
      this.trophy.visible = false;
      this.trophy.position.y = 0.02;
      if (surprise) surprise.visible = false;
      g.visible = false;
      this._setStage('crumbs');
    }
  }

  _finish() {
    this._stopLoops();
    this.crumbs.forEach((c) => (c.mesh.visible = false));
    this.tools[this.tool].visible = false;
    this.toolShown = false;
    this.photos.after = this._photo();
    this.stage = 'done';
    this.stageAt = this.time;
    this._report(1, true);
    this.fx.play('stage_complete', { volume: this.relax ? 0.35 : 0.7 });
    this.onEvent('earDone', { ...this.def, photos: this.photos, mistakes: this.mistakes });
  }

  // ---------------------------------------------------------------- per-frame placement

  _placePlug(dt) {
    if (this.trophyT >= 0 || (this.plugGone && !this.wax.group.visible)) return;
    const g = this.wax.group;
    this.pullShown = dt ? damp(this.pullShown, this.pull, 10, dt) : this.pull;
    const s = lerp(PLUG_S, Math.max(1.0, this.camS + 0.95), this.pullShown);
    center(s, this.mirror, g.position);
    this.wobble = damp(this.wobble, 0, 3, dt);
    this.lean.multiplyScalar(Math.exp(-dt * 2));
    const jig = Math.sin(this.time * 26) * 0.012 * this.wobble;
    g.position.x += this.lean.x * 0.05 + jig;
    g.position.y += this.lean.y * 0.05 - jig * 0.6;
    g.rotation.set(-this.lean.y * 0.07 + this.pullShown * 0.35, this.lean.x * 0.07, this.pullShown * 0.5);
    const squeeze = this.grabbed ? clamp(this.speed * 0.12, 0, 0.12) : 0;
    // stuck wax is packed right into the walls; as the edge comes free it shrinks away from them
    const free = this.sectors.reduce((a, b) => a + b, 0) / this.sectors.length;
    this.freeShown = dt ? damp(this.freeShown ?? 0, free, 5, dt) : free;
    const base = radius(PLUG_S) * lerp(FIT, 1, this.freeShown) * (1 - this.pullShown * 0.22);
    g.scale.set(base * (1 - squeeze), base * (1 - squeeze), base * (1 + squeeze * 2.2 + this.pullShown * 0.15));

    // thick bridges that hold the rim until the pick frees them
    const n = this.kind.sectors;
    this.bridges.forEach((b, i) => {
      const loose = this.sectors[i] ?? 1;
      b.visible = i < n && loose < 1 && !this.plugGone;
      if (!b.visible) return;
      const a = ((i + 0.5) / n) * TAU;
      const j = Math.sin(i * 12.9 + n);
      wall(PLUG_S - 0.42 + j * 0.1, a + j * 0.2, this.mirror, 0.1 + loose * 0.05, b.position);
      if (loose > 0) b.position.addScaledVector(v1.set(Math.sin(this.time * 31 + i), Math.cos(this.time * 27), 0), 0.012 * this.wobble);
      const k = (0.27 + j * 0.05) * (1 - loose * 0.55);
      b.scale.set(k * 0.8, k * 1.45, k);
      b.rotation.set(j * 0.4, 0, a);
    });
    // the rim stays stuck to the walls for a while and the middle is drawn out, then it all lets go
    const hold = smooth(0, 0.18, this.pullShown) * (1 - smooth(0.3, 0.62, this.pullShown));
    this.wax.setStretch(hold * (this.def.kind === 'rock' ? 0.15 : this.wet ? 1 : 0.6), this.grabbed ? smooth(0, 0.1, this.pullShown + 0.03) : 0, dt);
    // strings that stretch, thin out and snap back to the wall while it slides out
    this.strands.forEach((m, i) => {
      const st = this.strandSnap[i];
      if (st.back < 1) st.back = Math.min(1, st.back + dt * 5);
      m.visible = !this.plugGone && (st.gone ? st.back < 1 : this.pullShown > 0.015);
      if (!m.visible) return;
      // from the wall around the plug to its front edge, a little askew, so that the strings cross
      wall(PLUG_S - 0.15 - st.up, st.a + st.skew, this.mirror, -0.02, v1);
      v2.set(Math.cos(st.a) * 0.6, Math.sin(st.a) * 0.64, 0.34).multiplyScalar(base).add(g.position);
      const k = this.pullShown / st.at;
      if (st.gone) {
        v2.lerp(v1, smooth(0, 1, st.back) * 0.94);
        this._thread(m, v1, v2, 0.012 + 0.03 * st.back);
        return;
      }
      v2.y -= Math.sin(this.time * 9 + i * 2) * 0.012 * this.wobble;
      this._thread(m, v1, v2, 0.06 * st.thick * Math.pow(Math.max(0, 1 - k), 0.8) + 0.006);
      if (k >= 1) {
        st.gone = true;
        st.back = 0;
        this.fx.play(st.thick > 1 ? 'strand_long' : 'strand_pull', { volume: 0.6 + st.thick * 0.3, pan: clamp(this.pan + Math.cos(st.a) * 0.25, -1, 1), rate: 1.15 - st.thick * 0.25 });
        this._burst(v2, 3, 0.4);
        this.wobble = Math.max(this.wobble, 0.5);
      }
    });
  }

  _thread(m, a, b, r) {
    m.position.addVectors(a, b).multiplyScalar(0.5);
    v3.subVectors(b, a);
    const l = v3.length();
    m.quaternion.setFromUnitVectors(UP, v3.divideScalar(l || 1));
    m.scale.set(r, l, r);
  }

  _placeCamera(dt, still) {
    const cam = this.camera;
    const portrait = this.aspect < 1;
    // keep the whole tunnel in view on a tall phone as well as on a wide screen
    const half = THREE.MathUtils.degToRad(31);
    const fov = portrait ? Math.min(88, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(half) / Math.pow(this.aspect, 0.72)))) : 62;
    if (Math.abs(cam.fov - fov) > 0.01 || cam.view?.enabled) {
      cam.fov = fov;
      cam.clearViewOffset();
      cam.updateProjectionMatrix();
    }
    if (!still) {
      const limit = this.plugGone ? 6.4 : PLUG_S - 1.55;
      const want = clamp((VIEW[this.stage] ?? 2) + this.zoom, 0.5, limit);
      this.camS = damp(this.camS, want, this.time - this.stageAt < 1.5 ? 2.2 : 5, dt);
    }
    center(this.camS, this.mirror, cam.position);
    center(this.camS + 3.4, this.mirror, v1);
    if (!still) {
      const w = this.canvas.clientWidth || 1;
      const h = this.canvas.clientHeight || 1;
      const m = this.reduceMotion ? 0 : 1;
      const px = this.pointer.inside && !this.pointer.touch ? (this.pointer.x / w - 0.5) * 0.35 : 0;
      const py = this.pointer.inside && !this.pointer.touch ? (0.5 - this.pointer.y / h) * 0.3 : 0;
      this.look ||= new THREE.Vector2();
      this.look.x = damp(this.look.x, px, 3, dt);
      this.look.y = damp(this.look.y, py, 3, dt);
      this.turned ||= new THREE.Vector2();
      this.turned.x = damp(this.turned.x, this.aside?.x ?? 0, 4, dt);
      this.turned.y = damp(this.turned.y, this.aside?.y ?? 0, 4, dt);
      v1.x += this.look.x + this.turned.x;
      v1.y += this.look.y + this.turned.y;
      cam.position.x += Math.sin(this.time * 0.7) * 0.012 * m;
      cam.position.y += Math.sin(this.time * 0.9 + 1) * 0.014 * m;
      this.kick = damp(this.kick || 0, 0, 4, dt);
      cam.position.z += this.kick * 0.16 * m;
      this.shake = damp(this.shake, 0, 5, dt);
      cam.position.x += Math.sin(this.time * 47) * 0.05 * this.shake * m;
      v1.y += Math.sin(this.time * 39) * 0.16 * this.shake * m;
    }
    cam.up.copy(UP);
    cam.lookAt(v1);
    cam.updateMatrixWorld(true);
  }

  _placeTool(dt) {
    const t = this.tools[this.tool];
    if (!t?.visible || !this.aim) {
      this.scoop.visible = false;
      return;
    }
    const target = v1.copy(this.aim.point);
    if (this.tool === 'brush' && target.z > this.camera.position.z - 1.7) {
      // keep the big brush a little way in, never right up against the camera
      const s = this.camS + 1.7;
      center(s, this.mirror, v2);
      wall(s, Math.atan2(target.y - v2.y, target.x - v2.x), this.mirror, 0.1, target);
    }
    // stay a little off the surface: drops hang above, water sprays from a distance
    const back = v2.copy(this.camera.position).sub(target);
    const dist = back.length();
    back.normalize();
    const off = { drops: 1.15, rinse: 1.3, suction: 0.05, pick: 0.03, tweezers: 0.05, swab: 0.16, brush: 0.3 }[this.tool];
    target.addScaledVector(back, Math.min(dist * 0.6, off + (this.pointer.down ? 0 : this.pointer.touch ? 0.9 : 0.22)));
    if (this.tool === 'drops') target.y += 0.22;
    if (this.tool === 'tweezers' && this.grabbed) target.copy(this.wax.group.position).add(v3.set(0, 0, 0.62 * this.wax.group.scale.z));
    if ((this.tool === 'swab' || this.tool === 'brush') && target.z < -8.4) target.z = -8.4;
    this.tip.lerp(target, 1 - Math.exp(-dt * (this.pointer.down ? 26 : 13)));
    t.position.copy(this.tip);
    if (this.tool === 'pick' && this.pointer.down) t.position.addScaledVector(back, Math.sin(this.time * 30) * 0.012);
    // the handle leaves at the lower right, like a hand holding it
    v3.set(this.aspect < 1 ? 0.42 : 0.8, -0.72, 0.1).applyMatrix4(this.camera.matrixWorld).sub(t.position).normalize();
    t.quaternion.setFromUnitVectors(Z, v3);
    this.scoop.visible = this.tool === 'pick' && this.gathered > 0.02;
    if (this.scoop.visible) {
      this.scoop.position.copy(t.position).addScaledVector(v3, 0.06);
      this.scoop.quaternion.copy(t.quaternion);
      this.scoop.scale.setScalar(0.03 + 0.085 * Math.cbrt(this.gathered));
    }
    if (this.tool === 'tweezers') {
      this.jaw = damp(this.jaw ?? 1, this.pointer.down ? (this.grabbed ? 0.75 : 0.05) : 1, 14, dt);
      t.userData.setOpen(this.jaw);
    }
  }

  _placeCue() {
    let at = null;
    const g = this.wax.group;
    if (this.trophyT < 0) {
      if (this.stage === 'loosen' && this.tool === 'pick') {
        const n = this.sectors.length;
        // the next stuck spot, going round from where the player just was
        const from = this.cueSector ?? 0;
        for (let k = 0; k < n; k++) {
          const i = (from + k) % n;
          if (this.sectors[i] < 1) {
            this.cueSector = i;
            const a = ((i + 0.5) / n) * TAU;
            at = v1.set(Math.cos(a) * 0.74, Math.sin(a) * 0.8, 0.5).multiplyScalar(g.scale.x).add(g.position);
            break;
          }
        }
      } else if ((this.stage === 'drops' && this.tool === 'drops') || (this.stage === 'pull' && !this.grabbed && ['tweezers', 'suction'].includes(this.tool))) at = v1.set(0, 0, 0.75).multiplyScalar(g.scale.x).add(g.position);
      else if (this.stage === 'crumbs' && CRUMB_TOOLS.has(this.tool)) {
        const c = this.crumbs.find((x) => !x.out);
        if (c) at = v1.copy(c.mesh.position);
        else {
          if (!this.spot || this._every('spot', 0.8)) this.spot = this.film.worst(0, this.spot?.x ?? 0);
          at = wall(this.spot.y * LENGTH, this.spot.x * TAU, this.mirror, 0.08, v1);
        }
      } else if ((this.stage === 'rinse' && this.tool === 'rinse') || (this.stage === 'dry' && this.tool === 'swab')) {
        // after a while, show what is still dirty or wet
        if (this.time - this.stageAt > 7) {
          if (!this.spot || this._every('spot', 0.8)) this.spot = this.film.worst(this.stage === 'rinse' ? 0 : 1, this.spot?.x ?? 0);
          at = wall(this.spot.y * LENGTH, this.spot.x * TAU, this.mirror, 0.08, v1);
        }
      }
      if (at && !this.auto && !this.pointer.down && ['crumbs', 'rinse', 'dry'].includes(this.stage) && this.time - (this.zoomedAt ?? -9) > 5) {
        // the next spot is off the screen: move the camera there, so nobody has to know about pinching
        v2.copy(at).project(this.camera);
        // the bars at the top and bottom hide more of a sideways phone
        const flat = this.canvas.clientHeight < 520;
        if (Math.abs(v2.x) > 0.86 || v2.y > (flat ? 0.58 : 0.72) || v2.y < (flat ? -0.42 : -0.62) || v2.z > 1) {
          this.zoom = clamp(-at.z - (flat ? 2.9 : 2.2) - VIEW[this.stage], -1.8, 1.2);
          if (flat) {
            // and turn toward it
            center(-at.z, this.mirror, v2);
            this.aside = { x: (at.x - v2.x) * 0.5, y: (at.y - v2.y) * 0.75 };
          }
        }
      }
    }
    this.cue.visible = !!at;
    if (!at) return;
    this.cue.position.copy(at);
    this.cue.quaternion.copy(this.camera.quaternion);
    const far = this.camera.position.distanceTo(at) / 2.6;
    const k = (this.time * 0.9) % 1;
    this.cue.scale.setScalar(far * (0.9 + k * 0.7));
    this.cue.material.opacity = 0.85 * (1 - k * k);
  }

  _particles(dt) {
    const o = (this.dummy ||= new THREE.Object3D());
    for (const d of this.drops) {
      if (d.userData.t >= 1) continue;
      d.userData.t = Math.min(1, d.userData.t + dt * 2.7);
      const t = d.userData.t;
      d.position.lerpVectors(d.userData.from, d.userData.to, t * t);
      d.scale.set(1 - t * 0.2, 1 + t * 0.5, 1);
      if (t < 1) continue;
      d.visible = false;
      this.fx.play('ear_drop', { pan: this.pan });
      this._buzz(5);
      this.soft = Math.min(1, this.soft + 1 / this.kind.drops);
      const local = this.wax.group.worldToLocal(d.userData.to.clone());
      for (let i = 0; i < 16; i++) {
        const b = this.foamBits.find((x) => x.life <= 0);
        if (!b) break;
        b.max = b.life = 1.2 + Math.random() * 2.2;
        b.size = 0.015 + Math.random() * 0.04;
        b.p.copy(local).add(v1.set((Math.random() - 0.5) * 0.5, (Math.random() - 0.7) * 0.5, Math.random() * 0.06));
      }
      this.fx.play('ear_fizz', { pan: this.pan, delay: 0.08, volume: this.stage === 'drops' ? 1 : 0.7 }); // the foam is there in every step
      if (this.stage === 'drops') {
        this._report(this.soft);
        if (this.soft > 0.99) {
          this.soft = 1;
          this._chime();
          this._setStage('loosen');
        }
      }
    }
    this.softShown = damp(this.softShown, this.soft, 3, dt);
    if (!this.plugGone) this.wax.setSoft(this.softShown);

    this.foamBits.forEach((b, i) => {
      b.life -= dt;
      const k = b.life > 0 ? smooth(0, 0.3, 1 - b.life / b.max) * smooth(0, 0.12, b.life / b.max) : 0;
      o.position.copy(b.p);
      o.position.y -= (1 - Math.max(0, b.life) / b.max) * 0.1;
      o.scale.setScalar(Math.max(0.00001, b.size * k));
      o.rotation.set(0, 0, 0);
      o.updateMatrix();
      this.foam.setMatrixAt(i, o.matrix);
    });
    this.foam.instanceMatrix.needsUpdate = true;

    this.dustBits.forEach((b, i) => {
      b.life -= dt;
      if (b.life > 0) {
        b.v.y -= dt * 2.4;
        b.p.addScaledVector(b.v, dt);
        const floor = center(-b.p.z, this.mirror, v1).y - radius(-b.p.z) * 1.0;
        if (b.p.y < floor) {
          b.p.y = floor;
          b.v.multiplyScalar(0.3);
        }
      }
      o.position.copy(b.p);
      o.rotation.set(i, b.life * 3, i * 2);
      o.scale.setScalar(b.life > 0 ? b.size * Math.min(1, b.life * 4) : 0.00001);
      o.updateMatrix();
      this.dust.setMatrixAt(i, o.matrix);
    });
    this.dust.instanceMatrix.needsUpdate = true;

    const p = this.pointer;
    this.jet.visible = this.tool === 'rinse' && p.down && this.plugGone && this.trophyT < 0 && !!this.aim;
    if (this.jet.visible) this._thread(this.jet, this.tools.rinse.position, this.aim.point, 0.05 + Math.sin(this.time * 60) * 0.006);

    const wp = this.water.geometry.attributes.position;
    this.waterBits.forEach((b, i) => {
      b.life -= dt;
      if (b.life <= 0) return wp.setXYZ(i, 0, 0, 99);
      b.v.y -= dt * 3.2;
      b.p.addScaledVector(b.v, dt);
      return wp.setXYZ(i, b.p.x, b.p.y, b.p.z);
    });
    wp.needsUpdate = true;

    let left = 0;
    for (const c of this.crumbs) {
      c.wob = damp(c.wob, 0, 6, dt);
      if (!c.out) {
        left += 1;
        c.mesh.rotation.x = Math.sin(this.time * 40) * 0.25 * c.wob;
        continue;
      }
      if (c.out >= 1) continue;
      c.out = Math.min(1, c.out + dt * 2.1);
      const k = c.out * c.out;
      v1.set(0.35, -0.5, -0.3).applyMatrix4(this.camera.matrixWorld);
      c.mesh.position.lerpVectors(c.from, v1, k);
      c.mesh.rotation.y += dt * 6;
      if (c.out >= 1) c.mesh.visible = false;
    }
    if (this.stage === 'crumbs' && this.trophyT < 0) {
      // half of the step is the crumbs, the other half is shaving the walls
      if (this._every('film', 0.15)) this.filmLeft = this.film.total(0) / this.film.start;
      const wall_ = clamp((1 - (this.filmLeft ?? 1)) / (1 - SCRAPED));
      this._report((1 - left / this.crumbs.length) * 0.5 + wall_ * 0.5);
      if (!left && wall_ >= 1 && this.crumbs.every((c) => c.out >= 1)) {
        this.filmLeft = 1;
        this._chime();
        this._setStage('rinse');
      }
    }
  }

  _stepHead(dt) {
    const cam = this.camera;
    const portrait = this.aspect < 1;
    const ear = this.earAt || v3.set(0.08, 0, 0);
    let yaw = 0.95 + (this.reduceMotion ? 0 : Math.sin(this.time * 0.35) * 0.12);
    let dist = portrait ? 0.98 : 0.74;
    let tx = 0;
    let ty = 0.0;
    let tz = 0;
    let shift = 1;
    cam.fov = 28;
    if (this.fly) {
      const f = this.fly;
      f.t += dt;
      const turn = smooth(0, 1.3, f.t);
      const go = smooth(0.9, 2.5, f.t) * (this.earCovered ? 0.35 : 1);
      yaw = lerp(0.95 * f.side, 1.5 * f.side, turn);
      dist = lerp(dist, 0.13, go);
      tx = lerp(0, ear.x * f.side, go);
      ty = lerp(0, ear.y, go);
      tz = lerp(0, ear.z, go);
      shift = 1 - smooth(0, 0.7, f.t);
      if (f.t > (this.earCovered ? 1.55 : 2.35) && f.done) {
        const done = f.done;
        f.done = null;
        done();
      }
    }
    v1.set(tx, ty, tz);
    cam.position.set(tx + Math.sin(yaw) * dist, ty + 0.02, tz + Math.cos(yaw) * dist);
    cam.up.copy(UP);
    cam.lookAt(v1);
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    if (portrait) cam.setViewOffset(w, h, 0, h * 0.2 * shift, w, h);
    else cam.setViewOffset(w, h, -w * 0.2 * shift, 0, w, h);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true); // it hangs in the ear's scene, so this one doesn't move it
    const breath = this.reduceMotion ? 0 : Math.sin(this.time * 0.9) * 0.0012;
    this.headRoot.position.y = breath;
    const blink = this.time % 4.3 < 0.16 ? 1 : 0;
    this._express('blink', this.fly ? 0 : blink);
    this._express('relief', this.fly ? 0.7 : 0.15);
    this._express('happy', this.happy ? 0.8 : 0.2);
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
    const was = this.lowered;
    this.lowered = null;
    if (was && mid > was.mid * 0.93) {
      // Less sharp was not faster, so something else sets the pace (battery saver caps at 30, for example).
      this.dpr = was.dpr;
      this.dprMax = was.dpr;
      this.paceFloor = was.dpr;
      this.resize();
      return;
    }
    const slow = mid > 0.0215;
    this.slowShadows = slow || (this.slowShadows && mid > 0.0172);
    const next = slow ? Math.max(this.paceFloor ?? 0.65, this.dpr * 0.85) : mid < 0.0172 ? Math.min(this.dprMax, this.dpr * 1.07) : this.dpr;
    if (Math.abs(next - this.dpr) < 0.03) return;
    if (slow) {
      this.lowered = { mid, dpr: this.dpr };
      this.dprMax = Math.max(next, this.dpr * 0.95); // don't climb back to a level that was too slow
    }
    this.dpr = next;
    this.resize();
  }

  /** Watch mode: a calm invisible hand that works through the steps by itself. */
  _autoplay(dt) {
    const p = this.pointer;
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    const a = (this.hand ||= { x: w / 2, y: h / 2, turn: 0, wait: 0, stage: '' });
    const screen = (v) => {
      v.project(this.camera);
      return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h];
    };
    if (a.stage !== this.stage) {
      a.stage = this.stage;
      a.wait = 1.1;
      a.turn = 0;
      a.uv = null;
      this.zoom = 0;
      if (p.down) this.pointerUp();
    }
    a.wait -= dt;
    // to the spot with the most wax or water left, rubbing back and forth
    const sweep = (ch, pace, wide) => {
      a.turn += dt;
      if (!a.uv || a.turn > (ch || pace > 2 ? 0.7 : 1.3)) {
        a.turn = 0;
        a.uv = this.film.worst(ch, a.uv?.x ?? 0);
        this.zoom = clamp(a.uv.y * LENGTH - 1.9 - VIEW[this.stage], -1.6, 1.2);
      }
      return screen(wall(a.uv.y * LENGTH + Math.sin(this.time * pace * 1.3) * wide * 0.6, a.uv.x * TAU + Math.sin(this.time * pace) * wide, this.mirror, 0.05, v1));
    };
    let to = null; // where the hand wants to be
    let press = a.wait <= 0;
    const g = this.wax.group;
    if (this.stage === 'done' || this.trophyT >= 0) press = false;
    else if (this.stage === 'drops') {
      a.turn += dt;
      to = screen(v1.set(Math.sin(a.turn * 0.9) * 0.3, 0.1 + Math.cos(a.turn * 0.7) * 0.2, 0.75).multiplyScalar(g.scale.x).add(g.position));
      press &&= a.turn % 1.5 < 0.2;
    } else if (this.stage === 'loosen') {
      if (press) a.turn += dt * 0.62;
      const rim = Math.sin(a.turn * 5) * 0.05;
      to = screen(v1.set(Math.cos(a.turn) * (0.78 + rim), Math.sin(a.turn) * (0.84 + rim), 0.5).multiplyScalar(g.scale.x).add(g.position));
    } else if (this.stage === 'pull') {
      if (!p.down) to = screen(v1.copy(g.position));
      else {
        to = [a.x, a.y + h * dt * (0.085 + 0.05 * Math.sin(this.time * 1.3))];
        if (to[1] > h * 0.8) {
          press = false;
          a.wait = 0.9;
        }
      }
    } else if (this.stage === 'crumbs') {
      const c = this.crumbs.find((x) => !x.out);
      if (!c) to = sweep(0, 1.6, 0.42);
      else {
        this.zoom = clamp(-c.mesh.position.z - 1.9 - VIEW.crumbs, -1.6, 1); // move so the crumb is in view
        to = screen(v1.copy(c.mesh.position));
        const near = Math.hypot(to[0] - a.x, to[1] - a.y) < 14;
        press &&= near;
        if (near) to[0] += Math.sin(this.time * 14) * 12;
      }
    } else if (this.stage === 'fluff') {
      if (press) a.turn += dt * 1.1;
      const r = Math.min(w, h) * (0.22 + 0.3 * (0.5 + 0.5 * Math.sin(a.turn * 0.23)));
      to = [w / 2 + Math.cos(a.turn) * r, h * 0.47 + Math.sin(a.turn) * r];
    } else {
      // rinse and dry: go to the dirtiest or wettest spot nearby, in small sweeps
      to = sweep(this.stage === 'rinse' ? 0 : 1, 5, 0.3);
    }
    if (to) {
      const k = this.stage === 'pull' && p.down ? 1 : 1 - Math.exp(-dt * 5);
      a.x = clamp(lerp(a.x, to[0], k), 4, w - 4);
      a.y = clamp(lerp(a.y, to[1], k), 4, h - 4);
    }
    this.pointerMove(a.x, a.y);
    if (press && !p.down) this.pointerDown(a.x, a.y, false);
    else if (!press && p.down) this.pointerUp();
  }

  setAuto(on) {
    if (this.auto && !on) this.pointerUp();
    this.auto = on;
    this.hand = null;
  }

  step(dt) {
    if (this.slow > 0) {
      this.slow -= dt;
      dt *= 0.35;
    }
    this.time += dt;
    if (this.mode === 'canal') {
      this._placeCamera(dt);
      if (this.auto) this._autoplay(dt);
      if (this.trophyT >= 0) this._stepTrophy(dt);
      else {
        this._work(dt);
        this._placePlug(dt);
      }
      this._placeTool(dt);
      this._placeCue();
      this._particles(dt);
    } else this._stepHead(dt);
    this.touch.step(dt);
  }

  render() {
    // On a slow phone the shadows are redrawn every third frame; they move too little to notice.
    this.gl.shadowMap.autoUpdate = !this.slowShadows || this.frame++ % 3 === 0;
    this.gl.render(this.mode === 'canal' ? this.canal : this.head, this.camera);
  }

  start() {
    let prev = performance.now();
    this.gl.setAnimationLoop(() => {
      const t = performance.now();
      const raw = (t - prev) / 1000;
      prev = t;
      const dt = Math.min(0.05, raw);
      if (raw < 0.2) this._pace(raw);
      this.step(dt);
      this.render();
    });
  }

  stop() {
    this.gl.setAnimationLoop(null);
  }

  dispose() {
    this.disposed = true;
    this.stop();
    this._stopLoops();
    this._disposeHead();
    this.canal?.traverse((o) => {
      o.geometry?.dispose();
      for (const m of [].concat(o.material || [])) {
        for (const v of Object.values(m)) if (v?.isTexture) v.dispose();
        m.dispose();
      }
    });
    this.film?.tex.dispose();
    this.env?.dispose();
    this.draco?.dispose();
    this.gl.dispose();
  }
}
