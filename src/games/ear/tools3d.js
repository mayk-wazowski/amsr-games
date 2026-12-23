// The hand tools. Each one has its working tip at the origin and its handle along +Z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng } from './noise.js';

const steel = () => new THREE.MeshStandardMaterial({ color: '#cfd6da', metalness: 0.95, roughness: 0.24, envMapIntensity: 1.3 });
const mesh = (geo, mat) => {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  return m;
};
/** Rod from z0 to z1 with its own radius at each end. */
const rod = (r0, r1, z0, z1, mat, seg = 20) => mesh(new THREE.CylinderGeometry(r1, r0, z1 - z0, seg).rotateX(Math.PI / 2).translate(0, 0, (z0 + z1) / 2), mat);

export function makeTools() {
  const metal = steel();
  const tools = {};
  const add = (id, ...parts) => {
    const g = new THREE.Group();
    g.name = `Tool_${id}`;
    parts.forEach((p) => g.add(p));
    g.visible = false;
    tools[id] = g;
    return g;
  };

  // pick: a small scoop loop on a slim steel handle
  const loop = mesh(new THREE.TorusGeometry(0.085, 0.017, 10, 28), metal);
  loop.rotation.x = 0.5;
  loop.position.z = 0.07;
  add('pick', loop, rod(0.02, 0.035, 0.14, 1.0, metal), rod(0.035, 0.07, 1.0, 1.5, metal), rod(0.07, 0.07, 1.5, 7, metal));

  // tweezers: two arms that close on a grab
  const arm = (sx) => {
    const g = new THREE.Group();
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(sx * 0.02, 0, 0.35), new THREE.Vector3(sx * 0.1, 0, 1.3), new THREE.Vector3(sx * 0.13, 0, 3), new THREE.Vector3(0, 0, 6)]);
    const geo = new THREE.TubeGeometry(curve, 40, 0.04, 10);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * (0.6 + Math.min(1.4, p.getZ(i))));
    geo.computeVertexNormals();
    g.add(mesh(geo, metal));
    g.userData.sx = sx;
    return g;
  };
  const tw = add('tweezers', arm(-1), arm(1));
  tw.userData.setOpen = (k) => tw.children.forEach((c) => {
    c.position.x = c.userData.sx * (0.015 + k * 0.1);
  });
  tw.userData.setOpen(1);

  // suction: clear tip on a steel tube
  const clear = new THREE.MeshPhysicalMaterial({ color: '#dff2f2', roughness: 0.12, transparent: true, opacity: 0.45, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false });
  const tip = mesh(new THREE.CylinderGeometry(0.1, 0.065, 0.5, 24, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.25), clear);
  tip.castShadow = false;
  const lip = mesh(new THREE.TorusGeometry(0.068, 0.014, 8, 24), new THREE.MeshStandardMaterial({ color: '#9fd8cc', roughness: 0.4 }));
  add('suction', tip, lip, rod(0.075, 0.085, 0.45, 7, metal));

  // drops: glass pipette with the drops' warm oil inside
  const glass = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.05, transparent: true, opacity: 0.32, clearcoat: 1, depthWrite: false });
  const oil = new THREE.MeshPhysicalMaterial({ color: '#e0a02e', roughness: 0.1, transparent: true, opacity: 0.75, clearcoat: 1 });
  add('drops', rod(0.022, 0.07, 0, 0.6, glass), rod(0.07, 0.07, 0.6, 3.4, glass), rod(0.014, 0.048, 0.03, 0.6, oil), rod(0.048, 0.048, 0.6, 1.5, oil), rod(0.11, 0.11, 3.4, 7, new THREE.MeshStandardMaterial({ color: '#c9574d', roughness: 0.6 })));

  // rinse: soft nozzle
  const soft = new THREE.MeshPhysicalMaterial({ color: '#8fd3e8', roughness: 0.35, clearcoat: 0.6 });
  add('rinse', rod(0.035, 0.065, 0, 0.7, soft), rod(0.065, 0.1, 0.7, 1.1, soft), rod(0.085, 0.085, 1.1, 7, new THREE.MeshStandardMaterial({ color: '#f1f4f4', roughness: 0.4 })));

  // swab: a wide, short cotton head that stays off the eardrum
  const cotton = new THREE.MeshStandardMaterial({ color: '#fbf8f1', roughness: 1 });
  const head = mesh(new THREE.CapsuleGeometry(0.12, 0.26, 10, 24).rotateX(Math.PI / 2).translate(0, 0, 0.2), cotton);
  add('swab', head, rod(0.04, 0.04, 0.4, 7, new THREE.MeshStandardMaterial({ color: '#e9dcc2', roughness: 0.7 })));

  // brush: a fluffy round head of fine soft hairs
  const r = rng(77);
  const hairs = [];
  const at = new THREE.Vector3();
  const q = new THREE.Quaternion();
  for (let i = 0; i < 1100; i++) {
    const a = i * 2.39996;
    const z = 1 - (i / 1099) * 1.75;
    const w = Math.sqrt(Math.max(0, 1 - z * z));
    at.set(Math.cos(a) * w + (r() - 0.5) * 0.3, Math.sin(a) * w + (r() - 0.5) * 0.3, -z).normalize();
    const len = 0.2 + r() * 0.07;
    q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), at);
    hairs.push(new THREE.ConeGeometry(0.013, len, 3, 1).translate(0, len / 2 + 0.03, 0).applyQuaternion(q).translate(0, 0, 0.3));
  }
  const fluff = mesh(mergeGeometries([...hairs, new THREE.SphereGeometry(0.13, 20, 14).translate(0, 0, 0.3)]), new THREE.MeshStandardMaterial({ color: '#ffc6d9', roughness: 1, emissive: new THREE.Color('#a34a6b'), emissiveIntensity: 0.35 }));
  hairs.forEach((h) => h.dispose());
  add('brush', fluff, rod(0.05, 0.05, 0.4, 0.75, new THREE.MeshStandardMaterial({ color: '#f4c95a', roughness: 0.3 })), rod(0.05, 0.075, 0.75, 7, new THREE.MeshStandardMaterial({ color: '#7fd9c0', roughness: 0.4 })));
  return tools;
}
