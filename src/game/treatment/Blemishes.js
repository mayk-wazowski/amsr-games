// One Blemish = data + state + its 3D pieces (a raised dome for bumps and the
// strand that comes out). Flat looks (redness, pores, flakes, oil) are drawn by
// SkinOverlay from the same state.

import * as THREE from 'three';
import { underLamp } from './UVLight.js';
import { softLight } from '../character/skinDetail.js';
import { SurfaceAnchor } from './Surface.js';
import { TYPE_CODE } from './SkinOverlay.js';

const _p = new THREE.Vector3();
const _n = new THREE.Vector3();
const _t = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _ax = new THREE.Vector3();

let _domeGeo = null;
// a tight, swollen mound with a broad top that runs out into the skin: what makes it ripe is the color under the skin, not a bead on top
const domeShape = (r) => 0.8 * Math.exp(-((r / 0.82) ** 2.2)) + 0.2 * Math.exp(-((r / 0.42) ** 2));
export function domeGeometry() {
  if (_domeGeo) return _domeGeo;
  const profile = [];
  const N = 26;
  for (let i = N; i >= 0; i--) {
    const r = (i / N) ** 1.15 * 1.5;
    profile.push(new THREE.Vector2(r, domeShape(r)));
  }
  const g = new THREE.LatheGeometry(profile, 44);
  // smooth normals from the shape itself: the ones Lathe makes leave a crease at the top
  const p = g.attributes.position;
  const slope = (r) => (domeShape(r + 0.02) - domeShape(Math.max(0, r - 0.02))) / (0.02 + Math.min(0.02, r));
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const r = Math.hypot(x, z);
    const k = r > 1e-3 ? -slope(r) / r : 0;
    _p.set(x * k, 1, z * k).normalize();
    g.attributes.normal.setXYZ(i, _p.x, _p.y, _p.z);
  }
  _domeGeo = g;
  return g;
}

export function domeMaterial() {
  const u = {
    uSkin: { value: new THREE.Color('#d9a08a') },
    uRed: { value: new THREE.Color('#c4554a') },
    uHead: { value: new THREE.Color('#f2e3b3') },
    uRedAmt: { value: 0.5 },
    uHeadAmt: { value: 1 },
    uHeadStart: { value: 0.6 }, // a small ripe tip on a wide pink mound
    uHL: { value: 0 },
    uCrack: { value: 0 }, // 0..1: the stretched skin splits (the boss in Live)
    uSeed: { value: 0 },
  };
  const mat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff', roughness: 0.5, specularIntensity: 0.55, clearcoat: 0.75, clearcoatRoughness: 0.2, ior: 1.4, envMapIntensity: 0.8, transparent: true,
  });
  mat.onBeforeCompile = (shader) => {
    softLight(shader);
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDome; varying float vDomeW; uniform float uSeed;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          // no two are the same: a little longer one way, and lumpy
          float a = atan(position.z, position.x + 1e-5); float q = length(position.xz);
          float out1 = 1.0 + (0.09 * sin(a * 2.0 + uSeed * 40.0) + 0.05 * sin(a * 3.0 + uSeed * 71.0)) * smoothstep(0.0, 0.5, q);
          transformed.xz *= out1;
          transformed.y *= 1.0 + 0.1 * sin(position.x * 3.1 + uSeed * 19.0) * cos(position.z * 2.7 + uSeed * 33.0);
        }
        vDome = position; vDomeW = length(modelMatrix[0].xyz);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vDome; varying float vDomeW;
uniform vec3 uSkin; uniform vec3 uRed; uniform vec3 uHead; uniform float uRedAmt; uniform float uHeadAmt; uniform float uHeadStart; uniform float uHL; uniform float uSeed; uniform float uCrack;
float domeFoot = 0.0;
float dmHash(vec2 p){ p = fract(p * vec2(0.1031, 0.1137) + 0.37); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
float dmNoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(dmHash(i), dmHash(i + vec2(1.0, 0.0)), f.x), mix(dmHash(i + vec2(0.0, 1.0)), dmHash(i + vec2(1.0)), f.x), f.y); }`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= 1.0 - domeFoot; // no wet shine at the foot, or its edge shows\n#endif')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float vDomeY = vDome.y;
        vec2 dq = vDome.xz + uSeed * 37.0;
        float n1 = dmNoise(dq * 1.7), n2 = dmNoise(dq * 3.9 + 9.0), n3 = dmNoise(dq * 9.0 + 4.0);
        float rr = length(vDome.xz) + (n1 - 0.5) * 0.26 + (n2 - 0.5) * 0.1 + (n3 - 0.5) * 0.03;
        // how far the ripe part reaches, and how thick it lies under the skin
        float reach = (1.0 - uHeadStart) * 1.2;
        float hy = smoothstep(reach + 0.17, reach - 0.15, rr) * uHeadAmt;
        float thick = smoothstep(reach + 0.04, reach * 0.15, rr) * uHeadAmt;
        // skin at the foot, an angry ring around the head, then the ripe head, which shines through a thin skin
        vec3 base = mix(uSkin, uRed, uRedAmt * smoothstep(0.0, 0.6, vDomeY) * (0.8 + 0.35 * n1));
        base = mix(base, uRed * vec3(1.0, 0.62, 0.56), 0.6 * uRedAmt * uHeadAmt * smoothstep(reach + 0.55, reach + 0.05, rr));
        // (darker than cream: under the clinic's lamps cream turns into one bright patch without a shape)
        vec3 pus = mix(uHead * vec3(0.80, 0.50, 0.33), uHead * vec3(0.84, 0.71, 0.55), thick) * (0.86 + 0.2 * n2 + 0.06 * n3);
        // under dark skin it is just as dark on top: bright cream there looks like a lamp
        float tone = clamp(dot(uSkin, vec3(0.3, 0.6, 0.1)) / 0.33, 0.0, 1.0);
        pus *= mix(vec3(0.42, 0.33, 0.25), vec3(1.0), smoothstep(0.05, 1.0, tone));
        diffuseColor.rgb = mix(base, pus, hy * mix(0.5, 0.92, thick));
        // stretched skin over it: fine red threads around the head, tiny pores, and a darker fold at the foot
        float ang = atan(vDome.z, vDome.x + 1e-5);
        float thread = smoothstep(0.045, 0.0, abs(dmNoise(vec2(ang * 3.2 + uSeed * 20.0, length(vDome.xz) * 2.2 + n2 * 0.8)) - 0.5)) * smoothstep(reach - 0.05, reach + 0.25, rr) * smoothstep(1.15, 0.7, rr);
        diffuseColor.rgb *= vec3(1.0) - vec3(0.12, 0.42, 0.4) * thread * uRedAmt * smoothstep(0.004, 0.009, vDomeW);
        float grain = smoothstep(0.66, 0.92, dmNoise(vDome.xz * vDomeW * 2400.0 + uSeed * 9.0));
        diffuseColor.rgb *= 1.0 - 0.13 * grain * (1.0 - 0.75 * thick);
        float fine = dmNoise(vDome.xz * vDomeW * 4300.0 + 3.0) * 0.6 + dmNoise(vDome.zx * vDomeW * 1500.0 + 8.0) * 0.4;
        diffuseColor.rgb *= 0.93 + 0.14 * fine;
        // the pore it grew from: a small dent, sometimes a little darker
        float eye = smoothstep(0.13, 0.03, length(vDome.xz - vec2(fract(uSeed * 7.3) - 0.5, fract(uSeed * 3.1) - 0.5) * 0.3) + (n3 - 0.5) * 0.05);
        diffuseColor.rgb *= vec3(1.0) - vec3(0.2, 0.42, 0.55) * eye * uHeadAmt * 0.35 * step(0.6, fract(uSeed * 5.7)) * step(uHeadStart, 0.7) * step(0.35, uHeadStart);
        if (uCrack > 0.001) {
          // splits that run out from the top, more and wider the weaker it gets: raw red edges, and what is inside shows between them
          float cr = length(vDome.xz);
          float ca = ang + (n1 - 0.5) * 1.5 + (n2 - 0.5) * 0.5;
          float arm = abs(fract(ca * 7.0 / 6.28318 + uSeed) - 0.5) / 3.5 * 3.14159 * max(cr, 0.06); // how far the nearest split is
          float far = uCrack * (0.55 + 0.6 * dmHash(vec2(floor(ca * 7.0 / 6.28318 + uSeed) + 3.0, 5.0)));
          float open = uCrack * 0.055 * smoothstep(far, far * 0.35, cr) * (0.55 + 0.9 * n3);
          float net = abs(dmNoise(vDome.xz * 5.5 + uSeed * 11.0) - 0.5);
          float fineCut = smoothstep(0.035 * uCrack, 0.0, net) * smoothstep(0.35, 0.9, uCrack) * smoothstep(far * 1.1, far * 0.5, cr);
          float raw = max(smoothstep(open + 0.05, open, arm) * step(0.001, open), fineCut);
          float gap = smoothstep(open, open * 0.45, arm) * step(0.004, open);
          diffuseColor.rgb = mix(diffuseColor.rgb, uRed * vec3(0.62, 0.2, 0.18), 0.85 * raw * smoothstep(0.02, 0.2, uCrack));
          diffuseColor.rgb = mix(diffuseColor.rgb, uHead * vec3(0.95, 0.8, 0.55) * mix(0.45, 1.0, tone), gap);
        }
        diffuseColor.rgb *= 1.0 + 0.08 * uHL;
        domeFoot = 1.0 - smoothstep(0.35, 0.75, vDomeY);
        diffuseColor.a *= smoothstep(0.08, 0.6, vDomeY); // the foot melts into the skin, which is already raised there`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.34, hy) + (n3 - 0.5) * 0.06;
        roughnessFactor = mix(roughnessFactor, 0.62, domeFoot);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          // uneven like skin that is stretched over something soft
          vec3 dp = -vViewPosition; vec3 sx = dFdx(dp), sy = dFdy(dp);
          float hh = (n1 * 0.13 + n2 * 0.03 + n3 * 0.006 + (fine - 0.5) * 0.009 - eye * 0.01 * uHeadAmt) * vDomeW;
          vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
          normal = normalize(abs(det) * normal - sign(det) * (dFdx(hh) * r1 + dFdy(hh) * r2));
        }`)
      .replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\n#ifdef USE_CLEARCOAT\nclearcoatNormal = normal;\n#endif')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += uHead * vec3(1.0, 0.8, 0.55) * 0.035 * tone * tone * hy + uRed * 0.035 * tone * uRedAmt * (1.0 - vDomeY);`);
  };
  mat.customProgramCacheKey = () => 'pp-dome-v12';
  underLamp(mat, 'mix(vec3(0.012, 0.002, 0.055) * (0.25 + 1.5 * ppL) + vec3(0.4, 0.05, 0.03) * uRedAmt * vDomeY, vec3(1.3, 0.42, 0.04), hy)');
  mat.userData.u = u;
  return mat;
}

/** Reads the skin colour under a hit from the face texture, if it can. */
export function sampleSkinColor(mesh, hit, out = new THREE.Color()) {
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  out.set(mat?.color || '#d9a08a');
  try {
    const tex = mat?.map;
    const img = tex?.image;
    if (img && hit.uv && (img.width || img.videoWidth)) {
      if (!tex.userData.__ppSample) {
        const w = 256, h = 256;
        const cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        const c = cv.getContext('2d', { willReadFrequently: true });
        c.drawImage(img, 0, 0, w, h);
        tex.userData.__ppSample = { w, h, data: c.getImageData(0, 0, w, h).data };
      }
      const s = tex.userData.__ppSample;
      const uv = hit.uv.clone();
      tex.transformUv?.(uv);
      const x = Math.min(s.w - 1, Math.max(0, Math.floor((((uv.x % 1) + 1) % 1) * s.w)));
      const yv = (((uv.y % 1) + 1) % 1);
      const y = Math.min(s.h - 1, Math.max(0, Math.floor((tex.flipY ? 1 - yv : yv) * s.h)));
      // average a small neighbourhood so a pore or freckle does not decide the colour
      let r = 0, g = 0, b = 0, n = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const xx = Math.min(s.w - 1, Math.max(0, x + dx)), yy = Math.min(s.h - 1, Math.max(0, y + dy));
        const i = (yy * s.w + xx) * 4;
        r += s.data[i]; g += s.data[i + 1]; b += s.data[i + 2]; n++;
      }
      const c = new THREE.Color().setRGB(r / n / 255, g / n / 255, b / n / 255, THREE.SRGBColorSpace);
      out.multiply(c);
    }
  } catch { /* fall back to the material colour */ }
  return out;
}

// A pop leaves an open hole with bits of gunk around it. It stays until the cleanser or serum closes it.
const HOLES = new Set(['whitehead', 'juicyPimple', 'giantPimple', 'bigCyst', 'deepBump', 'milia', 'ingrownHair', 'inflamedSpot', 'blackhead', 'cloggedPore', 'noseCongestion', 'packedNose']);

let _uid = 0;

/** A new spot swells up a little too far, then settles. */
const swell = (g) => (g >= 1 ? 1 : 1 + 2.4 * (g - 1) ** 3 + 1.4 * (g - 1) ** 2);

export class Blemish {
  /** size: how big it is next to an ordinary one of its kind (gifts in Live). mini: a tiny one, gone in one touch. */
  constructor({ def, mesh, hit, scale, areaId, seed, difficulty = 1, fx, size = 0, mini = false }) {
    this.id = `b${++_uid}`;
    this.def = def;
    this.typeId = def.id;
    this.code = TYPE_CODE[def.id] || 1;
    this.areaId = areaId;
    this.seed = seed;
    this.anchor = new SurfaceAnchor(mesh, hit);
    this.mini = mini;
    this.size = size || (mini ? 0.62 : 1);
    this.r = def.radius * scale * this.size * (size ? 1 : def.category === 'bump' ? 0.82 + 0.5 * ((seed * 7.13) % 1) ** 1.6 : 0.85 + 0.3 * ((seed * 7.13) % 1));
    this.restR = this.r / this.anchor.restToWorld;
    this.difficulty = Math.max(1, Math.min(5, def.difficulty + (difficulty - 1) * 0.5));
    this.pos = new THREE.Vector3();
    this.normal = new THREE.Vector3();
    this.anchor.world(this.pos, this.normal);
    // pull direction: one of eight readable angles in the skin's tangent frame
    this.pullAngle = Math.round((seed * 97.3) % 8) * (Math.PI / 4);
    this.pullDir = new THREE.Vector3();
    // state
    this.state = 'active'; // active | working | done
    this.progress = 0;
    this.amount = 1;
    this.redness = def.redness;
    this.swell = 0;
    this.press = 0;
    this.residue = 0;
    this.healed = 0;
    this.selfHeal = 0; // how fast it closes with nobody treating it (per second)
    this.highlight = 0;
    this.emerge = 0;
    this.sew = 0; // 0..1: how far stitches have pulled its hole closed (NeedleTool.js)
    this.popT = -1;
    this.quality = 1;
    this.mistakes = 0;
    this.inspected = false;
    this.workTime = 0;
    this.lean = 0;
    this.by = null; // the viewer who sent it (Live)
    this.grow = 1; // 0..1, spots sent by viewers swell up
    // visuals
    this.dome = null;
    this.strand = null;
    if (def.category === 'bump') {
      const m = domeMaterial();
      const u = m.userData.u;
      sampleSkinColor(mesh, hit, u.uSkin.value);
      const skin = u.uSkin.value;
      const fair = THREE.MathUtils.smoothstep(skin.r * 0.3 + skin.g * 0.6 + skin.b * 0.1, 0.05, 0.26); // sore dark skin is a deep red brown
      u.uRed.value.copy(skin).multiply(new THREE.Color(1.0, 0.55 + 0.1 * (1 - fair), 0.5 + 0.12 * (1 - fair))).lerp(new THREE.Color('#c4554a').multiplyScalar(0.4 + 0.6 * fair), 0.35);
      u.uHead.value.set(def.colors?.head || '#f2e3b3');
      u.uSeed.value = seed % 1;
      if (def.id === 'deepBump') { u.uHeadAmt.value = 0.35; u.uHeadStart.value = 0.8; }
      if (def.id === 'inflamedSpot') { u.uHeadAmt.value = 0.5; u.uHeadStart.value = 0.74; } // sore and red, hardly ripe
      if (def.id === 'milia') { u.uHeadAmt.value = 0.95; u.uHeadStart.value = 0.3; u.uRedAmt.value = 0.1; }
      if (def.id === 'ingrownHair') { u.uHeadAmt.value = 0.2; u.uHeadStart.value = 0.75; }
      this.dome = new THREE.Mesh(domeGeometry(), m);
      this.dome.name = `blemish-${def.id}`;
      this.dome.frustumCulled = false;
      this.domeH = { whitehead: 0.42, deepBump: 0.3, milia: 0.46, ingrownHair: 0.36 }[def.id] || 0.4;
    }
    const content = def.content;
    // what comes out of the others is one long strand of the yard (TreatmentController.squeezeOut), and a rope from a giant one (Paste.js)
    if (content === 'hair' && fx) this.strand = fx.strand(content, 18);
  }

  get done() {
    return this.state === 'done';
  }

  /** Popped, and its hole is still open. */
  get open() {
    return this.state === 'done' && this.healed < 1 && HOLES.has(this.typeId);
  }

  /** The cleanser or serum on the hole: the gunk comes off first, then the hole closes. True when it just closed. */
  care(dt) {
    if (!this.open) return false;
    this.residue = Math.max(0, this.residue - dt * 2.4);
    if (this.residue < 0.35) this.healed = Math.min(1, this.healed + dt * (this.field ? 0.4 : 1.15)); // hundreds of pores take a little longer
    return this.healed >= 1;
  }

  /** 0..1 while it is being treated. */
  get cared() {
    return (1 - this.residue) * 0.3 + this.healed * 0.7;
  }

  /** Tangent pull direction in world space for the current pose. */
  updatePullDir(camera) {
    // tangent frame aligned with the screen so the eight angles read as up/down/left/right
    _ax.set(1, 0, 0).applyQuaternion(camera.quaternion);
    _t.copy(_ax).addScaledVector(this.normal, -_ax.dot(this.normal)).normalize();
    _p.crossVectors(this.normal, _t).normalize();
    this.pullDir.copy(_t).multiplyScalar(Math.cos(this.pullAngle)).addScaledVector(_p, Math.sin(this.pullAngle)).normalize();
  }

  update(dt, time) {
    this.anchor.world(this.pos, this.normal);
    if (this.grow < 1) this.grow = Math.min(1, this.grow + dt * 1.6);
    // it calms down after the pop, and only fully once the hole is closed
    if (this.state === 'done') {
      this.popT += dt;
      this.redness += (this.def.redness * 0.35 * (1 - this.healed) - this.redness) * Math.min(1, dt * 0.8);
      if (!HOLES.has(this.typeId)) this.healed = Math.min(1, this.healed + dt * 0.05);
      else if (this.pasteGone && this.healed < 0.3 && !this.selfHeal) this.healed += dt * 0.16; // a big one is empty: the hole draws together by itself a little
      else if (this.selfHeal) {
        this.residue = Math.max(0, this.residue - dt * this.selfHeal);
        this.healed = Math.min(1, this.healed + dt * this.selfHeal);
      }
    }
    this.press += ((this.state === 'working' ? this.pressTarget || 0 : 0) - this.press) * Math.min(1, dt * 12);
    if (this.cyst) this.cyst.update(dt, time);
    else if (this.dome) {
      const d = this.dome;
      const u = d.material.userData.u;
      let h = this.domeH;
      let rx = 1;
      if (this.state === 'done') {
        // it sinks away and shows the hole
        const k = Math.min(1, Math.max(0, this.popT) / 0.28);
        h *= (1 - k) ** 2;
        rx = 1 - 0.45 * k;
        u.uHeadAmt.value = Math.max(0, u.uHeadAmt.value - dt * 4);
        u.uRedAmt.value = Math.min(1, this.redness * 1.2);
      } else {
        const wob = Math.sin(time * 22 + this.seed * 10) * 0.04 * this.press;
        h *= 1 + 0.55 * this.press + 0.25 * this.swell + wob;
        rx = 1 - 0.16 * this.press;
        u.uRedAmt.value = Math.min(1, this.redness + 0.25 * this.press);
        if (this.def.id === 'whitehead' || this.def.id === 'deepBump') {
          const base = this.def.id === 'deepBump' ? 0.35 : 1;
          u.uHeadAmt.value = Math.min(1, base + this.progress * 0.6 + this.press * 0.2);
          u.uHeadStart.value = this.def.id === 'deepBump' ? 0.8 - this.progress * 0.3 : 0.6 - this.press * 0.24;
        }
      }
      u.uHL.value = this.highlight;
      const R = this.r * swell(this.grow);
      d.visible = h > 0.004 && R > 0;
      _q.setFromUnitVectors(_up, this.normal);
      if (this.lean > 0.001) {
        _ax.crossVectors(this.normal, this.pullDir).normalize();
        _q2.setFromAxisAngle(_ax, this.lean * 0.35);
        _q.premultiply(_q2);
      }
      d.quaternion.copy(_q);
      d.position.copy(this.pos).addScaledVector(this.normal, -R * h * 0.07);
      d.scale.set(R * rx, R * h, R * rx);
      d.updateMatrixWorld();
    }
    // the strand that comes out
    if (this.strand && !this.strand.free) {
      const e = this.emerge;
      if (e <= 0.001 || this.state === 'done') {
        this.strand.mesh.visible = false;
      } else {
        const R = this.r;
        const top = (this.dome ? this.domeH * (1 + 0.55 * this.press) : 0.1) * R * 0.8;
        _p.copy(this.pos).addScaledVector(this.normal, top);
        this.strand.shape(_p, this.normal, this.pullDir, e * R * 5, R * 0.075, R * 0.06, 2.4 * e);
      }
    }
  }

  /** Writes this blemish into the overlay uniform slot i. */
  writeUniforms(overlay, i) {
    if (this.hairs) { this.hairs.writeUniforms(overlay, i); return; }
    const u = overlay.uniforms;
    const r = this.anchor.rest;
    u.uPPA.value[i].set(r.x, r.y, r.z, this.restR * Math.max(0.05, swell(this.grow)));
    u.uPPB.value[i].set(this.code, this.amount, this.redness, this.seed);
    u.uPPC.value[i].set(this.swell + this.press * 0.6, this.residue, this.healed, this.sew ? -this.sew : this.highlight);
  }

  dispose() {
    if (this.out && this.out.state === 'held') this.out.gone = true;
    this.field?.dispose();
    this.hairs?.dispose();
    this.cyst?.dispose();
    this.paste?.dispose();
    this.seam?.dispose();
    if (this.dome) this.dome.material.dispose();
    if (this.strand) {
      this.strand.mesh.removeFromParent();
      this.strand.mesh.geometry.dispose();
      this.strand.mesh.material.dispose();
      this.strand.mesh.dispose(); // where each bead sits: a small buffer of its own
    }
  }
}
