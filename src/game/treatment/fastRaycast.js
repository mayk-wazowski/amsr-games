// Makes "where on the face is this?" cheap.
//
// three.js answers by moving and testing every one of the face's 11,000 triangles. That is fine once,
// but placing one viewer's pimple on a busy face asks hundreds of times, which froze the game for up
// to a second. Here each triangle gets a small ball around it (big enough for every expression the
// face can make), and only triangles whose ball the ray touches are tested exactly. Same answers.

import * as THREE from 'three';

const _inv = new THREE.Matrix4();
const _ray = new THREE.Ray();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _p = new THREE.Vector3();
const _w = new THREE.Vector3();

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
  return balls;
}

function raycast(raycaster, hits) {
  const { geometry, material, matrixWorld } = this;
  const balls = (geometry.userData.ppBalls ||= buildBalls(geometry));
  const index = geometry.index;
  const uv = geometry.attributes.uv;
  _ray.copy(raycaster.ray).applyMatrix4(_inv.copy(matrixWorld).invert());
  const { x: ox, y: oy, z: oz } = _ray.origin;
  const { x: dx, y: dy, z: dz } = _ray.direction; // applyMatrix4 keeps it one unit long
  const shape = Math.max(0, ...(this.morphTargetInfluences || []).map(Math.abs));
  for (let t = 0, n = balls.length / 5; t < n; t++) {
    const o = t * 5;
    const x = balls[o] - ox;
    const y = balls[o + 1] - oy;
    const z = balls[o + 2] - oz;
    const r = balls[o + 3] + balls[o + 4] * shape;
    const along = x * dx + y * dy + z * dz;
    if (along < -r || x * x + y * y + z * z - along * along > r * r) continue;
    const a = index.getX(t * 3);
    const b = index.getX(t * 3 + 1);
    const c = index.getX(t * 3 + 2);
    this.getVertexPosition(a, _a);
    this.getVertexPosition(b, _b);
    this.getVertexPosition(c, _c);
    const hit = material.side === THREE.BackSide
      ? _ray.intersectTriangle(_c, _b, _a, true, _p)
      : _ray.intersectTriangle(_a, _b, _c, material.side === THREE.FrontSide, _p);
    if (!hit) continue;
    _w.copy(_p).applyMatrix4(matrixWorld);
    const distance = raycaster.ray.origin.distanceTo(_w);
    if (distance < raycaster.near || distance > raycaster.far) continue;
    const barycoord = THREE.Triangle.getBarycoord(_p, _a, _b, _c, new THREE.Vector3());
    const face = { a, b, c, normal: THREE.Triangle.getNormal(_a, _b, _c, new THREE.Vector3()), materialIndex: 0 };
    const item = { distance, point: _w.clone(), object: this, face, faceIndex: t, barycoord };
    if (uv) item.uv = THREE.Triangle.getInterpolatedAttribute(uv, a, b, c, barycoord, new THREE.Vector2());
    hits.push(item);
  }
}

/** Switches one mesh to the quick test. Leaves meshes it can't handle on the normal one. */
export function fastRaycast(mesh) {
  if (!mesh?.isMesh || mesh.isSkinnedMesh || Array.isArray(mesh.material) || !mesh.geometry?.index) return;
  mesh.raycast = raycast;
}
