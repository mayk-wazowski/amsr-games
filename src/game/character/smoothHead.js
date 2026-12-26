import * as THREE from 'three';

// Most heads have few triangles, so the outline of the scalp, nose and jaw showed corners, and hair painted on
// the scalp shone like glass at the edges. This rounds the head and makes hair matte.

const done = new WeakMap();
const MIN_EDGE = 0.006;
const MIN_NOSE = 0.0014; // the nose is what the player looks at, so it gets the finest net

/** 0 on the face, 1 on the scalp: above the forehead and behind the temples. */
const scalpAt = (x, y, z, f) => THREE.MathUtils.smoothstep((y - f.y) * 0.75 + (f.z - z) * 0.62, 0.028, 0.05) * THREE.MathUtils.smoothstep(y, f.y - 0.11, f.y - 0.07);

/** How short an edge may be and still be split: short on and around the nose, long at the back of the head. */
function minEdge(x, y, z, f) {
  if (f.dense) return MIN_EDGE; // the photo scan already has a fine face, only its scalp needs help
  const p = f.nose;
  const d = p ? Math.hypot(x - p[0], (y - p[1] - 0.006) * 0.8, (z - p[2]) * 0.7) : 1;
  return THREE.MathUtils.lerp(MIN_NOSE, MIN_EDGE * 0.7, THREE.MathUtils.smoothstep(d, 0.022, 0.05));
}

/** Points that lie on the same spot share a number: the first of them. */
export function weld(P) {
  const seen = new Map();
  const out = new Int32Array(P.length / 3);
  for (let i = 0; i < out.length; i++) {
    const k = ((Math.round(P[i * 3] * 2e4) + 2e4) * 4e4 + Math.round(P[i * 3 + 1] * 2e4) + 2e4) * 4e4 + Math.round(P[i * 3 + 2] * 2e4) + 2e4;
    const first = seen.get(k);
    if (first === undefined) { seen.set(k, i); out[i] = i; } else out[i] = first;
  }
  return out;
}

/** Splits long triangles and lifts the new points onto the curve that the normals describe. */
function refine(g, f) {
  const names = Object.keys(g.attributes);
  const data = {};
  for (const n of names) {
    const a = g.attributes[n];
    data[n] = { size: a.itemSize, v: [] };
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) data[n].v.push(a.getComponent(i, k));
  }
  const morphs = {};
  for (const [n, list] of Object.entries(g.morphAttributes)) {
    morphs[n] = list.map((a) => {
      const v = [];
      for (let i = 0; i < a.count; i++) v.push(a.getX(i), a.getY(i), a.getZ(i));
      return { name: a.name, v };
    });
  }
  const P = data.position.v;
  const N = data.normal.v;
  let index = Array.from(g.index.array);

  // vertices split by a texture seam share one normal here, so the seam never opens
  for (let pass = 0; pass < 2; pass++) {
    const count = P.length / 3;
    const keys = weld(P);
    const sum = new Array(count);
    for (let i = 0; i < count; i++) {
      const s = sum[keys[i]] || (sum[keys[i]] = new THREE.Vector3());
      s.x += N[i * 3];
      s.y += N[i * 3 + 1];
      s.z += N[i * 3 + 2];
    }
    for (let i = 0; i < count; i++) if (keys[i] === i) sum[i].normalize();
    // edges with a triangle on one side only (eyes, neck): they touch another part, so they stay straight
    const sides = new Map();
    const edgeId = (a, b) => (keys[a] < keys[b] ? keys[a] * count + keys[b] : keys[b] * count + keys[a]);
    for (let i = 0; i < index.length; i += 3) for (let k = 0; k < 3; k++) {
      const id = edgeId(index[i + k], index[i + ((k + 1) % 3)]);
      sides.set(id, (sides.get(id) || 0) + 1);
    }
    const mids = new Map();
    const mid = (a, b) => {
      const id = a < b ? a * count + b : b * count + a;
      if (mids.has(id)) return mids.get(id);
      const e = [P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]];
      if (Math.sqrt(e[0] ** 2 + e[1] ** 2 + e[2] ** 2) < minEdge((P[a * 3] + P[b * 3]) / 2, (P[a * 3 + 1] + P[b * 3 + 1]) / 2, (P[a * 3 + 2] + P[b * 3 + 2]) / 2, f)) {
        mids.set(id, -1);
        return -1;
      }
      const wt = sides.get(edgeId(a, b)) > 1 ? 1 : 0;
      const na = sum[keys[a]];
      const nb = sum[keys[b]];
      const da = (e[0] * na.x + e[1] * na.y + e[2] * na.z) / 2; // the midpoint's height over each end's plane
      const db = -(e[0] * nb.x + e[1] * nb.y + e[2] * nb.z) / 2;
      const at = P.length / 3;
      for (const n of names) {
        const { size, v } = data[n];
        for (let k = 0; k < size; k++) v.push((v[a * size + k] + v[b * size + k]) / 2);
      }
      for (const list of Object.values(morphs)) for (const m of list) for (let k = 0; k < 3; k++) m.v.push((m.v[a * 3 + k] + m.v[b * 3 + k]) / 2);
      const s = -0.5 * 0.75 * wt;
      P[at * 3] += s * (da * na.x + db * nb.x);
      P[at * 3 + 1] += s * (da * na.y + db * nb.y);
      P[at * 3 + 2] += s * (da * na.z + db * nb.z);
      const l = Math.hypot(N[at * 3], N[at * 3 + 1], N[at * 3 + 2]) || 1;
      for (let k = 0; k < 3; k++) N[at * 3 + k] /= l;
      mids.set(id, at);
      return at;
    };
    const next = [];
    for (let i = 0; i < index.length; i += 3) {
      let [a, b, c] = [index[i], index[i + 1], index[i + 2]];
      let [x, y, z] = [mid(a, b), mid(b, c), mid(c, a)];
      const n = (x >= 0) + (y >= 0) + (z >= 0);
      if (n === 0) next.push(a, b, c);
      else if (n === 3) next.push(a, x, z, x, b, y, z, y, c, x, y, z);
      else {
        // turn the triangle until its first edge is split (and, with two, its last is not)
        while (!(x >= 0 && (n === 1 || z < 0))) [a, b, c, x, y, z] = [b, c, a, y, z, x];
        if (n === 1) next.push(a, x, c, x, b, c);
        else next.push(a, x, c, x, y, c, x, b, y);
      }
    }
    index = next;
  }

  const out = new THREE.BufferGeometry();
  for (const n of names) out.setAttribute(n, new THREE.Float32BufferAttribute(data[n].v, data[n].size));
  for (const [n, list] of Object.entries(morphs)) {
    out.morphAttributes[n] = list.map((m) => {
      const a = new THREE.Float32BufferAttribute(m.v, 3);
      a.name = m.name;
      return a;
    });
  }
  out.morphTargetsRelative = g.morphTargetsRelative;
  out.setIndex(index);
  const n = P.length / 3;
  const scalp = new Float32Array(n);
  for (let i = 0; i < n; i++) scalp[i] = scalpAt(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], f);
  out.setAttribute('ppScalp', new THREE.BufferAttribute(scalp, 1));
  return out;
}

export function smoothHead(model, entry) {
  const p = entry?.anchors?.forehead?.point;
  if (!p) return;
  model.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh || o.name !== entry.faceMeshName || !o.geometry.index || !o.geometry.attributes.normal) return;
    let g = done.get(o.geometry);
    if (!g) {
      g = refine(o.geometry, { y: p[1], z: p[2], nose: entry.anchors.nose?.point, dense: o.geometry.index.count > 30000 });
      done.set(o.geometry, g);
    }
    o.geometry = g;
  });
}

/** Hair scatters light instead of mirroring it: takes the glassy edge off. `amount` is GLSL, 0 to 1. */
export function matteHair(mat, amount, scalp) {
  if (!mat || mat.userData.ppMatte) return;
  mat.userData.ppMatte = true;
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey;
  mat.onBeforeCompile = function onBeforeCompile(shader, renderer) {
    prev?.call(this, shader, renderer);
    if (scalp) {
      shader.vertexShader = `attribute float ppScalp;\nvarying float vPPScalp;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n vPPScalp = ppScalp;');
      shader.fragmentShader = `varying float vPPScalp;\n${shader.fragmentShader}`;
    }
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
  {
    float ppK = 1.0 - ${amount};
    material.specularColor *= ppK;
    material.specularColorBlended *= ppK;
    material.specularF90 *= ppK;
    #ifdef USE_SHEEN
      material.sheenColor *= ppK;
    #endif
    #ifdef USE_CLEARCOAT
      material.clearcoat *= ppK;
    #endif
  }`);
  };
  mat.customProgramCacheKey = function key() {
    return `${prevKey?.call(this) || ''}|pp-matte-${amount}-${!!scalp}`;
  };
  mat.needsUpdate = true;
}
