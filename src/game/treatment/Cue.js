// Screen-facing rings drawn at a point on the face: hover target, progress arc,
// pressure gauge with its green zone, invalid flash, zone markers and the
// "pull this way" arrow. Constant pixel size whatever the zoom.

import * as THREE from 'three';

const VERT = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const FRAG = /* glsl */ `
varying vec2 vUv;
uniform float uMode;      // 0 hover, 1 progress, 2 pressure, 3 invalid, 4 zone, 5 done
uniform float uProgress;
uniform float uPressure;
uniform vec2 uZone;
uniform vec3 uColor;
uniform float uTime;
uniform vec2 uArrow;
uniform float uArrowAmt;
uniform float uOpacity;
uniform float uWarn;
#define PI 3.14159265
float ss(float a, float b, float x){ float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
float ring(float d, float r, float w){ return ss(w, w * 0.35, abs(d - r)); }
float angle01(vec2 p){ float a = atan(p.x, p.y); return fract(a / (2.0 * PI) + 1.0); } // 0 at top, clockwise
void main(){
  vec2 p = vUv;
  float d = length(p);
  float a = angle01(p);
  vec4 col = vec4(0.0);
  float R = 0.5;
  vec3 white = vec3(1.0);
  if (uMode < 0.5) {
    float dash = step(0.5, fract(a * 12.0 + uTime * 0.35));
    float m = ring(d, R, 0.035) * (0.45 + 0.55 * dash);
    float pulse = 0.5 + 0.5 * sin(uTime * 4.0);
    m += ring(d, R + 0.08 + 0.05 * pulse, 0.02) * 0.35 * (1.0 - pulse);
    col = vec4(uColor, m);
  } else if (uMode < 1.5) {
    float track = ring(d, R, 0.05);
    float fill = track * step(a, uProgress);
    col = vec4(mix(white, uColor, fill), track * 0.35 + fill * 0.65);
    col.rgb = mix(col.rgb, vec3(1.0, 0.45, 0.35), uWarn);
  } else if (uMode < 2.5) {
    // gauge over 270 degrees starting bottom-left
    float ga = fract(a + 0.375);
    float onArc = step(ga, 0.75);
    float g = ga / 0.75;
    float track = ring(d, R, 0.055) * onArc;
    float zone = track * step(uZone.x, g) * step(g, uZone.y);
    float filled = track * step(g, uPressure);
    vec3 c = mix(vec3(0.95, 0.95, 0.95), vec3(0.45, 0.9, 0.55), zone);
    c = mix(c, uPressure > uZone.y ? vec3(1.0, 0.42, 0.3) : (uPressure >= uZone.x ? vec3(0.35, 0.95, 0.5) : vec3(1.0, 0.85, 0.45)), filled);
    float needle = ss(0.02, 0.0, abs(g - uPressure)) * ss(0.75, 0.62, d) * step(0.28, d) * onArc;
    float inner = ring(d, 0.34, 0.035);
    float innerFill = inner * step(a, uProgress);
    col = vec4(c, track * 0.4 + zone * 0.25 + filled * 0.5);
    col = mix(col, vec4(1.0), needle);
    col = mix(col, vec4(uColor, 0.95), innerFill);
    col.a = max(col.a, inner * 0.25);
  } else if (uMode < 3.5) {
    float m = ring(d, R, 0.05);
    float slash = ss(0.05, 0.02, abs(p.x + p.y) / 1.414) * step(d, R);
    col = vec4(1.0, 0.38, 0.32, (m + slash * 0.8));
  } else if (uMode < 4.5) {
    float pulse = 0.5 + 0.5 * sin(uTime * 2.5);
    float m = ring(d, R, 0.04) * (0.5 + 0.5 * step(0.5, fract(a * 16.0 - uTime * 0.2)));
    float fill = ss(R, R - 0.25, d) * 0.12 * pulse;
    col = vec4(uColor, m * 0.8 + fill);
    col = mix(col, vec4(0.45, 0.95, 0.6, ring(d, R, 0.05)), step(0.999, uProgress));
  } else {
    float m = ring(d, R * (1.0 + uProgress * 0.6), 0.05) * (1.0 - uProgress);
    col = vec4(uColor, m);
  }
  if (uArrowAmt > 0.01) {
    vec2 dir = normalize(uArrow);
    vec2 perp = vec2(-dir.y, dir.x);
    float along = dot(p, dir);
    float side = dot(p, perp);
    float am = 0.0;
    for (int i = 0; i < 3; i++) {
      float off = 0.62 + float(i) * 0.14 + fract(uTime * 0.9) * 0.14;
      float x = along - off;
      float chev = ss(0.045, 0.015, abs(x + abs(side) * 0.9)) * step(abs(side), 0.16);
      am += chev * (1.0 - float(i) * 0.25) * ss(0.98, 0.85, off);
    }
    col.rgb = mix(col.rgb, vec3(1.0), clamp(am, 0.0, 1.0));
    col.a = max(col.a, clamp(am, 0.0, 1.0) * uArrowAmt);
  }
  // soft dark outline so it reads on light skin
  float halo = ss(0.0, 0.6, col.a);
  gl_FragColor = vec4(col.rgb * (0.85 + 0.15 * halo), col.a * uOpacity);
  if (gl_FragColor.a < 0.004) discard;
}`;

export class Cue {
  constructor() {
    this.uniforms = {
      uMode: { value: 0 }, uProgress: { value: 0 }, uPressure: { value: 0 }, uZone: { value: new THREE.Vector2(0.5, 0.75) },
      uColor: { value: new THREE.Color('#7fe3d6') }, uTime: { value: 0 }, uArrow: { value: new THREE.Vector2(0, -1) },
      uArrowAmt: { value: 0 }, uOpacity: { value: 0 }, uWarn: { value: 0 },
    };
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: this.uniforms, transparent: true, depthTest: false, depthWrite: false }),
    );
    this.mesh.renderOrder = 1000;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.pos = new THREE.Vector3();
    this.px = 90;
    this.targetOpacity = 0;
  }
  show(mode, pos, { px = 90, color, progress, pressure, zone, arrow, arrowAmt = 0, warn = 0 } = {}) {
    const u = this.uniforms;
    u.uMode.value = mode;
    this.pos.copy(pos);
    this.px = px;
    if (color) u.uColor.value.set(color);
    if (progress !== undefined) u.uProgress.value = progress;
    if (pressure !== undefined) u.uPressure.value = pressure;
    if (zone) u.uZone.value.set(zone[0], zone[1]);
    if (arrow) u.uArrow.value.copy(arrow);
    u.uArrowAmt.value = arrowAmt;
    u.uWarn.value = warn;
    this.targetOpacity = 1;
  }
  hide() {
    this.targetOpacity = 0;
  }
  update(dt, camera, viewportHeight, time) {
    const u = this.uniforms;
    u.uTime.value = time;
    u.uOpacity.value += (this.targetOpacity - u.uOpacity.value) * Math.min(1, dt * 14);
    this.mesh.visible = u.uOpacity.value > 0.01;
    if (!this.mesh.visible) return;
    this.mesh.position.copy(this.pos);
    this.mesh.quaternion.copy(camera.quaternion);
    const dist = camera.position.distanceTo(this.pos);
    const worldPerPx = camera.isPerspectiveCamera
      ? (2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / Math.max(1, viewportHeight)
      : (camera.top - camera.bottom) / camera.zoom / Math.max(1, viewportHeight);
    this.mesh.scale.setScalar(this.px * worldPerPx * 2);
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
