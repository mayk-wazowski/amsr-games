// Strings of soft wax: thick where they hold on, thin in the middle, and they sag. All of them are one mesh.
import * as THREE from 'three';

const ROWS = 15;
const RING = 7;
const p = new THREE.Vector3();
const q = new THREE.Vector3();
const n = new THREE.Vector3();
const b = new THREE.Vector3();
const c = new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);

export class Goo {
  constructor(count) {
    this.count = count;
    this.used = 0;
    const per = ROWS * RING;
    this.pos = new Float32Array(count * per * 3);
    this.nor = new Float32Array(count * per * 3);
    const idx = [];
    for (let s = 0; s < count; s++)
      for (let i = 0; i < ROWS - 1; i++)
        for (let j = 0; j < RING; j++) {
          const a = s * per + i * RING + j;
          const d = s * per + i * RING + ((j + 1) % RING);
          idx.push(a, d, a + RING, d, d + RING, a + RING);
        }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(idx);
    g.setDrawRange(0, 0);
    this.glow = { value: new THREE.Color() };
    const mat = new THREE.MeshPhysicalMaterial({ roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.3, side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uGlow = this.glow;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uGlow;').replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        // light shines through the thin sides, the way it does in honey
        float thin = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
        totalEmissiveRadiance += uGlow * (0.04 + 0.5 * thin * thin);`
      );
    };
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
  }

  look(color, glow) {
    this.mesh.material.color.set(color);
    this.glow.value.set(glow);
  }

  begin() {
    this.used = 0;
  }

  /** One string from a to z. ra, rz: how thick it is where it holds on. mid: in between. sag: how far it hangs. bead: a drop on its way down (0 to 1, or -1). */
  string(a, z, ra, rz, mid, sag, bead = -1) {
    if (this.used >= this.count) return;
    let at = this.used++ * ROWS * RING * 3;
    const span = a.distanceTo(z);
    c.addVectors(a, z).multiplyScalar(0.5);
    c.y -= sag * 2;
    q.subVectors(z, a).normalize();
    const side = Math.abs(q.y) > 0.8 ? X : Y; // one side for the whole string, or it twists
    for (let i = 0; i < ROWS; i++) {
      // more rings near the ends, where the shape bends most
      const u = i / (ROWS - 1);
      const t = u - Math.sin(u * Math.PI * 2) * 0.09;
      const s = 1 - t;
      p.set(0, 0, 0).addScaledVector(a, s * s).addScaledVector(c, 2 * s * t).addScaledVector(z, t * t);
      q.set(0, 0, 0).addScaledVector(a, -2 * s).addScaledVector(c, 2 * s - 2 * t).addScaledVector(z, 2 * t).normalize();
      n.crossVectors(q, side).normalize();
      b.crossVectors(q, n);
      let r = mid + (ra - mid) * Math.exp(-t * span * 7) + (rz - mid) * Math.exp(-s * span * 7);
      if (bead >= 0) r += mid * 2.2 * Math.exp(-(((t - bead) * span) ** 2) * 160);
      r *= Math.sqrt(Math.min(1, Math.min(i, ROWS - 1 - i) / 1.6 + 0.02)); // round ends, never an open pipe
      for (let j = 0; j < RING; j++, at += 3) {
        const w = (j / RING) * Math.PI * 2;
        const cx = Math.cos(w);
        const sx = Math.sin(w);
        const nx = n.x * cx + b.x * sx;
        const ny = n.y * cx + b.y * sx;
        const nz = n.z * cx + b.z * sx;
        this.pos[at] = p.x + nx * r;
        this.pos[at + 1] = p.y + ny * r;
        this.pos[at + 2] = p.z + nz * r;
        this.nor[at] = nx;
        this.nor[at + 1] = ny;
        this.nor[at + 2] = nz;
      }
    }
  }

  end() {
    const g = this.mesh.geometry;
    this.mesh.visible = this.used > 0;
    g.setDrawRange(0, this.used * (ROWS - 1) * RING * 6);
    if (!this.used) return;
    g.attributes.position.needsUpdate = true;
    g.attributes.normal.needsUpdate = true;
  }
}
