// The lancet for a big cyst (Cyst.js). Works like the other tools: down() takes the press when it starts on
// something the tool can treat, move() gets the drag, up() ends it, update(dt) runs every frame.
// Fictional and cosmetic: a game interaction, not instructions.

import * as THREE from 'three';
import { haptic } from '../treatment/sfx.js';

const _p = new THREE.Vector3();
const _plane = new THREE.Plane();
const UP = new THREE.Vector3(0, 1, 0);

const steel = () => new THREE.MeshPhysicalMaterial({ color: '#dfe3e8', metalness: 0.9, roughness: 0.2, clearcoat: 0.5 });
const satin = (c, r = 0.4) => new THREE.MeshPhysicalMaterial({ color: c, roughness: r, clearcoat: 0.5, clearcoatRoughness: 0.3 });

/** Puts a mesh made along +Y at `from`, pointing along dir. */
function along(mesh, from, dir, len) {
  mesh.quaternion.setFromUnitVectors(UP, dir);
  mesh.position.copy(from).addScaledVector(dir, len / 2);
  return mesh;
}

/* ------------------------------------------------------------------ the lancet */

export function makeLancet() {
  const g = new THREE.Group();
  g.name = 'LancetTool';
  const dir = new THREE.Vector3(0, Math.sin(0.72), -Math.cos(0.72));
  const at = (d) => new THREE.Vector3().addScaledVector(dir, d);
  const metal = steel();
  // a small leaf-shaped tip on a thin neck
  const leaf = new THREE.SphereGeometry(1, 14, 12);
  leaf.scale(0.00085, 0.0036, 0.00022);
  const lp = leaf.attributes.position;
  for (let i = 0; i < lp.count; i++) { const k = lp.getY(i) / 0.0036; lp.setX(i, lp.getX(i) * (k < 0 ? 1 - 0.35 * k * k : 1 - 0.5 * k * k)); }
  leaf.computeVertexNormals();
  g.add(
    along(new THREE.Mesh(leaf, metal), at(0), dir, 0.0068),
    along(new THREE.Mesh(new THREE.CylinderGeometry(0.0006, 0.00045, 0.009, 10), metal), at(0.0055), dir, 0.009),
    along(new THREE.Mesh(new THREE.CylinderGeometry(0.0021, 0.0008, 0.007, 18), metal), at(0.014), dir, 0.007),
    along(new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0022, 0.022, 18), satin('#8fd3c8')), at(0.021), dir, 0.022),
    along(new THREE.Mesh(new THREE.CylinderGeometry(0.0021, 0.0025, 0.05, 18), satin('#f4f1ea')), at(0.043), dir, 0.05),
  );
  for (let i = 0; i < 4; i++) g.add(along(new THREE.Mesh(new THREE.TorusGeometry(0.00238, 0.00022, 6, 20).rotateX(Math.PI / 2), satin('#5fb3a6')), at(0.024 + i * 0.0045), dir, 0));
  g.userData.parts = {};
  g.userData.iconFat = 1.9;
  return g;
}

export class LancetTool {
  constructor(ctx) {
    this.ctx = ctx;
    this.id = 'lancet';
    this.grab = null; // { b, tip }: while it cuts, the tool in hand rests on the line
  }

  down() {
    const { ctx } = this;
    const b = ctx.hover;
    if (!b || b.done || b.cyst?.step !== 'cut') {
      if (b && !b.done) ctx.wrongTool(b);
      return false;
    }
    b.state = 'working';
    b.inspected = true;
    ctx.startWork(b);
    this.grab = { b, tip: new THREE.Vector3(), still: 0, heard: 0, k: 0 };
    this.follow(0);
    ctx.sfx.play('skinPrick', { volume: 0.5, gap: 120 });
    return true;
  }

  move() {}

  /** Where the pointer is along the dotted line, on a plane through the top of the bump. */
  where() {
    const { ctx, grab } = this;
    const c = grab.b.cyst;
    _plane.setFromNormalAndCoplanarPoint(grab.b.normal, c.top(_p));
    return ctx.raycaster.ray.intersectPlane(_plane, _p) ? c.along(_p) : null;
  }

  follow(dt) {
    const { ctx, grab } = this;
    const { b } = grab;
    const c = b.cyst;
    const at = this.where();
    if (!at) return;
    const k = Math.max(-1, Math.min(1, at.k));
    if (!c.cut) {
      // it starts at the end that is nearer
      const from = k < -0.35 ? -1 : k > 0.35 ? 1 : k;
      c.cut = [from, from];
      grab.k = from;
    }
    const moved = Math.abs(k - (grab.last ?? k));
    grab.last = k;
    grab.still = moved > 0.004 ? 0 : grab.still + dt;
    let to = k;
    let speed = 2.4;
    if (at.off > 0.7) to = grab.k; // off the line: it waits
    else if (grab.still > 0.45) {
      // only holding: it goes on slowly by itself, to the end that is left
      to = c.cut[1] < 0.97 && (c.cut[0] <= -0.97 || grab.k >= 0) ? 1 : c.cut[0] > -0.97 ? -1 : 1;
      speed = 0.55;
    }
    const before = c.cut[1] - c.cut[0];
    grab.k += Math.max(-speed * dt, Math.min(speed * dt, to - grab.k));
    c.cut[0] = Math.min(c.cut[0], grab.k);
    c.cut[1] = Math.max(c.cut[1], grab.k);
    const len = c.cut[1] - c.cut[0];
    c.wantGape = 0.05 + 0.1 * (len / 2);
    c.within(len / 2);
    c.onLine(grab.k, grab.tip);
    if (len > before + 1e-4) {
      grab.heard += len - before;
      if (grab.heard > 0.13) { grab.heard = 0; ctx.sfx.play('cystCut', { volume: 0.6, rate: 0.92 + 0.12 * len + Math.random() * 0.06, gap: 45 }); }
    }
    if (c.cut[0] <= -0.94 && c.cut[1] >= 0.94) {
      this.grab = null;
      b.state = 'active';
      haptic(16);
      c.opened();
    }
  }

  up() {
    const g = this.grab;
    this.grab = null;
    if (g && !g.b.done) g.b.state = 'active';
  }

  release() {
    this.up();
  }

  update(dt) {
    if (!this.grab) return;
    if (this.grab.b.done || this.grab.b.gone) { this.up(); return; }
    this.follow(dt);
  }
}
