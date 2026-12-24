// Makes "where on the face is this?" cheap.
//
// three.js answers by moving and testing every one of the face's 11,000 triangles. That is fine once,
// but placing one viewer's pimple on a busy face asks hundreds of times, which froze the game for up
// to a second. Here each triangle gets a small ball around it (big enough for every expression the
// face can make), and only triangles whose ball the ray touches are tested exactly. Neighbouring
// triangles also share one bigger ball, so most of the face is skipped a group at a time. Same answers.

import * as THREE from 'three';

const _inv = new THREE.Matrix4();
const _ray = new THREE.Ray();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _p = new THREE.Vector3();
const _w = new THREE.Vector3();
const GROUP = 24; // triangles that share a bigger ball, at most

/** Four numbers per triangle: the centre of its ball and how far its corners reach, plus how far shapes can move it. */
function buildBalls(geometry) {
  const { position } = geometry.attributes;
  const index = geometry.index;
  const morphs = geometry.morphAttributes.position || [];
  const reach = new Float32Array(position.count); // furthest each corner moves with every shape at full
  for (const m of morphs) {
    for (let i = 0; i < position.count; i++) {
      _a.fromBufferAttribute(m, i);
      if (!geometry.morphTargetsRelative) _a.sub(_b.fromBufferAttribute(position, i));
      reach[i] += _a.length();
    }
  }
  const count = index.count / 3;
  const balls = new Float32Array(count * 5);
  for (let t = 0; t < count; t++) {
    const i = index.getX(t * 3);
    const j = index.getX(t * 3 + 1);
    const k = index.getX(t * 3 + 2);
    _a.fromBufferAttribute(position, i);
    _b.fromBufferAttribute(position, j);
    _c.fromBufferAttribute(position, k);
    _p.copy(_a).add(_b).add(_c).divideScalar(3);
    balls[t * 5] = _p.x;
    balls[t * 5 + 1] = _p.y;
    balls[t * 5 + 2] = _p.z;
    balls[t * 5 + 3] = Math.max(_p.distanceTo(_a), _p.distanceTo(_b), _p.distanceTo(_c)) * 1.001;
    balls[t * 5 + 4] = Math.max(reach[i], reach[j], reach[k]);
  }
  return { balls, ...buildGroups(balls, count) };
}

/** Halves the triangles along their longest side until each group is small, then puts a ball around each group. */
function buildGroups(balls, count) {
  const order = Uint32Array.from({ length: count }, (_, i) => i);
  const groups = []; // six numbers each: centre, radius, how far shapes can move it, where it ends in `order`
  const split = (from, to) => {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let n = from; n < to; n++) {
      for (let k = 0; k < 3; k++) {
        const v = balls[order[n] * 5 + k];
        if (v < min[k]) min[k] = v;
        if (v > max[k]) max[k] = v;
      }
    }
    if (to - from > GROUP) {
      const size = max.map((v, k) => v - min[k]);
      const axis = size.indexOf(Math.max(...size));
      order.subarray(from, to).sort((a, b) => balls[a * 5 + axis] - balls[b * 5 + axis]);
      const half = (from + to) >> 1;
      split(from, half);
      split(half, to);
      return;
    }
    const c = min.map((v, k) => (v + max[k]) / 2);
    let r = 0;
    let reach = 0;
    for (let n = from; n < to; n++) {
      const o = order[n] * 5;
      r = Math.max(r, Math.hypot(balls[o] - c[0], balls[o + 1] - c[1], balls[o + 2] - c[2]) + balls[o + 3]);
      reach = Math.max(reach, balls[o + 4]);
    }
    groups.push(...c, r * 1.001, reach * 1.001, to);
  };
  if (count) split(0, count);
  return { order, groups: new Float64Array(groups) };
}

function raycast(raycaster, hits) {
  const { geometry, material, matrixWorld } = this;
  const { balls, order, groups } = (geometry.userData.ppBalls ||= buildBalls(geometry));
  const index = geometry.index;
  const uv = geometry.attributes.uv;
  _ray.copy(raycaster.ray).applyMatrix4(_inv.copy(matrixWorld).invert());
  const { x: ox, y: oy, z: oz } = _ray.origin;
  const { x: dx, y: dy, z: dz } = _ray.direction; // applyMatrix4 keeps it one unit long
  let shape = 0;
  for (const v of this.morphTargetInfluences || []) shape = Math.max(shape, Math.abs(v));
  const misses = (list, o) => {
    const x = list[o] - ox;
    const y = list[o + 1] - oy;
    const z = list[o + 2] - oz;
    const r = list[o + 3] + list[o + 4] * shape;
    const along = x * dx + y * dy + z * dz;
    return along < -r || x * x + y * y + z * z - along * along > r * r;
  };
  let n = 0;
  for (let g = 0; g < groups.length; g += 6) {
    const end = groups[g + 5];
    if (misses(groups, g)) {
      n = end;
      continue;
    }
    for (; n < end; n++) if (!misses(balls, order[n] * 5)) test(this, order[n], raycaster, hits, index, uv, material, matrixWorld);
  }
}

/** The exact test for one triangle, the way three.js does it. */
function test(mesh, t, raycaster, hits, index, uv, material, matrixWorld) {
  const a = index.getX(t * 3);
  const b = index.getX(t * 3 + 1);
  const c = index.getX(t * 3 + 2);
  mesh.getVertexPosition(a, _a);
  mesh.getVertexPosition(b, _b);
  mesh.getVertexPosition(c, _c);
  const hit = material.side === THREE.BackSide
    ? _ray.intersectTriangle(_c, _b, _a, true, _p)
    : _ray.intersectTriangle(_a, _b, _c, material.side === THREE.FrontSide, _p);
  if (!hit) return;
  _w.copy(_p).applyMatrix4(matrixWorld);
  const distance = raycaster.ray.origin.distanceTo(_w);
  if (distance < raycaster.near || distance > raycaster.far) return;
  const barycoord = THREE.Triangle.getBarycoord(_p, _a, _b, _c, new THREE.Vector3());
  const face = { a, b, c, normal: THREE.Triangle.getNormal(_a, _b, _c, new THREE.Vector3()), materialIndex: 0 };
  const item = { distance, point: _w.clone(), object: mesh, face, faceIndex: t, barycoord };
  if (uv) item.uv = THREE.Triangle.getInterpolatedAttribute(uv, a, b, c, barycoord, new THREE.Vector2());
  hits.push(item);
}

/** Switches one mesh to the quick test. Leaves meshes it can't handle on the normal one. */
export function fastRaycast(mesh) {
  if (!mesh?.isMesh || mesh.isSkinnedMesh || Array.isArray(mesh.material) || !mesh.geometry?.index) return;
  mesh.raycast = raycast;
}
