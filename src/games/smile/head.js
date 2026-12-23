// The customer's face on the menu, and the glide from the face into the open mouth.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { assetUrl } from '../../app/assetUrl.js';
import { setupCharacterMaterials } from '../../game/character/skinMaterials.js';
import { smooth } from '../ear/noise.js';

const lerp = THREE.MathUtils.lerp;
const v = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export class HeadStage {
  constructor(gl, env, reduceMotion, lite) {
    this.gl = gl;
    this.lite = lite;
    this.reduceMotion = reduceMotion;
    const s = (this.scene = new THREE.Scene());
    s.background = new THREE.Color('#17303c');
    s.environment = env;
    s.environmentIntensity = 0.35;
    const key = new THREE.DirectionalLight('#fff0df', 2.6);
    key.position.set(0.9, 0.8, 1);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -0.35, right: 0.35, top: 0.35, bottom: -0.35, near: 0.1, far: 3 });
    key.shadow.normalBias = 0.01;
    key.shadow.radius = 5;
    const fill = new THREE.DirectionalLight('#cfe6ff', 0.8);
    fill.position.set(-1, 0.2, 0.7);
    const rim = new THREE.DirectionalLight('#9fdcff', 2.4);
    rim.position.set(-0.6, 0.6, -1);
    s.add(key, fill, rim, new THREE.HemisphereLight('#fff4ea', '#23383f', 0.5));
    this.root = new THREE.Group();
    s.add(this.root);
    this.draco = new DRACOLoader().setDecoderPath(assetUrl('/draco/'));
    this.gltf = new GLTFLoader().setDRACOLoader(this.draco);
    this.mouth = new THREE.Vector3(0, -0.068, 0.1);
    this.morphs = [];
    this.happy = false;
  }

  /** Loads a customer's face. Resolves when it is on screen, or when it could not be loaded. */
  async show(customer, camera) {
    if (this.customerId === customer.id) return;
    this.customerId = customer.id;
    try {
      this.manifest ||= await fetch(assetUrl('/assets/characters/manifest.json')).then((r) => r.json());
      const m = this.manifest;
      const id = m.customerModels?.[customer.id] || 'head';
      const entry = { ...(m[id] || {}), ...(m.models?.[id] || {}) };
      if (this.modelId === id) return;
      const g = await this.gltf.loadAsync(assetUrl((this.lite && entry.urlLite) || entry.url)); // phones get the lighter face
      if (this.disposed || this.customerId !== customer.id) return;
      this._clear();
      const obj = g.scene;
      if (entry.scale == null) {
        obj.scale.setScalar(0.24 / (new THREE.Box3().setFromObject(obj).getSize(v).y || 1));
        obj.updateMatrixWorld(true);
        obj.position.sub(new THREE.Box3().setFromObject(obj).getCenter(v));
      }
      setupCharacterMaterials(obj, { faceMeshName: entry.faceMeshName, quality: 'medium', shadows: true });
      obj.traverse((o) => {
        if (o.morphTargetDictionary) this.morphs.push(o);
        if (!o.isMesh || !/hair/i.test(`${o.name} ${o.material?.name || ''}`)) return;
        for (const mat of [].concat(o.material)) {
          mat.color?.multiplyScalar(0.42);
          mat.envMapIntensity = 0.25;
          mat.roughness = 0.8;
        }
      });
      this.root.add(obj);
      this.root.updateMatrixWorld(true);
      this.modelId = id;
      const nose = obj.getObjectByName('anchor_nose');
      const chin = obj.getObjectByName('anchor_chin');
      if (nose && chin) this.mouth.copy(nose.getWorldPosition(new THREE.Vector3())).lerp(chin.getWorldPosition(v), 0.45);
      await this.gl.compileAsync(this.scene, camera).catch(() => {});
    } catch (e) {
      console.warn('[smile] face did not load', e);
    }
  }

  _clear() {
    this.morphs = [];
    this.root.children.slice().forEach((c) => {
      c.traverse((o) => {
        o.geometry?.dispose();
        for (const m of [].concat(o.material || [])) {
          for (const t of Object.values(m)) if (t?.isTexture) t.dispose();
          m.dispose();
        }
      });
      this.root.remove(c);
    });
  }

  _express(name, w) {
    for (const m of this.morphs) {
      const i = m.morphTargetDictionary[name];
      if (i != null) m.morphTargetInfluences[i] = w;
    }
  }

  /** Glides from the face to the opening mouth. Resolves when the camera is there. */
  fly() {
    return new Promise((done) => (this.trip = { t: 0, done }));
  }

  step(dt, time, cam, w, h) {
    const portrait = w < h;
    const sway = this.reduceMotion ? 0 : Math.sin(time * 0.35) * 0.14;
    let yaw = 0.3 + sway;
    let dist = portrait ? 0.98 : 0.74;
    let shift = 1;
    let open = 0;
    v.set(0, 0, 0);
    if (this.trip) {
      const f = this.trip;
      f.t += dt;
      const go = smooth(0.7, 2.5, f.t);
      open = smooth(0.2, 1.3, f.t);
      yaw *= 1 - smooth(0, 1.4, f.t);
      dist = lerp(dist, 0.13, go);
      v.lerp(this.mouth, go);
      shift = 1 - smooth(0, 0.7, f.t);
      if (f.t > 2.35 && f.done) {
        const done = f.done;
        f.done = null;
        done();
      }
    }
    cam.fov = 28;
    cam.position.set(v.x + Math.sin(yaw) * dist, v.y + 0.02, v.z + Math.cos(yaw) * dist);
    cam.up.copy(UP);
    cam.lookAt(v);
    if (portrait) cam.setViewOffset(w, h, 0, h * 0.2 * shift, w, h);
    else cam.setViewOffset(w, h, -w * 0.2 * shift, 0, w, h);
    cam.updateProjectionMatrix();
    this.root.position.y = this.reduceMotion ? 0 : Math.sin(time * 0.9) * 0.0012;
    this._express('blink', !this.trip && time % 4.3 < 0.16 ? 1 : 0);
    this._express('jawOpen', open);
    this._express('happy', this.happy ? 1 : this.trip ? 0 : 0.25);
  }

  dispose() {
    this.disposed = true;
    this._clear();
    this.draco.dispose();
  }
}
