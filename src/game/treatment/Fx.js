// Particle and effect systems for the treatment layer. Everything is pooled and
// allocation-free per frame: droplets, foam bubbles, steam, sparkles and the
// strands that come out of a blemish (sebum, a pearl, a hair or a dark plug).

import * as THREE from 'three';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _v = new THREE.Vector3();
const _c = new THREE.Color();
const _up = new THREE.Vector3(0, 1, 0);

function softSpriteTexture(kind = 'soft') {
  const size = 64;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  if (kind === 'star') {
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      g.moveTo(size / 2, size / 2);
      g.lineTo(size / 2 + Math.cos(a - 0.08) * size * 0.5, size / 2 + Math.sin(a - 0.08) * size * 0.5);
      g.lineTo(size / 2 + Math.cos(a + 0.08) * size * 0.5, size / 2 + Math.sin(a + 0.08) * size * 0.5);
    }
    g.fill();
  } else {
    grad.addColorStop(0, 'rgba(255,255,255,0.85)');
    grad.addColorStop(0.4, 'rgba(255,255,255,0.35)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Billboard points with per-particle size, alpha and colour. */
class PointCloud {
  constructor(max, texture, blending) {
    this.max = max;
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('psize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('palpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: texture }, uScale: { value: 400 } },
      vertexShader: /* glsl */ `
        attribute float psize; attribute float palpha; attribute vec3 color;
        varying float vA; varying vec3 vC; uniform float uScale;
        void main(){ vA = palpha; vC = color; vec4 mv = modelViewMatrix * vec4(position,1.0);
          gl_PointSize = psize * uScale / max(-mv.z, 0.001); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D map; varying float vA; varying vec3 vC;
        void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC * t.rgb, t.a * vA); if (gl_FragColor.a < 0.003) discard; }`,
      transparent: true,
      depthWrite: false,
      blending: blending || THREE.NormalBlending,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.p = Array.from({ length: max }, () => ({ alive: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0, max: 1, size: 0, grow: 0, a: 1, color: new THREE.Color(), drag: 0, rise: 0 }));
    this.cursor = 0;
  }
  spawn(pos, vel, { life = 1, size = 0.01, grow = 0, alpha = 1, color = 0xffffff, drag = 0.5, rise = 0 } = {}) {
    const p = this.p[this.cursor];
    this.cursor = (this.cursor + 1) % this.max;
    p.alive = true;
    p.pos.copy(pos);
    p.vel.copy(vel);
    p.life = 0;
    p.max = life;
    p.size = size;
    p.grow = grow;
    p.a = alpha;
    p.color.set(color);
    p.drag = drag;
    p.rise = rise;
  }
  update(dt) {
    for (let i = 0; i < this.max; i++) {
      const p = this.p[i];
      if (!p.alive) { this.alpha[i] = 0; this.size[i] = 0; continue; }
      p.life += dt;
      if (p.life >= p.max) { p.alive = false; this.alpha[i] = 0; continue; }
      const k = p.life / p.max;
      p.vel.multiplyScalar(Math.max(0, 1 - p.drag * dt));
      p.vel.y += p.rise * dt;
      p.pos.addScaledVector(p.vel, dt);
      this.pos[i * 3] = p.pos.x; this.pos[i * 3 + 1] = p.pos.y; this.pos[i * 3 + 2] = p.pos.z;
      this.col[i * 3] = p.color.r; this.col[i * 3 + 1] = p.color.g; this.col[i * 3 + 2] = p.color.b;
      this.size[i] = p.size * (1 + p.grow * k);
      this.alpha[i] = p.a * Math.sin(Math.PI * Math.min(1, k * 1.15)) ** 0.8;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
    this.geo.attributes.psize.needsUpdate = true;
    this.geo.attributes.palpha.needsUpdate = true;
  }
}

/** Small glossy blobs that fly, fall and shrink (droplets, flecks, suction bits). */
class Droplets {
  constructor(max, quality) {
    this.max = max;
    const seg = quality === 'low' ? 6 : 10;
    this.mesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, seg, Math.max(4, seg - 2)),
      new THREE.MeshPhysicalMaterial({ roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.15, sheen: 0.2 }),
      max,
    );
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = max;
    for (let i = 0; i < max; i++) this.mesh.setColorAt(i, _c.set(0xffffff));
    this.p = Array.from({ length: max }, () => ({ alive: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), r: 0, life: 0, max: 1, gravity: 0, attract: null, stretch: 0 }));
    this.cursor = 0;
    this.hideAll();
  }
  hideAll() {
    _m.makeScale(0, 0, 0);
    for (let i = 0; i < this.max; i++) this.mesh.setMatrixAt(i, _m);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  spawn(pos, vel, { r = 0.0006, life = 0.8, color = 0xf2e3b3, gravity = -0.35, attract = null, stretch = 0.6 } = {}) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    const p = this.p[i];
    p.alive = true;
    p.pos.copy(pos);
    p.vel.copy(vel);
    p.r = r;
    p.life = 0;
    p.max = life;
    p.gravity = gravity;
    p.attract = attract; // Vector3 ref, pulled into it (vacuum)
    p.stretch = stretch;
    this.mesh.setColorAt(i, _c.set(color));
    this.mesh.instanceColor.needsUpdate = true;
  }
  update(dt) {
    for (let i = 0; i < this.max; i++) {
      const p = this.p[i];
      if (!p.alive) continue;
      p.life += dt;
      if (p.life >= p.max) {
        p.alive = false;
        _m.makeScale(0, 0, 0);
        this.mesh.setMatrixAt(i, _m);
        continue;
      }
      if (p.attract) {
        _v.subVectors(p.attract, p.pos);
        const d = _v.length();
        p.vel.addScaledVector(_v.normalize(), 3.5 * dt).multiplyScalar(Math.max(0, 1 - 4 * dt));
        if (d < p.r * 2) p.life = p.max;
      } else {
        p.vel.y += p.gravity * dt;
        p.vel.multiplyScalar(Math.max(0, 1 - 1.2 * dt));
      }
      p.pos.addScaledVector(p.vel, dt);
      const k = p.life / p.max;
      const sc = p.r * (1 - k * k);
      const sp = p.vel.length();
      const st = 1 + Math.min(1.5, sp * 25) * p.stretch;
      if (sp > 1e-5) _q.setFromUnitVectors(_up, _v.copy(p.vel).divideScalar(sp));
      else _q.identity();
      _s.set(sc / Math.sqrt(st), sc * st, sc / Math.sqrt(st));
      _m.compose(p.pos, _q, _s);
      this.mesh.setMatrixAt(i, _m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Foam bubbles that cling to the skin, wobble, then pop. */
class Bubbles {
  constructor(max, quality) {
    this.max = max;
    const seg = quality === 'low' ? 8 : 12;
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.5, emissive: 0x9aa2ac, emissiveIntensity: 0.35,
      clearcoat: 1, clearcoatRoughness: 0.05, iridescence: quality === 'low' ? 0 : 0.6,
      iridescenceIOR: 1.3, depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, seg, seg - 3), mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.p = Array.from({ length: max }, () => ({ alive: false, pos: new THREE.Vector3(), n: new THREE.Vector3(), r: 0, life: 0, max: 1, ph: 0, drift: new THREE.Vector3() }));
    this.cursor = 0;
    _m.makeScale(0, 0, 0);
    for (let i = 0; i < max; i++) this.mesh.setMatrixAt(i, _m);
  }
  spawn(pos, normal, r, life = 2, drift) {
    const p = this.p[this.cursor];
    this.cursor = (this.cursor + 1) % this.max;
    p.alive = true;
    p.pos.copy(pos).addScaledVector(normal, r * 0.55);
    p.n.copy(normal);
    p.r = r;
    p.life = 0;
    p.max = life;
    p.ph = Math.random() * 10;
    p.drift.copy(drift || _v.set(0, 0, 0));
  }
  popAll(spread = 0.6) {
    for (const p of this.p) if (p.alive) p.max = Math.min(p.max, p.life + 0.05 + Math.random() * spread);
  }
  update(dt) {
    for (let i = 0; i < this.max; i++) {
      const p = this.p[i];
      if (!p.alive) continue;
      p.life += dt;
      if (p.life >= p.max) {
        p.alive = false;
        _m.makeScale(0, 0, 0);
        this.mesh.setMatrixAt(i, _m);
        continue;
      }
      p.pos.addScaledVector(p.drift, dt);
      const k = p.life / p.max;
      const grow = Math.min(1, p.life * 6);
      const popK = k > 0.92 ? 1 + (k - 0.92) * 6 : 1;
      const wob = 1 + 0.06 * Math.sin(p.ph + p.life * 9);
      const sc = p.r * grow * popK * (k > 0.97 ? 0 : 1);
      _s.set(sc * wob, sc / wob, sc * wob);
      _q.setFromUnitVectors(_up, p.n);
      _m.compose(p.pos, _q, _s);
      this.mesh.setMatrixAt(i, _m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** A chain of overlapping spheres that grows out of the skin and can break off. */
export class Strand {
  constructor(n, material, quality) {
    this.n = n;
    const seg = quality === 'low' ? 8 : 14;
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, seg, Math.max(6, seg - 4)), material, n);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.pts = Array.from({ length: n }, () => new THREE.Vector3());
    this.free = false;
    this.vel = new THREE.Vector3();
    this.spin = new THREE.Vector3();
    this.life = 0;
    this.offset = new THREE.Vector3();
    this.shrink = 1;
  }
  /**
   * Lay the chain along a curl starting at `base` along `normal`.
   * len: length, r0/r1: radius at base/tip, curlDir: tangent the strand bends toward.
   */
  shape(base, normal, curlDir, len, r0, r1, curl = 0.9, wobble = 0) {
    if (len <= 1e-6) { this.mesh.visible = false; return; }
    this.mesh.visible = true;
    const n = this.n;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const s = t * len;
      const bend = curl * t * t;
      const p = this.pts[i];
      p.copy(base).addScaledVector(normal, s * Math.cos(bend)).addScaledVector(curlDir, s * Math.sin(bend) * 0.9);
      if (wobble) p.addScaledVector(curlDir, Math.sin(t * 9 + wobble) * len * 0.02);
      const r = (r0 + (r1 - r0) * t) * (t < 0.15 ? 0.85 + t : 1);
      _s.setScalar(r * this.shrink);
      _m.compose(p, _q.identity(), _s);
      this.mesh.setMatrixAt(i, _m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  /** Break free and fly; the chain keeps its shape and tumbles. */
  release(vel) {
    this.free = true;
    this.vel.copy(vel);
    this.life = 0;
    this.shrink = 1;
    this.mesh.geometry.computeBoundingSphere();
  }
  update(dt, attract) {
    if (!this.free) return false;
    this.life += dt;
    if (attract) {
      _v.subVectors(attract, this.pts[this.n >> 1]);
      this.vel.addScaledVector(_v.normalize(), 3 * dt).multiplyScalar(Math.max(0, 1 - 3 * dt));
      this.shrink = Math.max(0, 1 - this.life * 2.2);
    } else {
      this.vel.y -= 0.35 * dt;
      this.shrink = this.life < 0.5 ? 1 : Math.max(0, 1 - (this.life - 0.5) * 2.5);
    }
    for (let i = 0; i < this.n; i++) {
      const p = this.pts[i];
      p.addScaledVector(this.vel, dt * (1 - 0.15 * (i / this.n)));
      this.mesh.getMatrixAt(i, _m);
      _m.decompose(_v, _q, _s);
      _s.multiplyScalar(this.shrink > 0 ? Math.min(1, this.shrink / Math.max(1e-4, this.prevShrink || 1)) : 0);
      _m.compose(p, _q, _s);
      this.mesh.setMatrixAt(i, _m);
    }
    this.prevShrink = this.shrink;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.shrink <= 0.001 || this.life > 3) {
      this.mesh.visible = false;
      this.free = false;
      this.prevShrink = 1;
      return true; // finished
    }
    return false;
  }
}

export const CONTENT_MATERIALS = {
  sebum: () => new THREE.MeshPhysicalMaterial({ color: '#efe2b6', roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.2, sheen: 0.5, sheenColor: new THREE.Color('#fff3d0'), emissive: new THREE.Color('#3a2a10'), emissiveIntensity: 0.12 }),
  pearl: () => new THREE.MeshPhysicalMaterial({ color: '#fffaf0', roughness: 0.35, clearcoat: 1, sheen: 0.8, sheenColor: new THREE.Color('#ffffff'), emissive: new THREE.Color('#40382a'), emissiveIntensity: 0.15 }),
  hair: () => new THREE.MeshStandardMaterial({ color: '#2b1d16', roughness: 0.45 }),
  plug: () => new THREE.MeshPhysicalMaterial({ color: '#3a2b1f', roughness: 0.4, clearcoat: 0.5, sheen: 0.3, sheenColor: new THREE.Color('#d9c08a') }),
};

export class FxSystem {
  constructor(quality = 'high') {
    this.quality = quality;
    this.group = new THREE.Group();
    this.group.name = 'TreatmentFx';
    const lo = quality === 'low';
    this.droplets = new Droplets(lo ? 90 : 220, quality);
    this.bubbles = new Bubbles(lo ? 90 : 260, quality);
    this.steamTex = softSpriteTexture('soft');
    this.starTex = softSpriteTexture('star');
    this.steam = new PointCloud(lo ? 60 : 160, this.steamTex, THREE.NormalBlending);
    this.sparkles = new PointCloud(lo ? 60 : 140, this.starTex, THREE.AdditiveBlending);
    this.group.add(this.droplets.mesh, this.bubbles.mesh, this.steam.points, this.sparkles.points);
    this.strandPool = [];
    this.flying = [];
  }
  setViewportHeight(h, fov) {
    const s = h / (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2));
    this.steam.mat.uniforms.uScale.value = s;
    this.sparkles.mat.uniforms.uScale.value = s;
  }
  strand(kind, n) {
    const s = new Strand(n, CONTENT_MATERIALS[kind] ? CONTENT_MATERIALS[kind]() : CONTENT_MATERIALS.sebum(), this.quality);
    this.group.add(s.mesh);
    return s;
  }
  fling(strand, vel, attract = null) {
    strand.release(vel);
    this.flying.push({ strand, attract });
  }
  burst(pos, normal, { count = 10, color = 0xf2e3b3, speed = 0.09, r = 0.0006, spread = 0.8, gravity = -0.4, life = 0.9 } = {}) {
    const lo = this.quality === 'low';
    const n = lo ? Math.ceil(count / 2) : count;
    for (let i = 0; i < n; i++) {
      _v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(spread * 2).add(normal).normalize();
      _v.multiplyScalar(speed * (0.4 + Math.random() * 0.8));
      this.droplets.spawn(pos, _v, { r: r * (0.5 + Math.random()), life: life * (0.6 + Math.random() * 0.6), color, gravity });
    }
  }
  sparkle(pos, normal, count = 14, radius = 0.01, color = 0xfff6e0) {
    const n = this.quality === 'low' ? Math.ceil(count / 2) : count;
    for (let i = 0; i < n; i++) {
      _v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(radius * 2);
      const p = _s.copy(pos).add(_v).addScaledVector(normal, radius * 0.3);
      this.sparkles.spawn(p, _v.copy(normal).multiplyScalar(0.01 + Math.random() * 0.02), {
        // small spots get small sparkles, or they hide the pop
        life: 0.4 + Math.random() * 0.6, size: (0.0012 + 0.0042 * Math.random() ** 2) * Math.min(1, 0.3 + radius * 45), alpha: 0.8, color, drag: 2,
      });
    }
  }
  puffSteam(pos, normal, amount = 1, spread = 0.03) {
    const n = Math.max(1, Math.round(amount * (this.quality === 'low' ? 1 : 2)));
    for (let i = 0; i < n; i++) {
      _v.set(Math.random() - 0.5, Math.random() * 0.3, Math.random() - 0.5).multiplyScalar(spread);
      const p = _s.copy(pos).add(_v);
      _v.copy(normal).multiplyScalar(0.012);
      _v.y += 0.018;
      this.steam.spawn(p, _v, {
        life: 1.4 + Math.random(), size: 0.018 + Math.random() * 0.012, grow: 1.6, alpha: 0.22, color: 0xffffff, drag: 0.6, rise: 0.012,
      });
    }
  }
  update(dt) {
    this.droplets.update(dt);
    this.bubbles.update(dt);
    this.steam.update(dt);
    this.sparkles.update(dt);
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const f = this.flying[i];
      if (f.strand.update(dt, f.attract)) {
        this.flying.splice(i, 1);
        if (f.onDone) f.onDone();
      }
    }
  }
  dispose() {
    this.group.traverse((o) => {
      o.dispose?.(); // the places of the copies
      o.geometry?.dispose?.();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
    });
    this.steamTex.dispose();
    this.starTex.dispose();
  }
}
