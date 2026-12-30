// What makes the skin look like skin up close: real pores and fine lines, an oily shine in the middle
// of the face, uneven color, and light that goes a little way into the skin and comes back red.
//
// Every face uses one small texture (textures/make_skin_detail.py). It is laid on in millimetres and not with
// the face's own picture layout, so pores have the same true size on every face. How strong each effect is at a
// place on the face is worked out once per face and kept on its points (`ppZone`), which costs nothing to draw.

import * as THREE from 'three';
import { assetUrl } from '../../app/assetUrl.js';
import { sensitiveZones } from '../treatment/sensitive.js';
import { isEyeUv } from './eyelids.js';
import { sampleSkinColor } from '../treatment/Blemishes.js';

const TILE = 0.02; // metres that the texture covers

const detail = { value: null };
const ready = { value: 0 }; // plain skin until the texture has arrived
function detailTexture() {
  if (detail.value) return detail;
  const t = new THREE.TextureLoader().load(assetUrl('assets/textures/skin_detail.webp'), () => { ready.value = 1; }, undefined, () => {});
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 4;
  t.flipY = false;
  detail.value = t;
  return detail;
}

const PARS = /* glsl */ `
uniform sampler2D uSkinTex;
uniform float uSkinOn;
varying vec4 vPPZone;  // pores, oil, redness, open to the light (0 = inside a nostril)
varying vec3 vSkinP;
varying vec3 vSkinN;
varying float vLidFold;
varying vec4 vLid;     // color of the closed eyelid, and how much of this is lid
uniform mat3 normalMatrix;
vec3 skinG = vec3(0.0);
vec3 skinSoftN = vec3(0.0, 0.0, 1.0);
float skinCav = 0.0;
float skinBlotch = 0.0;
float skinNear = 0.0;
float skinHash(vec3 p) { p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float skinNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(skinHash(i), skinHash(i + vec3(1, 0, 0)), f.x), mix(skinHash(i + vec3(0, 1, 0)), skinHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(skinHash(i + vec3(0, 0, 1)), skinHash(i + vec3(1, 0, 1)), f.x), mix(skinHash(i + vec3(0, 1, 1)), skinHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
// slope (xyz) and depth of the pores (w), looked at from the three sides
vec4 skinSample(vec3 p, vec3 w) {
  vec3 a = texture2D(uSkinTex, p.zy).xyz; vec3 b = texture2D(uSkinTex, p.xz + 0.37).xyz; vec3 c = texture2D(uSkinTex, p.xy + 0.71).xyz;
  a.xy = (a.xy - 0.502) * 1.6; b.xy = (b.xy - 0.502) * 1.6; c.xy = (c.xy - 0.502) * 1.6;
  return vec4(w.x * vec3(0.0, a.y, a.x) + w.y * vec3(b.x, 0.0, b.y) + w.z * vec3(c.x, c.y, 0.0), dot(w, vec3(a.z, b.z, c.z)));
}
`;

const COLOR = /* glsl */ `
{
  // closing the eye stretches the face's picture, so the lid has a smooth color of its own, with a soft crease above it
  float lid = smoothstep(0.05, 0.7, vLid.a);
  diffuseColor.rgb = mix(diffuseColor.rgb, vLid.rgb * diffuse * 1.12, 0.74 * lid + 0.26 * smoothstep(1.0, 1.6, vLid.a));
  diffuseColor.rgb *= 1.0 - vec3(0.17, 0.27, 0.29) * clamp(vLidFold, 0.0, 2.2);
  // thin skin: small veins and a little unevenness show through
  diffuseColor.rgb *= 1.0 + lid * (skinNoise(vSkinP * vec3(3.0, 9.0, 6.0)) - 0.5) * vec3(0.05, 0.12, 0.1);
  vec3 n = normalize(vSkinN);
  vec3 w = n * n; w *= w; w /= w.x + w.y + w.z;
  vec4 fine = skinSample(vSkinP, w);
  #ifdef SKIN_FULL
    // the nose has bigger pores than the cheeks
    vec4 wide = skinSample(vSkinP * 0.62 + 0.13, w);
    fine = mix(fine, wide, 0.08 + 0.54 * smoothstep(0.6, 1.15, vPPZone.x));
    skinBlotch = skinNoise(vSkinP * 5.5) * 0.6 + skinNoise(vSkinP * 17.0 + 4.0) * 0.4 - 0.5;
  #endif
  // very close, the photo of the face runs out of detail and turns soft: the real pores take over from it
  #ifdef USE_NORMALMAP
    vec2 px = vNormalMapUv * vec2(textureSize(normalMap, 0));
    skinNear = 1.0 - smoothstep(0.25, 0.85, max(length(dFdx(px)), length(dFdy(px))));
  #endif
  float k = vPPZone.x * uSkinOn * (1.0 - 0.5 * lid) * (1.0 + 0.15 * skinNear);
  skinG = (fine.xyz - n * dot(fine.xyz, n)) * k;
  skinCav = fine.w * min(k, 1.0);
  // blood under the skin shows in patches, most on the nose and cheeks; pores are darker
  #ifdef SKIN_FULL
    // a freckle or a tiny mark here and there, never two alike
    vec3 q = vSkinP * 3.1; vec3 c0 = floor(q); float h = skinHash(c0 + 0.5);
    vec3 at = vec3(h, fract(h * 57.3), fract(h * 131.7)) * 0.5 + 0.25;
    float dot0 = 1.0 - smoothstep(0.04, 0.09 + 0.16 * fract(h * 311.0), length(fract(q) - at));
    diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.80, 0.66, 0.56), vec3(1.0, 0.76, 0.72), step(0.5, fract(h * 23.0))), dot0 * step(0.25, fract(h * 7.7)) * 0.75 * min(k, 1.0) * (1.0 - lid));
  #endif
  float red = clamp(vPPZone.z * (0.75 + 1.3 * skinBlotch), 0.0, 1.0);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(1.05, 0.80, 0.77), red);
  diffuseColor.rgb *= 1.0 + 0.16 * skinBlotch * vec3(0.55, 0.95, 1.1) * min(k, 1.0);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.70, 0.50, 0.44), skinCav * (0.52 + 0.06 * skinNear));
  diffuseColor.rgb *= mix(vec3(0.10, 0.03, 0.028), vec3(1.0), vPPZone.w);
}
`;

// a coat of oil that is thickest in the middle of the face and lies in patches
const ROUGH = /* glsl */ `
{
  float oil = vPPZone.y * (0.8 + 0.7 * skinBlotch);
  roughnessFactor = clamp(roughnessFactor + 0.16 * skinCav - 0.13 * oil, 0.1, 1.0);
}
`;

const NORMAL = /* glsl */ `
normal = normalize(mix(normal, nonPerturbedNormal, max(smoothstep(0.05, 0.6, vLid.a), 0.6 * skinNear)));
skinSoftN = normal;
normal = normalize(normal - normalMatrix * skinG / length(normalMatrix[0]) * faceDirection);
#ifdef USE_CLEARCOAT
  clearcoatNormal = normalize(mix(skinSoftN, normal, 0.55));
#endif
`;

const COAT = /* glsl */ `
#ifdef USE_CLEARCOAT
  material.clearcoat *= vPPZone.y * (0.85 + 0.6 * skinBlotch) * (1.0 - 0.7 * skinCav);
#endif
`;

const LIGHT = /* glsl */ `
// The edge of a shadow on skin is red: red light travels furthest under the surface.
vec3 skinShadow(float s) { return pow(vec3(max(s, 1e-4)), vec3(0.55, 1.0, 1.15)); }
void RE_Direct_Skin(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  float nl = dot(geometryNormal, directLight.direction);
  float soft = dot(skinSoftN, directLight.direction);
  float hard = saturate(nl);
  #ifdef USE_CLEARCOAT
    clearcoatSpecularDirect += saturate(dot(geometryClearcoatNormal, directLight.direction)) * directLight.color * BRDF_GGX_Clearcoat(directLight.direction, geometryViewDir, geometryClearcoatNormal, material);
  #endif
  reflectedLight.directSpecular += hard * directLight.color * BRDF_GGX(directLight.direction, geometryViewDir, geometryNormal, material) * (1.0 - 0.6 * skinCav);
  // bumps are softer in red than in blue, and light reaches a little past the edge
  vec3 around = vec3(0.24, 0.09, 0.06);
  vec3 lit = saturate((mix(vec3(nl), vec3(soft), vec3(0.62, 0.3, 0.2)) + around) / (1.0 + around));
  reflectedLight.directDiffuse += lit * directLight.color * BRDF_Lambert(material.diffuseColor);
}
#undef RE_Direct
#define RE_Direct RE_Direct_Skin
`;

const softShadows = () => THREE.ShaderChunk.lights_fragment_begin.replace(/directLight\.color \*= (\( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap[^;]*);/g, 'directLight.color *= skinShadow($1);');

/** The same soft light for things that sit in the skin, such as pimples, so that they don't stand out from it. Call it in onBeforeCompile. */
export function softLight(shader) {
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <lights_physical_pars_fragment>', () => `#include <lights_physical_pars_fragment>\nvec3 skinSoftN; const float skinCav = 0.0;\n${LIGHT}`)
    .replace('#include <lights_fragment_begin>', () => `skinSoftN = normal;\n${softShadows()}`);
}

const SHADE = /* glsl */ `
reflectedLight.indirectSpecular *= (1.0 - 0.55 * skinCav) * vPPZone.w;
reflectedLight.directSpecular *= vPPZone.w;
#ifdef USE_CLEARCOAT
  clearcoatSpecularIndirect *= vPPZone.w;
#endif
`;

const put = (s, find, text) => {
  if (!s.includes(find)) console.warn('[skin] missing', find);
  return s.replace(find, () => text);
};

/** Adds the skin to a standard or physical material. Other patches may be put on top of it later. */
export function addSkinDetail(mat, full) {
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey;
  mat.onBeforeCompile = function onBeforeCompile(shader, renderer) {
    prev?.call(this, shader, renderer);
    shader.uniforms.uSkinTex = detailTexture();
    shader.uniforms.uSkinOn = ready;
    shader.uniforms.uSkinScale = mat.userData.skinScale;
    const lid = mat.userData.lid; // the number of the "eyesClosed" shape, on faces that have it
    let v = shader.vertexShader;
    v = put(v, '#include <common>', '#include <common>\nattribute vec4 ppZone;\nuniform float uSkinScale;\nvarying vec4 vPPZone;\nvarying vec3 vSkinP;\nvarying vec3 vSkinN;\nvarying vec4 vLid;\nvarying float vLidFold;' + (lid >= 0 ? '\nattribute vec4 ppLid;\nattribute vec4 ppLidSkin;' : ''));
    v = put(v, '#include <begin_vertex>', '#include <begin_vertex>\nvPPZone = ppZone; vSkinP = position * uSkinScale; vSkinN = normal; vLid = vec4(0.0); vLidFold = 0.0;' + (lid >= 0 ? `\n#ifdef USE_MORPHTARGETS\nvLid = vec4(ppLidSkin.rgb, ppLidSkin.a * clamp(morphTargetInfluences[${lid}], 0.0, 1.0)); vLidFold = ppLid.w * clamp(morphTargetInfluences[${lid}], 0.0, 1.0);\n#endif` : ''));
    // ppLid: the way the skin faces when the eye is closed
    if (lid >= 0) v = put(v, '#include <morphnormal_vertex>', `#include <morphnormal_vertex>
      #ifdef USE_MORPHTARGETS
        if (dot(ppLid.xyz, ppLid.xyz) > 0.1) objectNormal = normalize(mix(objectNormal, ppLid.xyz, clamp(morphTargetInfluences[${lid}], 0.0, 1.0)));
      #endif`);
    shader.vertexShader = v;
    let f = shader.fragmentShader;
    const chunk = THREE.ShaderChunk;
    f = put(f, '#include <common>', `#include <common>\n${full ? '#define SKIN_FULL' : ''}\n${PARS}`);
    f = put(f, '#include <map_fragment>', `${chunk.map_fragment}\n${COLOR}`);
    f = put(f, '#include <metalnessmap_fragment>', `${ROUGH}\n#include <metalnessmap_fragment>`);
    f = put(f, '#include <clearcoat_normal_fragment_begin>', `#include <clearcoat_normal_fragment_begin>\n${NORMAL}`);
    f = put(f, '#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n${COAT}`);
    f = put(f, '#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${LIGHT}`);
    f = put(f, '#include <lights_fragment_begin>', softShadows());
    f = put(f, '#include <aomap_fragment>', `#include <aomap_fragment>\n${SHADE}`);
    shader.fragmentShader = f;
  };
  mat.userData.skinScale = { value: 1 / TILE };
  mat.customProgramCacheKey = function key() {
    return `${prevKey?.call(this) || ''}|skin-v4-${!!full}-${mat.userData.lid ?? ''}`;
  };
  mat.needsUpdate = true;
  return mat;
}

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const bump = (d2) => Math.exp(-d2);

const PEACH = { rg: 1.62, gb: 1.34 }; // red to green and green to blue of healthy skin in soft light
/** Some faces were photographed in cold or yellow light. This moves their skin part of the way to a healthy tone, as light or dark as it was. */
function warmSkin(mesh, picks) {
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  if (!mat?.map || !picks.length || mat.userData.warmed) return;
  mat.userData.warmed = true;
  mat.color.copy(mat.userData.plain); // the material may be a copy of one that is warm already
  const uv = mesh.geometry.attributes.uv;
  const avg = new THREE.Color(0, 0, 0);
  const c = new THREE.Color();
  for (const i of picks) avg.add(sampleSkinColor(mesh, { uv: new THREE.Vector2(uv.getX(i), uv.getY(i)) }, c));
  avg.multiplyScalar(1 / picks.length);
  const r = THREE.MathUtils.clamp((PEACH.rg / (avg.r / avg.g)) ** 0.7, 0.8, 1.2);
  const b = THREE.MathUtils.clamp((avg.g / avg.b / PEACH.gb) ** 0.9, 0.78, 1.7);
  const before = avg.r * 0.3 + avg.g * 0.59 + avg.b * 0.11;
  const after = avg.r * r * 0.3 + avg.g * 0.59 + avg.b * b * 0.11;
  mat.color.setRGB(r, 1, b).multiplyScalar(before / after);
}

/** Works out where the pores, the oil and the redness are on this face (areas: null for a back). Call it once the face is in place. */
export function setSkinZones(mesh, areas, headHeight, paleNostrils = false) {
  const g = mesh.geometry;
  mesh.updateWorldMatrix(true, false);
  const world = mesh.getWorldScale(_v).x || 1;
  for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) if (m.userData.skinScale) m.userData.skinScale.value = world / TILE;
  if (g.attributes.ppLid) for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) m.userData.lid = mesh.morphTargetDictionary.eyesClosed;
  if (g.attributes.ppZone) return warmSkin(mesh, g.userData.cheeks); // the points are shared by every copy of this face, the color is not
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  const out = new Float32Array(pos.count * 4);
  const s = headHeight / 0.238;
  const back = !areas; // a back: the same skin all over
  const nose = areas?.nose?.point;
  const chin = areas?.chin?.point;
  const brow = areas?.forehead?.point;
  const zones = nose ? sensitiveZones(areas, s) : [];
  const picks = [];
  const eyeUv = mesh.morphTargetDictionary?.eyesClosed != null ? g.attributes.uv : null;
  for (let i = 0; i < pos.count; i++) {
    let pores = back ? 0.95 : 0.6;
    let oil = back ? 0.42 : 0.3;
    let red = back ? 0.16 : 0.1;
    let open = 1;
    const ball = eyeUv && isEyeUv(eyeUv.getX(i), eyeUv.getY(i));
    if (nose) {
      _v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      _n.fromBufferAttribute(nor, i).transformDirection(mesh.matrixWorld);
      const far = (p, x, y, z, up = 0) => ((_v.x - p.x) / (x * s)) ** 2 + ((_v.y - p.y - up * s) / (y * s)) ** 2 + ((_v.z - p.z) / (z * s)) ** 2;
      const onNose = bump(far(nose, 0.0185, 0.021, 0.026, 0.006));
      const bridge = bump(far(nose, 0.011, 0.03, 0.03, 0.02));
      let cheek = 0;
      for (const c of [areas.leftCheek, areas.rightCheek]) if (c) cheek = Math.max(cheek, bump(far({ x: c.point.x * 0.82, y: c.point.y, z: c.point.z }, 0.026, 0.026, 0.05)));
      if (cheek > 0.75 && picks.length < 60) picks.push(i);
      const top = brow ? bump(far(brow, 0.04, 0.024, 0.05)) : 0;
      const low = chin ? bump(far(chin, 0.02, 0.016, 0.04)) : 0;
      pores = 0.5 + 0.85 * onNose + 0.3 * cheek + 0.14 * top;
      oil = 0.28 + 0.75 * Math.max(onNose, bridge * 0.9) + 0.32 * top + 0.2 * low + 0.16 * cheek;
      red = 0.12 + 0.68 * onNose + 0.36 * cheek + 0.2 * low;
      for (const z of zones) {
        const d = _v.distanceTo(z.pos) / z.r;
        if (z.id === 'nostril') {
          if (_n.y < 0.1) open = Math.min(open, THREE.MathUtils.smoothstep(d, 0.55, 1.25));
          if (paleNostrils) {
            // the photo scan has skin-colored walls inside: darken what faces the middle of the opening
            const x = (z.pos.x - _v.x) / s;
            const y = (z.pos.y + 0.004 * s - _v.y) / s;
            const deep = (z.pos.z - 0.001 * s - _v.z) / s;
            const inward = (x * _n.x + y * _n.y + deep * _n.z) / (Math.hypot(x, y, deep) || 1);
            const near = 1 - THREE.MathUtils.smoothstep(Math.hypot(x / 0.0075, y / 0.008, deep / 0.016), 0.75, 1.1);
            open = Math.min(open, 1 - near * THREE.MathUtils.smoothstep(inward, 0, 0.35));
          }
        } else {
          const keep = z.id === 'eye' ? THREE.MathUtils.smoothstep(d, 0.75, 1.25) : THREE.MathUtils.smoothstep(d, 0.8, 1.3);
          pores *= z.id === 'eye' ? (ball ? 0 : 0.35 + 0.65 * keep) : 0.25 + 0.75 * keep;
          red *= keep;
          if (z.id === 'eye') oil *= 0.4 + 0.6 * keep;
        }
      }
    }
    out.set([pores, oil, red, open], i * 4);
  }
  g.setAttribute('ppZone', new THREE.BufferAttribute(out, 4));
  g.userData.cheeks = picks;
  return warmSkin(mesh, picks);
}
