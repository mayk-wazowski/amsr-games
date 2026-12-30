// Surface helpers: raycasting onto the face, anchors that stay glued to a
// triangle (so they follow skinning and morph targets), and placing customer
// blemishes in the named face areas.

import * as THREE from 'three';
import { FACE_AREAS, resolveAreas } from '../data/blemishTypes.js';

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _e1 = new THREE.Vector3();
const _e2 = new THREE.Vector3();
const _ray = new THREE.Raycaster();

/** Finds the main skin mesh on a character root. */
export function findFaceMesh(root) {
  if (!root) return null;
  if (root.userData?.faceMesh?.isMesh) return root.userData.faceMesh;
  let best = null;
  let bestScore = -1;
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes?.position) return;
    const n = (o.name || '').toLowerCase();
    const count = o.geometry.attributes.position.count;
    let score = count;
    if (/(head|face|skin|body)/.test(n)) score *= 4;
    if (/(eye|teeth|tongue|lash|brow|hair|cornea|iris)/.test(n)) score *= 0.05;
    if (score > bestScore) {
      bestScore = score;
      best = o;
    }
  });
  return best;
}

/** Anchor on a triangle with barycentric weights. Follows the mesh as it moves or deforms. */
export class SurfaceAnchor {
  constructor(mesh, hit) {
    this.mesh = mesh;
    this.a = hit.face.a;
    this.b = hit.face.b;
    this.c = hit.face.c;
    this.bary = hit.barycoord ? hit.barycoord.clone() : baryFromPoint(mesh, hit);
    this.deforms = !!(mesh.isSkinnedMesh || (mesh.morphTargetInfluences && mesh.morphTargetInfluences.length));
    const pos = mesh.geometry.attributes.position;
    // rest-space centre (raw geometry space) for the skin shader
    this.rest = new THREE.Vector3()
      .addScaledVector(_a.fromBufferAttribute(pos, this.a), this.bary.x)
      .addScaledVector(_b.fromBufferAttribute(pos, this.b), this.bary.y)
      .addScaledVector(_c.fromBufferAttribute(pos, this.c), this.bary.z);
    this.local = new THREE.Vector3();
    this.localNormal = new THREE.Vector3();
    this.sign = 1;
    this.computeLocal(this.local, this.localNormal);
    // make the normal point out of the skin (same side as the raycast hit normal)
    if (hit.wn) {
      const wn = this.localNormal.clone().transformDirection(mesh.matrixWorld);
      if (wn.dot(hit.wn) < 0) this.sign = -1;
      this.localNormal.multiplyScalar(this.sign);
    }
    // world size of one rest unit around this spot
    const restEdge = _a.fromBufferAttribute(pos, this.a).distanceTo(_b.fromBufferAttribute(pos, this.b))
      + _b.distanceTo(_c.fromBufferAttribute(pos, this.c));
    this.vertsWorld(_a, _b, _c);
    const worldEdge = _a.distanceTo(_b) + _b.distanceTo(_c);
    this.restToWorld = restEdge > 1e-9 ? worldEdge / restEdge : 1;
  }

  vertsWorld(a, b, c) {
    const m = this.mesh;
    m.getVertexPosition(this.a, a).applyMatrix4(m.matrixWorld);
    m.getVertexPosition(this.b, b).applyMatrix4(m.matrixWorld);
    m.getVertexPosition(this.c, c).applyMatrix4(m.matrixWorld);
  }

  computeLocal(outP, outN) {
    const m = this.mesh;
    m.getVertexPosition(this.a, _a);
    m.getVertexPosition(this.b, _b);
    m.getVertexPosition(this.c, _c);
    outP.set(0, 0, 0).addScaledVector(_a, this.bary.x).addScaledVector(_b, this.bary.y).addScaledVector(_c, this.bary.z);
    _e1.subVectors(_b, _a);
    _e2.subVectors(_c, _a);
    outN.crossVectors(_e1, _e2).normalize();
  }

  /** World position and outward normal right now. */
  world(outP, outN) {
    const m = this.mesh;
    if (this.deforms) {
      this.computeLocal(outP, outN);
      outN.multiplyScalar(this.sign);
    } else {
      outP.copy(this.local);
      outN.copy(this.localNormal);
    }
    outP.applyMatrix4(m.matrixWorld);
    outN.transformDirection(m.matrixWorld);
    return outP;
  }
}

function baryFromPoint(mesh, hit) {
  const pos = mesh.geometry.attributes.position;
  mesh.getVertexPosition(hit.face.a, _a).applyMatrix4(mesh.matrixWorld);
  mesh.getVertexPosition(hit.face.b, _b).applyMatrix4(mesh.matrixWorld);
  mesh.getVertexPosition(hit.face.c, _c).applyMatrix4(mesh.matrixWorld);
  void pos;
  return THREE.Triangle.getBarycoord(hit.point, _a, _b, _c, new THREE.Vector3());
}

/** Raycast a world-space ray against the face mesh; returns the first hit or null. */
export function castOnto(mesh, origin, dir, far = Infinity) {
  _ray.set(origin, dir);
  _ray.far = far;
  const hits = _ray.intersectObject(mesh, false);
  if (!hits.length) return null;
  const hit = hits[0];
  if (hit.face) hit.wn = hitWorldNormal(mesh, hit, dir);
  return hit;
}

/** Outward world-space normal of the (deformed) triangle a ray hit, facing the ray. */
export function hitWorldNormal(mesh, hit, rayDir) {
  mesh.getVertexPosition(hit.face.a, _a).applyMatrix4(mesh.matrixWorld);
  mesh.getVertexPosition(hit.face.b, _b).applyMatrix4(mesh.matrixWorld);
  mesh.getVertexPosition(hit.face.c, _c).applyMatrix4(mesh.matrixWorld);
  const n = new THREE.Vector3().crossVectors(_e1.subVectors(_b, _a), _e2.subVectors(_c, _a)).normalize();
  if (rayDir && n.dot(rayDir) > 0) n.negate();
  return n;
}

/** Fallback face areas when CORE did not provide root.userData.areas.
 *  Reads the face's centre profile: the nose tip is the most forward point,
 *  the chin is the last forward bump below it; everything else is measured
 *  from the nose-to-chin distance. */
export function guessAreas(mesh) {
  const box = new THREE.Box3().setFromObject(mesh);
  const c = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const front = box.max.z + size.z;
  const dir = new THREE.Vector3(0, 0, -1);
  const probe = (x, y) => {
    const hit = castOnto(mesh, new THREE.Vector3(x, y, front), dir);
    return hit ? { point: hit.point.clone(), normal: (hit.wn || new THREE.Vector3(0, 0, 1)).clone() } : null;
  };
  const N = 140;
  const prof = [];
  for (let i = 0; i <= N; i++) {
    const y = box.max.y - (i / N) * size.y;
    const p = probe(c.x, y);
    prof.push(p ? { y, z: p.point.z, p } : null);
  }
  let ni = -1;
  prof.forEach((q, i) => { if (q && (ni < 0 || q.z > prof[ni].z)) ni = i; });
  if (ni < 0) return null;
  const nose = prof[ni];
  // chin: lowest local forward bump below the nose before the profile falls away to the neck
  let chin = null;
  for (let i = ni + 3; i < N - 1; i++) {
    const q = prof[i];
    if (!q || !prof[i - 1] || !prof[i + 1]) continue;
    if (nose.y - q.y > size.y * 0.3) break;
    if (q.z >= prof[i - 1].z && q.z >= prof[i + 1].z && nose.z - q.z < size.z * 0.35) chin = q;
  }
  const F = chin ? Math.max(1e-4, nose.y - chin.y) : size.y * 0.2;
  const at = (x, y) => probe(c.x + x * F, nose.y + y * F);
  return {
    nose: { point: nose.p.point.clone().add(new THREE.Vector3(0, 0.25 * F, -0.04 * F)), normal: nose.p.normal },
    forehead: at(0, 1.3),
    leftCheek: at(0.68, 0.08),
    rightCheek: at(-0.68, 0.08),
    chin: chin ? { point: chin.p.point.clone().add(new THREE.Vector3(0, 0.05 * F, 0)), normal: chin.p.normal } : at(0, -0.95),
  };
}

/**
 * The face areas as spots use them. On many heads the chin's own point sits on the edge of the jaw and faces
 * the floor, so spots around it ended up under the chin. This moves it up onto the front of the chin, and
 * gives the test that keeps every spot off the underside of the jaw and the neck.
 */
export function spotAreas(mesh, areas, scale = 1) {
  const chin = areas.chin;
  const nose = areas.nose;
  if (!chin || !nose) return { areas, reach: () => true };
  const from = new THREE.Vector3();
  const back = new THREE.Vector3(0, 0, -1);
  const step = 0.001 * scale;
  const top = chin.point.y + (nose.point.y - chin.point.y) * 0.3; // the lips start above this
  let edge = null; // the lowest skin that still faces the player
  let front = null;
  for (let y = chin.point.y - 0.012 * scale; y <= top; y += step) {
    const hit = castOnto(mesh, from.set(chin.point.x, y, nose.point.z + 0.1 * scale), back, 0.3 * scale);
    if (!hit?.wn || hit.wn.y < -0.6 || nose.point.z - hit.point.z > 0.05 * scale) { edge = null; front = null; continue; }
    if (edge === null) edge = y;
    front = hit;
    if (y - edge > 0.009 * scale) break;
  }
  const floor = edge ?? chin.point.y;
  return {
    areas: front ? { ...areas, chin: { point: front.point.clone(), normal: new THREE.Vector3(0, -0.1, 1).normalize() } } : areas,
    reach: (hit, r = 0) => hit.point.y - r * 0.5 > floor && (hit.wn?.y ?? 0) > -0.6,
  };
}

/**
 * Places blemishes for a customer's conditions. Returns [{typeId, areaId, hit}].
 * Every spot is a real raycast hit on the face, scattered inside its area.
 */
export function placeConditions(mesh, areas, conditions, { scale = 1, rng = Math.random, radiusOf, avoid = [], reach = () => true, stop = () => false }) {
  const placed = [];
  // keep cases off the eyes, lips and nostrils
  // (seen from the front: skin at an eye's corner lies further back, which must not count as distance)
  const clear = (pt, r) => avoid.every((z) => Math.hypot(z.pos.x - pt.x, z.pos.y - pt.y, (z.pos.z - pt.z) * (z.id ? 0.3 : 1)) > z.r + r);
  // Deep inside a taken place nothing can fit, wherever exactly the skin is there: no need to look for it.
  const hopeless = (pt, r) => avoid.some((z) => pt.distanceTo(z.pos) < z.r + r - 0.012 * scale);
  const tmpO = new THREE.Vector3();
  const tmpD = new THREE.Vector3();
  const t1 = new THREE.Vector3();
  const t2 = new THREE.Vector3();
  for (const cond of conditions) {
    const areaIds = resolveAreas(cond.area).filter((a) => areas[a]);
    if (!areaIds.length) continue;
    const count = Math.max(1, Math.min(12, cond.count | 0 || 1));
    for (let i = 0; i < count; i++) {
      const areaId = areaIds[i % areaIds.length];
      const area = areas[areaId];
      const spread = (area.spread || FACE_AREAS[areaId]?.spread || 0.015) * scale;
      const n = area.normal.clone().normalize();
      // tangent frame for scattering
      t1.set(0, 1, 0);
      if (Math.abs(n.dot(t1)) > 0.9) t1.set(1, 0, 0);
      t2.crossVectors(n, t1).normalize();
      t1.crossVectors(t2, n).normalize();
      const r = radiusOf(cond.type) * scale;
      let best = null;
      for (let tries = 0; tries < 40 && !stop(); tries++) {
        const ang = rng() * Math.PI * 2;
        const rad = (tries === 0 && i === 0 && count === 1 ? 0.2 : Math.sqrt(rng())) * spread * (tries > 25 ? 1.4 : 1);
        tmpO.copy(area.point).addScaledVector(t1, Math.cos(ang) * rad * (areaId === 'nose' ? 0.8 : 1))
          .addScaledVector(t2, Math.sin(ang) * rad);
        if (hopeless(tmpO, r)) continue;
        tmpO.addScaledVector(n, 0.05 * scale);
        tmpD.copy(n).negate();
        const hit = castOnto(mesh, tmpO, tmpD, 0.12 * scale);
        if (!hit || !hit.face) continue;
        const hn = hit.wn ? hit.wn.clone() : n.clone();
        if (hn.dot(n) < 0.45) continue; // too steep: eye sockets, nostrils
        if (hn.z < -0.1 || !reach(hit, r)) continue;
        const ok = placed.every((p) => p.hit.point.distanceTo(hit.point) > (p.r + r) * 1.35 + 0.0012 * scale);
        if (!ok || !clear(hit.point, r)) continue;
        best = hit;
        break;
      }
      if (!best) {
        // the area is full: fall back to the nearest other area so nothing is silently dropped
        const others = Object.keys(areas).filter((k) => k !== areaId)
          .sort((a, b) => areas[a].point.distanceTo(area.point) - areas[b].point.distanceTo(area.point));
        for (const other of others) {
          const oa = areas[other];
          const os = (oa.spread || FACE_AREAS[other]?.spread || 0.015) * scale;
          for (let tries = 0; tries < 20 && !best && !stop(); tries++) {
            const ang = rng() * Math.PI * 2;
            const rad = Math.sqrt(rng()) * os;
            const on = oa.normal.clone().normalize();
            const u = new THREE.Vector3(0, 1, 0);
            if (Math.abs(on.dot(u)) > 0.9) u.set(1, 0, 0);
            const v = new THREE.Vector3().crossVectors(on, u).normalize();
            u.crossVectors(v, on).normalize();
            tmpO.copy(oa.point).addScaledVector(u, Math.cos(ang) * rad).addScaledVector(v, Math.sin(ang) * rad);
            if (hopeless(tmpO, r)) continue;
            tmpO.addScaledVector(on, 0.05 * scale);
            const hit = castOnto(mesh, tmpO, on.clone().negate(), 0.12 * scale);
            if (!hit || !hit.face || (hit.wn && hit.wn.dot(on) < 0.45) || !reach(hit, r)) continue;
            if (placed.every((p) => p.hit.point.distanceTo(hit.point) > (p.r + r) * 1.35 + 0.0012 * scale) && clear(hit.point, r)) best = hit;
          }
          if (best) { placed.push({ typeId: cond.type, areaId: other, hit: best, r }); break; }
        }
        // last resort: tighter spacing anywhere on the face, so the case count always matches
        for (let tries = 0; tries < 60 && !best && !stop(); tries++) {
          const ids = Object.keys(areas);
          const oid = ids[Math.floor(rng() * ids.length)];
          const oa = areas[oid];
          const os = (oa.spread || FACE_AREAS[oid]?.spread || 0.015) * scale * 1.5;
          const on = oa.normal.clone().normalize();
          const u = new THREE.Vector3(0, 1, 0);
          if (Math.abs(on.dot(u)) > 0.9) u.set(1, 0, 0);
          const v = new THREE.Vector3().crossVectors(on, u).normalize();
          u.crossVectors(v, on).normalize();
          const ang = rng() * Math.PI * 2;
          const rad = Math.sqrt(rng()) * os;
          tmpO.copy(oa.point).addScaledVector(u, Math.cos(ang) * rad).addScaledVector(v, Math.sin(ang) * rad);
          if (hopeless(tmpO, r * 0.5)) continue;
          tmpO.addScaledVector(on, 0.05 * scale);
          const hit = castOnto(mesh, tmpO, on.clone().negate(), 0.12 * scale);
          if (!hit || !hit.face || (hit.wn && hit.wn.dot(on) < 0.3) || !reach(hit, r * 0.5)) continue;
          if (placed.every((p) => p.hit.point.distanceTo(hit.point) > (p.r + r) * 1.05) && clear(hit.point, r * 0.5)) {
            best = hit;
            placed.push({ typeId: cond.type, areaId: oid, hit, r });
          }
        }
        continue;
      }
      placed.push({ typeId: cond.type, areaId, hit: best, r });
    }
  }
  return placed;
}
