// Lets the customers close their eyes properly. The heads come with an "eyesClosed" shape, but it only pulls the
// inside edge of the upper lid down, so the outline of the open eye stays. Each eyeball is a separate round part.
// This measures where the lids are and turns them around the middle of that ball, the way real ones move, and
// puts the result in the head's own shape. The upper lashes go down with their lid.

import * as THREE from 'three';

const COLS = 48; // steps across the eye
const ROWS = 180; // half degrees, from 45 below to 45 above
const LIFT = 0.12; // how much of the way the lower lid comes up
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

/** Smooth directions of the skin around the points in `near`, with the net bent to `P`. Points doubled along a seam count as one. */
function facing(P, index, same, near) {
  const sum = new Map();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let t = 0; t < index.length; t += 3) {
    const k = [index[t], index[t + 1], index[t + 2]];
    if (!k.some((i) => near.has(same[i]))) continue;
    a.fromArray(P, k[0] * 3);
    b.fromArray(P, k[1] * 3).sub(a);
    c.fromArray(P, k[2] * 3).sub(a);
    b.cross(c);
    for (const i of k) (sum.get(same[i]) || sum.set(same[i], new THREE.Vector3()).get(same[i])).add(b);
  }
  sum.forEach((v) => v.normalize());
  return sum;
}

function weld(P) {
  const seen = new Map();
  return Int32Array.from({ length: P.length / 3 }, (_, i) => {
    const k = `${Math.round(P[i * 3] * 2e4)},${Math.round(P[i * 3 + 1] * 2e4)},${Math.round(P[i * 3 + 2] * 2e4)}`;
    if (!seen.has(k)) seen.set(k, i);
    return seen.get(k);
  });
}

const flat = (a) => Float32Array.from({ length: a.count * 3 }, (_, i) => a.getComponent(Math.floor(i / 3), i % 3));
const swing = (y, z, angle) => [y * Math.cos(angle * deg) + z * Math.sin(angle * deg), z * Math.cos(angle * deg) - y * Math.sin(angle * deg)];

/**
 * Puts better closed eyes in the face's and the hair's "eyesClosed" shape, and the way the skin then faces in the
 * attribute `ppLid`. Returns false, and changes nothing, when the head doesn't have such eyes.
 */
export function fitEyelids(face, hair) {
  const g = face.geometry;
  const shape = g.morphAttributes.position?.[face.morphTargetDictionary?.eyesClosed];
  if (g.attributes.ppLid) return true;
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
    eyes.push({ ...ball, ...lids });
  }

  const D = Float32Array.from(P);
  const moved = [];
  for (let i = 0; i < n; i++) {
    if (Math.abs(shape.getX(i)) + Math.abs(shape.getY(i)) + Math.abs(shape.getZ(i)) > 0) shape.setXYZ(i, 0, 0, 0);
    if (eyeball[i]) continue;
    const e = eyes[P[i * 3] > 0 ? 1 : 0];
    const x = P[i * 3] - e.c.x;
    const y = P[i * 3 + 1] - e.c.y;
    const z = P[i * 3 + 2] - e.c.z;
    const far = Math.hypot(x, y, z) / e.r;
    if (z < 0 || far > 2.3 || Math.abs(x) > e.r * 1.17) continue;
    const lo = e.low(x);
    const hi = e.high(x);
    const gap = hi - lo;
    if (gap < 0.2) continue;
    const at = Math.atan2(y, z) / deg;
    const turn = (at > lo + gap * 0.5 ? -(gap * (1 - LIFT) + 1) * (1 - step(at, hi + 3, hi + 23)) : gap * LIFT * step(at, lo - 22, lo - 2)) * (1 - step(far, 1.8, 2.3));
    if (Math.abs(turn) < 0.02) continue;
    const [y1, z1] = swing(y, z, turn);
    // the closed lid lies over the ball, with the thickness of skin between them
    const out = far > 1.01 ? Math.max(1, (e.r * 1.07) / Math.hypot(x, y1, z1)) : 1;
    const v = [x * out - x, y1 * out - y, z1 * out - z];
    shape.setXYZ(i, ...v);
    for (let k = 0; k < 3; k++) D[i * 3 + k] += v[k];
    moved.push(i);
  }
  shape.needsUpdate = true;
  const same = weld(P);
  const near = new Set(moved.map((i) => same[i]));
  const open = facing(P, index, same, near);
  const shut = facing(D, index, same, near);
  const lid = new Float32Array(n * 3);
  const v = new THREE.Vector3();
  const q = new THREE.Quaternion();
  for (let i = 0; i < n; i++) {
    const a = open.get(same[i]);
    const b = shut.get(same[i]);
    if (!a || !b || eyeball[i]) continue;
    v.fromBufferAttribute(normal, i).applyQuaternion(q.setFromUnitVectors(a, b)).toArray(lid, i * 3);
  }
  g.setAttribute('ppLid', new THREE.BufferAttribute(lid, 3));

  const lash = hair?.geometry.morphAttributes.position?.[hair.morphTargetDictionary?.eyesClosed];
  if (lash && hair.geometry.morphTargetsRelative) {
    const H = hair.geometry.attributes.position;
    for (let i = 0; i < H.count; i++) {
      if (Math.abs(lash.getX(i)) + Math.abs(lash.getY(i)) + Math.abs(lash.getZ(i)) < 1e-5) continue; // hair, not lashes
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
  return true;
}
