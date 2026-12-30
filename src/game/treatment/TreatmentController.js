// The treatment engine behind <TreatmentLayer>. Plain imperative Three.js so
// nothing re-renders React per frame. Owns: blemish placement and state, the
// skin overlay, tools and their 3D ghosts, pointer input on the face, stages,
// scoring and the events CORE listens to.

import { AutoPlay } from './AutoPlay.js';
import * as THREE from 'three';
import { getBlemishType } from '../data/blemishTypes.js';
import { TOOL_BY_ID, toolUpgrade } from '../data/tools.js';
import { SkinOverlay, MAX_BLEMISHES, MAX_BLOBS, BLOB_KIND } from './SkinOverlay.js';
import { findFaceMesh, castOnto, guessAreas, placeConditions, spotAreas, SurfaceAnchor, hitWorldNormal } from './Surface.js';
import { Blemish, sampleSkinColor } from './Blemishes.js';
import { FxSystem } from './Fx.js';
import { Cue } from './Cue.js';
import { BloodSystem } from './Blood.js';
import { StrandYard } from './Strands.js';
import { plugShape } from '../data/plugs.js';
import { PoreField, PoreSearch } from './PoreField.js';
import { HairField, findBrows, findNostrils } from './HairField.js';
import { Cyst } from './Cyst.js';
import { CottonTool, LancetTool, SpatulaTool } from '../tools/NoseTools.js';
import { NeedleTool, canSew } from '../tools/NeedleTool.js';
import { Paste } from './Paste.js';
import { UVLight } from './UVLight.js';
import { scoreTreatment } from './Scoring.js';
import { sfx, haptic } from './sfx.js';
import { reactions } from '../character/reactions.js';
import { treatmentStore } from './store.js';
import { TOOL_MODEL_FACTORY, disposeObject, setGhostAlpha } from '../tools/ToolModels.js';
import { ExtractorTool } from '../tools/ExtractorTool.js';
import { VacuumTool } from '../tools/VacuumTool.js';
import { CleansingBrush } from '../tools/CleansingBrush.js';
import { TowelTool } from '../tools/TowelTool.js';
import { CleanserTool } from '../tools/CleanserTool.js';
import { SerumTool } from '../tools/SerumTool.js';
import { TweezersTool, SwabsTool, StripTool, MaskTool, PatchTool } from '../tools/MoreTools.js';
import { TissueTool } from '../tools/TissueTool.js';
import { MORE_TOOL_MODELS, upgradeGhost } from '../tools/MoreToolModels.js';
import { sensitiveZones, OUCH_LINES } from './sensitive.js';

const SEARCH_MS = 8; // ms a viewer's spot may look for its place in one go
const cameraMod = Object.values(import.meta.glob('../scene/cameraApi.js', { eager: true }))[0] || null;
const cameraApi = cameraMod?.cameraApi || null;

const CARE = { cleanser: 'foam', serum: 'sheen', cotton: 'cold' }; // the tools that close a hole, and what they leave on the skin
const TREAT_STAGES = new Set(['treat']);
const DEFAULT_CONDITIONS = [
  { type: 'whitehead', count: 2, area: 'forehead' },
  { type: 'deepBump', count: 1, area: 'leftCheek' },
  { type: 'blackhead', count: 3, area: 'nose' },
  { type: 'cloggedPore', count: 1, area: 'chin' },
  { type: 'oilyPatch', count: 1, area: 'rightCheek' },
  { type: 'milia', count: 1, area: 'rightCheek' },
  { type: 'ingrownHair', count: 1, area: 'chin' },
  { type: 'dryFlake', count: 1, area: 'forehead' },
];

const REACTIONS = {
  wince: ['Ouch!', 'Eek, careful!', 'Ow, ow.', 'Hm, that pinched.'],
  relief: ['Ahh, that is better.', 'Oh, that felt good.', 'Finally!', 'So satisfying.'],
  happy: ['I love this.', 'Looking good!', 'You have magic hands.'],
};

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _n = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _ndc = new THREE.Vector2();

// Cases that are a whole field of small things, each at its own place on the face
const FIELDS = new Set(['pores', 'pluck']);
const FIELD_AREA = { packedNose: 'nose', noseHair: 'nose', browHair: 'forehead', beardHair: 'chin' };

function mulberry32(a) {
  return function rng() {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export class TreatmentController {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'TreatmentLayer';
    this.group.matrixAutoUpdate = false;
    this.skin = new THREE.Group(); // things that lie on the skin: drawn in the face mesh's own space
    this.skin.name = 'OnSkin';
    this.skin.matrixAutoUpdate = false;
    this.onEvent = null;
    this.sfx = sfx;
    this.stage = 'treat';
    this.tool = null;
    this.customer = null;
    this.sandbox = false;
    this.quality = 'high';
    this.toolLevels = {};
    this.time = 0;
    this.blemishes = [];
    this.blobs = [];
    this.zones = [];
    this.uv = new UVLight(this);
    this.hauls = []; // strips and tissues that show what they pulled out
    this.loose = []; // peeled strips and patches on their way off the face
    this.scale = 1;
    this.prepBonus = 1;
    this.hit = null;
    this.hover = null;
    this.mouth = new THREE.Vector3();
    this.raycaster = new THREE.Raycaster();
    this.pointer = { x: 0, y: 0, inside: false, dirty: false, down: false, id: null, type: 'mouse', sx: 0, sy: 0, lx: 0, ly: 0, moved: 0, t0: 0, speed: 0 };
    this.pointers = new Set();
    this.stroke = null;
    this.locked = false;
    this.ghosts = {};
    this.ghostPos = new THREE.Vector3();
    this.ghostQuat = new THREE.Quaternion();
    this.ghostVisible = 0;
    this.cursorHidden = false;
    this.mainCue = null;
    this.markers = [];
    this.warn = 0;
    this.lastHint = {};
    this.lastReact = 0;
    this.lastProgress = {};
    this.reported = {};
    this.cleared = 0; // finished cases taken off the face to make room for more (Freeplay)
    this.treat = { start: 0, mistakes: 0, done: false };
    this.inspectedAll = false;
    this.hoverId = null;
    this.storeT = 0;
    this.ready = false;
    this.listeners = null;
  }

  /* ------------------------------------------------------------ setup */

  emit(evt) {
    try { this.onEvent?.(evt); } catch (e) { console.error('[TreatmentLayer] onEvent handler threw', e); }
  }

  attach({ root, camera, gl, size }) {
    // test hook: set localStorage 'pp.debug' to reach the controller from the console
    try { if (localStorage.getItem('pp.debug')) window.__pp = this; } catch { /* no storage */ }
    this.camera = camera;
    this.gl = gl;
    this.size = size;
    if (!this.fx) {
      this.fx = new FxSystem(this.quality);
      this.group.add(this.fx.group);
      this.group.add(this.skin);
      this.blood = new BloodSystem(this);
      this.yard = new StrandYard(this, this.quality === 'low' ? 620 : 1000); // every strand on the face
      this.mainCue = new Cue();
      this.group.add(this.mainCue.mesh);
      this.tools = {
        extractor: new ExtractorTool(this),
        vacuum: new VacuumTool(this),
        brush: new CleansingBrush(this),
        towel: new TowelTool(this),
        cleanser: new CleanserTool(this),
        serum: new SerumTool(this),
        tweezers: new TweezersTool(this),
        swabs: new SwabsTool(this),
        strip: new StripTool(this),
        mask: new MaskTool(this),
        patch: new PatchTool(this),
        tissue: new TissueTool(this),
        lancet: new LancetTool(this),
        spatula: new SpatulaTool(this),
        cotton: new CottonTool(this),
        needle: new NeedleTool(this),
      };
    }
    if (gl && !this.listeners) this.bindInput(gl.domElement);
    if (root !== this.root) this.setRoot(root);
  }

  setRoot(root) {
    this.letGo();
    this.clearBlemishes();
    this.overlay?.dispose();
    this.overlay = null;
    this.root = root;
    this.faceMesh = root ? findFaceMesh(root) : null;
    this.ready = false;
    sfx.setVoice(root?.userData?.voice || null);
    if (!this.faceMesh) return;
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    // head height from CORE (busts with shoulders and clothes would inflate the box)
    const h = root.userData?.headHeight || box.getSize(_v).y;
    this.scale = THREE.MathUtils.clamp(h > 0 ? h / 0.24 : 1, 0.4, 4);
    this.areas = this.readAreas();
    this.isBack = !!root.userData?.isBack; // a back instead of a face
    this.spots = this.isBack ? { areas: this.areas, reach: (hit) => (hit.wn?.z ?? 1) > 0.72 } : spotAreas(this.faceMesh, this.areas, this.scale); // where spots may go: never under the chin
    this.keepOffHair();
    this.overlay = new SkinOverlay(this.faceMesh, root);
    this.build();
  }

  /** Another face: the tools let go of the last one, and nothing they left there comes along (a strip, a patch, foam). */
  letGo() {
    this.endStroke();
    const { tools } = this;
    if (!tools) return;
    for (const t of Object.values(tools)) t.release?.();
    for (const t of [tools.strip, tools.patch, tools.towel, tools.spatula, tools.needle]) t.dispose();
    // these remember what was done to the face
    tools.towel = new TowelTool(this);
    tools.cleanser = new CleanserTool(this);
    tools.serum = new SerumTool(this);
    this.zones = [];
  }

  /** No spots in the hair, brows or beard: painted ones are darker than the cheeks, and hair of its own lies in front. */
  keepOffHair() {
    const { areas, reach } = this.spots;
    const mesh = this.faceMesh;
    const hair = [];
    this.root.traverse((o) => { if (o.isMesh && o !== mesh && /hair/i.test(o.name)) hair.push(o); });
    const light = (hit) => { const c = sampleSkinColor(mesh, hit); return c.r * 0.3 + c.g * 0.6 + c.b * 0.1; };
    const cheeks = ['leftCheek', 'rightCheek'].map((k) => areas[k] && castOnto(mesh, areas[k].point.clone().addScaledVector(areas[k].normal, 0.03 * this.scale), areas[k].normal.clone().negate(), 0.1 * this.scale)).filter((h) => h?.face);
    if (!cheeks.length) return;
    const skin = Math.max(...cheeks.map(light));
    const from = new THREE.Vector3();
    const back = new THREE.Vector3(0, 0, -1);
    const far = 0.08 * this.scale;
    const bare = (p) => !hair.some((h) => castOnto(h, from.copy(p).setZ(p.z + far), back, far * 0.98));
    this.spots.reach = (hit, r = 0) => {
      if (!reach(hit, r) || light(hit) < skin * 0.5 || !bare(hit.point)) return false;
      if (r < 0.005 * this.scale) return true;
      // a big one needs clear skin above it too, not a hairline
      const top = castOnto(mesh, from.copy(hit.point).setY(hit.point.y + r).setZ(hit.point.z + far), back, far * 2);
      return !!top?.face && light(top) > skin * 0.6 && bare(top.point);
    };
  }

  readAreas() {
    const ua = this.root?.userData?.areas;
    const out = {};
    if (ua) {
      for (const [k, a] of Object.entries(ua)) {
        if (a?.point) out[k] = { point: a.point.clone(), normal: (a.normal || new THREE.Vector3(0, 0, 1)).clone().normalize(), ...(a.spread && { spread: a.spread }) };
      }
    }
    if (Object.keys(out).length < 3) {
      const g = guessAreas(this.faceMesh) || {};
      for (const [k, a] of Object.entries(g)) if (a && !out[k]) out[k] = a;
    }
    return out;
  }

  setCustomer(customer) {
    if (customer === this.customer) return;
    this.customer = customer;
    if (this.faceMesh) this.build();
  }

  build() {
    this.clearBlemishes();
    const c = this.customer;
    const conds = this.fitting(c?.conditions?.length ? c.conditions : DEFAULT_CONDITIONS);
    const valid = conds.map((x) => ({ ...x, def: getBlemishType(x.type) })).filter((x) => {
      if (!x.def) console.warn(`[TreatmentLayer] unknown blemish type "${x.type}", skipped`);
      return !!x.def;
    });
    const rng = mulberry32((c?.roundSeed >>> 0 || hashStr(String(c?.id || 'demo'))) ^ 0x9e3779b9);
    this.plugs = c?.plugs || null; // the player's plug sliders (Freeplay)
    this.sensitive = this.isBack ? [] : sensitiveZones(this.areas, this.scale);
    const packed = this.placePacked(valid);
    // big cases first, so clusters and patches get their area before the small spots fill it
    valid.sort((a, b) => b.def.radius - a.def.radius);
    const placed = placeConditions(this.faceMesh, this.spots.areas, valid.filter((x) => !FIELDS.has(x.def.interaction)).map((x) => ({ ...x, type: x.def.id })), {
      scale: this.scale,
      rng,
      reach: this.spots.reach,
      avoid: [...this.sensitive, ...packed.map((p) => this.fieldZone(p.typeId, p.hit.point))],
      radiusOf: (t) => getBlemishType(t).radius * (t === 'bigCyst' ? 1.5 : getBlemishType(t).category === 'bump' ? 2.2 : getBlemishType(t).category === 'patch' ? 0.75 : 1.5),
    }).slice(0, MAX_BLEMISHES - packed.length);
    const difficulty = c?.difficulty || 1;
    for (const p of [...packed, ...placed]) this.addBlemish(p, rng(), difficulty);
    this.restScale = this.blemishes.length
      ? this.blemishes.reduce((s, b) => s + b.anchor.restToWorld, 0) / this.blemishes.length
      : 1;
    this.treat = { start: 0, mistakes: 0, done: false, mistakesAll: 0 };
    this.reported = {};
    this.inspectedAll = false;
    this.prepBonus = 1;
    this.ready = true;
    if (!this.blemishes.length) console.warn('[TreatmentLayer] no blemish could be placed on the face mesh');
    this.emit({ type: 'ready', total: this.treatTargets().length, blemishes: this.summary() });
    this.enterStage(this.stage, true);
    if (this.free && !this.zones.length) this.buildZones();
    this.search = null;
    if (c?.live && !this.isBack) { findBrows(this); findNostrils(this); } // hairs may come in the middle of a stream: what takes a moment is done now
  }

  /** One case on the face. A packed nose brings its own field of pores. */
  addBlemish(p, seed, difficulty) {
    const b = new Blemish({ def: getBlemishType(p.typeId), mesh: this.faceMesh, hit: p.hit, scale: this.scale, areaId: p.areaId, seed, difficulty, fx: this.fx });
    if (b.dome) this.group.add(b.dome);
    if (b.def.interaction === 'pores') {
      b.field = new PoreField(this, b);
      this.packed = b;
    }
    if (b.def.interaction === 'pluck') b.hairs = new HairField(this, b);
    if (b.typeId === 'bigCyst') b.cyst = new Cyst(this, b, p.hit);
    this.blemishes.push(b);
    return b;
  }

  /** Where a packed nose goes: always the middle of the nose. Hairs have their own places too. Only one of each at a time. */
  placePacked(list) {
    const out = [];
    const s = this.scale;
    for (const [type, areaId] of Object.entries(FIELD_AREA)) {
      if (!list.some((x) => getBlemishType(x.type)?.id === type) || (this.isBack && type !== 'packedNose')) continue; // brows, a beard and nose hair don't grow on a back
      const a = this.spots.areas[areaId] || this.areas[areaId];
      if (!a) continue;
      if (type === 'noseHair') {
        const [z] = this.sensitive.filter((x) => x.id === 'nostril');
        if (!z) continue;
        _v.set(a.point.x, z.pos.y - 0.016 * s, z.pos.z + 0.03 * s);
        _v2.set(0, 0.45, -1).normalize();
      } else {
        _v.copy(a.point).setZ(a.point.z + 0.05 * s);
        if (type === 'browHair') _v.set(this.areas.nose.point.x, findBrows(this).y, this.areas.nose.point.z + 0.05 * s);
        _v2.set(0, 0, -1);
      }
      const hit = castOnto(this.faceMesh, _v, _v2, 0.12 * s);
      if (hit?.face) out.push({ typeId: type, areaId, hit, r: 0 });
    }
    return out;
  }

  /** Other spots stay out of the way of these. */
  fieldZone(type, pos) {
    return type === 'packedNose' ? this.packedZone(pos) : { pos, r: { noseHair: 0.009, browHair: 0.013, beardHair: 0.02 }[type] * this.scale };
  }

  /** Keeps other spots off a packed nose. */
  packedZone(pos) {
    return { pos, r: 0.0165 * this.scale };
  }

  /** The plug sliders were moved during a round: they count from the next time the nose fills up. */
  setPlugs(plugs) {
    this.plugs = plugs || null;
    this.preparePlugs(plugs);
  }

  /** Finds places for these plugs in the background. Returns true when they are there: then filling the nose is quick. */
  preparePlugs(plugs) {
    if (!this.ready || !this.faceMesh) return false;
    const key = plugShape(plugs).key;
    if (this.search?.key !== key || this.search.face !== this.faceMesh) this.search = new PoreSearch(this, plugs);
    return this.search.ready;
  }

  /** The packed nose fills up again. Returns false when there is none. */
  refillNose() {
    const b = this.blemishes.find((x) => x.field && !x.gone);
    if (!b) return false;
    if (b.field.changed()) {
      // other plugs than before: the old ones make place for them
      this.endStroke();
      b.field.dispose();
      b.field = new PoreField(this, b, true);
      b.progress = 0;
    } else if (!b.field.refill()) return false;
    b.state = 'active';
    b.healed = 0;
    b.selfHeal = 0;
    b.popT = -1;
    b.redness = b.def.redness;
    this.allClearT = 0;
    this.waitHoles = false;
    this.holesChanged();
    this.emit({ type: 'casesAdded', added: 0, total: this.cleared + this.blemishes.length, blemishes: this.summary() });
    this.refreshMarkers();
    return true;
  }

  /** The case the tool in hand can work on by gliding: a packed nose near p. */
  packedAt(p, wide = 1) {
    const b = this.packed;
    return b && !b.gone && !b.done && b.pos.distanceTo(p) < b.r * 1.5 * wide ? b : null;
  }

  /** Brows or a beard that still have hairs near p: the strip rips many of them out at once. */
  hairyAt(p, far = 0.0075) {
    return this.blemishes.find((b) => b.hairs && !b.done && b.def.tools.includes('strip') && b.hairs.near(p, far * this.scale)) || null;
  }

  showHaul(h) {
    this.hauls.forEach((x) => x.hurry());
    this.hauls.push(h);
    sfx.play('stripHaul', { volume: 0.5, gap: 400 });
  }

  /** Is something being popped or shown right now? (Between two of them the picture may change.) A packed nose is never quite done. */
  get inWork() {
    return !!this.stroke || this.hauls.length > 0 || this.blemishes.some((b) => !b.done && !b.field && b.progress > 0.02);
  }

  /** How much faster "Just watch" works right now, 0..1: many viewers wait (`rush`, from Live), or a gift just filled the face. */
  get hurry() {
    return this.time < (this.feastUntil || 0) ? 1 : this.rush || 0;
  }

  /** A gift filled the face with spots: "Just watch" leaves the long job it is at and pops them right away, fast. */
  feast(seconds) {
    this.feastUntil = Math.max(this.feastUntil || 0, this.time + seconds);
    this.longAt = this.time;
    this.bigFirst = true; // it opens with a giant one
    if (!this.auto) return;
    this.seenNext ||= new Set();
    for (const b of this.blemishes) if (!b.done && (b.field || b.hairs || b.cyst)) { this.seenNext.add(b.id); b.turn = this.feastUntil - 25; b.born = Math.max(b.born || 0, this.time - 20); }
    this.auto.leave();
  }

  /** Popped spots whose hole is still open. */
  holes() {
    return this.blemishes.filter((b) => b.open);
  }

  /** The open hole at a point on the face, if any. */
  holeAt(p, wide = 1) {
    let best = null;
    let bestD = Infinity;
    for (const b of this.blemishes) {
      if (!b.open) continue;
      const d = b.pos.distanceTo(p);
      if (d < bestD && d < wide * Math.max(b.r * 1.5, (this.pointer.type === 'mouse' ? 18 : 26) * this.worldPerPx(b.pos))) { best = b; bestD = d; }
    }
    return best;
  }

  /** The cleanser or serum is on the skin at p: every hole under it gets cleaned out and closes. */
  careAt(p, dt, kind, dry = false) {
    const near = this.holeAt(p, 1.4);
    this.blood?.wipe(p, 0.006 * this.scale, dt, 3);
    if (!dry) this.yard?.fade(this.yard.near(p, 0.007 * this.scale));
    for (const b of this.blemishes) {
      if (!b.open || (dry && b.field) || (b !== near && b.pos.distanceTo(p) > 0.006 * this.scale)) continue;
      if (b.care(dt)) this.holeClosed(b, kind);
      else if (b === near) this.cueState = { mode: 1, b, progress: b.cared, arrow: 0, care: true };
    }
  }

  holeClosed(b, kind) {
    b.residue = 0;
    this.yard.fade(this.yard.items.filter((it) => it.owner === b));
    this.fx.sparkle(b.pos, b.normal, 8, Math.max(b.r * 2, 0.004 * this.scale), kind === 'sheen' ? 0xffe9b8 : 0xffffff);
    sfx.play('holeClosed', { volume: 0.55, rate: 0.95 + Math.random() * 0.15, gap: 60 });
    if (kind === 'cold') for (const bl of this.blobs) if (bl.kind === 'sheen') bl.out = 0.06; // the shine stays for a while
    for (const bl of this.blobs) if (bl.kind === kind && bl.pos.distanceTo(b.pos) < bl.r + b.r) bl.out = kind === 'sheen' ? 0.5 : 1.6;
    this.holesChanged();
  }

  /** The whole face was washed or covered in serum: every hole closes. */
  closeAllHoles() {
    for (const b of this.holes()) b.selfHeal = 0.9;
    this.blood?.fadeAll();
    this.yard?.fade(this.yard.items.filter((it) => it.state === 'lie' || it.state === 'rise'), 1.2);
  }

  /** Tells the screen how many holes are open, and goes on once the last one is closed. */
  holesChanged() {
    const left = this.holes().length;
    if (left === this.holesLeft) return;
    this.holesLeft = left;
    this.emit({ type: 'holes', left, big: this.holes().filter(canSew).length });
    this.refreshMarkers();
    if (!left && this.waitHoles) {
      this.waitHoles = false;
      this.allClearT = this.blemishes.some((b) => b.seam) ? 2.6 : 0.6; // a moment to look at the stitches
    }
  }

  /** Takes finished spots off the face until `n` places are free. Closed ones go first, then the oldest holes. */
  makeRoom(n, minAge = 0) {
    while (MAX_BLEMISHES - this.blemishes.length < n) {
      let i = this.blemishes.findIndex((b) => b.done && !b.open && !b.seam && b.popT > minAge); // fresh stitches stay a while
      if (i < 0) i = this.blemishes.findIndex((b) => b.done && !b.open && b.popT > minAge);
      if (i < 0) i = this.blemishes.findIndex((b) => b.done && b.popT > minAge);
      if (i < 0) return false;
      this.takeOff(this.blemishes[i]);
    }
    this.holesChanged();
    return true;
  }

  takeOff(old) {
    this.blemishes.splice(this.blemishes.indexOf(old), 1);
    old.gone = true;
    this.yard.clear(old);
    if (this.packed === old) this.packed = null;
    old.dome?.removeFromParent();
    old.dispose();
    if (this.hover === old) this.hover = null;
    this.cleared += 1;
  }

  /** How many more cases fit on the face right now. */
  roomForMore() {
    // Live keeps a few places free, or a busy chat would push the holes off the face at once
    return MAX_BLEMISHES - (this.customer?.live ? 6 : 0) - this.blemishes.filter((b) => !b.done).length;
  }

  /** Freeplay: puts more cases on the face mid-round. Finished ones are taken off to make room. */
  addCases(conditions) {
    if (!this.ready || !this.faceMesh) return 0;
    conditions = this.fitting(conditions);
    this.endStroke();
    if (conditions.some((c) => getBlemishType(c.type)?.interaction === 'pores')) {
      const nose = this.blemishes.find((b) => b.field);
      if (nose) { this.refillNose(); conditions = conditions.filter((c) => getBlemishType(c.type)?.interaction !== 'pores'); }
    }
    // hairs that are still there stay; where they were pulled, new ones grow
    const hairy = new Set(this.blemishes.filter((b) => b.hairs && !b.done).map((b) => b.typeId));
    conditions = conditions.filter((c) => !hairy.has(getBlemishType(c.type)?.id));
    for (const b of this.blemishes.filter((x) => x.hairs && x.done && conditions.some((c) => getBlemishType(c.type)?.id === x.typeId))) this.takeOff(b);
    const open = this.blemishes.filter((b) => !b.done);
    const wanted = conditions.reduce((n, c) => n + (c.count || 1), 0);
    this.makeRoom(Math.min(wanted, MAX_BLEMISHES - open.length));
    this.hover = null;
    this.allClearT = 0;
    this.waitHoles = false;
    const size = (t) => getBlemishType(t).radius * (t === 'bigCyst' ? 1.5 : getBlemishType(t).category === 'bump' ? 2.2 : 1.2);
    const valid = conditions.filter((x) => getBlemishType(x.type)).sort((a, b) => getBlemishType(b.type).radius - getBlemishType(a.type).radius);
    const packed = this.placePacked(valid);
    const placed = placeConditions(this.faceMesh, this.spots.areas, valid.filter((x) => !FIELDS.has(getBlemishType(x.type).interaction)), {
      scale: this.scale,
      rng: Math.random,
      reach: this.spots.reach,
      avoid: [...this.sensitive, ...packed.map((p) => this.fieldZone(p.typeId, p.hit.point)), ...open.map((b) => (b.field || b.hairs ? this.fieldZone(b.typeId, b.pos) : { pos: b.pos, r: size(b.typeId) * this.scale })), ...this.holes().map((b) => ({ pos: b.pos, r: b.r * 0.6 }))],
      radiusOf: size,
    }).slice(0, MAX_BLEMISHES - open.length - packed.length);
    placed.unshift(...packed);
    for (const p of placed) this.addBlemish(p, Math.random(), this.customer?.difficulty || 1);
    this.emit({ type: 'casesAdded', added: placed.length, total: this.cleared + this.blemishes.length, blemishes: this.summary() });
    this.refreshMarkers();
    return placed.length;
  }

  /** Live: adds one spot without disturbing the one being worked on. Returns true if it fitted. */
  addLiveSpot(conditions, by = null) {
    if (!this.ready || !this.faceMesh) return false;
    const field = getBlemishType(conditions[0]?.type);
    if (FIELDS.has(field?.interaction)) {
      if (field.interaction === 'pores' && this.blemishes.some((b) => b.field)) return this.refillNose();
      // hairs that are still there stay; where they were pulled, new ones grow
      const hairs = this.blemishes.find((b) => b.hairs && b.typeId === field.id);
      if (hairs && !hairs.done) return false;
      if (hairs) this.takeOff(hairs);
      const [p] = this.placePacked(conditions);
      if (!p || !this.makeRoom(1, 1)) return false;
      const b = this.addBlemish(p, Math.random(), 1);
      b.by = by;
      b.born = this.time;
      this.allClearT = 0;
      this.waitHoles = false;
      this.emit({ type: 'casesAdded', added: 1, total: this.cleared + this.blemishes.length, blemishes: this.summary() });
      this.refreshMarkers();
      return true;
    }
    // finished spots stay until their place is needed
    if (!this.makeRoom(1, 1)) return false;
    let tight = conditions[0].boss ? 0.74 : 1; // a boss may reach over an eyebrow
    const size = (t, k = 1) => tight * k * getBlemishType(t).radius * (t === 'giantPimple' ? 1.2 : getBlemishType(t).category === 'bump' ? 1.7 : 1.1);
    const { mini, paid } = conditions[0];
    let { size: sized } = conditions[0];
    const own = (t) => size(t, sized || (mini ? 0.62 : 1));
    const open = this.blemishes.filter((b) => !b.done);
    const holes = this.holes().map((b) => ({ pos: b.pos, r: b.r * 0.6 }));
    // Looking for a free place on a busy face must never hold the picture up. No place in time: the line, or the party, tries again.
    const until = performance.now() + SEARCH_MS;
    const stop = () => performance.now() > until;
    const search = (keepOff) => placeConditions(this.faceMesh, this.spots.areas, conditions, {
      stop,
      scale: this.scale,
      rng: Math.random,
      reach: this.spots.reach,
      avoid: [...this.sensitive, ...open.map((b) => (b.field || b.hairs ? this.fieldZone(b.typeId, b.pos) : { pos: b.pos, r: size(b.typeId, b.size) * this.scale })), ...keepOff],
      radiusOf: own,
    })[0];
    // clear skin first; on a busy face a new spot may cover an old hole
    const find = () => search(holes) || (holes.length ? search([]) : undefined);
    let p = find();
    if (!p && conditions[0].type === 'bigCyst') { tight = 0.62; p = find(); } // it is so wide that a busy face has no room for it with the usual distance
    while (!p && sized > 0.8) { sized = Math.max(0.8, sized - 0.3); p = find(); } // no room for one this big: as big as fits
    // a giant one should face the viewers, not sit on the edge of the face
    if (p && conditions[0].type === 'giantPimple') {
      for (let i = 0; i < 5 && !stop(); i++) {
        const q = find();
        if ((q?.hit.wn?.z ?? -1) > (p.hit.wn?.z ?? -1)) p = q;
      }
    }
    if (!p) return false;
    const b = new Blemish({ def: getBlemishType(p.typeId), mesh: this.faceMesh, hit: p.hit, scale: this.scale, areaId: p.areaId, seed: Math.random(), difficulty: 1, fx: this.fx, size: sized, mini });
    b.paid = !!paid;
    if (b.typeId === 'bigCyst') b.cyst = new Cyst(this, b, p.hit);
    b.by = by;
    b.born = this.time;
    b.grow = 0;
    if (b.dome) this.group.add(b.dome);
    this.blemishes.push(b);
    this.allClearT = 0;
    this.waitHoles = false;
    this.emit({ type: 'casesAdded', added: 1, total: this.cleared + this.blemishes.length, blemishes: this.summary() });
    this.refreshMarkers();
    return true;
  }

  clearBlemishes() {
    for (const b of this.blemishes) {
      b.dome?.removeFromParent();
      b.dispose();
    }
    this.blemishes = [];
    this.blood?.clear();
    this.yard?.clear();
    this.packed = null;
    this.hauls.forEach((h) => h.dispose());
    this.hauls = [];
    this.loose.forEach((s) => s.dispose());
    this.loose = [];
    this.removeBlobs();
    this.hover = null;
    this.waitHoles = false;
    this.holesLeft = 0;
  }

  /** Brows, a beard and nose hair don't grow on a back: ingrown hairs take their places, so a round never starts empty. */
  fitting(conditions) {
    if (!this.isBack) return conditions;
    return conditions.map((x) => (getBlemishType(x.type)?.interaction === 'pluck' ? { ...x, type: 'ingrownHair', count: Math.max(3, x.count || 1) } : x));
  }

  /** What the player reads. On a back the packed nose is a patch of pores. */
  nameOf(b) {
    return this.isBack && b.typeId === 'packedNose' ? 'Packed pores' : b.def.name;
  }

  summary() {
    return this.blemishes.map((b) => ({ id: b.id, type: b.typeId, name: this.nameOf(b), area: b.areaId, tool: b.def.tools[0], state: b.state, progress: b.progress }));
  }

  treatTargets() {
    return this.blemishes;
  }

  setVoice(v) {
    sfx.setVoice(v);
  }

  setOptions({ sandbox, quality, toolLevels, free }) {
    this.sandbox = !!sandbox;
    // free play: every tool works at any time, cases are cleared in any order
    const wasFree = this.free;
    this.free = !!free;
    if (this.free && !wasFree && this.ready && !this.zones.length) this.buildZones();
    if (quality && quality !== this.quality) this.quality = quality; // particle pools keep their first size
    this.toolLevels = toolLevels || {};
  }

  upgrade(id) {
    return toolUpgrade(id, this.toolLevels?.[id] || 1);
  }

  setTool(id) {
    if (id === this.tool) return;
    if (this.stroke) this.endStroke();
    const prev = this.tool && this.tools?.[this.tool];
    if (prev?.release) prev.release();
    this.tool = id || null;
    if (id && TOOL_BY_ID[id]) sfx.play('select', { volume: 0.5, gap: 120 });
    this.refreshMarkers();
  }

  /* ------------------------------------------------------------ stages */

  setStage(stage) {
    if (!stage || stage === this.stage) return;
    const prev = this.stage;
    if (this.stroke) this.endStroke();
    if (TREAT_STAGES.has(prev) && !TREAT_STAGES.has(stage)) this.finishTreatment(false);
    // leaving prep early (the player skipped it): take the towel off the face
    if (prev === 'prep' && stage !== 'prep') this.tools?.towel?.leaveStage?.();
    this.stage = stage;
    this.enterStage(stage, false);
  }

  enterStage(stage) {
    if (!this.ready) return;
    if (stage === 'examine') {
      this.blemishes.forEach((b, i) => { b.flash = 1.2 + i * 0.12; });
    }
    if (stage === 'treat') {
      if (!this.treat.start) this.treat.start = performance.now();
      if (!this.treatTargets().length) {
        this.finishTreatment(true);
        this.stageDone('treat');
      }
    }
    if (stage === 'clean' || stage === 'finish') this.buildZones();
    if (stage === 'finish') this.removeBlobs('foam');
    this.refreshMarkers();
    this.stageProgress(stage, stage === 'treat' ? this.treatProgress() : 0, true);
  }

  stageProgress(stage, value, force = false) {
    const v = Math.max(0, Math.min(1, value));
    const last = this.lastProgress[stage];
    if (!force && last !== undefined && Math.abs(v - last) < 0.01 && v !== 1) return;
    this.lastProgress[stage] = v;
    const evt = { type: 'progress', stage, value: v };
    if (stage === 'treat') {
      evt.done = this.cleared + this.blemishes.filter((b) => b.done).length;
      evt.total = this.cleared + this.blemishes.length;
    }
    this.emit(evt);
  }

  stageDone(stage) {
    if (this.reported[`stage:${stage}`]) return;
    this.reported[`stage:${stage}`] = true;
    this.stageProgress(stage, 1, true);
    sfx.play('stageDone', { volume: 0.6, gap: 300 });
    this.emit({ type: 'stageDone', stage });
    this.refreshMarkers();
  }

  treatProgress() {
    const t = this.blemishes;
    if (!t.length) return 1;
    return t.reduce((s, b) => s + (b.done ? 1 : b.progress * 0.9), 0) / t.length;
  }

  finishTreatment(allDone) {
    if (this.treat.done) return;
    this.treat.done = true;
    const total = this.blemishes.length;
    const completed = this.blemishes.filter((b) => b.done).length;
    const done = this.blemishes.filter((b) => b.done);
    const quality = done.length ? done.reduce((s, b) => s + b.quality, 0) / done.length : 1;
    // the clock stopped at the last pop: closing the holes is not a race
    const timeMs = this.treat.start ? Math.round((this.treat.end || performance.now()) - this.treat.start) : 0;
    const scored = scoreTreatment({ completed, total, mistakes: this.treat.mistakes, quality, timeMs, parTimeSec: this.parTime(), sandbox: this.sandbox });
    const stats = {
      completed, total, mistakes: this.treat.mistakes, accuracy: scored.breakdown.accuracy, timeMs,
      quality: Math.round(quality * 100) / 100, score: scored.score, stars: scored.stars, breakdown: scored.breakdown,
      allDone: !!allDone, parTimeSec: this.parTime(), sandbox: this.sandbox, customerId: this.customer?.id || null,
      byType: done.reduce((acc, b) => ((acc[b.typeId] = (acc[b.typeId] || 0) + 1), acc), {}),
    };
    this.emit({ type: 'treatmentDone', stats });
  }

  parTime() {
    if (this.customer?.parTimeSec) return this.customer.parTimeSec;
    return Math.max(30, this.blemishes.reduce((s, b) => s + (b.def.parTimeSec || 6), 0) * 1.6);
  }

  /* ------------------------------------------------------------ zones and blobs (clean / finish) */

  buildZones() {
    const ids = [...new Set(this.blemishes.map((b) => b.areaId))];
    for (const extra of ['nose', 'forehead', 'chin']) if (ids.length < 3 && !ids.includes(extra)) ids.push(extra);
    this.zones = [];
    for (const id of ids) {
      const a = this.areas[id];
      if (!a) continue;
      const r = (id === 'forehead' ? 0.028 : id === 'nose' ? 0.014 : 0.02) * this.scale;
      const n = a.normal.clone().normalize();
      const t1 = new THREE.Vector3(0, 1, 0);
      if (Math.abs(n.dot(t1)) > 0.9) t1.set(1, 0, 0);
      const t2 = new THREE.Vector3().crossVectors(n, t1).normalize();
      t1.crossVectors(t2, n).normalize();
      const samples = [];
      const ring = [[0, 0]].concat(Array.from({ length: 6 }, (_, i) => [Math.cos((i / 6) * Math.PI * 2) * 0.62, Math.sin((i / 6) * Math.PI * 2) * 0.62]));
      let centre = null;
      for (const [sx, sy] of ring) {
        const o = a.point.clone().addScaledVector(t1, sy * r * (id === 'forehead' ? 0.7 : 1)).addScaledVector(t2, sx * r).addScaledVector(n, 0.05 * this.scale);
        const hit = castOnto(this.faceMesh, o, n.clone().negate(), 0.12 * this.scale);
        if (!hit) continue;
        const s = { anchor: new SurfaceAnchor(this.faceMesh, hit), pos: hit.point.clone(), normal: hit.wn.clone(), covered: { foam: false, sheen: false } };
        samples.push(s);
        if (!centre) centre = s;
      }
      if (samples.length) this.zones.push({ id, r, pos: centre.pos.clone(), normal: centre.normal.clone(), samples, cue: null });
    }
  }

  addBlob(kind, hit, growth, r0, rMax) {
    if (!hit?.face || !this.overlay) return;
    let best = null;
    let bestD = Infinity;
    for (const b of this.blobs) {
      if (b.kind !== kind) continue;
      const d = b.pos.distanceTo(hit.point);
      if (d < bestD) { best = b; bestD = d; }
    }
    if (best && bestD < best.r * 0.75) {
      best.amount = Math.min(1, best.amount + growth);
      best.r = Math.min(rMax, best.r + growth * 0.004 * this.scale);
      return;
    }
    if (this.blobs.length >= MAX_BLOBS) {
      // out of slots: stretch the nearest blob of this kind over the new spot
      if (best) {
        best.amount = Math.min(1, best.amount + growth);
        best.r = Math.min(rMax * 1.8, Math.max(best.r, bestD * 1.05));
        return;
      }
      this.blobs.shift();
    }
    const anchor = new SurfaceAnchor(this.faceMesh, hit);
    this.blobs.push({ kind, anchor, pos: hit.point.clone(), normal: (hit.wn || _n.set(0, 0, 1)).clone(), r: r0, amount: Math.min(1, 0.3 + growth), fade: 1 });
  }

  blobNear(kind, p, extra = 0) {
    return this.blobs.some((b) => b.kind === kind && b.pos.distanceTo(p) < b.r + extra);
  }

  fadeBlobs(kind, k) {
    for (const b of this.blobs) if (b.kind === kind) b.fade = k;
  }

  removeBlobs(kind) {
    this.blobs = kind ? this.blobs.filter((b) => b.kind !== kind) : [];
  }

  coverage(kind) {
    let total = 0;
    let covered = 0;
    for (const z of this.zones) {
      let zc = 0;
      for (const s of z.samples) {
        if (!s.covered[kind]) s.covered[kind] = this.blobs.some((b) => b.kind === kind && b.amount > 0.5 && b.pos.distanceTo(s.pos) < b.r * 0.9);
        if (s.covered[kind]) zc++;
      }
      // a zone counts as fully done at 6 of 7 samples, so a fiddly edge never blocks
      const need = Math.max(1, z.samples.length - 1);
      const zoneCov = Math.min(1, zc / need);
      if (zoneCov >= 1 && !z[`done_${kind}`]) {
        z[`done_${kind}`] = true;
        this.fx.sparkle(z.pos, z.normal, 8, z.r * 0.8);
        sfx.play('sparkle', { volume: 0.35, rate: 1.1, gap: 150 });
      }
      total += 1;
      covered += zoneCov;
    }
    return total ? covered / total : 1;
  }

  /* ------------------------------------------------------------ feedback */

  hint(text, key = text) {
    const now = performance.now();
    if (this.lastHint[key] && now - this.lastHint[key] < 4000) return;
    this.lastHint[key] = now;
    this.emit({ type: 'hint', text });
    this.pushStore({ hint: text, hintAt: now });
  }

  react(mood, text) {
    const now = performance.now();
    if (mood !== 'wince' && now - this.lastReact < 1500) return;
    this.lastReact = now;
    const q = this.customer?.quotes || {};
    const line = mood === 'wince' ? (q.ouch && Math.random() < 0.5 ? q.ouch : text) : mood === 'happy' && q.happy && Math.random() < 0.5 ? q.happy : text;
    const pool = REACTIONS[mood];
    const say = line || (pool ? pool[Math.floor(Math.random() * pool.length)] : undefined);
    sfx.play(mood, { volume: 0.7, gap: 900 });
    this.emit({ type: 'reaction', mood, text: say, soundPlayed: sfx.available });
  }

  mistake(reason, b, text) {
    if (this.stage === 'treat' || TREAT_STAGES.has(this.stage)) this.treat.mistakes += 1;
    if (b) b.mistakes += 1;
    sfx.play('mistake', { volume: 0.5, gap: 250 });
    haptic(30);
    this.emit({ type: 'mistake', reason, text, blemishId: b?.id || null, blemishType: b?.typeId || null, expected: b?.def?.tools?.[0] || this.tool, stage: this.stage });
    this.react('wince', REACTIONS.wince[Math.floor(Math.random() * REACTIONS.wince.length)]);
    if (text) this.hint(text, `m-${reason}`);
  }

  flashWarn() {
    this.warn = 1;
  }

  wrongTool(b) {
    const right = TOOL_BY_ID[b.def.tools[0]];
    this.invalidAt = b.pos.clone();
    this.invalidT = 0.6;
    sfx.play('invalid', { volume: 0.4, gap: 300 });
    this.hint(`Take the ${right?.name || b.def.tools[0]} for this one.`, `wrong-${b.typeId}-${this.tool}`);
    this.emit({ type: 'wrongTool', tool: b.def.tools[0] });
  }

  startWork(b) {
    if (this.stage === 'treat' && !this.treat.start) this.treat.start = performance.now();
    void b;
  }

  complete(b, quality = 1) {
    if (b.done || b.boss?.holds) return; // a boss goes when its health is gone, whatever tool is on it
    b.state = 'done';
    b.popT = 0;
    b.progress = 1;
    b.amount = 0;
    b.emerge = 0;
    b.quality = Math.max(0.3, Math.min(1, quality));
    b.lean = 0;
    b.pressTarget = 0;
    if (b.typeId === 'giantPimple' || b.cyst) this.hurt = 0.3;
    if (b.def.category === 'bump') {
      b.residue = 1;
      b.redness = Math.min(1, b.redness + 0.15);
      // a little extra: fine droplets, a ripple across the skin and a wet afterglow
      if (b.def.content === 'sebum') {
        this.fx.burst(b.pos.clone().addScaledVector(b.normal, b.r * 0.5), b.normal, { count: 8, color: 0xf3e6bd, speed: 0.05 * this.scale, r: Math.min(b.r * 0.09, 0.0006 * this.scale), spread: 1.1, gravity: -0.6, life: 0.7 });
      }
      this.ripple(b.pos, b.normal, b.r * 2);
      this.leaveStrand(b);
      const blood = b.boss ? 0 : this.blood.pop(b); // a pool as big as a boss's hole is no nice sight
      if (blood) {
        setTimeout(() => sfx.play('bloodBead', { volume: 0.2 + 0.35 * blood, gap: 90 }), 260);
        if (blood > 0.6) this.fx.burst(b.pos.clone().addScaledVector(b.normal, b.r * 0.4), b.normal, { count: Math.round(3 + blood * 4), color: 0x8c0a10, speed: 0.05 * this.scale, r: Math.min(b.r * 0.07, 0.00045 * this.scale), spread: 1, gravity: -0.7, life: 0.6 });
      }
    }
    else if (b.def.content === 'plug') this.leaveStrand(b);
    if (b.cyst || b.boss) b.residue = b.boss ? 0.1 : 0.4; // (its crumbs would be huge)
    if (b.def.id === 'blackhead' || b.def.id === 'cloggedPore') b.residue = 0.7;
    if (b.def.id === 'inflamedSpot') b.residue = 0.25; // most of it left with the patch
    haptic(14);
    sfx.makeWay();
    setTimeout(() => sfx.play('blemishDone', { volume: 0.2, gap: 200 }), 380); // after the pop, not over it
    if (b.paste) b.mm = (Math.max(b.paste.len, b.paste.want) * b.anchor.restToWorld * 1000) / this.scale;
    this.emit({ type: 'blemishDone', id: b.id, blemishType: b.typeId, quality: b.quality, area: b.areaId, by: b.by, mm: b.mm || 0, many: !!(b.field || b.hairs) });
    if (Math.random() < (b.def.category === 'bump' ? 0.6 : 0.3)) setTimeout(() => this.root && this.react('relief'), 550);
    const left = this.blemishes.filter((x) => !x.done).length;
    this.stageProgress('treat', this.treatProgress(), true);
    this.holesChanged();
    if (left) {
      if (this.holesLeft === 3 && !this.auto && !this.customer?.live) this.hint('That leaves a hole! Press it to clean it out and close it.', 'hole-tip');
    } else if (this.holesLeft) {
      // the round goes on until the holes are closed (or the player presses Finish)
      this.waitHoles = true;
      this.treat.end = performance.now();
      this.emit({ type: 'allPopped', holes: this.holesLeft });
    } else this.allClearT = 0.45; // let the last pop play before the stage closes
    this.refreshMarkers();
  }

  /** While a spot is worked on, what is in it slides out as one long strand: creamy from a pimple, waxy with a dark head from a blackhead. */
  squeezeOut(b) {
    const c = b.def.content;
    if ((c !== 'sebum' && c !== 'pearl' && c !== 'plug') || b.typeId === 'giantPimple' || b.typeId === 'cloggedPore' || b.cyst || b.field) return null;
    if (!b.out) {
      const plug = c === 'plug', pearl = c === 'pearl', x = (b.seed * 31.7) % 1;
      const mm = this.scale / 1000;
      b.out = this.yard.add({
        anchor: b.anchor, state: 'held', owner: b, dark: plug ? 1 : 0, pale: plug ? 0.3 + 0.6 * x : 0.5 + 0.4 * x, tone: plug ? 0.5 : 0.36, side: b.pullDir,
        len: pearl ? b.r * 0.95 : plug ? (8 + 12 * x * x) * mm : Math.min(b.r * (3 + 1.8 * x), 24 * mm),
        rad: pearl ? b.r * 0.42 : plug ? Math.min(b.r * 0.5, 0.95 * mm) : Math.min(b.r * 0.27, 1.6 * mm),
        curl: 0.9 + x,
      });
      if (!b.out) return null;
      b.out.flat = b.areaId === 'nose' ? 1 : b.areaId === 'chin' ? 0.45 : 0.2; // a cheek is much flatter than a nose
      b.out.lift = b.dome ? b.r * b.domeH * 0.75 * b.out.unit : 0;
    }
    return b.out;
  }

  /** The strand of a spot in work, as far out as the tool has got it. */
  updateStrand(b) {
    if (b.done || (!b.out && b.emerge < 0.02)) return;
    const it = this.squeezeOut(b);
    if (!it || it.state !== 'held') return;
    // it comes in little starts, not like a machine
    const want = b.emerge * 0.85;
    it.out += (want - it.out) * 0.22;
    it.grow = it.out < 0.01 ? 0 : 1;
    if (this.tool === 'vacuum') { it.curl = 0.75; _v.subVectors(this.mouth, b.pos); } // up into the glass
    else _v.copy(b.pullDir);
    this.yard.turn(it, _v.applyQuaternion(this.faceMesh.getWorldQuaternion(_q).invert()));
  }

  /** What came out stays on the skin beside its hole, until something wipes it up. The vacuum swallows it. */
  leaveStrand(b) {
    const it = this.squeezeOut(b);
    if (!it) return;
    b.out = null;
    b.mm = it.mm;
    if (this.tool === 'vacuum' && this.mouth) { it.out = Math.max(it.out, 0.85); this.yard.suck([it], this.mouth); return; }
    if (this.tool === 'strip') { it.gone = true; return; } // it hangs on the strip
    if (this.tool === 'spatula') { it.gone = true; return; } // it is in the heap on the blade
    const down = _v.set(b.pullDir.x || Math.random() - 0.5, Math.min(b.pullDir.y, 0.2) - 0.35, b.pullDir.z);
    this.yard.turn(it, down.applyQuaternion(this.faceMesh.getWorldQuaternion(_q).invert()));
    it.state = 'rise';
    it.up = it.out / 0.42; // from where it is now
    it.t = 0.1;
    it.speed = 0.85;
    it.shift = (b.def.content === 'plug' ? b.r * 1.3 : b.r * 0.75) * it.unit; // and it lies next to the hole, not in it
  }

  /** A quick ring that spreads over the skin after a pop (a little 'ripple'). */
  ripple(pos, normal, r) {
    if (!this.ripples) this.ripples = [];
    let c = this.ripples.find((x) => x.t >= x.life);
    if (!c) {
      if (this.ripples.length >= 4) return;
      c = { cue: new Cue(), t: 0, life: 0.45 };
      this.group.add(c.cue.mesh);
      this.ripples.push(c);
    }
    c.t = 0;
    c.pos = pos.clone();
    c.px0 = Math.max(30, (r / Math.max(1e-6, this.worldPerPx(pos))) * 1.2);
  }

  updateRipples(dt) {
    for (const c of this.ripples || []) {
      if (c.t >= c.life) { c.cue.hide(); c.cue.update(dt, this.camera, this.size.height, this.time); continue; }
      c.t += dt;
      const k = Math.min(1, c.t / c.life);
      c.cue.show(5, c.pos, { px: c.px0 * (1 + 2.2 * k), color: '#ffffff', progress: 1 });
      c.cue.targetOpacity = 0.55 * (1 - k);
      c.cue.update(dt, this.camera, this.size.height, this.time);
    }
  }

  /* ------------------------------------------------------------ screen helpers */

  screenDir(pos, dir, out) {
    // unit vector, screen pixels, y pointing down
    _v.copy(pos).project(this.camera);
    _v2.copy(pos).addScaledVector(dir, 0.01 * this.scale).project(this.camera);
    out.set((_v2.x - _v.x) * this.size.width, -(_v2.y - _v.y) * this.size.height);
    const l = out.length();
    if (l < 1e-6) out.set(0, 1);
    else out.divideScalar(l);
    return out;
  }

  facingCamera(pos, normal) {
    _v.subVectors(this.camera.position, pos).normalize();
    return _v.dot(normal);
  }

  showPull(b, seat) {
    this.cueState = { mode: 1, b, progress: b.progress, arrow: seat > 0.6 || b.progress > 0 ? 1 : 0.35 };
  }

  showPressure(b, zone) {
    this.cueState = { mode: 2, b, progress: b.progress, pressure: b.pressure, zone };
  }

  showSuction(level, onTarget) {
    this.suction = { level, onTarget };
  }

  ghostParts(id) {
    return this.tool === id ? this.ghosts[id]?.userData?.parts : null;
  }

  refreshMarkers() {
    if (!this.mainCue) return;
    const want = [];
    if (this.stage === 'examine') for (const b of this.blemishes) if (!b.done) want.push({ pos: b, color: '#ffffff', px: 46 });
    // rings show what the tool in hand can treat; with auto tool that is everything, so none are needed
    if (this.stage === 'treat' && !this.autoTool && this.tool && TOOL_BY_ID[this.tool]?.stage === 'treat') {
      for (const b of this.blemishes) if (!b.done && !b.field && !b.hairs && b.def.tools.includes(this.tool)) want.push({ pos: b, color: '#7fe3d6', px: 34, faint: true });
    }
    if (this.stage === 'treat' && CARE[this.tool]) for (const b of this.holes()) want.push({ pos: b, color: '#bfe9ff', px: 30, faint: true, care: true });
    if ((this.stage === 'clean' || this.stage === 'finish') && !this.reported[`stage:${this.stage}`]) {
      for (const z of this.zones) want.push({ pos: z, color: this.stage === 'clean' ? '#bfe9ff' : '#ffd28a', px: 120, zone: true });
    }
    while (this.markers.length < want.length) {
      const c = new Cue();
      this.group.add(c.mesh);
      this.markers.push(c);
    }
    this.markerWant = want;
    this.markers.forEach((c, i) => {
      if (!want[i]) c.hide();
    });
  }

  /* ------------------------------------------------------------ input */

  bindInput(el) {
    const onDown = (e) => this.onPointerDown(e);
    const onMove = (e) => this.onPointerMove(e);
    const onUp = (e) => this.onPointerUp(e);
    const onLeave = (e) => { if (e.pointerType === 'mouse' && !this.stroke) { this.pointer.inside = false; this.pointer.dirty = true; } };
    const onBlur = () => { this.spaceDown = false; this.endStroke(); };
    const onKey = (e) => { if (e.code === 'Space') this.spaceDown = e.type === 'keydown'; };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onUp, true);
    el.addEventListener('pointerleave', onLeave);
    window.addEventListener('blur', onBlur);
    this.el = el;
    this.listeners = () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onUp, true);
      el.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('blur', onBlur);
    };
  }

  toNdc(e) {
    const r = this.el.getBoundingClientRect();
    this.pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    this.pointer.y = -((e.clientY - r.top) / r.height) * 2 + 1;
    this.pointer.inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    this.pointer.dirty = true;
    sfx.setSide(this.pointer.x);
  }

  raycastNow() {
    this.hit = null;
    if (!this.faceMesh || !this.camera || !this.pointer.inside) return null;
    _ndc.set(this.pointer.x, this.pointer.y);
    this.raycaster.setFromCamera(_ndc, this.camera);
    const hits = this.raycaster.intersectObject(this.faceMesh, false);
    const h = hits[0];
    if (h && h.face) {
      h.wn = hitWorldNormal(this.faceMesh, h, this.raycaster.ray.direction);
      this.hit = h;
    }
    this.pointer.dirty = false;
    this.updateHover();
    return this.hit;
  }

  worldPerPx(pos) {
    const d = this.camera.position.distanceTo(pos);
    return (2 * d * Math.tan(THREE.MathUtils.degToRad(this.camera.fov || 40) / 2)) / Math.max(1, this.size.height);
  }

  updateHover() {
    let best = null;
    if (this.hit) {
      const touch = this.pointer.type !== 'mouse';
      let bestScore = Infinity;
      for (const b of this.blemishes) {
        if (b.done) continue;
        const pick = b.field || b.hairs ? b.r * 1.45 : b.cyst ? b.r * 1.5 : Math.max(b.r * 2.2, (touch ? 26 : 16) * this.worldPerPx(b.pos));
        let d = b.pos.distanceTo(this.hit.point);
        // a hair stands far off its root: right on a hair is right on the case
        if (b.hairs && b.hairs.closest(((this.pointer.x + 1) / 2) * this.size.width, ((1 - this.pointer.y) / 2) * this.size.height, touch ? 34 : 18)) d = Math.min(d, b.r * 0.25);
        if (d < pick) {
          // prefer targets the current tool can treat, then the nearest
          const fits = this.tool && b.def.tools.includes(this.tool) ? 0 : pick;
          const score = d + fits + (b.field || b.hairs ? b.r * 0.5 : 0); // a single spot beside the packed nose comes first
          if (score < bestScore) { bestScore = score; best = b; }
        }
      }
    }
    if (this.pointer.type === 'auto' && !this.stroke && !this.auto?.isDown) best = null; // "Just watch" on its way to the next case: what it passes gets no ring and no name
    // keep the working target while a stroke is on it
    const ext = this.tools?.[this.tool];
    if (this.stroke && (this.tool === 'extractor' || this.tool === 'tweezers' || this.tool === 'swabs' || this.tool === 'lancet') && (ext?.t || ext?.grab)) best = ext.t || ext.grab.b;
    if (best !== this.hover) {
      this.hover = best;
      if (best && !best.inspected) {
        best.inspected = true;
        if (this.stage === 'examine') sfx.play('hover', { volume: 0.4, gap: 60 });
        this.checkInspected();
      }
      this.tellHover();
    }
  }

  tellHover() {
    const b = this.hover;
    this.emit({ type: 'hover', blemish: b ? { id: b.id, type: b.typeId, name: this.nameOf(b), tool: b.def.tools[0], how: b.def.interaction, hint: b.def.short, done: b.done } : null });
  }

  /** A case needs another tool now (a cyst's next step). */
  hoverNews(b) {
    if (this.hover === b) this.tellHover();
    this.emit({ type: 'step', id: b.id, tool: b.def.tools[0] });
  }

  checkInspected() {
    if (this.inspectedAll || !this.blemishes.length) return;
    const n = this.blemishes.filter((b) => b.inspected).length;
    if (this.stage === 'examine') this.stageProgress('examine', n / this.blemishes.length);
    if (n === this.blemishes.length) {
      // examine has no stageDone: CORE's "Start" button takes the before photo and moves on
      this.inspectedAll = true;
      this.emit({ type: 'inspected', all: true });
    }
  }

  usableTool() {
    const t = TOOL_BY_ID[this.tool];
    if (!t || !this.tools[this.tool]) return null;
    if (!this.free && t.stage !== this.stage && !(this.sandbox && t.stage === 'treat')) return null;
    return this.tools[this.tool];
  }

  onPointerDown(e) {
    if (!this.el || e.target !== this.el) return;
    this.pointers.add(e.pointerId);
    sfx.unlock();
    if (this.pointers.size > 1) {
      // a second finger means pinch or orbit: hand control back to the camera
      this.endStroke();
      return;
    }
    this.pointer.type = e.pointerType || 'mouse';
    this.toNdc(e);
    this.pointer.down = true;
    this.pointer.id = e.pointerId;
    this.pointer.sx = this.pointer.lx = e.clientX;
    this.pointer.sy = this.pointer.ly = e.clientY;
    this.pointer.moved = 0;
    this.pointer.t0 = performance.now();
    this.raycastNow();
    // right button, or Space held, always moves the camera
    if (e.button === 2 || e.button === 1 || this.spaceDown) return;
    if (this.hover?.mini && !this.hover.done && this.stage === 'treat' && this.hit) return void this.popMini(this.hover);
    if (this.tool && this.checkSensitive()) return;
    if (!this.hit) return;
    if (this.usableTool() && !this.shouldEngage()) return; // press on clear skin: the camera rotates instead
    const tool = this.usableTool(); // read again: auto tool may have just switched it
    if (tool) {
      const started = tool.down();
      if (started) {
        this.stroke = { tool, id: e.pointerId };
        if (cameraApi && !this.locked) { cameraApi.lock(); this.locked = true; }
        if (!(this.tool === 'strip' && this.tools.strip.sheet)) this.ghostVisible = 1; // (a strip that lies on the skin isn't in the hand)
      }
    } else if (!this.free && this.tool && TOOL_BY_ID[this.tool] && TOOL_BY_ID[this.tool].stage !== this.stage) {
      const s = TOOL_BY_ID[this.tool].stage;
      const names = { prep: 'prep', treat: 'treatment', clean: 'cleaning', finish: 'finishing' };
      this.hint(`The ${TOOL_BY_ID[this.tool].name} is for the ${names[s] || s} step.`, `stage-${this.tool}-${this.stage}`);
    }
  }

  /** A tiny one comes out at the first touch, whatever is in the hand. */
  popMini(b) {
    this.startWork(b);
    b.emerge = 1;
    const it = this.squeezeOut(b);
    if (it) it.out = Math.max(it.out, 0.7);
    b.selfHeal = 0.9; // its little hole closes by itself
    this.complete(b, 1);
    sfx.play('pop', { volume: 0.5, rate: 1.15 + Math.random() * 0.2, gap: 40 });
  }

  /** Eyes, lips, nostrils: a tool there makes the customer flinch. Returns true when it did. */
  checkSensitive() {
    const zones = this.sensitive;
    if (!zones?.length || !this.camera || !this.pointer.inside) return false;
    if (this.packedAt(this.hit?.point || _n.set(9, 9, 9)) && this.packed.def.tools.includes(this.tool)) return false; // the packed nose reaches the nostrils
    if (this.tool === 'tissue' && this.hit && this.tools.tissue.wanted(this.hit.point)) return false;
    // working a case close to the eye is fine
    if (this.hover && !this.hover.done && this.tool && (this.autoTool || this.hover.def.tools.includes(this.tool))) return false;
    if (this.hit && (CARE[this.tool] || this.autoTool) && this.holeAt(this.hit.point, 1.4)) return false; // or a hole there
    _ndc.set(this.pointer.x, this.pointer.y);
    this.raycaster.setFromCamera(_ndc, this.camera);
    const ray = this.raycaster.ray;
    for (const z of zones) {
      if (ray.distanceToPoint(z.pos) > z.r) continue;
      // the ray must reach the spot, not skin in front of it (a cheek seen in profile)
      if (this.hit && this.hit.point.distanceTo(z.pos) > z.r * 1.6) continue;
      if (this.facingCamera(z.pos, _n.set(0, 0, 1)) < 0.1) continue;
      this.poke(z);
      return true;
    }
    return false;
  }

  poke(z) {
    const now = performance.now();
    if (now - (this.lastPoke || 0) < 1100) return;
    this.lastPoke = now;
    this.pokes = this.pokes || {};
    const k = (this.pokes[z.id] = (this.pokes[z.id] || 0) + 1);
    const lvl = Math.min(2, k - 1);
    const pool = OUCH_LINES[z.id]?.[lvl] || ['Ouch!'];
    const text = pool[Math.floor(Math.random() * pool.length)];
    if (this.stroke) this.endStroke();
    sfx.play(lvl >= 2 ? 'annoyed' : 'ouch', { volume: 0.9, rate: 0.96 + Math.random() * 0.08, gap: 500 });
    haptic(40);
    this.invalidAt = z.pos.clone();
    this.invalidT = 0.7;
    this.lastReact = now;
    this.emit({ type: 'reaction', mood: lvl >= 2 ? 'annoyed' : 'flinch', text, zone: z.id, soundPlayed: sfx.available });
    if (k >= 3) {
      // after a couple of warnings it counts as a small mistake
      this.treat.mistakes += 1;
      this.emit({ type: 'mistake', reason: 'sensitive', text: null, blemishId: null, blemishType: null, stage: this.stage });
    }
  }

  /** A tool only takes the press when it starts on something it can work on. */
  shouldEngage() {
    const id = this.tool;
    // a strip that was left on the nose comes off first, or it would stay there under every other tool
    const { sheet, centre, size } = this.tools.strip;
    if (this.autoTool && id !== 'strip' && sheet && this.hit.point.distanceTo(centre) < size * 1.2 && !(this.hover && !this.hover.done && !this.hover.field)) {
      this.setTool('strip');
      this.emit({ type: 'toolSwitch', tool: this.tool });
      return true;
    }
    // a packed nose takes whichever of its tools is in hand
    if (this.hover?.field && !this.hover.done && this.hover.def.tools.includes(id)) return true;
    if (id === 'tissue' && this.tools.tissue.wanted(this.hit.point)) return true;
    // an open hole: the cleanser or serum cleans it out and closes it
    const hole = this.holeAt(this.hit.point);
    const spot = this.hover && !this.hover.done ? this.hover : null;
    if (hole && !(spot && spot.pos.distanceTo(this.hit.point) <= hole.pos.distanceTo(this.hit.point))) {
      if (CARE[id] || (id === 'needle' && canSew(hole))) return true;
      if (this.autoTool && !this.peeling()) {
        this.setTool(hole.field ? 'cotton' : 'cleanser'); // cold cotton is made for a whole nose of open pores
        this.emit({ type: 'toolSwitch', tool: this.tool });
        return true;
      }
      if (!spot) {
        this.hint(id === 'needle' ? 'This one is too small to sew. The cleanser or the serum closes it.' : canSew(hole) ? 'Clean the hole out with the cleanser or the serum, or sew it with the needle.' : 'Clean the hole out with the cleanser or the serum.', id === 'needle' ? 'sew-small' : canSew(hole) ? 'hole-sew' : 'hole-tool');
        this.emit({ type: 'wrongTool', tool: hole.field ? 'cotton' : 'cleanser' });
        if (id !== 'mask' && id !== 'strip' && id !== 'patch') return false;
      }
    }
    if (id === 'towel' && !this.tools.towel?.done) return true; // a used towel is done, and other presses go on below
    if (id === 'tissue' && !(this.autoTool && spot && !this.tools.tissue.wanted(this.hit.point))) return true;
    if (id === 'vacuum' && this.yard.near(this.hit.point, 0.008 * this.scale).length) return true;
    if (id === 'cotton' && !(spot && this.autoTool && !this.tools.cotton.wanted(this.hit.point))) return true; // (it says so when there is nothing to close)
    if (id === 'spatula' && this.tools.spatula.wanted(this.hit.point)) return true;
    if (id === 'needle' && !spot) return true; // (it says what it is for)
    if (CARE[id] && !(spot && this.autoTool)) {
      if (!this.zones.length) this.buildZones();
      const kind = CARE[id];
      const p = this.hit.point;
      return this.zones.some((z) => z.samples.some((sm) => !sm.covered[kind]) && z.pos.distanceTo(p) < z.r * 1.6);
    }
    const p = this.hit.point;
    if (id === 'mask' && (this.blemishes.some((x) => !x.done && x.def.tools.includes('mask') && x.pos.distanceTo(p) < x.r * 1.8)
      || this.blobs.some((bl) => bl.kind === 'mask' && bl.pos.distanceTo(p) < bl.r * 1.1))) return true;
    if (id === 'strip' && this.tools.strip.sheet) return p.distanceTo(this.tools.strip.centre) < this.tools.strip.size * 1.2;
    if (id === 'strip' && this.hairyAt(p)) return true;
    if (id === 'strip' && this.blemishes.some((x) => !x.done && x.def.id === 'noseCongestion' && x.pos.distanceTo(p) < x.r * 2.2)) return true;
    if (id === 'patch' && [...this.tools.patch.on.keys()].some((x) => x.pos.distanceTo(p) < x.r * 2.6)) return true;
    const b = this.hover;
    if (!b || b.done) return false;
    // auto tool: always the best tool for this case, even when the one in hand would do
    // (a blackhead is fine with the cotton buds too, when they are in hand)
    if (this.autoTool && b.def.tools[0] !== id && !(id === 'swabs' && b.typeId === 'blackhead')) {
      this.setTool(b.def.tools[0]);
      this.emit({ type: 'toolSwitch', tool: this.tool });
      return true;
    }
    if (!b.def.tools.includes(id)) {
      this.wrongTool(b);
      return false;
    }
    return true;
  }

  /** A strip or patch waits to be peeled, or clay to be wiped: presses belong to that tool. */
  peeling() {
    const { strip, patch } = this.tools;
    const p = this.hit.point;
    return (this.tool === 'strip' && !!strip.sheet && p.distanceTo(strip.centre) < strip.size * 1.2)
      || (this.tool === 'patch' && [...patch.on.keys()].some((x) => x.pos.distanceTo(p) < x.r * 2.6))
      || (this.tool === 'mask' && this.blobNear('mask', p));
  }

  onPointerMove(e) {
    if (!this.el) return;
    // the button came up where the page couldn't hear it (a screenshot, Mission Control): the tool lets go now
    if (this.stroke && e.pointerType === 'mouse' && e.buttons === 0) this.onPointerUp(e);
    if (this.stroke && e.pointerId !== this.stroke.id) return;
    if (!this.stroke && e.target !== this.el && e.pointerType === 'mouse') {
      if (this.pointer.inside) { this.pointer.inside = false; this.pointer.dirty = true; }
      return;
    }
    this.pointer.type = e.pointerType || 'mouse';
    this.toNdc(e);
    if (this.pointer.down && e.pointerId === this.pointer.id) {
      const dx = e.clientX - this.pointer.lx;
      const dy = e.clientY - this.pointer.ly;
      const dt = Math.max(1, e.timeStamp - (this.pointer.lt || e.timeStamp - 16)) / 1000;
      this.pointer.lt = e.timeStamp;
      this.pointer.lx = e.clientX;
      this.pointer.ly = e.clientY;
      this.pointer.moved += Math.hypot(dx, dy);
      const speed = Math.hypot(dx, dy) / dt;
      this.pointer.speed = this.pointer.speed * 0.6 + speed * 0.4;
      if (this.stroke) this.stroke.tool.move(dx, dy, this.pointer.speed);
    }
  }

  onPointerUp(e) {
    this.pointers.delete(e.pointerId);
    if (e.pointerId !== this.pointer.id) return;
    const wasStroke = !!this.stroke;
    this.pointer.down = false;
    this.pointer.id = null;
    this.endStroke();
    // a quick tap on a blemish (no tool stroke) frames it
    // (double-click or double-tap frames a spot; see CameraController)
    void wasStroke;
    if (e.pointerType !== 'mouse') { this.pointer.inside = false; this.pointer.dirty = true; }
  }

  endStroke() {
    if (this.stroke) {
      try { this.stroke.tool.up(); } catch (err) { console.error(err); }
      this.stroke = null;
    }
    if (this.locked && cameraApi) { cameraApi.unlock(); this.locked = false; }
  }

  /* ------------------------------------------------------------ frame */

  update(dt, state) {
    if (!this.fx) return;
    dt = Math.min(dt, 0.05);
    this.time += dt;
    this.size = state.size;
    this.camera = state.camera;
    const parent = this.group.parent;
    if (parent) {
      this.group.matrix.copy(parent.matrixWorld).invert();
      this.group.matrixWorldNeedsUpdate = true;
    }
    this.fx.setViewportHeight(this.size.height, this.camera.fov || 40);
    if (!this.ready || !this.faceMesh) {
      this.fx.update(dt);
      return;
    }
    this.overlay?.ensure();
    if (this.shotNext && this.time >= this.faceUntil) this.film(...this.shotNext);
    this.auto?.update(dt);
    if (this.pointer.dirty || this.stroke) this.raycastNow();
    if (this.stroke && ['brush', 'vacuum', 'mask', 'cleanser', 'serum'].includes(this.tool)) this.checkSensitive();

    const usable = this.usableTool();
    for (const t of Object.values(this.tools)) t.update(dt);
    if (this.tool === 'vacuum' && !this.stroke) this.suction = { level: 0, onTarget: false };

    // blemishes
    for (const b of this.blemishes) {
      if (b.flash > 0) b.flash -= dt;
      const flash = b.flash > 0 && b.flash < 1 ? Math.sin(b.flash * Math.PI) : 0;
      const hl = (b === this.hover && !b.done ? 1 : 0) + flash;
      b.highlight += (Math.min(1, hl) - b.highlight) * Math.min(1, dt * 10);
      if (b.def.interaction === 'pull' || b.def.id === 'blackhead') b.updatePullDir(this.camera);
      b.boss?.frame(dt); // (src/live/bossFight.js)
      b.update(dt, this.time);
      b.field?.update(dt);
      b.hairs?.update(dt);
      this.updateStrand(b);
      if ((b.cyst ? b.cyst.squeezed > 0.02 : b.typeId === 'giantPimple' && b.progress > 0.16) && !b.paste && !b.pasteGone) b.paste = new Paste(this, b);
      if (b.paste && !b.paste.update(dt)) { b.paste.dispose(); b.paste = null; b.pasteGone = true; }
      if (b.seam && !b.seam.update(dt)) { b.seam.dispose(); b.seam = null; b.sew = 0; }
    }
    this.yard.update(dt);
    if (this.hauls.length) {
      for (const h of this.hauls) h.update(dt);
      this.hauls = this.hauls.filter((h) => !h.disposed);
    }
    // peeled strips and patches fly off and are gone
    for (const s of this.loose) s.update(dt);
    if (this.loose.some((s) => s.disposed)) this.loose = this.loose.filter((s) => !s.disposed);
    this.healQuietly();
    // foam and serum on a treated hole fade away
    for (const bl of this.blobs) if (bl.out) bl.amount -= dt * bl.out;
    if (this.blobs.some((bl) => bl.out && bl.amount <= 0.02)) this.blobs = this.blobs.filter((bl) => !(bl.out && bl.amount <= 0.02));
    // blobs follow the skin
    for (const bl of this.blobs) bl.anchor.world(bl.pos, bl.normal);
    for (const z of this.zones) for (const s of z.samples) s.anchor.world(s.pos, s.normal);
    if (this.zones.length) { const z0 = this.zones; z0.forEach((z) => { z.pos.copy(z.samples[0].pos); z.normal.copy(z.samples[0].normal); }); }

    this.skin.matrix.copy(this.faceMesh.matrixWorld);
    this.skin.matrixWorldNeedsUpdate = true;
    this.blood.update(dt);
    this.uv.update(dt);
    this.writeOverlay();
    this.feel(dt);
    this.updateGhost(dt, usable);
    this.updateCues(dt);
    this.updateRipples(dt);
    this.fx.update(dt);
    if (this.invalidT > 0) this.invalidT -= dt;
    this.warn = Math.max(0, this.warn - dt * 2.5);

    if (this.stage === 'treat') this.stageProgress('treat', this.treatProgress());
    if (this.allClearT > 0) {
      this.allClearT -= dt;
      if (this.allClearT <= 0) {
        if (this.customer?.freeplay) {
          this.emit({ type: 'allClear' }); // Freeplay goes on until the player stops
          this.react('happy', 'All clear? Amazing!');
          return;
        }
        this.finishTreatment(true);
        if (this.stage === 'treat' || this.sandbox || this.free) {
          this.stageDone('treat');
          this.react('happy', 'All clear? Amazing!');
        }
      }
    }
    if (this.search && !this.search.ready) this.search.step(1.5);
    this.storeT -= dt;
    if (this.storeT <= 0) {
      this.storeT = 0.1;
      this.pushStore();
    }
  }

  /** Holes that close by themselves: after a full wash, and in Live the oldest ones when the face fills up. */
  healQuietly() {
    if (this.customer?.live) {
      const free = MAX_BLEMISHES - this.blemishes.filter((b) => !b.done || b.open).length;
      if (free < 4 && !this.blemishes.some((b) => b.open && b.selfHeal)) {
        const old = this.blemishes.find((b) => b.open && !b.sewer && b.popT > 5 && b.cared < 0.35);
        if (old) old.selfHeal = 0.6;
      } else if (this.auto && !this.blemishes.some((b) => b.open && b.selfHeal)) {
        // while the game pops by itself, small holes don't stay for the whole stream: one after the other they close
        const old = this.blemishes.find((b) => b.open && !b.sewer && !b.field && !b.hairs && b.popT > 20 && b.cared < 0.35);
        if (old) { old.selfHeal = 0.45; this.yard.fade(this.yard.items.filter((it) => it.owner === old && it.state === 'lie'), 1.4); }
      }
    }
    if (this.holesLeft && this.blemishes.some((b) => b.selfHeal && b.done && !b.open)) {
      for (const b of this.blemishes) if (b.selfHeal && !b.open) b.selfHeal = 0;
      this.holesChanged();
    }
  }

  /** The face shows it: brows and mouth tighten while something big is squeezed, cut, pulled or ripped off, and let go after it. */
  feel(dt) {
    let to = 0;
    const tool = this.tools[this.tool];
    const b = tool?.grab?.b || tool?.t || tool?.b;
    const down = !!this.stroke;
    if (down && b && !b.done) {
      if (this.tool === 'swabs') to = b.typeId === 'giantPimple' || b.cyst ? 0.5 + 0.35 * Math.min(1, b.progress || 0) : b.typeId === 'blackhead' ? 0.18 : 0.38;
      else if (this.tool === 'lancet') to = 0.55;
      else if (b.hairs && this.tool === 'tweezers') to = 0.6 * (b.hairs.pulled || 0);
    }
    reactions.hold = !!this.tools.strip.sheet; // the paper would crumple: it comes when the strip is off
    if (this.hurt > 0 && !this.tools.strip.sheet) { this.hurt -= dt; to = Math.max(to, 0.85); } // the pop itself
    const was = reactions.strain;
    reactions.strain = was + (to - was) * Math.min(1, dt * (to > was ? 5 : 2.2));
  }

  writeOverlay() {
    const ov = this.overlay;
    if (!ov) return;
    const u = ov.uniforms;
    const n = Math.min(this.blemishes.length, MAX_BLEMISHES);
    for (let i = 0; i < n; i++) this.blemishes[i].writeUniforms(ov, i);
    let j = 0;
    for (const bl of this.blobs) {
      if (j >= MAX_BLOBS) break;
      const r = bl.anchor.rest;
      u.uPPBA.value[j].set(r.x, r.y, r.z, bl.r / bl.anchor.restToWorld);
      u.uPPBB.value[j].set(BLOB_KIND[bl.kind] || 1, bl.amount * bl.fade, bl.dry || 0, 0);
      j++;
    }
    u.uPPS.value.set(this.restScale || 1, n, j, u.uPPS.value.w);
    this.wet = Math.max(0, (this.wet || 0) - (this.rinsing ? -2.5 : 0.45) / 60);
    this.wet = Math.min(1, this.wet);
    u.uPPG.value.x = this.wet;
    u.uPPG.value.w = this.time;
    // the two cotton buds press on the skin
    const buds = this.tool === 'swabs' && this.ghosts.swabs?.visible ? this.ghosts.swabs.userData.parts?.swabs : null;
    const hard = buds && this.tools.swabs?.t ? this.tools.swabs.squeeze : 0;
    this.dent = (this.dent || 0) + (hard - (this.dent || 0)) * 0.2;
    if (buds) {
      buds.forEach((s, i) => { const at = s.userData.skin; if (at) u.uPPT.value[i].set(at.x, at.y, at.z, this.dent); });
      u.uPPR.value = (0.0031 * this.scale) / (this.restScale || 1);
    } else u.uPPT.value.forEach((v) => { v.w = this.dent < 0.02 ? 0 : this.dent; });
  }

  updateGhost(dt, usable) {
    const id = usable ? this.tool : null;
    for (const [k, g] of Object.entries(this.ghosts)) if (k !== id) g.visible = false;
    if (!id) { this.setCursor(false); return; }
    let g = this.ghosts[id];
    if (!g) {
      const make = TOOL_MODEL_FACTORY[id] || MORE_TOOL_MODELS[id];
      if (!make) return;
      g = make(this.quality);
      setGhostAlpha(g, 0.75); // see-through from its very first frame: a solid version would need another shader
      if (MORE_TOOL_MODELS[id]) setTimeout(() => upgradeGhost(id, g), 0);
      g.traverse((o) => { o.frustumCulled = false; o.renderOrder = 2; });
      this.ghosts[id] = g;
      this.group.add(g);
    }
    // once the warm towel is lying on the face, the folded towel in hand is no longer shown
    const towelOn = id === 'towel' && !!this.tools?.towel?.cloth?.visible;
    // a strip on the nose is the strip: nothing left in the hand
    const inUse = towelOn || (id === 'strip' && !!this.tools?.strip?.sheet) || ((id === 'tissue' || id === 'strip') && this.hauls.length > 0 && (!this.stroke || id === 'strip'));
    const inHand = this.tools[id]?.grab; // a hair or a sac: the tweezers go with it, also past the edge of the face
    const show = !!(this.hit || inHand) && !inUse && (this.pointer.type === 'mouse' || this.stroke || (this.pointer.type === 'auto' && this.auto?.reach));
    this.ghostVisible += ((show ? 1 : 0) - this.ghostVisible) * Math.min(1, dt * 16);
    g.visible = this.ghostVisible > 0.02;
    this.setCursor(show && this.pointer.type === 'mouse');
    if (!this.hit && !inHand) return;
    if (id === 'strip') {
      // over hairs it is a wax strip
      const wax = !!this.hit && !!this.hairyAt(this.hit.point, 0.03);
      if (wax !== !!g.userData.wax) { g.userData.wax = wax; g.traverse((o) => { if (o.material?.color) o.material.color.set(wax ? '#e0a650' : '#ffffff'); }); }
    }
    // where the tip goes
    const s = this.scale;
    let p = this.hit?.point || inHand.tip;
    let n = this.hit?.wn || inHand.b.normal;
    const snapTool = id === 'extractor' || id === 'tweezers' || id === 'swabs' || id === 'patch' || id === 'needle';
    const ext = this.tools[id];
    if (ext?.grab) p = ext.grab.tip; // a hair in hand: the tweezers go where it is held
    else if (ext?.at) { p = ext.at; n = ext.t.normal; } // the needle goes from stitch to stitch by itself
    else if (snapTool && ext?.t && !ext.t.field && (this.stroke || ext.held)) { p = ext.t.cyst ? _v2.copy(ext.t.pos).addScaledVector(ext.t.normal, ext.t.r * 0.3) : ext.t.pos; n = ext.t.normal; }
    else if (snapTool && this.hover && !this.hover.hairs && !this.hover.field && this.hover.def.tools.includes(id) && !this.hover.cyst) {
      // magnetic snap onto the bump under the pointer
      p = _v2.copy(this.hit.point).lerp(this.hover.pos, 0.85);
      n = this.hover.normal;
    }
    if (!ext?.grab && this.hover?.cyst && !this.stroke && !this.hover.done) p = _v2.copy(p).addScaledVector(this.hover.normal, this.hover.r * this.hover.cyst.high * Math.max(0, 1 - p.distanceTo(this.hover.pos) / (this.hover.r * 1.3)));
    const atHair = !!ext?.grab || id === 'swabs' || (id === 'tweezers' && !!(this.hover?.hairs || this.hover?.cyst));
    const atSac = id === 'tweezers' && !!(ext?.grab?.sac || (!ext?.grab && this.hover?.cyst)); // from the side, or the sac would hang in front of them
    if (atHair) n = _z.subVectors(this.camera.position, p).normalize(); // out of the skin, toward the player
    const pressed = !!this.stroke;
    const lift = id === 'serum' ? 0 : id === 'towel' ? 0.004 * s : (ext?.grab ? 0 : pressed ? 0.0002 : 0.0025) * s;
    _v.copy(p).addScaledVector(n, lift);
    // handle leans toward the bottom of the screen
    _camUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    // the handle comes in from the lower right and lies low, so the target stays in view
    _camRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const flat = id === 'towel' || id === 'tissue' || id === 'cotton' || id === 'strip';
    _y.copy(n).multiplyScalar(flat ? 1 : atHair ? 1.05 : 0.45).addScaledVector(_camUp, flat ? 0 : atSac ? 0.12 : -0.75).addScaledVector(_camRight, flat ? 0 : atSac ? 1.15 : 0.6).normalize();
    _z.copy(_camUp).addScaledVector(_y, -_camUp.dot(_y));
    if (_z.lengthSq() < 1e-6) _z.set(0, 0, 1);
    _z.normalize();
    ext?.pose?.(n, _camUp, _camRight, _y, _z);
    _x.crossVectors(_y, _z).normalize();
    _m.makeBasis(_x, _y, _z);
    _q.setFromRotationMatrix(_m);
    const snap = this.ghostVisible < 0.1 || (pressed && snapTool);
    const k = snap ? 1 : 1 - Math.exp(-dt * 28);
    this.ghostPos.lerp(_v, k);
    this.ghostQuat.slerp(_q, snap ? 1 : 1 - Math.exp(-dt * 14));
    g.position.copy(this.ghostPos);
    g.quaternion.copy(this.ghostQuat);
    if (ext?.grab && id === 'tweezers') g.position.addScaledVector(_v.set(0, 0.878, -0.479).applyQuaternion(g.quaternion), -0.0024 * s); // they have a good hold of it, not just its end
    const sc = s * (0.98 + 0.02 * this.ghostVisible);
    g.scale.setScalar(sc);
    // see-through while working, so the case under it stays visible
    // (what is thin, or works from the sides, stays solid)
    setGhostAlpha(g, id === 'extractor' || id === 'spatula' || id === 'tweezers' || id === 'swabs' || id === 'lancet' || id === 'needle' ? 1 : id === 'cotton' ? 0.94 : id === 'tissue' || id === 'strip' ? 0.97 : pressed ? 0.4 : 0.75);
    g.updateMatrixWorld(true);
    if (id === 'swabs') this.seatBuds(g, sc, !!ext?.t);
    ext?.ride?.(g);
    if (id === 'vacuum') this.mouth.copy(g.userData.mouth).applyMatrix4(g.matrixWorld);
  }

  /**
   * Each cotton bud rests on the skin behind it, also where the face curves away: it moves along the line of sight, so
   * it stays where the player sees it. They take turns, one look a frame.
   */
  seatBuds(g, size, down) {
    const { swabs } = g.userData.parts;
    for (const x of swabs) {
      const seat = (x.userData.seat ||= new THREE.Vector3()).lerp(x.userData.want ||= new THREE.Vector3(), 0.3);
      x.position.x += seat.x; // (the tool sets how far apart they are, anew in every frame)
      x.position.y = seat.y;
      x.position.z = seat.z;
    }
    this.budTurn = (this.budTurn || 0) ^ 1;
    const s = swabs[this.budTurn];
    const seat = s.userData.want;
    if (!down) seat.set(0, 0, 0);
    else {
      s.children[0].getWorldPosition(_v);
      _v2.subVectors(_v, this.camera.position);
      const far = _v2.length();
      const hit = castOnto(this.faceMesh, this.camera.position, _v2.divideScalar(far), far * 1.5);
      const deep = hit ? hit.distance - far - 0.0016 * size : 0; // pressed in a little
      if (hit && Math.abs(deep) < 0.02 * this.scale) seat.copy(s.userData.seat).add(_v2.multiplyScalar(deep / size).applyQuaternion(_q.copy(g.quaternion).invert()));
      if (hit) (s.userData.skin ||= new THREE.Vector3()).copy(hit.point).applyMatrix4(_m.copy(this.faceMesh.matrixWorld).invert());
      if (seat.length() > 0.014) seat.setLength(0.014);
    }
  }

  setCursor(hide) {
    if (!this.el || hide === this.cursorHidden) return;
    this.cursorHidden = hide;
    this.el.style.cursor = hide ? 'none' : '';
  }

  updateCues(dt) {
    const cam = this.camera;
    const H = this.size.height;
    const c = this.mainCue;
    const cs = this.cueState;
    this.cueState = null;
    if (cs?.care) {
      c.show(1, cs.b.pos, { px: 84, color: '#bfe9ff', progress: cs.progress });
    } else if ((this.hover?.field || this.hover?.hairs || this.hover?.cyst) && !cs) {
      c.hide(); // the pores themselves show what is left
    } else if (cs && cs.b && !cs.b.done) {
      const b = cs.b;
      if (cs.mode === 1) {
        const a = this.screenDir(b.pos, b.pullDir, new THREE.Vector2());
        a.y = -a.y; // shader uv is y-up
        c.show(1, b.pos, { px: 92, color: '#7fe3d6', progress: b.progress, arrow: a, arrowAmt: cs.arrow, warn: this.warn });
      } else {
        c.show(2, b.pos, { px: 104, color: '#7fe3d6', progress: b.progress, pressure: Math.min(1, b.pressure), zone: cs.zone, warn: this.warn });
      }
    } else if (this.invalidT > 0 && this.invalidAt) {
      c.show(3, this.invalidAt, { px: 70 });
    } else if (this.hover && !this.hover.done && this.stage !== 'clean' && this.stage !== 'finish') {
      const fits = !this.tool || this.hover.def.tools.includes(this.tool) || this.stage === 'examine';
      if (this.hover.progress > 0.02 && fits) c.show(1, this.hover.pos, { px: 80, color: '#7fe3d6', progress: this.hover.progress });
      else c.show(0, this.hover.pos, { px: 70, color: fits ? '#7fe3d6' : '#ff8a7a' });
    } else if (this.tool === 'vacuum' && this.suction?.level > 0.05 && this.hit) {
      c.show(0, this.hit.point, { px: 64, color: this.suction.onTarget ? '#7fe3d6' : '#ffb347' });
    } else c.hide();
    if (c.targetOpacity > 0 && this.facingCamera(c.pos, this.hover?.normal || this.hit?.wn || _n.set(0, 0, 1)) < 0.05) c.hide();
    if (this.auto) { // a film, not a game: only a hint of the ring, and none over the whole face
      if (this.time < (this.faceUntil || 0)) c.hide();
      else c.targetOpacity *= 0.35;
    }
    c.update(dt, cam, H, this.time);
    // markers
    const want = this.markerWant || [];
    this.markers.forEach((m, i) => {
      const w = want[i];
      if (w) {
        const isB = !!w.pos.def;
        const pos = w.pos.pos;
        const normal = w.pos.normal;
        const done = w.care ? !w.pos.open : isB ? w.pos.done : !!w.pos[`done_${this.stage === 'clean' ? 'foam' : 'sheen'}`];
        if (done || (isB && w.pos === this.hover) || this.facingCamera(pos, normal) < 0.1) m.hide();
        else {
          m.show(4, pos, { px: w.px, color: w.color, progress: 0 });
          m.targetOpacity = w.faint ? 0.45 : 0.85;
        }
      }
      m.update(dt, cam, H, this.time);
    });
  }

  pushStore(extra) {
    const s = {
      ready: this.ready,
      stage: this.stage,
      tool: this.tool,
      done: this.blemishes.filter((b) => b.done).length,
      total: this.blemishes.length,
      progress: this.lastProgress[this.stage] ?? 0,
      hover: this.hover ? { id: this.hover.id, type: this.hover.typeId, name: this.nameOf(this.hover), tool: this.hover.def.tools[0], hint: this.hover.def.short } : null,
      mistakes: this.treat.mistakes,
      prepBonus: this.prepBonus,
      ...extra,
    };
    treatmentStore.set(s);
  }

  /** Screen position (CSS px) of each case, for tests and tutorials. */
  screenCases() {
    const r = this.el?.getBoundingClientRect();
    if (!r || !this.camera) return [];
    return this.blemishes.map((b) => {
      _v.copy(b.pos).project(this.camera);
      return { id: b.id, type: b.typeId, done: b.done, x: Math.round(r.left + ((_v.x + 1) / 2) * r.width), y: Math.round(r.top + ((1 - _v.y) / 2) * r.height), facing: this.facingCamera(b.pos, b.normal) };
    });
  }

  screenZones() {
    const r = this.el?.getBoundingClientRect();
    if (!r || !this.camera) return [];
    return (this.sensitive || []).map((z) => {
      _v.copy(z.pos).project(this.camera);
      return { id: z.id, side: z.side, x: Math.round(r.left + ((_v.x + 1) / 2) * r.width), y: Math.round(r.top + ((1 - _v.y) / 2) * r.height) };
    });
  }

  /** Lets CORE's HUD jump the camera to the next untreated blemish. */
  focusNext() {
    const b = this.blemishes.find((x) => !x.done && (!this.tool || x.def.tools.includes(this.tool))) || this.blemishes.find((x) => !x.done);
    if (b && cameraApi?.focus) cameraApi.focus(b.pos.clone(), b.normal.clone(), 0.16 * this.scale);
    return b?.id || null;
  }

  /**
   * Moves on to another untreated case: cases for the tool in hand first, then the nearest one.
   * Calling it again skips to the next. Returns { id, tool } or null when the face is clear.
   */
  nextCase() {
    let open = this.blemishes.filter((x) => !x.done);
    if (!open.length) return this.nextHole();
    const boss = open.find((x) => x.boss); // nothing else until it is popped
    if (boss) open = [boss];
    // Live, with a crowd in the line: a packed nose, hairs or a cyst that the game brought itself would hold everyone up
    // for the better part of a minute, so they get a turn every few minutes only
    const long = (x) => !x.by && !!(x.field || x.hairs || x.cyst);
    if (this.customer?.live && this.hurry >= 1 && this.time < (this.longAt ?? -Infinity) + 180 && !open.every(long)) open = open.filter((x) => !long(x));
    const last = this.blemishes.find((x) => x.id === this.lastNext);
    const seen = (this.seenNext = this.seenNext || new Set());
    // Live: new spots keep coming, so one that was left unfinished (a packed nose gets a turn, then others go first) comes up again by itself
    if (this.customer?.live) for (const x of open) if (seen.has(x.id) && x !== last && this.time - (x.turn || 0) > 30) seen.delete(x.id);
    let pool = open.filter((x) => !seen.has(x.id));
    if (!pool.length) { seen.clear(); pool = open.length > 1 ? open.filter((x) => x !== last) : open; }
    const same = this.tool ? pool.filter((x) => x.def.tools[0] === this.tool) : [];
    if (same.length) pool = same;
    // Live: nobody's pimple stays forgotten in a corner while new ones keep landing next to the camera
    // (a packed nose, hairs and a big cyst take longer, so they'd always lose against the small ones: they wait their turn like a viewer's)
    const paid = this.customer?.live ? pool.filter((x) => x.paid) : []; // what a gift brought is popped first
    if (paid.length) pool = paid;
    const waited = this.customer?.live ? open.filter((x) => (x.by || x.field || x.hairs || x.cyst) && !seen.has(x.id) && this.time - (x.born || 0) > 45) : [];
    if (waited.length) pool = [waited.reduce((m, x) => (x.born < m.born ? x : m))];
    const giants = this.bigFirst ? open.filter((x) => x.typeId === 'giantPimple') : [];
    this.bigFirst = false;
    if (giants.length) pool = giants;
    const b = last ? pool.reduce((m, x) => (x.pos.distanceTo(last.pos) < m.pos.distanceTo(last.pos) ? x : m)) : pool[0];
    seen.add(b.id);
    b.turn = this.time;
    if (long(b)) this.longAt = this.time;
    this.lastNext = b.id;
    b.flash = 1.2;
    if (!this.auto || this.closeUps === false) this.focusOn(b); // "Just watch" moves the camera itself
    return { id: b.id, tool: (b.field && b.def.tools.includes(this.tool)) || (b.mini && this.tool) ? this.tool : b.def.tools[0], fits: b.mini || b.def.tools.includes(this.tool) };
  }

  focusOn(b) {
    const rest = b.field && !b.done && b.field.rest(); // a nose that was begun: turn to the side that is still full
    cameraApi?.focus?.(rest ? rest.point : b.pos.clone(), rest ? rest.normal : b.normal.clone(), 0.24 * this.scale);
  }

  /**
   * "Just watch" is filmed like a close-up video: 'wide' on the way to a case, 'close' on it, and 'creep' while it comes
   * out. The player's own choice (`closeUps`) keeps the whole face in view instead.
   */
  film(b, shot) {
    if (!cameraApi?.focus || !b?.pos) return;
    if (this.time < (this.faceUntil || 0)) { this.shotNext = [b, shot === 'creep' ? 'close' : shot]; return; } // later
    this.shotNext = null;
    this.filmed = b;
    if (this.closeUps === false) { if (shot !== 'creep') this.focusOn(b); return; }
    const s = this.scale;
    const tall = this.size ? Math.min(1.45, Math.max(1, (this.size.height / this.size.width) ** 0.6)) : 1; // a narrow picture shows less to the sides
    const near = b.boss ? 0.15 : b.field ? 0.118 : b.typeId === 'noseHair' ? 0.105 : b.typeId === 'browHair' ? 0.108 : b.hairs || b.cyst ? 0.13 : THREE.MathUtils.clamp(0.08 + (b.r / s) * 7, 0.088, 0.135);
    const [far, seconds] = { wide: [Math.max(0.21, near * 1.4), 0.3], close: [near, 0.36], creep: [near * 0.87, 1.6] }[shot];
    const from = b.typeId === 'noseHair' ? new THREE.Vector3(0, -0.3, 1) : b.normal.clone(); // the nostrils look down, the camera only looks up a little
    cameraApi.focus(b.pos.clone(), from, far * tall * s, seconds);
  }

  /** Something happens all over the face (a gift): the camera shows all of it for a while. */
  wholeFace(seconds, far = 0.36) {
    if (!this.auto || this.closeUps === false) return;
    this.faceUntil = this.time + seconds;
    this.shotNext = seconds && this.filmed && !this.filmed.done ? [this.filmed, 'close'] : null; // then back to the case in hand
    const nose = this.areas?.nose?.point;
    if (!nose || !seconds) { cameraApi?.reset?.(true); return; }
    const tall = this.size ? Math.min(1.55, Math.max(1, (this.size.height / this.size.width) ** 0.75)) : 1;
    cameraApi?.focus?.(new THREE.Vector3(nose.x, nose.y + 0.012 * this.scale, nose.z - 0.02 * this.scale), new THREE.Vector3(0, 0, 1), far * tall * this.scale, 0.4);
  }

  /** The nearest open hole: the camera goes there with the cleanser (or the serum, when that is in hand). */
  nextHole() {
    const last = this.blemishes.find((x) => x.id === this.lastNext);
    let pool = this.holes();
    if (!pool.length) return null;
    if (pool.length > 1) pool = pool.filter((x) => x !== last);
    const b = last ? pool.reduce((m, x) => (x.pos.distanceTo(last.pos) < m.pos.distanceTo(last.pos) ? x : m)) : pool[0];
    this.lastNext = b.id;
    if (!this.auto || this.closeUps === false) this.focusOn(b); // "Just watch" moves the camera itself
    return { id: b.id, tool: (CARE[this.tool] && !(b.field && this.autoTool)) || (this.tool === 'needle' && canSew(b)) ? this.tool : b.field && this.autoTool ? 'cotton' : 'cleanser', fits: !!CARE[this.tool] || (this.tool === 'needle' && canSew(b)) };
  }

  /**
   * The case that shows best from close by, for the before and after picture: { rank, pos, dir, high }, or null when only
   * small spots are there. The place stays the same after it is treated.
   */
  showpiece() {
    const order = ['packedNose', 'bigCyst', 'giantPimple', 'noseHair', 'browHair', 'beardHair'];
    let b = null;
    for (const x of this.blemishes) if (!x.done && order.includes(x.typeId) && (!b || order.indexOf(x.typeId) < order.indexOf(b.typeId))) b = x;
    if (!b) return null;
    const s = this.scale;
    const rank = order.indexOf(b.typeId);
    if (b.field) return { rank, pos: b.pos.clone().add(new THREE.Vector3(0, 0.001 * s, 0)), dir: new THREE.Vector3(0, 0.1, 1), high: 0.054 * s };
    if (b.typeId === 'noseHair') return { rank, pos: b.pos.clone(), dir: new THREE.Vector3(0, -0.28, 1), high: 0.05 * s };
    const dir = b.normal.clone();
    dir.z = Math.max(0.35, dir.z);
    return { rank, pos: b.pos.clone(), dir, high: (b.hairs ? 0.062 : 0.056) * s };
  }

  /** Wipes up what lies around, for the last picture. */
  tidy() {
    this.endStroke();
    this.yard?.fade(this.yard.items.filter((it) => it.state === 'lie' || it.owner?.done), 3);
    this.blood?.fadeAll(3);
    for (const b of this.blemishes) if (b.paste && b.done) b.paste.fade = 3;
  }

  /** "Just watch" on or off. */
  setAuto(on) {
    if (!!on === !!this.auto) return;
    if (on) this.auto = new AutoPlay(this);
    else {
      this.auto.stop();
      this.auto = null;
    }
  }

  /** Time spent on the pause screen doesn't count toward the score. */
  shiftClock(ms) {
    if (this.treat.start) this.treat.start += ms;
    if (this.treat.end) this.treat.end += ms;
  }

  dispose() {
    reactions.strain = 0;
    reactions.hold = false;
    this.uv.dispose();
    this.setAuto(false);
    this.endStroke();
    this.setCursor(false);
    this.listeners?.();
    this.listeners = null;
    this.clearBlemishes();
    this.overlay?.dispose();
    this.overlay = null;
    this.tools?.towel?.dispose();
    this.tools?.strip?.dispose();
    this.tools?.patch?.dispose();
    this.tools?.spatula?.dispose();
    Object.values(this.ghosts).forEach((g) => { g.removeFromParent(); disposeObject(g); });
    this.ghosts = {};
    this.mainCue?.dispose();
    this.markers.forEach((m) => m.dispose());
    this.markers = [];
    (this.ripples || []).forEach((c) => c.cue.dispose());
    this.ripples = [];
    this.blood?.dispose();
    this.blood = null;
    this.yard?.dispose();
    this.yard = null;
    this.fx?.dispose();
    this.fx = null;
    this.tools = null;
    this.mainCue = null;
    this.root = null;
    this.faceMesh = null;
    this.ready = false;
    this.group.clear();
  }
}
