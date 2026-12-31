// The little steel dish in the corner: everything that comes out lands in it and piles up. Ear and Smile Perfect share it.
// It is drawn over the game with its own flat camera, one unit for each pixel, so it never touches the walls of an ear.
import * as THREE from 'three';
import { smooth } from './noise.js';

const ONE = new THREE.Vector3(1, 1, 1);
const MAX = 84; // small pieces in the pile
const v = new THREE.Vector3();
const o = new THREE.Object3D();
const col = new THREE.Color();

function cottonTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#f1efe9';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 128; i += 4)
    for (let j = 0; j < 128; j += 4) {
      g.fillStyle = (i + j) % 8 ? 'rgba(150,160,158,0.35)' : 'rgba(255,255,255,0.8)';
      g.fillRect(i, j, 3, 2);
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 2);
  return t;
}

export class Tray {
  /** env: the light all round. geo: the shape of a small piece, about 1 in size. sharp: broken faces instead of soft ones. */
  constructor(env, geo, sharp = false) {
    this.scene = new THREE.Scene();
    this.scene.environment = env;
    this.scene.environmentIntensity = 0.55;
    this.camera = new THREE.OrthographicCamera(0, 1, 1, 0, -2000, 2000);
    const sun = new THREE.DirectionalLight('#fff4e6', 2.1);
    sun.position.set(-0.5, 1, 0.8);
    this.scene.add(sun, new THREE.HemisphereLight('#ffffff', '#6a5a50', 0.7));
    this.dish = new THREE.Group();
    this.dish.rotation.x = 0.95; // seen from above, at a slant
    this.scene.add(this.dish);
    const rim = [[0, 0], [0.36, 0], [0.42, 0.015], [0.47, 0.06], [0.495, 0.11], [0.53, 0.118], [0.535, 0.105], [0.505, 0.095], [0.48, 0.045], [0.43, -0.005], [0, -0.012]].map(([x, y]) => new THREE.Vector2(x, y));
    const steel = new THREE.Mesh(new THREE.LatheGeometry(rim, 56), new THREE.MeshStandardMaterial({ color: '#cfd6d8', metalness: 0.95, roughness: 0.24, envMapIntensity: 1.5, side: THREE.DoubleSide }));
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.41, 0.03, 48), new THREE.MeshStandardMaterial({ map: cottonTexture(), roughness: 1, envMapIntensity: 0.5 }));
    pad.position.y = 0.02;
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.2, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#3a2a1c', transparent: true, opacity: 0.22, depthWrite: false }));
    this.shadow.position.y = 0.038;
    this.shadow.visible = false;
    this.geo = geo;
    this.mat = new THREE.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3, envMapIntensity: 0.7, flatShading: sharp });
    this.fly = this.mat.clone();
    this.pile = new THREE.InstancedMesh(geo, this.mat, MAX);
    this.pile.frustumCulled = false;
    this.pile.setColorAt(0, col.set('#ffffff'));
    this.dish.add(steel, pad, this.shadow, this.pile);
    this.air = []; // what is still flying
    this.kept = []; // whole things that keep their own shape
    this.reset();
  }

  reset() {
    this.n = 0;
    this.landed = 0;
    this.bump = 0;
    this.shown = 0;
    this.pile.count = 0;
    this.shadow.visible = false;
    for (const f of [...this.air, ...this.kept]) f.mesh.removeFromParent();
    this.air = [];
    this.kept = [];
  }

  /** Where the dish goes: the lower left corner, clear of the tools. */
  resize(w, h) {
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.camera.right = w;
    this.camera.top = h;
    this.camera.updateProjectionMatrix();
    const side = (w - 620) / 2; // the room beside the tools
    const beside = side > 96;
    const size = beside ? Math.min(side - 24, 190, h * 0.3) : Math.min(w * (w < 350 ? 0.19 : 0.27), h * 0.24, 118);
    this.dish.scale.setScalar(size / 1.07);
    this.dish.position.set(size / 2 + (beside ? 18 : 10), beside ? size * 0.42 + 12 : size * 0.4 + (h < 520 && w > h ? 90 : 170), 0);
  }

  _slot() {
    const i = this.n++ % MAX;
    const layer = Math.floor(i / 22);
    const k = ((i % 22) + 0.5) / 22;
    const a = i * 2.39996 + layer;
    const r = 0.34 * Math.sqrt(k) * (1 - layer * 0.16);
    return { i, at: new THREE.Vector3(Math.cos(a) * r, 0.065 + layer * 0.05, Math.sin(a) * r) };
  }

  /** Something small flies into the dish. from: its place on the screen, as a camera projects it. size: in pixels. colors: [dark, light]. own: the piece itself, to fly as it is. */
  toss(from, size, colors, own) {
    const { i, at } = this._slot();
    const color = new THREE.Color(colors[0]).lerp(col.set(colors[1]), Math.random() * 0.8);
    const mesh = own ? own.clone() : new THREE.Mesh(this.geo, this.fly);
    mesh.castShadow = mesh.receiveShadow = false;
    if (!own) this.fly.color.copy(color);
    this._fly(mesh, from, size, at, 0.05 + Math.min(0.032, size * 0.0007) + Math.random() * 0.012, { i, color, small: true });
  }

  /** Something that keeps its own look: the big piece, or a bit of food. wide: how much of the dish it takes. */
  keep(thing, from, size, wide, spot) {
    const mesh = thing.clone();
    mesh.visible = true;
    mesh.traverse((x) => (x.castShadow = x.receiveShadow = false));
    this._fly(mesh, from, size, spot || new THREE.Vector3(0, 0.05 + wide * 0.55, -0.03), wide, { big: wide > 0.14 });
  }

  _fly(mesh, from, size, at, wide, more) {
    const start = new THREE.Vector3((from.x * 0.5 + 0.5) * this.w, (from.y * 0.5 + 0.5) * this.h, 700);
    mesh.position.copy(start);
    // it leaves with the shape and turn it had, and rounds off on the way
    const shape = mesh.scale.clone().divideScalar(Math.max(mesh.scale.x, mesh.scale.y, mesh.scale.z, 1e-4));
    const turn = mesh.rotation.clone();
    mesh.scale.copy(shape).multiplyScalar(size);
    this.scene.add(mesh);
    this.air.push({ mesh, shape, turn, start, size, at, wide, t: 0, spin: 5 + Math.random() * 5, ...more });
  }

  step(dt) {
    const s = this.dish.scale.x;
    this.bump += (0 - this.bump) * (1 - Math.exp(-dt * 9));
    this.dish.updateMatrixWorld();
    for (const f of this.air) {
      f.t += dt * (f.big ? 1.25 : 1.55);
      const k = smooth(0, 1, Math.min(1, f.t));
      v.copy(f.at).applyMatrix4(this.dish.matrixWorld);
      f.mesh.position.lerpVectors(f.start, v, k);
      f.mesh.position.y += Math.sin(k * Math.PI) * this.h * (f.big ? 0.06 : 0.1);
      f.mesh.scale.copy(f.shape).lerp(ONE, k).multiplyScalar(f.size + (f.wide * s - f.size) * k);
      f.mesh.rotation.set(f.turn.x + f.spin * f.t, f.turn.y + f.spin * 0.6 * f.t, f.turn.z);
      if (f.t < 1) continue;
      this.landed += 1;
      this.bump = Math.max(this.bump, f.big ? 1 : 0.35);
      f.mesh.removeFromParent();
      if (f.small) {
        o.position.copy(f.at);
        o.rotation.set(f.spin, f.spin * 2, f.spin * 3);
        o.scale.setScalar(f.wide);
        o.updateMatrix();
        this.pile.setMatrixAt(f.i, o.matrix);
        this.pile.setColorAt(f.i, f.color);
        this.pile.count = Math.max(this.pile.count, f.i + 1);
        this.pile.instanceMatrix.needsUpdate = this.pile.instanceColor.needsUpdate = true;
      } else {
        f.mesh.position.copy(f.at);
        f.mesh.scale.setScalar(f.wide);
        f.mesh.rotation.set(-0.5, 0.5, 0.2);
        if (f.big) {
          // one big thing at a time: a treasure stays, a lump makes room
          const old = this.kept.find((q) => q.big);
          if (old && old.wide > f.wide) continue;
          if (old) {
            old.mesh.removeFromParent();
            this.kept.splice(this.kept.indexOf(old), 1);
          }
        }
        this.dish.add(f.mesh);
        this.kept.push(f);
        f.sink = 1;
        if (f.big) {
          this.shadow.visible = true;
          this.shadow.scale.setScalar(Math.min(1.9, f.wide * 6));
        }
      }
    }
    this.air = this.air.filter((f) => f.t < 1);
    // it squashes a little as it lands, then settles
    for (const f of this.kept) {
      if (f.sink <= 0) continue;
      f.sink = Math.max(0, f.sink - dt * 2.2);
      const j = Math.sin(f.sink * 16) * f.sink * f.sink * 0.2;
      f.mesh.scale.set(f.wide * (1 + j), f.wide * (1 - j), f.wide * (1 + j));
    }
    this.shown += ((this.n || this.kept.length || this.air.length ? 1 : 0) - this.shown) * (1 - Math.exp(-dt * 7));
    this.dish.rotation.z = Math.sin(this.bump * 9) * this.bump * 0.05;
  }

  render(gl) {
    if (this.shown < 0.02) return;
    const auto = gl.autoClear;
    const x = this.dish.position.x;
    this.dish.position.x = x - (1 - smooth(0, 1, this.shown)) * (this.dish.scale.x + 40); // it slides in with the first piece
    gl.autoClear = false;
    gl.clearDepth();
    gl.render(this.scene, this.camera);
    this.dish.position.x = x;
    gl.autoClear = auto;
  }

  dispose() {
    this.reset();
    this.dish.traverse((m) => {
      if (m.geometry && m.geometry !== this.geo) m.geometry.dispose();
      m.material?.map?.dispose();
      m.material?.dispose();
    });
    this.pile.dispose();
    this.fly.dispose();
  }
}
