// A nose packed with clogged pores: one case with hundreds of small targets. The loop pops them as it
// glides over them, the vacuum pulls them straight into its glass, a strip takes everything under it.
// Each pore keeps its own hole afterwards, until the cleanser or the serum closes them.

import * as THREE from 'three';
import { SurfaceAnchor, castOnto } from './Surface.js';
import { sampleSkinColor } from './Blemishes.js';
import { plugShape, warmed } from '../data/plugs.js';

const _o = new THREE.Vector3();
const _d = new THREE.Vector3();
const _w = new THREE.Vector3();
const _c = new THREE.Vector3();
const _inv = new THREE.Matrix4();
const _col = new THREE.Color();

/** How many pores for each graphics level. */
export const PORES = { low: 240, medium: 360, high: 420 };

/* ------------------------------------------------------------------ the holes: one small decal each */

let _material = null;
/** Multiplies the skin under it, so it keeps the skin's own light and shine. */
export function poreMaterial() {
  if (_material) return _material;
  _material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, blendEquation: THREE.AddEquation,
    vertexShader: /* glsl */ `
      attribute vec3 aPos; attribute vec3 aUp; attribute vec4 aPore; // radius, open, closed again, seed
      varying vec2 vUv2; varying vec3 vP; varying vec2 vTilt;
      void main() {
        vec3 t1 = normalize(cross(vec3(0.0, 1.0, 0.02), aUp)); vec3 t2 = cross(aUp, t1);
        float a = aPore.w * 6.2831; vec2 q = position.xy * 2.1;
        vec3 p = aPos + (t1 * q.x + t2 * q.y) * aPore.x + aUp * aPore.x * 0.05;
        vUv2 = q; vP = aPore.yzw;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vec3 V = normalize(-mv.xyz);
        vTilt = vec2(dot(V, normalize(normalMatrix * t1)), dot(V, normalize(normalMatrix * t2)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv2; varying vec3 vP; varying vec2 vTilt;
      // like smoothstep, but also defined when a is more than b
      float ss(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
      void main() {
        float seed = vP.z; float open = vP.x; float shut = vP.y;
        float ang = atan(vUv2.y, vUv2.x);
        float d = length(vUv2) * (1.0 + 0.06 * sin(ang * 3.0 + seed * 40.0) + 0.03 * sin(ang * 5.0 + seed * 90.0));
        float R = mix(1.0, 0.86 - 0.6 * shut, open);
        // still full: only the pore's edge shows around the head
        vec3 full = mix(vec3(1.0), vec3(0.62, 0.40, 0.31), ss(1.55, 0.85, d) * 0.85);
        // empty: a small shallow dip seen at an angle, with a pink edge
        float inner = length(vUv2 - vTilt * 0.4);
        float pit = ss(R, R * 0.72, d);
        vec3 wall = mix(vec3(0.72, 0.40, 0.33), vec3(0.36, 0.15, 0.125), ss(R * 1.25, R * 0.45, inner));
        vec3 rim = mix(vec3(1.0), vec3(0.98, 0.78, 0.73), exp(-pow((d - R * 1.2) / 0.36, 2.0)) * 0.8);
        vec3 empty = mix(rim, wall, pit);
        vec3 col = mix(full, mix(empty, vec3(1.0), ss(0.55, 1.0, shut)), open);
        col = mix(col, vec3(1.0), ss(1.75, 2.05, length(vUv2)));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  return _material;
}

export class PoreHoles {
  constructor(max) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aUp = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aPore = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aPos', this.aPos);
    g.setAttribute('aUp', this.aUp);
    g.setAttribute('aPore', this.aPore);
    g.instanceCount = 0;
    this.geo = g;
    this.mesh = new THREE.Mesh(g, poreMaterial());
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;
    this.mesh.name = 'Pores';
  }
}

/* ------------------------------------------------------------------ the case */

const keptPlaces = (faceMesh, key) => faceMesh.userData.ppPores?.get(key);

/** Scatters the pores over the nose: tip, wings and the lower bridge, evenly but not in rows. It stops every few rays, so it can be spread over many frames. */
function* findPlaces(ctx, plugs) {
  const s = ctx.scale;
  const nose = ctx.spots?.areas?.nose || ctx.areas.nose;
  const want = Math.round((PORES[ctx.quality] || PORES.medium) * plugs.count);
  const gap = 0.00108 * s * Math.sqrt(PORES.high / want);
  const tight = Math.min(1.15, Math.max(0.72, (gap / (0.00108 * s)) ** 0.8)); // packed close they are smaller, or they would run into each other
  const nostrils = (ctx.sensitive || []).filter((z) => z.id === 'nostril');
  const eyes = (ctx.sensitive || []).filter((z) => z.id === 'eye' || z.id === 'lips');
  const anchors = [];
  const cell = new Map();
  const key = (x, y, z) => `${Math.floor(x / gap)},${Math.floor(y / gap)},${Math.floor(z / gap)}`;
  const free = (p) => {
    const cx = Math.floor(p.x / gap), cy = Math.floor(p.y / gap), cz = Math.floor(p.z / gap);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
      const l = cell.get(`${cx + i},${cy + j},${cz + k}`);
      if (l && l.some((q) => q.distanceToSquared(p) < gap * gap)) return false;
    }
    return true;
  };
  // the nose's own skin tone: much darker than that is a nostril or a shadow, not skin
  const front = castOnto(ctx.faceMesh, _o.copy(nose.point).setZ(nose.point.z + 0.05 * s), _d.set(0, 0, -1), 0.1 * s);
  const light = (c) => c.r * 0.35 + c.g * 0.5 + c.b * 0.15;
  const tone = front ? light(sampleSkinColor(ctx.faceMesh, front)) : 0;
  const dark = (hit) => light(sampleSkinColor(ctx.faceMesh, hit, _col)) < tone * 0.52;
  if (ctx.isBack) { // a round patch on the back
    for (let tries = 0; tries < want * 9 && anchors.length < want; tries++) {
      if (tries % 6 === 5) yield;
      const far = Math.sqrt(Math.random());
      const turn = Math.random() * Math.PI * 2;
      _o.copy(nose.point).add(_d.set(Math.cos(turn) * far * 0.0165 * s, Math.sin(turn) * far * 0.018 * s, 0.05 * s));
      const hit = castOnto(ctx.faceMesh, _o, _d.set(0, 0, -1), 0.1 * s);
      if (!hit?.face || !hit.wn || dark(hit) || !free(hit.point)) continue;
      const k = key(hit.point.x, hit.point.y, hit.point.z);
      if (!cell.has(k)) cell.set(k, []);
      cell.get(k).push(hit.point.clone());
      const rim = far + 0.09 * Math.sin(turn * 3 + 1) + 0.06 * Math.sin(turn * 5);
      if (Math.random() < (rim - 0.55) * 2.1) continue; // thinner toward the edge, and not a neat circle
      anchors.push(new SurfaceAnchor(ctx.faceMesh, hit));
    }
    return keepPlaces(ctx, plugs, { tight, anchors });
  }
  const back = nose.point.z - 0.02 * s; // the middle of the nose, seen from above
  for (let tries = 0; tries < want * 8 && anchors.length < want; tries++) {
    if (tries % 6 === 5) yield;
    // rays from all around the nose toward its middle line, a little denser around the tip
    const h = Math.random() ** 1.25;
    const y = nose.point.y - 0.0075 * s + h * 0.027 * s;
    const th = (Math.random() * 2 - 1) * 1.35;
    _c.set(nose.point.x, y, back);
    _d.set(-Math.sin(th), 0, -Math.cos(th));
    _o.copy(_c).addScaledVector(_d, -0.06 * s);
    const hit = castOnto(ctx.faceMesh, _o, _d, 0.075 * s);
    if (!hit?.face || !hit.wn) continue;
    const p = hit.point;
    if (p.z < nose.point.z - (0.0195 - 0.006 * h) * s) continue; // the cheek beside the nose
    if (hit.wn.y < -0.4 || hit.wn.z < -0.05) continue; // underneath
    if (nostrils.some((z) => p.distanceTo(z.pos) < z.r * 0.62 && hit.wn.y < -0.1) || eyes.some((z) => p.distanceTo(z.pos) < z.r * 1.05)) continue;
    if (nostrils.some((z) => { const dx = Math.abs(p.x - z.pos.x); return (dx < z.r * 0.4 && p.y < z.pos.y + z.r * 1.45 && p.z < z.pos.z - z.r * 0.1) || (dx < z.r * 1.2 && p.y < z.pos.y + z.r * 0.75 && p.z < z.pos.z - z.r * 0.3); })) continue; // behind the opening
    if (nostrils.some((z) => Math.abs(p.x - z.pos.x) < z.r * 1.35 && p.y < z.pos.y + z.r * 0.25 && (hit.wn.y < 0.12 || p.y < z.pos.y - z.r * 0.25))) continue; // the rim of a nostril and the lip below it
    if (dark(hit)) continue; // painted nostrils
    if (!free(p)) continue;
    const k = key(p.x, p.y, p.z);
    if (!cell.has(k)) cell.set(k, []);
    cell.get(k).push(p.clone());
    // thin out toward the edge, so the patch has no border
    const edge = Math.max(0, h - 0.55) / 0.45 * 0.6 + Math.max(0, Math.abs(th) - 0.95) * 0.9;
    if (Math.random() < edge) continue;
    anchors.push(new SurfaceAnchor(ctx.faceMesh, hit));
  }
  return keepPlaces(ctx, plugs, { tight, anchors });
}

function keepPlaces(ctx, plugs, places) {
  const all = (ctx.faceMesh.userData.ppPores ||= new Map());
  all.set(plugs.key, places);
  if (all.size > 6) all.delete(all.keys().next().value);
  return places;
}

/**
 * Looks for the places other plugs will need, a little in every frame: so the nose can fill up with them later without
 * holding the picture up. step(ms) returns true when they are there.
 */
export class PoreSearch {
  constructor(ctx, saved) {
    const plugs = plugShape(saved);
    this.key = plugs.key;
    this.face = ctx.faceMesh;
    this.ready = !!keptPlaces(ctx.faceMesh, plugs.key);
    this.search = this.ready ? null : findPlaces(ctx, plugs);
  }

  step(ms) {
    const until = performance.now() + ms;
    while (!this.ready && performance.now() < until) this.ready = !!this.search.next().done;
    return this.ready;
  }
}

export class PoreField {
  constructor(ctx, b, growing = false) {
    this.ctx = ctx;
    this.b = b;
    this.plugs = plugShape(ctx.plugs); // the player's sliders (Freeplay), or the usual
    this.pores = [];
    this.out = 0;
    this.longest = 0;
    this.toldAt = 0;
    this.told = -1;
    this.round = 0;
    this.find();
    this.total = this.pores.length;
    this.holes = new PoreHoles(this.total);
    ctx.skin.add(this.holes.mesh);
    this.holes.geo.instanceCount = this.total;
    this.pores.forEach((x, i) => this.fill(x, i, growing ? 0.05 + Math.random() * 1.4 : 0));
    this.all = true;
    this.update(0);
  }

  /** Its places on the nose: kept from before, or looked for now. */
  find() {
    const { ctx } = this;
    // Finding the places takes a moment, so a face keeps them for its next packed nose. Also when the game got simpler
    // since then: a computer that falls behind is the last one that should look for them again in the middle of a round.
    let places = keptPlaces(ctx.faceMesh, this.plugs.key);
    if (!places) {
      const search = findPlaces(ctx, this.plugs);
      let step = search.next();
      while (!step.done) step = search.next();
      places = step.value;
    }
    this.tight = places.tight;
    this.pores = places.anchors.map((a) => this.pore(a));
  }

  pore(anchor) {
    const s = this.ctx.scale;
    const { len, wide } = this.plugs;
    const u = Math.random();
    return {
      anchor, p: new THREE.Vector3(), n: new THREE.Vector3(),
      r: (0.00024 + 0.00022 * Math.random() ** 1.8) * s * this.tight * wide, len: (0.0009 + 0.0017 * u + 0.0036 * u ** 9) * s * len,
      open: 0, shut: 0, seed: Math.random(), strand: null,
      grip: 0.12 + 1.2 * Math.random(), loose: 0, // how well this one hangs on, and how far it has been worked loose
    };
  }

  /** A fresh plug in a pore. */
  fill(x, i, delay = 0) {
    x.i = i;
    x.open = 0;
    x.shut = 0;
    x.done = false;
    x.loose = 0;
    x.cold = 0; // closed by the cold cotton, 0..1
    const { tone, soft, hard } = this.plugs;
    x.strand = this.ctx.yard.add({ anchor: x.anchor, len: x.len, rad: x.r * 0.9, dark: 0.75 + 0.25 * Math.random(), owner: this.b, grow: delay ? -delay : 1, curl: 0.9 + Math.random() * 1.6 + soft,
      tone: Math.max(0, Math.min(1, tone + (Math.random() - 0.5) * 0.16 * (1 - Math.abs(tone * 2 - 1)) * (tone === 0.5 ? 0 : 1))), snap: hard - soft });
  }

  /** Were the sliders moved since these pores were filled? */
  changed() {
    const now = plugShape(this.ctx.plugs);
    return Object.keys(now).some((k) => now[k] !== this.plugs[k]);
  }

  /** Every empty pore fills up again (Live goals, or a second helping in Freeplay). */
  refill() {
    let n = 0;
    this.pores.forEach((x, i) => {
      if (!x.done) return;
      this.fill(x, i, 0.2 + Math.random() * 2);
      n += 1;
    });
    this.out -= n;
    this.b.progress = this.out / this.total;
    this.all = true;
    this.ending = false; // a nose filled again in its last seconds doesn't empty itself
    this.endT = 0;
    this.told = -1;
    this.tell(true);
    return n;
  }

  /** Where most of the full ones are, once some are out: the way to look at them. Null while all of it is there. */
  rest() {
    if (this.out < this.total * 0.3 || !this.left) return null;
    const point = new THREE.Vector3();
    const normal = new THREE.Vector3();
    let n = 0;
    for (const x of this.pores) if (!x.done) { point.add(x.p); normal.add(x.n); n += 1; }
    point.divideScalar(n).applyMatrix4(this.ctx.faceMesh.matrixWorld);
    normal.transformDirection(this.ctx.faceMesh.matrixWorld);
    // both sides are left: look at one of them
    if (Math.abs(normal.x) < 0.25 && normal.z < 0.93) normal.x = normal.x < 0 ? -0.7 : 0.7;
    return { point, normal: normal.normalize() };
  }

  get left() {
    return this.total - this.out;
  }

  /** Full pores within `radius` (world) of p, the nearest first. */
  near(p, radius) {
    _w.copy(p).applyMatrix4(_inv.copy(this.ctx.faceMesh.matrixWorld).invert());
    const out = [];
    for (const x of this.pores) {
      if (x.done || !x.strand) continue;
      const d = x.p.distanceTo(_w) * x.anchor.restToWorld;
      if (d < radius) out.push([d, x]);
    }
    return out.sort((a, b) => a[0] - b[0]).map((e) => e[1]);
  }

  /** Is an empty pore still open within `radius` of p? */
  open(p, radius) {
    if (this.b.healed >= 1) return false;
    _w.copy(p).applyMatrix4(_inv.copy(this.ctx.faceMesh.matrixWorld).invert());
    return this.pores.some((x) => x.done && (x.cold || 0) < 1 && x.p.distanceTo(_w) * x.anchor.restToWorld < radius);
  }

  /** The cold cotton is on the skin at p: the empty pores under it draw together. Returns how many closed just now. */
  chill(p, radius, dt) {
    _w.copy(p).applyMatrix4(_inv.copy(this.ctx.faceMesh.matrixWorld).invert());
    let n = 0;
    for (const x of this.pores) {
      if (!x.done || x.cold >= 1) continue;
      const d = (x.p.distanceTo(_w) * x.anchor.restToWorld) / radius;
      if (d > 1) continue;
      x.cold = Math.min(1, (x.cold || 0) + dt * (2.1 - 0.9 * d) * (0.7 + 0.6 * x.seed));
      if (x.cold >= 1) n += 1;
    }
    return n;
  }

  /** The part of the empty pores the cold has closed. */
  get coldPart() {
    let n = 0;
    let all = 0;
    for (const x of this.pores) if (x.done) { all += 1; n += x.cold || 0; }
    return all ? n / all : 0;
  }

  /** Seconds a tool has to work on a pore before it lets go. Only for the harder half of the slider. */
  holdOf(x) {
    return warmed(this.plugs.hold, this.ctx.prepBonus > 1) * x.grip;
  }

  /** A tool works on a pore for dt seconds (0..1 how hard). True once it is ready to come out; until then it stands out a little. */
  work(x, dt, force = 1) {
    const hold = this.holdOf(x);
    if (hold <= 0) return true;
    x.loose += dt * force;
    if (x.loose >= hold) return true;
    if (x.strand) x.strand.pull = 0.12 + 0.8 * (x.loose / hold);
    return false;
  }

  /** One pore gives way. how: 'pull' (dir = the way the hand goes), 'suck' or 'strip'. */
  pop(x, how, dir) {
    if (x.done) return false;
    x.done = true;
    x.opening = true;
    this.out += 1;
    const mm = x.strand ? x.strand.mm : 0;
    const best = mm > this.longest;
    if (best) this.longest = mm;
    if (x.strand) {
      if (how === 'pull') this.ctx.yard.pull(x.strand, dir, 0.85 + Math.random() * 0.4);
      else if (how === 'suck') this.ctx.yard.suck([x.strand], this.ctx.mouth);
      x.taken = x.strand;
      x.strand = null;
    }
    const { b } = this;
    b.progress = this.out / this.total;
    b.redness = Math.min(0.5, 0.05 + 0.42 * b.progress);
    if (this.out % 50 === 0 && this.left > 5) this.ctx.sfx.play('milestone', { volume: 0.3, gap: 400 });
    // the last few let go together. A fingertip hides the sides of the nose, so by touch it is the last seventh
    if (!this.ending && this.left <= Math.max(2, this.total * (this.ctx.pointer.type === 'touch' ? 0.14 : 0.035))) this.ending = true;
    return true;
  }

  tell(now = false) {
    if (this.told === this.out) return;
    if (!now && this.ctx.time - this.toldAt < 0.2) return;
    this.told = this.out;
    this.toldAt = this.ctx.time;
    this.ctx.emit({ type: 'pores', id: this.b.id, out: this.out, total: this.total, longest: Math.round(this.longest * 10) / 10 });
  }

  update(dt) {
    const { ctx, b } = this;
    if (this.ending && !b.done) {
      this.endT = (this.endT || 0) - dt;
      if (this.endT <= 0) {
        this.endT = 0.07;
        const x = this.pores.find((q) => !q.done);
        if (x) { this.pop(x, 'pull'); ctx.sfx.play('strandPull', { volume: 0.5, rate: 1.1, gap: 30 }); } else { this.ending = false; ctx.complete(b, b.quality); }
      }
    }
    // the holes: opening, closing, and following the skin a few at a time
    this.round = (this.round + 1) % 12;
    const { aPos, aUp, aPore } = this.holes;
    let moved = false;
    let changed = false;
    for (let i = 0; i < this.pores.length; i++) {
      const x = this.pores[i];
      if (this.all || i % 12 === this.round) {
        x.anchor.computeLocal(x.p, x.n);
        x.n.multiplyScalar(x.anchor.sign);
        aPos.setXYZ(i, x.p.x, x.p.y, x.p.z);
        aUp.setXYZ(i, x.n.x, x.n.y, x.n.z);
        moved = true;
      }
      const open = x.done ? 1 : 0;
      const shut = x.done ? Math.max(0, Math.min(1, Math.max(x.cold || 0, b.healed * 1.5 - x.seed * 0.5))) : 0;
      if (this.all || x.open !== open || x.shut !== shut) {
        x.open = open > x.open ? Math.min(open, x.open + dt * 7) : open;
        x.shut = shut;
        aPore.setXYZW(i, x.r / x.anchor.restToWorld, x.open, x.shut, x.seed);
        changed = true;
      }
    }
    this.all = false;
    if (moved) { aPos.needsUpdate = true; aUp.needsUpdate = true; }
    if (changed) aPore.needsUpdate = true;
    this.holes.mesh.visible = !(b.done && b.healed >= 1);
    this.tell(b.done);
  }

  dispose() {
    this.ctx.yard?.clear(this.b);
    this.holes.mesh.removeFromParent();
    this.holes.geo.dispose();
  }
}
