import { useMemo, useEffect } from 'react';
import * as THREE from 'three';
import { getPoreNormalMap } from './skinMaterials.js';

// PLACEHOLDER: a sculpted mannequin head built in code so the camera, tools and
// treatment flow can be tested before the realistic head model is in
// public/assets/characters/. It is labeled as a placeholder in the HUD.

const g2 = (a, b) => Math.exp(-(a * a + b * b));
const smooth = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

function buildHeadGeometry() {
  const geo = new THREE.SphereGeometry(1, 180, 140);
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const { x, y, z } = v;
    let X = x * 0.76;
    let Y = y * 1.0;
    let Z = z * 0.9;
    if (y > 0.2) X *= 1 + 0.05 * (y - 0.2);
    if (z < 0) Z *= 1.1 + (y > 0 ? 0.05 * y : 0);
    if (y < 0) {
      const t = -y;
      X *= 1 - 0.33 * Math.pow(t, 1.6);
      if (z > 0) Z *= 1 - 0.1 * t * t;
      if (z < 0) Z *= 1 - 0.35 * Math.pow(t, 1.4);
    }
    const front = smooth(0.55, 0.95, z);
    const ax = Math.abs(x);
    // chin
    Z += 0.07 * g2(x / 0.2, (y + 0.8) / 0.12) * smooth(0.2, 0.7, z);
    // nose bridge + tip + wings
    Z += 0.2 * g2(x / 0.075, (y + 0.06) / 0.2) * front;
    Z += 0.06 * g2(x / 0.07, (y + 0.22) / 0.06) * front;
    Z += 0.03 * g2((ax - 0.085) / 0.04, (y + 0.24) / 0.04) * front;
    // eye sockets with closed, relaxed lids
    Z -= 0.075 * g2((ax - 0.3) / 0.13, (y - 0.12) / 0.09) * front;
    Z += 0.04 * g2((ax - 0.3) / 0.1, (y - 0.1) / 0.055) * front;
    // brow ridge
    Z += 0.035 * g2((ax - 0.27) / 0.2, (y - 0.25) / 0.05) * front;
    // cheekbones
    Z += 0.035 * g2((ax - 0.46) / 0.16, (y + 0.02) / 0.14) * smooth(0.2, 0.7, z);
    X += Math.sign(x) * 0.02 * g2((ax - 0.6) / 0.2, (y + 0.02) / 0.15);
    // lips and mouth line
    Z += 0.045 * g2(x / 0.17, (y + 0.43) / 0.045) * front;
    Z += 0.05 * g2(x / 0.15, (y + 0.53) / 0.05) * front;
    Z -= 0.022 * g2(x / 0.19, (y + 0.48) / 0.014) * front;
    // philtrum groove
    Z -= 0.01 * g2(x / 0.03, (y + 0.35) / 0.06) * front;
    p.setXYZ(i, X, Y, Z);
  }
  geo.computeVertexNormals();
  geo.scale(0.118, 0.118, 0.118);
  geo.translate(0, 0.0, 0);
  // uv2 for aoMap compatibility
  geo.setAttribute('uv1', geo.attributes.uv.clone());
  return geo;
}

export function Robe({ neckY = -0.13, neckZ = -0.01, neckRadius = 0.052 }) {
  const lathe = useMemo(() => {
    const pts = [
      [neckRadius + 0.006, 0],
      [neckRadius + 0.012, -0.02],
      [0.1, -0.06],
      [0.17, -0.1],
      [0.205, -0.15],
      [0.215, -0.32],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const g = new THREE.LatheGeometry(pts, 96);
    g.scale(1, 1, 0.58);
    return g;
  }, [neckRadius]);
  return (
    <group position={[0, neckY, neckZ]}>
      <mesh geometry={lathe} castShadow receiveShadow>
        <meshPhysicalMaterial color="#f4efe7" roughness={0.95} sheen={1} sheenRoughness={0.8} sheenColor="#ffffff" side={THREE.DoubleSide} />
      </mesh>
      {/* rolled towel collar */}
      <mesh position={[0, -0.012, 0]} rotation-x={Math.PI / 2} scale={[1, 0.62, 1]} castShadow>
        <torusGeometry args={[neckRadius + 0.018, 0.018, 18, 72]} />
        <meshPhysicalMaterial color="#fbf8f3" roughness={1} sheen={1} sheenRoughness={0.9} sheenColor="#ffffff" />
      </mesh>
    </group>
  );
}

export default function PlaceholderHead({ quality = 'medium', onBuilt }) {
  const headGeo = useMemo(buildHeadGeometry, []);
  const skin = useMemo(() => {
    const params = {
      name: 'skin_placeholder',
      color: new THREE.Color('#e2ab92'),
      roughness: 0.56,
      normalMap: getPoreNormalMap(),
      normalScale: new THREE.Vector2(0.35, 0.35),
    };
    if (quality === 'low') return new THREE.MeshStandardMaterial(params);
    return new THREE.MeshPhysicalMaterial({
      ...params,
      sheen: 0.35,
      sheenRoughness: 0.55,
      sheenColor: new THREE.Color('#ffb59c'),
      specularIntensity: 0.4,
      clearcoat: 0.05,
      clearcoatRoughness: 0.5,
    });
  }, [quality]);
  const turbanGeo = useMemo(() => new THREE.SphereGeometry(1, 72, 36, 0, Math.PI * 2, 0, 1.2), []);

  useEffect(
    () => () => {
      headGeo.dispose();
      skin.dispose();
      turbanGeo.dispose();
    },
    [headGeo, skin, turbanGeo]
  );

  return (
    <group
      ref={(g) => {
        if (g && onBuilt && !g.userData._built) {
          g.userData._built = true;
          onBuilt(g);
        }
      }}
      name="PlaceholderHeadRoot"
    >
      <mesh name="Face_Placeholder" geometry={headGeo} material={skin} castShadow receiveShadow userData={{ isSkin: true }} />
      {/* ears */}
      {[-1, 1].map((s) => (
        <mesh key={s} name="Ear_Placeholder" position={[s * 0.088, -0.005, -0.012]} rotation-y={s * 0.35} scale={[0.014, 0.034, 0.022]} material={skin} castShadow>
          <sphereGeometry args={[1, 32, 24]} />
        </mesh>
      ))}
      {/* neck */}
      <mesh name="Neck_Placeholder" position={[0, -0.16, -0.022]} material={skin} castShadow receiveShadow>
        <cylinderGeometry args={[0.048, 0.054, 0.11, 48]} />
      </mesh>
      {/* spa towel wrap over the hair */}
      <group position={[0, 0.012, -0.012]} rotation-x={-0.5}>
        <mesh geometry={turbanGeo} scale={[0.097, 0.118, 0.11]} castShadow>
          <meshPhysicalMaterial color="#f7f3ec" roughness={1} sheen={1} sheenRoughness={0.85} sheenColor="#ffffff" />
        </mesh>
        <mesh position={[0, 0.042, 0]} rotation-x={Math.PI / 2} scale={[0.098, 0.111, 0.1]} castShadow>
          <torusGeometry args={[0.93, 0.085, 16, 96]} />
          <meshPhysicalMaterial color="#fbf8f2" roughness={1} sheen={1} sheenRoughness={0.85} sheenColor="#ffffff" />
        </mesh>
      </group>
      <Robe neckY={-0.2} neckZ={-0.022} neckRadius={0.052} />
    </group>
  );
}
