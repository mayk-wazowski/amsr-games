import * as THREE from 'three';

// Scarf and tinsel shaped around this customer's own neck, so they rest on it like clothing.

const BINS = 48;
const TAU = Math.PI * 2;
const at = (arr, turn) => {
  const f = ((((turn / TAU) % 1) + 1) % 1) * BINS;
  const i = Math.floor(f);
  return THREE.MathUtils.lerp(arr[i % BINS], arr[(i + 1) % BINS], f - i);
};

/** Points along every edge of the skin and clothes, in `space` coordinates. */
function surfacePoints(space, meshes, yMin, yMax) {
  const out = [];
  const inv = new THREE.Matrix4().copy(space.matrixWorld).invert();
  const m = new THREE.Matrix4();
  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (const mesh of meshes) {
    const pos = mesh.geometry.attributes.position;
    const idx = mesh.geometry.index;
    m.multiplyMatrices(inv, mesh.matrixWorld);
    const n = idx ? idx.count : pos.count;
    for (let i = 0; i < n; i += 3) {
      for (let k = 0; k < 3; k++) p[k].fromBufferAttribute(pos, idx ? idx.getX(i + k) : i + k).applyMatrix4(m);
      if (Math.max(p[0].y, p[1].y, p[2].y) < yMin || Math.min(p[0].y, p[1].y, p[2].y) > yMax) continue;
      for (let k = 0; k < 3; k++) for (let s = 0; s < 5; s++) out.push(p[k].clone().lerp(p[(k + 1) % 3], s / 5));
    }
  }
  return out;
}

/** How far the body reaches from the neck's axis in each direction (0 = front), between two heights. */
function girth(points, cz, y0, y1, cap) {
  const r = new Array(BINS).fill(0);
  for (const q of points) {
    if (q.y < y0 || q.y > y1) continue;
    const d = Math.hypot(q.x, q.z - cz);
    if (d > cap) continue;
    const b = Math.round(((Math.atan2(q.x, q.z - cz) + TAU) / TAU) * BINS) % BINS;
    r[b] = Math.max(r[b], d);
  }
  const known = r.filter(Boolean);
  const mean = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 0.062;
  let a = r.map((v) => v || mean);
  for (let k = 0; k < 3; k++) a = a.map((v, i) => Math.max(v, (a[(i + BINS - 1) % BINS] + v * 2 + a[(i + 1) % BINS]) / 4));
  return a;
}

/** A soft flat tube along `path(t) -> {c, out, up, w, h}`; w = half thickness, h = half width. */
function ribbon(path, { steps, round = 14, closed, repeat, folds = 0.2, seed = 0 }) {
  const pos = [];
  const uv = [];
  const index = [];
  const v = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const f = path(t);
    for (let j = 0; j <= round; j++) {
      const a = (j / round) * TAU;
      const wave = closed ? Math.round(3) * t * TAU : t * 7;
      const soft = 1 + folds * Math.sin(a * 3 + wave + seed) + folds * 0.6 * Math.sin(a * 5 - wave * 2 + seed * 2);
      const c = Math.cos(a);
      const s = Math.sin(a);
      v.copy(f.c).addScaledVector(f.out, Math.sign(c) * Math.abs(c) ** 0.8 * f.w * soft).addScaledVector(f.up, s * f.h);
      pos.push(v.x, v.y, v.z);
      uv.push((j / round) * 0.6, t * repeat);
    }
  }
  const row = round + 1;
  for (let i = 0; i < steps; i++) for (let j = 0; j < round; j++) {
    const a = i * row + j;
    index.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  // the same normal on both sides of each seam
  const n = g.attributes.normal;
  const weld = (a, b) => {
    v.set(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
    n.setXYZ(a, v.x, v.y, v.z);
    n.setXYZ(b, v.x, v.y, v.z);
  };
  for (let i = 0; i <= steps; i++) weld(i * row, i * row + round);
  if (closed) for (let j = 0; j <= round; j++) weld(j, steps * row + j);
  return g;
}

/** One turn around the neck. front/back = height of the middle of the band. */
function loop(points, cz, { front, back, w, h, gap = 0, turn = 0, cap = 0.095, low = 0.5, ...rest }) {
  const mid = (front + back) / 2;
  const r = girth(points, cz, Math.min(front, back) - h * low, mid + h, cap);
  return ribbon((t) => {
    const a = t * TAU;
    const out = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
    const y = THREE.MathUtils.lerp(back, front, (Math.cos(a - turn) + 1) / 2);
    const c = out.clone().multiplyScalar(at(r, a) + w * 0.75 + gap);
    c.z += cz;
    c.y = y;
    // wider at the bottom, like cloth resting on the shoulders
    const up = new THREE.Vector3(-out.x * 0.28, 1, -out.z * 0.28).normalize();
    return { c, out, up, w, h };
  }, { steps: 72, closed: true, ...rest });
}

/** An end of the scarf hanging down the chest. */
function tail(points, { x, y, len, lean, w, h, seed }) {
  const frontAt = (px, py) => {
    let z = -Infinity;
    for (const q of points) if (Math.abs(q.x - px) < 0.03 && Math.abs(q.y - py) < 0.016 && q.z > z) z = q.z;
    return z;
  };
  const N = 9;
  const zs = [];
  for (let i = 0; i <= N; i++) zs.push(frontAt(x + lean * (i / N), y - len * (i / N)));
  for (let i = 0; i <= N; i++) if (!Number.isFinite(zs[i])) zs[i] = zs[i - 1] ?? 0.04;
  for (let k = 0; k < 2; k++) for (let i = 1; i < N; i++) zs[i] = Math.max(zs[i], (zs[i - 1] + zs[i + 1]) / 2);
  return ribbon((t) => {
    const i = Math.min(N - 1, Math.floor(t * N));
    const end = t > 0.985 ? 0.55 : 1;
    return {
      c: new THREE.Vector3(x + lean * t, y - len * t, THREE.MathUtils.lerp(zs[i], zs[i + 1], t * N - i) + w * 0.9),
      out: new THREE.Vector3(0, 0, 1),
      up: new THREE.Vector3(-1, 0, 0),
      w: w * end,
      h: h * (0.72 + 0.28 * Math.min(1, t * 3)),
    };
  }, { steps: 30, closed: false, repeat: len * 5, folds: 0.16, seed });
}

export function makeScarf({ space, meshes, chinY, headH, cz }) {
  const pts = surfacePoints(space, meshes, chinY - headH * 1.1, chinY);
  const y = chinY - headH * 0.3;
  const list = [
    loop(pts, cz, { front: y - 0.012, back: y + 0.016, w: 0.012, h: 0.026, repeat: 3, folds: 0.2 }),
    loop(pts, cz, { front: y + 0.012, back: y + 0.034, w: 0.0105, h: 0.021, turn: 0.7, cap: 0.08, low: 0, repeat: 3, folds: 0.24, seed: 2 }),
  ];
  list.push(tail(pts, { x: 0.028, y: y - 0.02, len: 0.17, lean: 0.016, w: 0.008, h: 0.027, seed: 1 }));
  list.push(tail(pts, { x: 0.012, y: y - 0.02, len: 0.13, lean: -0.022, w: 0.009, h: 0.026, seed: 3 }));
  return list;
}

/** Gold tinsel around the neck: a thin string with many small flat strands. */
export function makeTinsel({ space, meshes, chinY, headH, cz }) {
  const pts = surfacePoints(space, meshes, chinY - headH * 1.1, chinY);
  const y = chinY - headH * 0.36;
  const core = loop(pts, cz, { front: y - 0.006, back: y + 0.034, w: 0.005, h: 0.006, gap: 0.004, low: 2.5, repeat: 8, folds: 0 });
  const c = core.attributes.position;
  const pos = [];
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const a = new THREE.Vector3();
  const d = new THREE.Vector3();
  const side = new THREE.Vector3();
  for (let i = 0; i < 7000; i++) {
    a.fromBufferAttribute(c, Math.floor(rnd() * c.count));
    d.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
    side.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(d).normalize().multiplyScalar(0.0009);
    const L = 0.006 + rnd() * 0.009;
    pos.push(a.x - side.x, a.y - side.y, a.z - side.z, a.x + side.x, a.y + side.y, a.z + side.z, a.x + d.x * L, a.y + d.y * L, a.z + d.z * L);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return [core, g];
}
