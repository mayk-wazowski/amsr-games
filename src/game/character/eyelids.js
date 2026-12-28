// Lets the customers close their eyes properly. The heads come with an "eyesClosed" shape, but it only pulls the
// inside edge of the upper lid down, so the outline of the open eye stays. Each eyeball is a separate round part.
// This measures where the lids are and turns them around the middle of that ball, the way real ones move, and
// puts the result in the head's own shape. The upper lashes go down with their lid.

import * as THREE from 'three';
import { weld } from './smoothHead.js';
import { lashGeometry, wearLashes } from './lashes.js';
import { sampleSkinColor } from '../treatment/Blemishes.js';

const COLS = 48; // steps across the eye
const ROWS = 180; // half degrees, from 45 below to 45 above
const LIFT = 0.12; // how much of the way the lower lid comes up
const LID = [10, 40]; // degrees along the skin from the lid's edge: up to the first it lies on the ball, past the second it stays where it was
const deg = Math.PI / 180;
const step = THREE.MathUtils.smoothstep;

/** The eyeballs share the skin's picture: they lie in this corner of it. */
export const isEyeUv = (u, v) => u > 0.2 && u < 0.325 && v > 0.87 && v < 0.995;

/** The ball that fits these points best. */
function fitBall(P, list) {
  // least squares: x² + y² + z² = 2ax + 2by + 2cz + d, solved around the points' own middle
  const o = [0, 0, 0];
  for (const i of list) for (let k = 0; k < 3; k++) o[k] += P[i * 3 + k] / list.length;
  const M = [0, 1, 2, 3].map(() => [0, 0, 0, 0, 0]);
  for (const i of list) {
    const p = [0, 1, 2].map((k) => (P[i * 3 + k] - o[k]) * 100);
    const row = [2 * p[0], 2 * p[1], 2 * p[2], 1, p[0] ** 2 + p[1] ** 2 + p[2] ** 2];
    for (let a = 0; a < 4; a++) for (let b = 0; b < 5; b++) M[a][b] += row[a] * row[b];
  }
  for (let a = 0; a < 4; a++) {
    const best = M.slice(a).reduce((m, r, k) => (Math.abs(r[a]) > Math.abs(M[m][a]) ? k + a : m), a);
    [M[a], M[best]] = [M[best], M[a]];
    for (let b = 0; b < 4; b++) {
      if (b === a) continue;
      const f = M[b][a] / M[a][a];
      for (let k = a; k < 5; k++) M[b][k] -= f * M[a][k];
    }
  }
  const [x, y, z, d] = M.map((r, k) => r[4] / r[k]);
  return { c: new THREE.Vector3(o[0] + x / 100, o[1] + y / 100, o[2] + z / 100), r: Math.sqrt(d + x * x + y * y + z * z) / 100 };
}

/** Looks at the eye from the front and notes, at each step across it, where the lids begin (degrees up from the middle). */
function measure(P, index, skip, { c, r }) {
  const half = r * 1.15;
  const covered = new Uint8Array(COLS * ROWS);
  const at = (i) => {
    const y = P[i * 3 + 1] - c.y;
    const z = P[i * 3 + 2] - c.z;
    return [((P[i * 3] - c.x) / half * 0.5 + 0.5) * COLS, (Math.atan2(y, z) / deg + 45) * 2, Math.hypot(P[i * 3] - c.x, y, z), z];
  };
  for (let t = 0; t < index.length; t += 3) {
    if (skip[index[t]]) continue;
    const a = at(index[t]);
    if (a[3] < 0 || a[2] > r * 2.2) continue;
    const b = at(index[t + 1]);
    const d = at(index[t + 2]);
    if (Math.min(b[3], d[3]) < 0 || Math.max(a[2], b[2], d[2]) < r) continue;
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], d[0])));
    const x1 = Math.min(COLS - 1, Math.ceil(Math.max(a[0], b[0], d[0])));
    const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], d[1])));
    const y1 = Math.min(ROWS - 1, Math.ceil(Math.max(a[1], b[1], d[1])));
    const area = (b[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(area) < 1e-9) continue;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const u = ((x + 0.5 - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (y + 0.5 - a[1])) / area;
      const v = ((b[0] - a[0]) * (y + 0.5 - a[1]) - (x + 0.5 - a[0]) * (b[1] - a[1])) / area;
      if (u < -0.02 || v < -0.02 || u + v > 1.02) continue;
      if (a[2] + u * (b[2] - a[2]) + v * (d[2] - a[2]) > r * 1.01) covered[y * COLS + x] = 1;
    }
  }
  // the opening in a column: the free rows around the row to look at
  const hole = (x, from) => {
    for (let k = 0; k < 24; k++) for (const y of [from + k, from - k]) {
      if (y < 0 || y >= ROWS || covered[y * COLS + x]) continue;
      let a = y;
      let b = y;
      while (a > 0 && !covered[(a - 1) * COLS + x]) a -= 1;
      while (b < ROWS - 1 && !covered[(b + 1) * COLS + x]) b += 1;
      return [a, b + 1];
    }
    return null;
  };
  const mid = COLS / 2;
  const first = hole(mid, 84);
  if (!first || first[1] - first[0] < 12 || first[0] === 0 || first[1] === ROWS) return null;
  const low = new Float32Array(COLS);
  const high = new Float32Array(COLS);
  for (const dir of [1, -1]) {
    let last = first;
    for (let x = dir > 0 ? mid : mid - 1; x >= 0 && x < COLS; x += dir) {
      const h = last[1] - last[0] > 0.5 ? hole(x, Math.round((last[0] + last[1]) / 2)) : null;
      const same = h && h[1] > last[0] && h[0] < last[1] && h[1] - h[0] < (last[1] - last[0]) * 1.5 + 4;
      const middle = (last[0] + last[1]) / 2;
      last = same ? h : [middle, middle]; // past the corner of the eye it is shut
      low[x] = last[0] / 2 - 45;
      high[x] = last[1] / 2 - 45;
    }
  }
  for (const l of [low, high]) for (let n = 0; n < 3; n++) for (let x = 1; x < COLS - 1; x++) l[x] = (l[x - 1] + 2 * l[x] + l[x + 1]) / 4;
  const read = (l, x) => {
    const f = THREE.MathUtils.clamp((x / half * 0.5 + 0.5) * COLS - 0.5, 0, COLS - 1.001);
    const i = Math.floor(f);
    return l[i] + (l[i + 1] - l[i]) * (f - i);
  };
  return { low: (x) => read(low, x), high: (x) => read(high, x) };
}

/** The color of the skin just above the lid's edge, smoothed along the lid: closing stretches the picture there, so it can't be used as it is. */
function lidColors(face, P, skip, e) {
  const { uv } = face.geometry.attributes;
  const plain = { material: { map: face.material.map } };
  const bins = Array.from({ length: 9 }, () => [0, 0, 0, 0]);
  const uvAt = new THREE.Vector2();
  const c = new THREE.Color();
  for (let i = 0; i < uv.count; i++) {
    if (skip[i]) continue;
    const x = P[i * 3] - e.c.x;
    const y = P[i * 3 + 1] - e.c.y;
    const z = P[i * 3 + 2] - e.c.z;
    if (z < 0 || Math.abs(x) > e.r * 0.95 || Math.hypot(x, y, z) > e.r * 2) continue;
    const up = Math.atan2(y, z) / deg - e.high(x);
    if (up < 9 || up > 36) continue; // not the shadow in the fold itself
    plain.material.color = '#ffffff';
    sampleSkinColor(plain, { uv: uvAt.set(uv.getX(i), uv.getY(i)) }, c);
    const b = bins[Math.round((x / e.r / 0.95 * 0.5 + 0.5) * 8)];
    b[0] += c.r; b[1] += c.g; b[2] += c.b; b[3] += 1;
  }
  const all = bins.reduce((a, b) => a.map((v, k) => v + b[k]), [0, 0, 0, 0]);
  if (!all[3]) return null;
  let l = bins.map((b) => [0, 1, 2].map((k) => (b[k] + all[k] / all[3] * 2) / (b[3] + 2) * 1.2));
  for (let n = 0; n < 2; n++) l = l.map((v, x) => v.map((q, k) => (l[Math.max(0, x - 1)][k] + 2 * q + l[Math.min(8, x + 1)][k]) / 4));
  return (x) => {
    const f = THREE.MathUtils.clamp((x / e.r / 0.95 * 0.5 + 0.5) * 8, 0, 7.999);
    const i = Math.floor(f);
    return l[i].map((v, k) => v + (l[i + 1][k] - v) * (f - i));
  };
}

/** Smooth directions of the skin around the points in `near`, with the net bent to `P`. Points doubled along a seam count as one. */
function facing(P, index, same, near) {
  const sum = new Map();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let t = 0; t < index.length; t += 3) {
    if (!near[same[index[t]]] && !near[same[index[t + 1]]] && !near[same[index[t + 2]]]) continue;
    const k = [index[t], index[t + 1], index[t + 2]];
    a.fromArray(P, k[0] * 3);
    b.fromArray(P, k[1] * 3).sub(a);
    c.fromArray(P, k[2] * 3).sub(a);
    b.cross(c);
    for (const i of k) (sum.get(same[i]) || sum.set(same[i], new THREE.Vector3()).get(same[i])).add(b);
  }
  sum.forEach((v) => v.normalize());
  return sum;
}

/**
 * How far along the skin each point above the eye is from the upper lid's edge, in degrees around the ball. Unlike the
 * plain angle this keeps growing through the fold of the lid, so it tells which skin comes down when the eye closes.
 */
function alongSkin(P, index, same, skip, e) {
  const next = new Map(); // each welded point's neighbours
  const inReach = (i) => {
    const x = P[i * 3] - e.c.x;
    const y = P[i * 3 + 1] - e.c.y;
    const z = P[i * 3 + 2] - e.c.z;
    return z > 0 && Math.abs(x) < e.r * 1.3 && Math.hypot(x, y, z) < e.r * 2.6;
  };
  const link = (a, b) => { (next.get(a) || next.set(a, new Set()).get(a)).add(b); };
  for (let t = 0; t < index.length; t += 3) {
    if (skip[index[t]]) continue;
    const k = [same[index[t]], same[index[t + 1]], same[index[t + 2]]];
    if (!k.every(inReach)) continue;
    for (const [a, b] of [[k[0], k[1]], [k[1], k[2]], [k[2], k[0]]]) { link(a, b); link(b, a); }
  }
  const far = (a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
  const dist = new Map();
  const rim = new Set();
  let front = [];
  for (const i of next.keys()) {
    const x = P[i * 3] - e.c.x;
    const y = P[i * 3 + 1] - e.c.y;
    const z = P[i * 3 + 2] - e.c.z;
    const at = Math.atan2(y, z) / deg;
    const hi = e.high(x);
    if (at > e.low(x) + (hi - e.low(x)) * 0.5 && at < hi + 1 && Math.hypot(x, y, z) > e.r * 1.01) { dist.set(i, (at - hi) * deg * e.r); rim.add(i); front.push(i); }
  }
  while (front.length) {
    const more = new Set();
    for (const i of front) for (const j of next.get(i)) {
      const d = Math.max(0, dist.get(i)) + far(i, j);
      if (!rim.has(j) && d < (dist.get(j) ?? 1) - 1e-6 && P[j * 3 + 1] - e.c.y > -e.r * 0.6) { dist.set(j, d); more.add(j); }
    }
    front = [...more];
  }
  for (let n = 0; n < 3; n++) {
    const was = new Map(dist);
    for (const [i, d] of was) {
      if (rim.has(i)) continue;
      let sum = 0;
      let count = 0;
      for (const j of next.get(i)) if (was.has(j)) { sum += was.get(j); count += 1; }
      if (count) dist.set(i, (d + sum / count) / 2);
    }
  }
  return (i) => (dist.get(same[i]) ?? 9) / e.r / deg;
}

const flat = (a) => {
  const out = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++) { out[i * 3] = a.getX(i); out[i * 3 + 1] = a.getY(i); out[i * 3 + 2] = a.getZ(i); }
  return out;
};
const swing = (y, z, angle) => [y * Math.cos(angle * deg) + z * Math.sin(angle * deg), z * Math.cos(angle * deg) - y * Math.sin(angle * deg)];

/**
 * Puts better closed eyes in the face's and the hair's "eyesClosed" shape, and the way the skin then faces in the
 * attribute `ppLid`. Returns false, and changes nothing, when the head doesn't have such eyes.
 */
export function fitEyelids(face, hair) {
  const g = face.geometry;
  const shape = g.morphAttributes.position?.[face.morphTargetDictionary?.eyesClosed];
  if (g.attributes.ppLid) { wearLashes(face); return true; }
  if (!shape || !g.morphTargetsRelative || !g.attributes.uv || !g.index) return false;
  const P = flat(g.attributes.position);
  const { uv, normal } = g.attributes;
  const index = g.index.array;
  const n = shape.count;
  const eyeball = new Uint8Array(n);
  const sides = [[], []];
  for (let i = 0; i < n; i++) if (isEyeUv(uv.getX(i), uv.getY(i)) && P[i * 3 + 2] > 0.05) { eyeball[i] = 1; sides[P[i * 3] > 0 ? 1 : 0].push(i); }
  const eyes = [];
  for (const l of sides) {
    if (l.length < 40) return false;
    const ball = fitBall(P, l);
    if (!(ball.r > 0.01 && ball.r < 0.025)) return false;
    const lids = measure(P, index, eyeball, ball);
    if (!lids) return false;
    const eye = { ...ball, ...lids };
    eye.color = lidColors(face, P, eyeball, eye);
    eyes.push(eye);
  }

  const same = weld(P);
  for (const e of eyes) e.along = alongSkin(P, index, same, eyeball, e);
  const D = Float32Array.from(P);
  const skin = new Float32Array(n * 4); // the closed lid's color, and how much of the point is lid
  const fold = new Float32Array(n); // the soft crease above the lid, and the shadow where it meets the lower one
  const moved = [];
  for (let i = 0; i < n; i++) {
    if (Math.abs(shape.getX(i)) + Math.abs(shape.getY(i)) + Math.abs(shape.getZ(i)) > 0) shape.setXYZ(i, 0, 0, 0);
    const e = eyes[P[i * 3] > 0 ? 1 : 0];
    const x = P[i * 3] - e.c.x;
    const y = P[i * 3 + 1] - e.c.y;
    const z = P[i * 3 + 2] - e.c.z;
    if (eyeball[i]) {
      // the lids don't meet exactly in the corners: behind a closed lid the ball is skin too, a little fuller
      if (P[i * 3 + 2] > 0.05 && e.color) { shape.setXYZ(i, x * 0.025, y * 0.025, z * 0.025); skin.set([...e.color(x).map((v, k) => v * [0.72, 0.6, 0.58][k]), 2], i * 4); } // in the shade: where it shows, it reads as the line between the lids
      continue;
    }
    const far = Math.hypot(x, y, z) / e.r;
    if (z < 0 || far > 2.3 || Math.abs(x) > e.r * 1.6) continue;
    const beside = Math.abs(x) / e.r;
    if (beside > 0.9 && e.color && far > 1.01) {
      // the corners of the eye: the lid's color fades out into the skin around it, or the lid ends in a straight line
      const at = Math.atan2(y, z) / deg;
      const mid = (e.low(x) + e.high(x)) / 2;
      const a = (1 - step(beside, 1, 1.58)) * step(at, mid - 7, mid + 1) * (1 - step(at, mid + 14, mid + 38));
      if (a > 0) skin.set([...e.color(x), a * 0.55], i * 4);
    }
    if (beside > 1.17) continue;
    const lo = e.low(x);
    const hi = e.high(x);
    const gap = hi - lo;
    if (gap < 0.2) continue;
    const at = Math.atan2(y, z) / deg;
    const turn = (at > lo + gap * 0.5 ? -(gap * (1 - LIFT) + 1) * (1 - step(at, hi + 3, hi + 23)) : gap * LIFT * step(at, lo - 22, lo - 2)) * (1 - step(far, 1.8, 2.3));
    const [y1, z1] = swing(y, z, turn);
    // the closed lid lies over the ball, with the thickness of skin between them
    const out = far > 1.01 ? Math.max(1, (e.r * 1.07) / Math.hypot(x, y1, z1)) : 1;
    const v = [x * out - x, y1 * out - y, z1 * out - z];
    const along = at > lo + gap * 0.5 && far > 1.01 ? e.along(i) : 99;
    const lid = step(gap, 0.5, 9) * (1 - step(Math.abs(x) / e.r, 0.66, 0.96));
    if (along < 60 && lid > 0) {
      // the skin that was folded away above the open eye rolls out over the ball
      const edge = 1 - step(along, 0, 9); // its rim tucks in behind the lower lid
      const down = (hi - gap * (1 - LIFT) - 1 + along - 7 * edge) * deg;
      const wide = Math.sqrt(Math.max(0, (e.r * (1.075 - 0.03 * edge)) ** 2 - x * x));
      const stay = step(along, LID[0], LID[1]);
      const w = [0, Math.sin(down) * wide * (1 - stay) + y * stay - y, Math.cos(down) * wide * (1 - stay) + z * stay - z];
      for (let k = 0; k < 3; k++) v[k] += (w[k] - v[k]) * lid;
    }
    if (e.color && at > lo + gap * 0.5) {
      // the color goes on into the corners, over the dark inside of the lid
      const near = far > 1.01 ? along : 0;
      const wide = step(gap, 0.3, 4) * (1 - 0.35 * step(beside, 0.95, 1.17));
      const a = Math.max(skin[i * 4 + 3], wide * (1 - step(near, 4, 46)));
      if (a > 0) skin.set([...e.color(x), a], i * 4);
      const side = step(gap, 0.5, 7);
      fold[i] = side * Math.max(1.15 * Math.exp(-(((near - 21 + 5 * beside * beside) / 3.6) ** 2)), 0.45 * Math.exp(-(((near - 27) / 9) ** 2)), 2.1 * (1 - step(near, -2, 4.5)));
    }
    if (e.color && far > 1.01 && at <= lo + gap * 0.5) {
      // the wet pink rim of the lower lid is hidden when the eye is closed
      const rim = step(at, lo - 7, lo - 2) * step(gap, 0.3, 4);
      if (rim > 0) { skin.set([...e.color(x), rim * 0.9], i * 4); fold[i] = 1.9 * step(at, lo - 3, lo + 1); }
    }
    if (Math.hypot(...v) < 1e-6) continue;
    shape.setXYZ(i, ...v);
    for (let k = 0; k < 3; k++) D[i * 3 + k] += v[k];
    moved.push(i);
  }
  shape.needsUpdate = true;
  const near = new Uint8Array(n);
  for (const i of moved) near[same[i]] = 1;
  const open = facing(P, index, same, near);
  const shut = facing(D, index, same, near);
  const lid = new Float32Array(n * 4);
  const v = new THREE.Vector3();
  const ball = new THREE.Vector3();
  const q = new THREE.Quaternion();
  for (let i = 0; i < n; i++) {
    const a = open.get(same[i]);
    const b = shut.get(same[i]);
    if (!a || !b || eyeball[i]) continue;
    v.fromBufferAttribute(normal, i).applyQuaternion(q.setFromUnitVectors(a, b));
    const round = step(skin[i * 4 + 3], 0.35, 0.85); // on the ball the lid is as round as the ball
    if (round > 0) {
      const { c } = eyes[P[i * 3] > 0 ? 1 : 0];
      v.lerp(ball.set(D[i * 3] - c.x, D[i * 3 + 1] - c.y, D[i * 3 + 2] - c.z).normalize(), round).normalize();
    }
    v.toArray(lid, i * 4);
    lid[i * 4 + 3] = fold[i];
  }
  g.setAttribute('ppLid', new THREE.BufferAttribute(lid, 4));
  g.setAttribute('ppLidSkin', new THREE.BufferAttribute(skin, 4));

  let own = false; // lashes that came with the hair
  const lash = hair?.geometry.morphAttributes.position?.[hair.morphTargetDictionary?.eyesClosed];
  if (lash && hair.geometry.morphTargetsRelative) {
    const H = hair.geometry.attributes.position;
    // the head's own shape moves most lash points, but not all: whatever hangs together with one is a lash too
    const part = weld(flat(H));
    const top = Int32Array.from(part);
    const find = (i) => { while (top[i] !== i) i = top[i] = top[top[i]]; return i; };
    const net = hair.geometry.index?.array || [];
    for (let t = 0; t < net.length; t += 3) for (const k of [1, 2]) top[find(part[net[t + k]])] = find(part[net[t]]);
    const lashes = new Set();
    for (let i = 0; i < H.count; i++) if (Math.abs(lash.getX(i)) + Math.abs(lash.getY(i)) + Math.abs(lash.getZ(i)) >= 1e-5) lashes.add(find(part[i]));
    own = lashes.size > 0;
    for (let i = 0; i < H.count; i++) {
      if (!lashes.has(find(part[i]))) continue;
      const e = eyes[H.getX(i) > 0 ? 1 : 0];
      const x = H.getX(i) - e.c.x;
      const y = H.getY(i) - e.c.y;
      const z = H.getZ(i) - e.c.z;
      const lo = e.low(x);
      const hi = e.high(x);
      const at = Math.atan2(y, z) / deg;
      let turn = (hi - lo) * LIFT;
      // the upper ones also tip over: up from the lid's edge while open, down from it when closed
      if (at > lo + (hi - lo) * 0.55) turn = -((hi - lo) * (1 - LIFT) + 1) - 1.5 * Math.max(0, at - hi);
      const [y1, z1] = swing(y, z, turn);
      lash.setXYZ(i, 0, y1 - y, z1 - z);
    }
    lash.needsUpdate = true;
  }
  if (!own) { g.userData.lashes = lashGeometry(eyes, LIFT); wearLashes(face); }
  return true;
}
