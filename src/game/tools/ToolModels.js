// Procedural 3D tool models (TREATMENT thread). Built in code so they always
// load, stay light, and can animate (spinning brush, glowing vacuum LED).
// Every model: the working tip sits at the origin, the skin normal is +Y and the
// handle leans along -Z (the layer turns -Z toward the bottom of the screen).
// Sizes are metres for a head about 0.24 tall.

import * as THREE from 'three';

const steel = () => new THREE.MeshPhysicalMaterial({ color: '#d9dde2', metalness: 0.9, roughness: 0.22, clearcoat: 0.4, envMapIntensity: 1.2 });
const satin = (c) => new THREE.MeshPhysicalMaterial({ color: c, metalness: 0, roughness: 0.38, clearcoat: 0.7, clearcoatRoughness: 0.25 });
const glass = (c = '#e8fbff', o = 0.35) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.04, metalness: 0, transmission: 0, transparent: true, opacity: o, clearcoat: 1, depthWrite: false });

function lean(obj, from, dir, len) {
  // place a Y-aligned primitive of length `len` from point `from` along `dir`
  const d = dir.clone().normalize();
  obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
  obj.position.copy(from).addScaledVector(d, len / 2);
  return obj;
}

export function makeExtractor() {
  const g = new THREE.Group();
  g.name = 'ExtractorTool';
  const m = steel();
  const R = 0.0034;
  const loop = new THREE.Mesh(new THREE.TorusGeometry(R, 0.00042, 10, 48), m);
  loop.rotation.x = Math.PI / 2;
  loop.position.y = 0.0004;
  g.add(loop);
  const dir = new THREE.Vector3(0, Math.sin(0.62), -Math.cos(0.62));
  const start = new THREE.Vector3(0, 0.0004, -R);
  const neck = lean(new THREE.Mesh(new THREE.CylinderGeometry(0.0006, 0.00042, 0.026, 12), m), start, dir, 0.026);
  g.add(neck);
  const hStart = start.clone().addScaledVector(dir, 0.026);
  // the neck and handle draw a little in front of the face, so lips and cheeks never cut through them
  const front = m.clone();
  neck.material = front;
  const handle = lean(new THREE.Mesh(new THREE.CylinderGeometry(0.0029, 0.0022, 0.075, 24), front), hStart, dir, 0.075);
  g.add(handle);
  // grip rings
  const gripMat = new THREE.MeshPhysicalMaterial({ color: '#9aa3ad', metalness: 0.85, roughness: 0.5 });
  // and the far side of the ring stays above the skin on a curved nose
  Object.assign(m, { polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -9000 });
  for (const f of [front, gripMat]) Object.assign(f, { polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -200000 });
  for (let i = 0; i < 7; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0028, 0.00032, 6, 24), gripMat);
    const p = hStart.clone().addScaledVector(dir, 0.02 + i * 0.0045);
    ring.position.copy(p);
    ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    g.add(ring);
  }
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.0029, 16, 10), front);
  cap.position.copy(hStart).addScaledVector(dir, 0.075);
  g.add(cap);
  g.userData.parts = { loop };
  return g;
}

export function makeVacuum() {
  const g = new THREE.Group();
  g.name = 'VacuumTool';
  const dir = new THREE.Vector3(0, Math.cos(0.5), -Math.sin(0.5));
  // glass nozzle: open ring at the skin, widening up into the body
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.0072, 0.0046, 0.016, 32, 1, true), glass('#dff7ff', 0.38));
  nozzle.position.y = 0.008;
  g.add(nozzle);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(0.0047, 0.0006, 10, 40), glass('#ffffff', 0.6));
  lip.rotation.x = Math.PI / 2;
  lip.position.y = 0.0004;
  g.add(lip);
  const led = new THREE.Mesh(
    new THREE.TorusGeometry(0.0075, 0.0007, 10, 40),
    new THREE.MeshStandardMaterial({ color: '#7fe3d6', emissive: new THREE.Color('#38d4c0'), emissiveIntensity: 0.3, roughness: 0.3 }),
  );
  led.rotation.x = Math.PI / 2;
  led.position.y = 0.0165;
  g.add(led);
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.0082, 0.0078, 0.004, 32), satin('#f4f6f7'));
  collar.position.y = 0.0185;
  g.add(collar);
  const bodyStart = new THREE.Vector3(0, 0.0205, 0);
  const body = lean(new THREE.Mesh(new THREE.CapsuleGeometry(0.0105, 0.085, 8, 28), satin('#f6f3f1')), bodyStart, dir, 0.1);
  g.add(body);
  const stripe = lean(new THREE.Mesh(new THREE.CylinderGeometry(0.0107, 0.0107, 0.012, 28), satin('#8fd9cc')), bodyStart.clone().addScaledVector(dir, 0.03), dir, 0.012);
  g.add(stripe);
  const button = new THREE.Mesh(new THREE.SphereGeometry(0.0026, 14, 10), satin('#ff9f8a'));
  button.position.copy(bodyStart).addScaledVector(dir, 0.05).add(new THREE.Vector3(0, 0.0095, 0.0045));
  g.add(button);
  // a soft swirl inside the nozzle that spins with suction
  const swirl = new THREE.Mesh(
    new THREE.TorusGeometry(0.003, 0.00035, 6, 24, Math.PI * 1.4),
    new THREE.MeshBasicMaterial({ color: '#bdf3ff', transparent: true, opacity: 0.0, depthWrite: false }),
  );
  swirl.rotation.x = Math.PI / 2;
  swirl.position.y = 0.006;
  g.add(swirl);
  g.userData.parts = { led, swirl, nozzle };
  g.userData.mouth = new THREE.Vector3(0, 0.012, 0);
  return g;
}

export function makeBrush(quality = 'high') {
  const g = new THREE.Group();
  g.name = 'BrushTool';
  const head = new THREE.Group();
  g.add(head);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.0105, 0.0098, 0.0035, 40), satin('#f7f7f5'));
  disc.position.y = 0.0058;
  head.add(disc);
  // bristles: rings of soft mint and white tufts
  const count = quality === 'low' ? 90 : 260;
  const bristles = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.00022, 0.00034, 0.0042, 5),
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.55 }),
    count,
  );
  const m4 = new THREE.Matrix4();
  const col = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const t = Math.sqrt((i + 0.5) / count);
    const a = i * 2.39996;
    const r = t * 0.0092;
    m4.makeTranslation(Math.cos(a) * r, 0.0021, Math.sin(a) * r);
    bristles.setMatrixAt(i, m4);
    bristles.setColorAt(i, col.set(t > 0.7 ? '#9fe6d8' : '#ffffff'));
  }
  head.add(bristles);
  const dir = new THREE.Vector3(0, Math.sin(0.55), -Math.cos(0.55));
  const neckStart = new THREE.Vector3(0, 0.0075, -0.006);
  const neck = lean(new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0045, 0.02, 20), satin('#f7f7f5')), neckStart, dir, 0.02);
  g.add(neck);
  const hStart = neckStart.clone().addScaledVector(dir, 0.02);
  const handle = lean(new THREE.Mesh(new THREE.CapsuleGeometry(0.0085, 0.065, 8, 24), satin('#9fe6d8')), hStart, dir, 0.08);
  g.add(handle);
  const btn = new THREE.Mesh(new THREE.SphereGeometry(0.0024, 12, 8), satin('#ffffff'));
  btn.position.copy(hStart).addScaledVector(dir, 0.03).add(new THREE.Vector3(0, 0.0075, 0.0025));
  g.add(btn);
  g.userData.parts = { head };
  return g;
}

export function makeFoldedTowel() {
  const g = new THREE.Group();
  g.name = 'TowelTool';
  const mat = towelMaterial();
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.012, 0.035, 6, 2, 4), mat);
  // round it a little
  const p = box.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    p.setY(i, y * (1 - 0.35 * (x / 0.025) ** 2));
    p.setZ(i, z * (1 - 0.08 * Math.abs(y) / 0.006));
  }
  box.geometry.computeVertexNormals();
  box.position.y = 0.012;
  g.add(box);
  g.userData.parts = { box };
  return g;
}

let _towelTex = null;
export function towelTexture() {
  if (_towelTex) return _towelTex;
  const s = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = s;
  const c = cv.getContext('2d');
  c.fillStyle = '#f4efe8';
  c.fillRect(0, 0, s, s);
  // terry loops
  for (let i = 0; i < 5200; i++) {
    const x = Math.random() * s, y = Math.random() * s;
    const l = 200 + Math.random() * 55;
    c.fillStyle = `rgba(${l},${l - 6},${l - 14},0.55)`;
    c.beginPath();
    c.arc(x, y, 0.8 + Math.random() * 1.4, 0, Math.PI * 2);
    c.fill();
  }
  // woven border stripes
  c.fillStyle = 'rgba(143,217,204,0.55)';
  for (let k = 0; k < 2; k++) c.fillRect(0, 18 + k * 10, s, 4);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 2);
  _towelTex = t;
  return t;
}

export function towelMaterial() {
  return new THREE.MeshPhysicalMaterial({
    color: '#ffffff', map: towelTexture(), roughness: 0.95, sheen: 1, sheenRoughness: 0.6, sheenColor: new THREE.Color('#ffffff'), side: THREE.DoubleSide,
  });
}

export function makeSponge() {
  const g = new THREE.Group();
  g.name = 'CleanserTool';
  const geo = new THREE.SphereGeometry(0.011, 28, 18);
  geo.scale(1.25, 0.55, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < 0) pos.setY(i, y * 0.45); // flat working face
  }
  geo.computeVertexNormals();
  const sponge = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ color: '#ffd9d2', roughness: 0.85, sheen: 1, sheenColor: new THREE.Color('#ffffff') }));
  sponge.position.y = 0.0028;
  g.add(sponge);
  // a cap of foam on top
  const foam = new THREE.Mesh(new THREE.SphereGeometry(0.004, 14, 10), new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.6, sheen: 1 }));
  foam.position.set(0.004, 0.008, 0.002);
  foam.scale.set(1.4, 0.7, 1.2);
  g.add(foam);
  g.userData.parts = { sponge, foam };
  return g;
}

export function makeDropper() {
  const g = new THREE.Group();
  g.name = 'SerumTool';
  const lift = 0.018;
  const pip = new THREE.Mesh(new THREE.CylinderGeometry(0.0021, 0.0009, 0.03, 20, 1, true), glass('#fff4e0', 0.45));
  pip.position.y = lift + 0.015;
  g.add(pip);
  const serum = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0016, 0.0008, 0.018, 16),
    new THREE.MeshPhysicalMaterial({ color: '#ffc46b', roughness: 0.1, transparent: true, opacity: 0.8, emissive: new THREE.Color('#ff9f3a'), emissiveIntensity: 0.25 }),
  );
  serum.position.y = lift + 0.009;
  g.add(serum);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.0009, 12, 8), glass('#ffffff', 0.6));
  tip.position.y = lift;
  g.add(tip);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.0042, 20, 14), satin('#d98b8b'));
  bulb.scale.set(1, 1.5, 1);
  bulb.position.y = lift + 0.035;
  g.add(bulb);
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.0034, 0.0034, 0.004, 20), satin('#c9a46b'));
  collar.position.y = lift + 0.0305;
  g.add(collar);
  g.userData.parts = { bulb, serum, tip };
  g.userData.tipOffset = lift;
  return g;
}

export const TOOL_MODEL_FACTORY = {
  extractor: makeExtractor,
  vacuum: makeVacuum,
  brush: makeBrush,
  towel: makeFoldedTowel,
  cleanser: makeSponge,
  serum: makeDropper,
};

/** Sets how see-through a tool in hand is (it lets the case under it show while working). */
export function setGhostAlpha(g, alpha) {
  if (g.userData.alpha === alpha) return;
  g.userData.alpha = alpha;
  g.traverse((o) => {
    if (!o.isMesh || o.userData.solid) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      m.transparent = true;
      m.opacity = alpha;
      m.depthWrite = alpha > 0.9;
    }
  });
}

export function disposeObject(o) {
  // loaded models are cached and shared by every round: throwing them away would freeze the next round
  if (o.userData.sharedAsset) return;
  o.dispose?.();
  o.geometry?.dispose?.();
  if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { if (m.map && m.map !== _towelTex) m.map.dispose(); m.dispose(); });
  o.children.slice().forEach(disposeObject);
}
