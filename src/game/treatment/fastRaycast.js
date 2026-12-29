// Makes "where on the face is this?" cheap.
//
// three.js answers by moving and testing every one of the face's 11,000 triangles. That is fine once,
// but placing one viewer's pimple on a busy face asks hundreds of times, which froze the game for up
// to a second. Here each triangle gets a small ball around it (big enough for every expression the
// face can make), and only triangles whose ball the ray touches are tested exactly. Neighbouring
// triangles also share one bigger ball, so most of the face is skipped a group at a time. The balls only
// grow by what the shapes in use right now can do (closed eyes don't make the chin's balls bigger). Same answers.

import * as THREE from 'three';

const _inv = new THREE.Matrix4();
const _m3 = new THREE.Matrix3();
const _ray = new THREE.Ray();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _p = new THREE.Vector3();
const _w = new THREE.Vector3();
const GROUP = 24; // triangles that share a bigger ball, at most
const NOTCH = 8; // a shape's strength is rounded up to eighths, so the balls aren't measured again in every frame of a smile

/** Five numbers per triangle: the centre of its ball, how far its corners reach, and how far the shapes in use move it (see `stretch`). */
function buildBalls(geometry) {
  const { position } = geometry.attributes;
  const index = geometry.index;
  const morphs = geometry.morphAttributes.position || [];
  const count = index.count / 3;
  const far = new Float32Array(position.count);
  const reach = morphs.map((m) => { // how far each shape at full moves each triangle
    for (let i = 0; i < position.count; i++) {
      _a.fromBufferAttribute(m, i);
      if (!geometry.morphTargetsRelative) _a.sub(_b.fromBufferAttribute(position, i));
      far[i] = _a.length();
    }
    return Float32Array.from({ length: count }, (_, t) => Math.max(far[index.getX(t * 3)], far[index.getX(t * 3 + 1)], far[index.getX(t * 3 + 2)]) * 1.001);
  });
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
  }
  return { balls, reach, key: '', ...buildGroups(balls, count) };
}

/** Makes room in the balls for the shapes in use, whenever those change. */
function stretch(face, influences) {
  let key = '';
  for (let m = 0; m < influences.length; m++) if (influences[m]) key += `${m}:${Math.ceil(Math.abs(influences[m]) * NOTCH)} `;
  if (key === face.key) return;
  face.key = key;
  const { balls, groups, order, reach } = face;
  for (let o = 4; o < balls.length; o += 5) balls[o] = 0;
  for (let m = 0; m < reach.length; m++) {
    if (!influences[m]) continue;
    const v = Math.ceil(Math.abs(influences[m]) * NOTCH) / NOTCH;
    const of = reach[m];
    for (let t = 0; t < of.length; t++) balls[t * 5 + 4] += of[t] * v;
  }
  let n = 0;
  for (let g = 0; g < groups.length; g += 6) {
    let most = 0;
    for (; n < groups[g + 5]; n++) most = Math.max(most, balls[order[n] * 5 + 4]);
    groups[g + 4] = most * 1.001;
  }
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
    for (let n = from; n < to; n++) {
      const o = order[n] * 5;
      r = Math.max(r, Math.hypot(balls[o] - c[0], balls[o + 1] - c[1], balls[o + 2] - c[2]) + balls[o + 3]);
    }
    groups.push(...c, r * 1.001, 0, to);
  };
  if (count) split(0, count);
  return { order, groups: new Float64Array(groups) };
}

function raycast(raycaster, hits) {
  const { geometry, material, matrixWorld } = this;
  const face = (geometry.userData.ppBalls ||= buildBalls(geometry));
  if (this.morphTargetInfluences) stretch(face, this.morphTargetInfluences);
  const { balls, order, groups } = face;
  const index = geometry.index;
  const uv = geometry.attributes.uv;
  _ray.copy(raycaster.ray).applyMatrix4(_inv.copy(matrixWorld).invert());
  const { x: ox, y: oy, z: oz } = _ray.origin;
  const { x: dx, y: dy, z: dz } = _ray.direction; // applyMatrix4 keeps it one unit long
  const reach = raycaster.far * _w.copy(raycaster.ray.direction).applyMatrix3(_m3.setFromMatrix4(_inv)).length() * 1.001; // as long as the ray is, in the face's own measure
  const misses = (list, o) => {
    const x = list[o] - ox;
    const y = list[o + 1] - oy;
    const z = list[o + 2] - oz;
    const r = list[o + 3] + list[o + 4];
    const along = x * dx + y * dy + z * dz;
    return along < -r || along > reach + r || x * x + y * y + z * z - along * along > r * r;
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
