// The UV lamp: a round violet light that follows the pointer. Oil and clogged pores glow orange in it,
// blood goes nearly black. It only changes how things look, every tool keeps working under it.
//
// All shaders are built with the lamp in them (switched off by a number), so turning it on never has
// to build a new one, which would hold the picture still for a moment.

import * as THREE from 'three';
import { uvLamp } from './store.js';

export const UV_UNIFORMS = {
  uPPU: { value: new THREE.Vector4(0, 0, -1, 1) }, // middle in view space, radius
  uPPV: { value: 0 }, // how bright, 0 = off
};

export const UV_GLSL = /* glsl */ `
uniform vec4 uPPU;
uniform float uPPV;
float ppLamp(vec3 viewPos){
  float t = clamp((length(viewPos - uPPU.xyz) / uPPU.w - 0.62) / 0.38, 0.0, 1.0);
  return uPPV * (1.0 - t * t * (3.0 - 2.0 * t));
}
`;

/** Lets a material react to the lamp. glow: GLSL for the light it gives off itself (0..1 colour). */
export function underLamp(mat, glow) {
  const prev = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey;
  mat.onBeforeCompile = function onBeforeCompile(shader, renderer) {
    prev?.call(this, shader, renderer);
    Object.assign(shader.uniforms, UV_UNIFORMS);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${UV_GLSL}\nvoid main() {`)
      .replace('#include <lights_physical_fragment>', `
if (uPPV > 0.001) {
  float ppK = ppLamp(-vViewPosition);
  float ppL = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
  vec3 ppOwn = ${glow};
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.026, 0.008, 0.1) * (0.2 + ppL), ppK * 0.97);
  totalEmissiveRadiance = mix(totalEmissiveRadiance, ppOwn, ppK);
}
#include <lights_physical_fragment>`);
  };
  const own = Object.hasOwn(mat, 'customProgramCacheKey');
  mat.customProgramCacheKey = function cacheKey() { return `${own ? key.call(this) : 'plain'}|pp-lamp-v1|${glow}`; };
  return mat;
}

const _v = new THREE.Vector3();

export class UVLight {
  constructor(ctx) {
    this.ctx = ctx;
    this.at = null; // world
    UV_UNIFORMS.uPPV.value = 0;
  }

  update(dt) {
    const u = UV_UNIFORMS;
    const { ctx } = this;
    const to = uvLamp.on ? 1 : 0;
    u.uPPV.value += (to - u.uPPV.value) * Math.min(1, dt * 9);
    if (!uvLamp.on && u.uPPV.value < 0.01) { u.uPPV.value = 0; this.at = null; return; }
    const spot = ctx.hit?.point;
    if (!this.at) this.at = (spot || ctx.blemishes.find((b) => !b.done)?.pos || ctx.faceMesh.getWorldPosition(_v)).clone();
    else if (spot) this.at.lerp(spot, Math.min(1, dt * 14));
    _v.copy(this.at).applyMatrix4(ctx.camera.matrixWorldInverse);
    // wide enough for the whole nose, smaller up close so its edge can still be seen
    const r = Math.min(0.034 * ctx.scale, -_v.z * 0.2);
    u.uPPU.value.set(_v.x, _v.y, _v.z, Math.max(r, 1e-4));
  }

  dispose() {
    UV_UNIFORMS.uPPV.value = 0;
  }
}
