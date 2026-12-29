// Draws blemishes INTO the face's own skin material, so redness, pores, flakes,
// oil, foam and serum follow the surface exactly, deform with expressions and
// never float or z-fight.
//
// How: the face material is patched with onBeforeCompile (chained after any
// patch CORE already made). The vertex shader passes the rest-pose position
// (the raw `position` attribute) to the fragment shader, and every blemish is a
// centre + radius in that same rest space. Height from bumps perturbs the
// normal with screen-space derivatives, like three's bump map.

import * as THREE from 'three';
import { UV_GLSL, UV_UNIFORMS } from './UVLight.js';

export const MAX_BLEMISHES = 24;
export const MAX_BLOBS = 32;

// Type codes shared with the shader.
export const TYPE_CODE = {
  whitehead: 1, deepBump: 2, milia: 3, ingrownHair: 4, blackhead: 5,
  cloggedPore: 6, oilyPatch: 7, dryFlake: 8, makeupResidue: 9, dirtPatch: 10,
  juicyPimple: 1, giantPimple: 1, inflamedSpot: 2, noseCongestion: 6, congestedZone: 11, packedNose: 12, bigCyst: 2, noseHair: 1, browHair: 1, beardHair: 1,
};
export const BLOB_KIND = { foam: 1, sheen: 2, scrub: 3, mask: 4 };

const GLSL_COMMON = /* glsl */ `
${UV_GLSL}
#define PP_MAX ${MAX_BLEMISHES}
#define PP_MAX_BLOBS ${MAX_BLOBS}
varying vec3 vPPRest;
uniform vec4 uPPA[PP_MAX];
uniform vec4 uPPB[PP_MAX];
uniform vec4 uPPC[PP_MAX];
uniform vec4 uPPBA[PP_MAX_BLOBS];
uniform vec4 uPPBB[PP_MAX_BLOBS];
uniform vec4 uPPG;      // wet, flush, glow, time
uniform vec4 uPPT[2];   // where a tool presses on the skin: rest space, w = how hard
uniform float uPPR;     // how wide it presses
uniform vec4 uPPS;      // restToWorld, count, blobCount, enabled
// smoothstep that is defined for reversed edges too (GLSL leaves edge0 >= edge1 undefined)
float ppSS(float a, float b, float x){ float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
float ppHash(vec3 p){ p = fract(p*0.3183099+vec3(0.71,0.113,0.419)); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float ppNoise(vec3 x){
  vec3 i=floor(x); vec3 f=fract(x); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(ppHash(i),ppHash(i+vec3(1,0,0)),f.x),mix(ppHash(i+vec3(0,1,0)),ppHash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(ppHash(i+vec3(0,0,1)),ppHash(i+vec3(1,0,1)),f.x),mix(ppHash(i+vec3(0,1,1)),ppHash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float ppFbm(vec3 p){ return 0.55*ppNoise(p)+0.3*ppNoise(p*2.07+3.1)+0.15*ppNoise(p*4.13+7.7); }
// nearest feature point (cellular). returns vec2(minDist, cellHash)
vec2 ppCell(vec3 p){
  vec3 i=floor(p); vec3 f=fract(p); float md=9.0; float id=0.0;
  for(int z=-1;z<=1;z++) for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
    vec3 g=vec3(float(x),float(y),float(z));
    float h=ppHash(i+g);
    vec3 o=vec3(h, ppHash(i+g+11.3), ppHash(i+g+27.1));
    float d=length(g+o-f);
    if(d<md){ md=d; id=ppHash(i+g+5.7); }
  }
  return vec2(md,id);
}
// the same, with the way to the feature point: xyz = offset, w = cellHash
vec4 ppCellV(vec3 p){
  vec3 i=floor(p); vec3 f=fract(p); float md=9.0; vec4 best=vec4(9.0);
  for(int z=-1;z<=1;z++) for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
    vec3 g=vec3(float(x),float(y),float(z));
    vec3 o=g+vec3(ppHash(i+g), ppHash(i+g+11.3), ppHash(i+g+27.1))-f;
    float d=dot(o,o);
    if(d<md){ md=d; best=vec4(o, ppHash(i+g+5.7)); }
  }
  return best;
}
vec3 ppPerturb(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDir){
  vec3 vSigmaX = normalize(dFdx(surf_pos)); vec3 vSigmaY = normalize(dFdy(surf_pos));
  vec3 R1 = cross(vSigmaY, surf_norm); vec3 R2 = cross(surf_norm, vSigmaX);
  float fDet = dot(vSigmaX, R1) * faceDir;
  vec3 vGrad = sign(fDet) * (dHdxy.x * R1 + dHdxy.y * R2);
  return normalize(abs(fDet) * surf_norm - vGrad);
}
`;

const GLSL_SURFACE = /* glsl */ `
float ppRough = 0.0;
float ppH = 0.0;
float ppFoam = 0.0;
vec3 ppG = vec3(0.0); // slope of the holes and bumps in rest space: smooth, where ppH shows pixel steps up close
if (uPPS.w > 0.5) {
  // which way the eye looks into the skin, in rest space: gives the holes real depth
  vec3 ppIn;
  {
    vec3 px = -dFdx(vViewPosition); vec3 py = -dFdy(vViewPosition);
    vec3 V = normalize(vViewPosition); vec3 N = normalize(cross(px, py));
    float c = max(dot(V, N), 0.35);
    vec3 Vt = V - N * dot(V, N);
    float a = dot(px, px); float b = dot(px, py); float e = dot(py, py);
    float det = max(a * e - b * b, 1e-24);
    float ux = (e * dot(Vt, px) - b * dot(Vt, py)) / det;
    float uy = (a * dot(Vt, py) - b * dot(Vt, px)) / det;
    ppIn = -(ux * dFdx(vPPRest) + uy * dFdy(vPPRest)) * uPPS.x / c;
  }
  vec3 ppCol = diffuseColor.rgb;
  float ppFair = ppSS(0.05, 0.26, dot(ppCol, vec3(0.3, 0.6, 0.1))); // 0 dark skin .. 1 fair skin
  float ppSore = 0.0; // how red it is here already
  float ppScale = uPPS.x;
  float ppK = uPPV > 0.001 ? ppLamp(-vViewPosition) : 0.0; // the UV lamp
  vec3 ppGlow = vec3(0.0);
  int ppCount = int(uPPS.y + 0.5);
  int ppBlobs = int(uPPS.z + 0.5);
  float ppT = uPPG.w;
  for (int i = 0; i < PP_MAX; i++) {
    if (i >= ppCount) break;
    vec4 A = uPPA[i]; vec4 B = uPPB[i]; vec4 C = uPPC[i];
    float r = max(A.w, 1e-6);
    vec3 dv = vPPRest - A.xyz;
    float d = length(dv) / r;
    if (d > 4.0) continue;
    int t = int(B.x + 0.5);
    float amt = B.y; float red = B.z; float seed = B.w;
    float swell = C.x; float residue = C.y; float healed = C.z; float hl = max(C.w, 0.0); float sew = max(-C.w, 0.0);
    float rw = r * ppScale;
    vec3 q = vPPRest / r;
    // inflamed halo, slightly mottled like real skin
    float halo = red * exp(-d * d * 0.42) * (0.75 + 0.5 * ppNoise(q * 1.7 + seed * 13.0));
    // where several meet the skin doesn't get redder and redder, and on dark skin it turns a deep red brown, never a bright one
    halo = clamp(halo, 0.0, 1.0) * 0.9 * (1.0 - ppSore);
    ppSore += halo;
    ppCol = mix(ppCol, ppCol * mix(vec3(1.02, 0.66, 0.64), vec3(1.06, 0.56, 0.52), ppFair) + vec3(0.035 * ppFair, 0.0, 0.0), halo);
    if (ppK > 0.0) {
      vec3 g = t == 2 || t == 4 ? vec3(0.85, 0.12, 0.16) : (t == 8 ? vec3(0.45, 0.6, 0.95) : (t == 9 ? vec3(0.2, 0.75, 0.6) : vec3(1.0, 0.24, 0.015)));
      float wide = t >= 7 ? 1.1 : 0.55;
      ppGlow += g * exp(-d * d * wide) * (amt * (t == 12 ? 0.2 : 0.5) + residue * 0.3) * (0.7 + 0.6 * ppNoise(q * 3.0 + seed));
    }
    if (t <= 4) {
      // raised bumps: the 3D dome sits on this soft swelling so its edge melts into the skin
      float k = t == 2 ? 0.55 : 1.25;
      float hk = t == 2 ? 0.75 : (t == 3 ? 0.35 : 0.42);
      vec3 dir = dv / max(length(dv), 1e-7);
      float mound = hk * exp(-d * d * k) * (amt * 0.85 + swell * 0.6 + 0.1 * (1.0 - amt) * (1.0 - healed));
      ppG += dir * ppScale * mound * (-2.0 * d * k);
      // the hole a pop leaves: a deep wet pit with a raised pink edge, which narrows as it is treated
      float open = (1.0 - amt) * ppSS(1.0, 0.7, healed);
      if (open > 0.01 && d < 2.0) {
        float R = (t == 2 ? 0.44 : (t == 4 ? 0.36 : 0.52)) * (1.0 - 0.75 * healed);
        // sewn: the stitches draw it together into a line (the same way as NeedleTool's seamAxis)
        vec3 dq = dv / r;
        if (sew > 0.0) {
          float sa = sin(seed * 71.3) * 0.5; vec3 ax = vec3(cos(sa), sin(sa), 0.0);
          float al = dot(dq, ax);
          dq = ax * al + (dq - ax * al) * (1.0 + 5.0 * sew);
        }
        float ragged = (ppNoise(q * 2.6 + seed * 7.0) - 0.5) * 0.34 + (ppNoise(q * 7.0 + seed * 3.0) - 0.5) * 0.12;
        float dh = length(dq) + ragged * R * (1.0 - 0.7 * sew);
        float lip = (dh - R * 1.32) / (R * 0.42);
        float rim = exp(-lip * lip) * open;
        ppG += dir * ppScale * 0.17 * rim * (-2.0 * lip) / (R * 0.42);
        ppCol = mix(ppCol, ppCol * vec3(1.0, 0.5, 0.45) + vec3(0.02, 0.0, 0.0), rim * 0.62);
        ppRough -= 0.12 * rim;
        float inside = ppSS(R * 1.06, R * 0.86, dh) * open;
        if (inside > 0.01) {
          // walk down the line of sight until it meets the wall or the floor
          float deep = 1.0; vec3 at = dq; vec3 e0 = dq;
          float reach = R * 1.25;
          for (int s = 1; s <= 7; s++) {
            float z = float(s) / 7.0;
            at = e0 + ppIn * reach * z;
            if (length(at) + ragged * R * 0.6 > R * (1.0 - 0.45 * z * z)) { deep = z - 0.07; break; }
          }
          float grain = ppNoise(at / R * 3.1 + seed * 5.0);
          float rib = ppNoise(vec3(deep * 7.0, at.xy / R * 1.5 + seed));
          vec3 flesh = mix(ppCol * vec3(0.98, 0.42, 0.36) + vec3(0.03, 0.0, 0.0), vec3(0.17, 0.012, 0.012), ppSS(0.05, 0.75, deep));
          flesh = mix(flesh, vec3(0.055, 0.004, 0.006), ppSS(0.6, 1.0, deep));
          flesh *= 0.75 + 0.35 * grain + 0.2 * rib;
          ppCol = mix(ppCol, flesh, inside * 0.97);
          ppRough = mix(ppRough, -0.42, inside);
          vec3 wall = at / max(length(at), 1e-5);
          ppG = mix(ppG, wall * ppScale * mix(1.7, 0.25, ppSS(0.55, 1.0, deep)) * (0.8 + 0.5 * grain), inside);
        }
      }
      if (t == 4 && amt > 0.01) {
        // ingrown hair seen through the skin: a dark curl beside the bump
        float a = seed * 6.2831;
        vec3 ax = normalize(vec3(cos(a), sin(a), 0.35 * sin(a * 2.0)));
        float along = dot(dv / r, ax);
        vec3 perp = dv / r - ax * along;
        float curl = 0.18 * sin(along * 2.2 + seed * 9.0);
        float line = ppSS(0.16, 0.03, abs(length(perp) - abs(curl)) ) * ppSS(2.1, 1.5, abs(along + 0.3));
        ppCol = mix(ppCol, ppCol * vec3(0.38, 0.33, 0.32), line * 0.75 * amt);
      }
    } else if (t == 5) {
      // a plug level with the skin in a stretched pore: honey brown at its edge, almost black in the middle, dry and grainy
      float g1 = ppNoise(q * 1.7 + seed * 9.0) - 0.5; float g2 = ppNoise(q * 5.0 + seed * 4.0); float g3 = ppNoise(q * 13.0 + seed);
      float dc = d + g1 * 0.34 + (g2 - 0.5) * 0.08;
      float core = ppSS(0.9, 0.62, dc) * amt;
      float lipB = (dc - 1.02) / 0.3;
      float ring = exp(-lipB * lipB) * amt;
      ppCol = mix(ppCol, ppCol * vec3(0.8, 0.56, 0.48), ring * 0.75); // the pore's edge
      vec3 plug = mix(vec3(0.15, 0.062, 0.034), vec3(0.03, 0.015, 0.012), ppSS(0.72, 0.18, dc + (g2 - 0.5) * 0.3));
      plug = mix(plug, vec3(0.26, 0.13, 0.075), ppSS(0.66, 0.82, g3) * 0.4) * (0.7 + 0.6 * g3);
      ppCol = mix(ppCol, plug, core * 0.97);
      ppRough += core * (g3 - 0.62) * 0.5;
      vec3 dir = dv / max(length(dv), 1e-7);
      ppG += dir * ppScale * 0.05 * ring * (-2.0 * lipB) / 0.3; // the skin is pushed up around it
      ppH += rw * 0.035 * core * g2;
      float shut = (1.0 - amt) * (1.0 - healed);
      float pit = ppSS(0.95, 0.55, length(dv / r + ppIn * 0.5) * 0.5 + d * 0.5) * shut;
      float lip = (d - 1.15) / 0.36;
      float rim = exp(-lip * lip) * shut;
      ppCol = mix(ppCol, ppCol * vec3(0.26, 0.12, 0.1), pit * 0.95);
      ppCol = mix(ppCol, ppCol * vec3(1.06, 0.72, 0.68), rim * 0.45);
      ppG += dir * ppScale * (0.9 * pit * ppSS(0.2, 0.9, d) + 0.1 * rim * (-2.0 * lip) / 0.36);
    } else if (t == 6) {
      if (d < 1.35) {
        vec2 c = ppCell(vPPRest / (r * 0.2) + seed * 7.0);
        float dens = ppSS(1.2, 0.35, d);
        float exists = step(c.y, 0.82 * dens);
        float alive = exists * step(1.0 - amt, fract(c.y * 7.31 + seed));
        float dotm = ppSS(0.34, 0.12, c.x);
        ppCol = mix(ppCol, vec3(0.045, 0.034, 0.028), dotm * alive * 0.88);
        float empty = dotm * exists * (1.0 - alive) * (1.0 - healed);
        ppCol = mix(ppCol, ppCol * vec3(0.46, 0.31, 0.28), empty * 0.85);
        ppH -= rw * 0.035 * empty;
        ppH += rw * 0.03 * dotm * alive;
        ppRough -= 0.12 * dens * amt;
      }
    } else if (t == 12) {
      // packed nose: PoreField draws the pores, the skin between them is only oily
      ppRough -= 0.14 * ppSS(1.5, 0.7, d) * (1.0 - healed);
    } else {
      // patches: blotchy edge, clears in patches rather than fading evenly
      float edgeN = ppFbm(q * 0.9 + seed * 5.0);
      float mask = ppSS(1.05, 0.55, d + (edgeN - 0.5) * 0.55);
      float clearN = ppFbm(q * 1.6 + seed * 3.0 + 4.0);
      float vis = mask * ppSS(1.0 - amt - 0.12, 1.0 - amt + 0.12, clearN * 0.9 + 0.05);
      if (t == 7) {
        ppRough -= 0.5 * vis;
        ppCol = mix(ppCol, ppCol * vec3(1.06, 1.02, 0.86), 0.35 * vis);
      } else if (t == 8) {
        // small thin scales that come loose at one side: pale at the lifted edge, see-through where they still hold on
        vec3 pk = q * 7.5 + seed * 3.0 + 0.5 * vec3(ppNoise(q * 9.0), ppNoise(q * 9.0 + 5.0), ppNoise(q * 9.0 + 9.0));
        vec4 k = ppCellV(pk);
        float kd = length(k.xyz); float lift = dot(k.xyz, normalize(vec3(sin(k.w * 40.0), cos(k.w * 40.0), 0.3))) / max(kd, 1e-4) * 0.5 + 0.5;
        float size = 0.3 + 0.3 * fract(k.w * 9.7);
        float on = step(0.3, fract(k.w * 23.0)) * vis;
        float scale = ppSS(size, size * 0.86, kd) * on;
        float rim = ppSS(size * 0.5, size * 0.92, kd) * scale * (0.25 + 0.75 * lift);
        float dust = ppSS(0.6, 0.75, ppNoise(q * 26.0 + seed)) * vis;
        ppCol = mix(ppCol, ppCol * vec3(1.03, 0.86, 0.82), 0.4 * vis); // sore and dull underneath
        ppCol = mix(ppCol, ppCol * 0.45 + vec3(0.46, 0.40, 0.36), 0.26 * scale + 0.5 * rim + 0.22 * dust);
        ppRough += 0.35 * vis;
        ppH += rw * (0.016 * scale * (0.4 + 0.6 * lift) + 0.004 * dust);
      } else if (t == 11) {
        // congested skin: dull shine with dark, packed pores
        vec2 cc = ppCell(vPPRest / (r * 0.16) + seed * 5.0);
        float dotc = ppSS(0.3, 0.1, cc.x) * step(cc.y, 0.75) * vis;
        ppCol = mix(ppCol, ppCol * vec3(1.03, 0.98, 0.84), 0.3 * vis);
        ppCol = mix(ppCol, vec3(0.06, 0.045, 0.035), dotc * 0.8);
        ppRough -= 0.35 * vis;
        ppH += rw * 0.02 * dotc;
      } else if (t == 9) {
        float smear = vis * (0.55 + 0.45 * ppNoise(q * 2.4 + seed));
        ppCol = mix(ppCol, vec3(0.5, 0.2, 0.18), smear * 0.5);
        ppRough -= 0.08 * smear;
      } else {
        float g = vis * (0.6 + 0.4 * ppFbm(q * 3.0 + seed));
        // soot rubbed into the skin: a soft brown smear, thicker in streaks, with fine grit
        float streak = ppSS(0.35, 0.8, ppNoise(vec3(q.x * 2.2 + q.y * 1.6, q.y * 9.0 - q.x * 7.0, q.z * 5.0) + seed * 7.0)) * vis;
        float grit = ppSS(0.72, 0.86, ppNoise(q * 46.0 + seed)) * vis;
        ppCol = mix(ppCol, ppCol * vec3(0.42, 0.33, 0.27), g * 0.5 + streak * 0.34);
        ppCol = mix(ppCol, vec3(0.055, 0.036, 0.025), grit * (0.25 + 0.45 * streak));
        ppRough += 0.15 * g;
      }
    }
    if (t == 12) continue;
    // glossy residue left after an extraction, cleared by the cleanser or serum
    float res = residue * ppSS(1.6, 0.3, d + (ppNoise(q * 3.0 + seed) - 0.5) * 0.4);
    ppCol = mix(ppCol, ppCol * vec3(1.04, 1.0, 0.86), 0.3 * res);
    ppRough -= 0.38 * res;
    // bits of gunk lying around the hole
    if (residue > 0.01 && t <= 5 && d < 2.6) {
      float fq = t == 5 ? 1.5 : 2.3;
      vec4 g = ppCellV(q * fq + seed * 11.0);
      float home = length(dv / r + g.xyz / fq); // how far from the hole this bit lies
      float gd = length(g.xyz) * (1.0 + 0.4 * (ppNoise(q * fq * 2.2 + g.w * 40.0) - 0.5));
      float where = ppSS(2.0, 0.9, home) * ppSS(0.45, 0.75, home);
      float big = 0.12 + 0.3 * pow(fract(g.w * 17.0 + seed), 2.0);
      float there = step(1.0 - 0.5 * residue * where, g.w);
      float crumb = ppSS(big, big * 0.7, gd) * there;
      vec3 gunk = t == 5 ? vec3(0.05, 0.036, 0.028) : (t == 3 ? vec3(0.9, 0.86, 0.76) : vec3(0.84, 0.66, 0.34));
      ppCol = mix(ppCol, gunk * (0.85 + 0.3 * g.w), crumb * 0.95);
      ppRough -= 0.3 * crumb;
      ppG -= g.xyz / max(gd, 1e-4) * ppScale * crumb * ppSS(0.0, big, gd) * -1.1;
    }
    // hover cue: a faint warm lift, the ring does the rest
    ppCol *= 1.0 + 0.06 * hl * exp(-d * d * 0.35);
  }
  // the skin gives way under the cotton buds: a soft dent, a fold pushed up around it, pale where the blood is pressed out
  for (int i = 0; i < 2; i++) {
    float w = uPPT[i].w;
    if (w < 0.01) continue;
    vec3 dv = vPPRest - uPPT[i].xyz;
    float l = length(dv);
    float d = l / uPPR;
    if (d > 4.0) continue;
    float e = d - 2.1;
    ppG += dv / max(l, 1e-7) * ppScale * w * (1.0 * d * exp(-0.75 * d * d) - 0.62 * e * exp(-2.2 * e * e));
    float pale = exp(-1.6 * e * e) * w;
    ppCol = mix(ppCol, mix(ppCol * 1.12, vec3(1.2, 1.0, 0.86) * dot(ppCol, vec3(0.35, 0.5, 0.15)) * 1.12, 0.45), 0.6 * pale);
    ppCol *= vec3(1.0) - vec3(0.42, 0.52, 0.55) * w * exp(-0.55 * d * d); // and the shadow under the bud
  }
  for (int j = 0; j < PP_MAX_BLOBS; j++) {
    if (j >= ppBlobs) break;
    vec4 BA = uPPBA[j]; vec4 BB = uPPBB[j];
    float r = max(BA.w, 1e-6);
    float d = length(vPPRest - BA.xyz) / r;
    if (d > 1.6) continue;
    vec3 q = vPPRest / r;
    int k = int(BB.x + 0.5); float amt = BB.y;
    float m = ppSS(1.0, 0.55, d + (ppFbm(q * 1.4 + float(j)) - 0.5) * 0.5) * amt;
    if (k == 1) {
      // gathered below: where two patches of foam meet they are one
      ppFoam = max(ppFoam, amt * ppSS(1.25, 0.5, d));
    } else if (k == 4) {
      // clay mask: wet sage green that dries pale and chalky (BB.z = dryness)
      float dry = clamp(BB.z, 0.0, 1.0);
      float grain = ppNoise(q * 9.0 + float(j));
      vec3 wet = vec3(0.50, 0.60, 0.46) * (0.9 + 0.12 * grain);
      vec3 chalk = vec3(0.80, 0.83, 0.74) * (0.92 + 0.1 * grain);
      float cracks = dry * ppSS(0.06, 0.0, abs(ppNoise(q * 4.0 + float(j) * 2.0) - 0.5)) * 0.5;
      ppCol = mix(ppCol, mix(wet, chalk, dry) * (1.0 - cracks), m * 0.95);
      ppRough += m * mix(-0.25, 0.45, dry);
      ppH += r * ppScale * 0.03 * m;
    } else if (k == 2) {
      ppRough -= 0.42 * m;
      ppCol *= 1.0 + 0.05 * m;
    } else {
      ppCol = mix(ppCol, vec3(0.95), 0.25 * m);
      ppRough -= 0.3 * m;
    }
  }
  if (ppFoam > 0.01) {
    // a thick cream of tiny bubbles in soft heaps; at its edge it breaks up into single bubbles
    vec3 w = vPPRest * ppScale;
    vec2 c = ppCell(w / 0.0021); vec2 c2 = ppCell(w / 0.0009 + 7.0);
    float bub = ppSS(0.5, 0.12, c.x); float tiny = ppSS(0.5, 0.15, c2.x);
    float heap = ppNoise(w * 95.0) * 0.65 + ppNoise(w * 240.0 + 3.0) * 0.35;
    float edge = ppFoam + (heap - 0.5) * 0.55 + (bub - 0.5) * 0.22;
    float m = ppSS(0.4, 0.62, edge);
    float thick = ppSS(0.4, 1.15, edge);
    float shade = ppSS(0.22, 0.4, edge) * (1.0 - m) * ppSS(0.25, 0.6, ppFoam); // its shadow on the skin
    ppCol *= 1.0 - 0.3 * shade;
    vec3 foam = mix(vec3(0.70, 0.72, 0.78), vec3(0.97, 0.97, 0.98), clamp(0.25 + 0.6 * heap + 0.35 * thick, 0.0, 1.0)) * (0.9 + 0.08 * tiny + 0.06 * bub);
    ppCol = mix(ppCol, foam, m * (0.8 + 0.2 * thick));
    ppRough += m * (0.2 - 0.4 * bub);
    ppH += m * (0.0011 * thick + 0.0016 * heap + 0.00028 * bub + 0.0001 * tiny);
  }
  if (uPPG.x > 0.01) {
    // rinsing: a film of water with little streams running down
    vec3 w = vPPRest * ppScale;
    float run = ppNoise(vec3(w.x * 330.0 + 3.0 * ppNoise(w * 60.0), w.y * 75.0 + ppT * 7.0, w.z * 160.0));
    float stream = ppSS(0.52, 0.78, run) * uPPG.x;
    ppRough -= 0.2 * uPPG.x + 0.25 * stream;
    ppCol *= 1.0 - 0.05 * uPPG.x + 0.05 * stream;
    ppH += 0.0004 * stream;
  }
  // towel warmth and the serum glow
  ppCol = mix(ppCol, ppCol * vec3(1.05, 0.88, 0.85), 0.35 * uPPG.y);
  ppCol *= 1.0 + 0.06 * uPPG.z;
  ppRough -= 0.12 * uPPG.z;
  ppRough += 0.25 * ppK;
  if (ppK > 0.0) {
    // skin goes deep violet; here and there a pore that is only just filling up shows as a small orange dot
    float lum = dot(ppCol, vec3(0.3, 0.6, 0.1));
    vec2 c = ppCell(vPPRest * ppScale / 0.0034);
    float dots = ppSS(0.24, 0.05, c.x) * step(0.72, c.y);
    vec3 self = vec3(0.012, 0.002, 0.055) * (0.25 + 1.5 * lum) + ppGlow + vec3(1.0, 0.2, 0.01) * dots * 0.6;
    ppCol = mix(ppCol, vec3(0.026, 0.008, 0.1) * (0.2 + lum), ppK * 0.97);
    totalEmissiveRadiance += self * ppK;
  }
  diffuseColor.rgb = ppCol;
}
`;

const GLSL_ROUGH = /* glsl */ `
roughnessFactor = clamp(roughnessFactor + ppRough, 0.12, 1.0);
`;

const GLSL_NORMAL = /* glsl */ `
if (uPPS.w > 0.5) {
  vec3 ppPos = -vViewPosition;
  float lx = max(length(dFdx(ppPos)), 1e-7);
  float ly = max(length(dFdy(ppPos)), 1e-7);
  vec2 slope = vec2((dFdx(ppH) + dot(ppG, dFdx(vPPRest))) / lx, (dFdy(ppH) + dot(ppG, dFdy(vPPRest))) / ly);
  slope = clamp(slope, vec2(-2.5), vec2(2.5));
  if (dot(slope, slope) > 1e-8) normal = ppPerturb(ppPos, normal, slope, faceDirection);
}
`;

function makeUniforms() {
  const arr = (n) => Array.from({ length: n }, () => new THREE.Vector4());
  return {
    uPPA: { value: arr(MAX_BLEMISHES) },
    uPPB: { value: arr(MAX_BLEMISHES) },
    uPPC: { value: arr(MAX_BLEMISHES) },
    uPPBA: { value: arr(MAX_BLOBS) },
    uPPBB: { value: arr(MAX_BLOBS) },
    uPPG: { value: new THREE.Vector4() },
    uPPT: { value: arr(2) },
    uPPR: { value: 1 },
    uPPS: { value: new THREE.Vector4(1, 0, 0, 1) },
  };
}

function injectAfter(src, anchors, code) {
  for (const a of anchors) {
    if (src.includes(a)) return { src: src.replace(a, `${a}\n${code}`), ok: true };
  }
  return { src, ok: false };
}

export class SkinOverlay {
  constructor(mesh, root) {
    this.mesh = mesh;
    this.root = root;
    this.uniforms = makeUniforms();
    this.patched = new Set();
    this.ok = false;
    this.originals = null;
    this.ensure();
  }

  materials() {
    const m = this.mesh.material;
    return Array.isArray(m) ? m : [m];
  }

  /** Patch the face material(s). Safe to call every frame: it only acts when the material changed. */
  ensure() {
    const mats = this.materials();
    let changed = false;
    const out = mats.map((mat) => {
      if (!mat || mat.userData.__ppOverlay === this) return mat;
      changed = true;
      return this.patch(mat);
    });
    if (changed) {
      this.mesh.material = Array.isArray(this.mesh.material) ? out : out[0];
      this.ok = out.some((m) => m && m.userData.__ppOverlay === this);
    }
  }

  patch(mat) {
    if (!mat || mat.isShaderMaterial || !('map' in mat)) return mat; // custom shaders: domes still work, overlay skipped
    // If other meshes share this material, give the face its own copy so blemishes
    // never show up on the ears or neck.
    let shared = false;
    this.root?.traverse?.((o) => {
      if (o !== this.mesh && o.material && (o.material === mat || (Array.isArray(o.material) && o.material.includes(mat)))) shared = true;
    });
    const target = shared ? mat.clone() : mat;
    if (!this.originals) this.originals = [];
    this.originals.push({ mat, target, prevCompile: target.onBeforeCompile, prevKey: target.customProgramCacheKey });
    const prev = target.onBeforeCompile;
    const prevKey = target.customProgramCacheKey;
    const uniforms = this.uniforms;
    target.onBeforeCompile = function onBeforeCompile(shader, renderer) {
      if (typeof prev === 'function') prev.call(this, shader, renderer);
      Object.assign(shader.uniforms, uniforms, UV_UNIFORMS);
      shader.vertexShader = `varying vec3 vPPRest;\n${shader.vertexShader}`.replace(
        /void\s+main\s*\(\s*\)\s*\{/,
        (m) => `${m}\n  vPPRest = position;`,
      );
      let fs = `${GLSL_COMMON}\n${shader.fragmentShader}`;
      let r = injectAfter(fs, ['#include <map_fragment>', '#include <color_fragment>'], GLSL_SURFACE);
      if (!r.ok) {
        // unknown layout: declare the outputs so later chunks still compile
        fs = fs.replace(/void\s+main\s*\(\s*\)\s*\{/, (m) => `${m}\n float ppRough = 0.0; float ppH = 0.0; vec3 ppG = vec3(0.0);`);
      } else fs = r.src;
      fs = injectAfter(fs, ['#include <roughnessmap_fragment>'], GLSL_ROUGH).src;
      if (fs.includes('vViewPosition')) fs = injectAfter(fs, ['#include <normal_fragment_maps>'], GLSL_NORMAL).src;
      shader.fragmentShader = fs;
    };
    target.customProgramCacheKey = function key() {
      const base = typeof prevKey === 'function' ? prevKey.call(this) : '';
      return `${base}|pp-overlay-v9`;
    };
    target.userData.__ppOverlay = this;
    target.needsUpdate = true;
    return target;
  }

  setEnabled(v) {
    this.uniforms.uPPS.value.w = v ? 1 : 0;
  }

  /** Undo the patch (layer unmount). */
  dispose() {
    if (!this.originals) return;
    const mats = this.materials();
    const restored = mats.map((m) => {
      const rec = this.originals.find((o) => o.target === m);
      if (!rec) return m;
      if (rec.target !== rec.mat) {
        rec.target.dispose();
        return rec.mat;
      }
      m.onBeforeCompile = rec.prevCompile;
      m.customProgramCacheKey = rec.prevKey;
      delete m.userData.__ppOverlay;
      m.needsUpdate = true;
      return m;
    });
    this.mesh.material = Array.isArray(this.mesh.material) ? restored : restored[0];
    this.originals = null;
  }
}
