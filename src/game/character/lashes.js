// Eyelashes for the heads that come without any. With closed eyes the lashes are what makes an eye read as an eye.
// Each one is a thin curved hair. It stands on the edge of its lid, and its closed place is kept as the same
// "eyesClosed" shape that the lids have, so both move together.
import * as THREE from 'three';

const deg = Math.PI / 180;
const SEG = 5;
const SIDES = 3;

/** Lashes for both eyes. Each eye: its ball (c, r) and where its lids begin (low, high), as measured in eyelids.js. */
export function lashGeometry(eyes, lift) {
  const pos = [];
  const shut = [];
  const idx = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647); // the same lashes every time
  const p = new THREE.Vector3();
  const d = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const line = [];

  /** One hair from the angle `at` on the ball at `x`, leaving at `rise` degrees from straight out and bending up by `bend`. */
  const hair = (e, x, at, rise, bend, side, len, thick, out, high = 1.055) => {
    const R = Math.sqrt(Math.max(1e-8, (e.r * high) ** 2 - x * x));
    p.set(e.c.x + x, e.c.y + Math.sin(at * deg) * R, e.c.z + Math.cos(at * deg) * R);
    for (let k = 0; k <= SEG; k++) {
      const t = k / SEG;
      const h = (at + rise + bend * t * t) * deg;
      d.set(side * (0.5 + 0.5 * t), Math.sin(h), Math.cos(h)).normalize();
      a.crossVectors(d, line[0] || (line[0] = new THREE.Vector3(1, 0, 0))).normalize();
      b.crossVectors(a, d);
      const w = thick * (1 - 0.93 * t ** 1.5);
      for (let s = 0; s < SIDES; s++) {
        const g = (s / SIDES) * Math.PI * 2;
        out.push(p.x + (a.x * Math.cos(g) + b.x * Math.sin(g)) * w, p.y + (a.y * Math.cos(g) + b.y * Math.sin(g)) * w, p.z + (a.z * Math.cos(g) + b.z * Math.sin(g)) * w);
      }
      p.addScaledVector(d, len / SEG);
    }
  };
  const net = () => {
    const from = pos.length / 3;
    for (let k = 0; k < SEG; k++) for (let s = 0; s < SIDES; s++) {
      const i = from + k * SIDES + s;
      const j = from + k * SIDES + ((s + 1) % SIDES);
      idx.push(i, i + SIDES, j, j, i + SIDES, j + SIDES);
    }
  };

  for (const e of eyes) {
    const outer = Math.sign(e.c.x) || 1; // toward the temple
    for (const upper of [true, false]) {
      const n = upper ? 92 : 36;
      let tuft = 0;
      for (let i = 0; i < n; i++) {
        const u = ((i + 0.5 + (rnd() - 0.5) * 0.9) / n) * 2 - 1; // -1 to 1 across the eye
        if (i % 4 === 0) tuft = u + 0.05 + (rnd() - 0.5) * 0.04; // they stick together in small tufts
        const x = u * e.r * 0.97;
        const gap = e.high(x) - e.low(x);
        if (gap < 2.5) continue;
        const o = u * outer; // -1 at the nose, 1 at the temple
        const full = Math.min(1, 0.45 + 0.4 * (o + 1)) * Math.min(1, (1.02 - Math.abs(u)) * 5);
        const len = e.r * (upper ? 0.45 : 0.18) * full * (0.75 + 0.4 * rnd());
        const thick = e.r * (upper ? 0.0078 : 0.0055);
        const side = u * 0.62 + (tuft - u) * 2.6 + (rnd() - 0.5) * 0.12;
        const wild = (rnd() - 0.5) * 22;
        net();
        if (upper) {
          hair(e, x, e.high(x), 12 + wild, 55, side, len * 0.74, thick, pos);
          hair(e, x, e.high(x) - gap * (1 - lift) - 1, -36 + wild, 44, side, len, thick, shut, 1.085);
        } else {
          hair(e, x, e.low(x), -28 + wild, -18, side, len, thick, pos);
          hair(e, x, e.low(x) + gap * lift - 3, -40 + wild, -8, side, len, thick, shut, 1.085);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.morphTargetsRelative = true;
  g.morphAttributes.position = [new THREE.Float32BufferAttribute(shut.map((v, i) => v - pos[i]), 3)];
  return g;
}

/** Puts the lashes on a head (once). They hang on the face, so they go wherever it goes. */
export function wearLashes(face) {
  const g = face.geometry.userData.lashes;
  if (!g || face.getObjectByName('LidFringe')) return;
  const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: '#0f0906', side: THREE.DoubleSide, reflectivity: 0 }));
  mesh.name = 'LidFringe';
  mesh.morphTargetDictionary = { eyesClosed: 0 };
  mesh.morphTargetInfluences = [face.morphTargetInfluences?.[face.morphTargetDictionary.eyesClosed] || 0];
  mesh.raycast = () => {};
  face.add(mesh);
}
