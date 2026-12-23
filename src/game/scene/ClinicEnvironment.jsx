import { useMemo, useRef, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { RoundedBox, Sparkles } from '@react-three/drei';
import * as THREE from 'three';

/* ------------------------------------------------------------------ */
/* Procedural clinic backdrop. Everything is built in code, so the     */
/* game needs no downloaded environment to look finished.              */
/* ------------------------------------------------------------------ */

function usePlasterTexture(c1, c2) {
  const tex = useMemo(() => {
    const w = 256;
    const h = 512;
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const g = cv.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, c2);
    grad.addColorStop(0.55, c1);
    grad.addColorStop(1, c1);
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    // soft plaster noise
    const img = g.getImageData(0, 0, w, h);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = (Math.random() - 0.5) * 7;
      img.data[i] += n;
      img.data[i + 1] += n;
      img.data[i + 2] += n;
    }
    g.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [c1, c2]);
  useEffect(() => () => tex.dispose(), [tex]);
  return tex;
}

function Wall({ theme }) {
  const tex = usePlasterTexture(theme.wall, theme.wall2);
  return (
    <group>
      <mesh position={[0, 0.2, -1.15]} receiveShadow>
        <planeGeometry args={[7, 4.4]} />
        <meshStandardMaterial map={tex} roughness={0.95} />
      </mesh>
      {/* floor */}
      <mesh position={[0, -0.95, 0]} rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[7, 5]} />
        <meshStandardMaterial color={theme.floor} roughness={0.6} metalness={0.05} />
      </mesh>
      {/* skirting strip with accent glow */}
      <mesh position={[0, -0.93, -1.13]}>
        <boxGeometry args={[7, 0.02, 0.02]} />
        <meshStandardMaterial color={theme.accent} emissive={theme.accent} emissiveIntensity={0.6} />
      </mesh>
      {/* vertical wood slat panel, right side */}
      <group position={[1.25, 0.05, -1.1]}>
        {Array.from({ length: 14 }).map((_, i) => (
          <mesh key={i} position={[i * 0.075 - 0.5, 0, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.045, 2.6, 0.05]} />
            <meshStandardMaterial color={theme.id === 'theme_marble' ? '#b49b7c' : '#6b4f3d'} roughness={0.7} />
          </mesh>
        ))}
      </group>
      {/* arched niche behind the chair */}
      <mesh position={[-0.02, 0.1, -1.14]}>
        <planeGeometry args={[1.05, 1.5]} />
        <meshStandardMaterial color={theme.wall2} roughness={1} transparent opacity={0.55} />
      </mesh>
    </group>
  );
}

function Headrest() {
  return (
    <group position={[0, -0.09, -0.2]}>
      <RoundedBox args={[0.34, 0.27, 0.07]} radius={0.03} smoothness={4} castShadow receiveShadow>
        <meshPhysicalMaterial color="#efe6da" roughness={0.55} sheen={0.6} sheenColor="#ffffff" />
      </RoundedBox>
      <mesh position={[0, -0.32, -0.02]} castShadow>
        <cylinderGeometry args={[0.025, 0.025, 0.4, 16]} />
        <meshStandardMaterial color="#b9b2a8" metalness={0.8} roughness={0.3} />
      </mesh>
    </group>
  );
}

function leafGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.09, 0.06, 0.1, 0.22, 0, 0.32);
  s.bezierCurveTo(-0.1, 0.22, -0.09, 0.06, 0, 0);
  const g = new THREE.ShapeGeometry(s, 10);
  // cup the leaf slightly so it catches light
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    p.setZ(i, -Math.abs(x) * 0.35);
  }
  g.computeVertexNormals();
  return g;
}

function Plant({ theme }) {
  const leaf = useMemo(leafGeometry, []);
  const grp = useRef();
  useFrame(({ clock }) => {
    if (grp.current) grp.current.rotation.z = Math.sin(clock.elapsedTime * 0.6) * 0.015;
  });
  const leaves = useMemo(
    () =>
      Array.from({ length: 11 }).map((_, i) => ({
        rotY: (i / 11) * Math.PI * 2,
        tilt: 0.5 + (i % 3) * 0.22,
        h: 0.35 + (i % 4) * 0.12,
        s: 1 + (i % 3) * 0.25,
      })),
    []
  );
  return (
    <group position={[-0.95, -0.95, -0.75]}>
      <mesh position={[0, 0.17, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.14, 0.11, 0.34, 32]} />
        <meshStandardMaterial color={theme.id === 'theme_marble' ? '#e9e4dd' : '#cfc6ba'} roughness={0.8} />
      </mesh>
      <group ref={grp} position={[0, 0.34, 0]}>
        {leaves.map((l, i) => (
          <group key={i} rotation-y={l.rotY}>
            <mesh position={[0, l.h * 0.5, 0]} rotation-x={-0.1}>
              <cylinderGeometry args={[0.004, 0.006, l.h, 6]} />
              <meshStandardMaterial color="#3f6b3a" />
            </mesh>
            <mesh geometry={leaf} position={[0, l.h, 0.0]} rotation-x={-l.tilt} scale={l.s} castShadow>
              <meshStandardMaterial color="#3d7a44" roughness={0.55} side={THREE.DoubleSide} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}

function Shelf({ theme }) {
  const bottles = [
    { x: -0.26, h: 0.14, r: 0.028, c: '#f4efe8' },
    { x: -0.18, h: 0.1, r: 0.035, c: theme.accent },
    { x: -0.09, h: 0.17, r: 0.022, c: '#d9a58f' },
    { x: 0.02, h: 0.07, r: 0.045, c: '#ffffff' },
    { x: 0.13, h: 0.12, r: 0.03, c: '#a7c7bf' },
    { x: 0.23, h: 0.09, r: 0.032, c: '#f1d4c4' },
  ];
  return (
    <group position={[0.72, 0.3, -1.02]}>
      <mesh castShadow receiveShadow>
        <boxGeometry args={[0.72, 0.025, 0.16]} />
        <meshStandardMaterial color={theme.id === 'theme_marble' ? '#a88a62' : '#8a6a52'} roughness={0.6} />
      </mesh>
      {bottles.map((b, i) => (
        <group key={i} position={[b.x, b.h / 2 + 0.013, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[b.r, b.r, b.h, 24]} />
            <meshPhysicalMaterial color={b.c} roughness={0.25} clearcoat={0.8} />
          </mesh>
          <mesh position={[0, b.h / 2 + 0.012, 0]}>
            <cylinderGeometry args={[b.r * 0.55, b.r * 0.55, 0.025, 16]} />
            <meshStandardMaterial color="#c9b08a" metalness={0.8} roughness={0.25} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, -0.3, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.72, 0.025, 0.16]} />
        <meshStandardMaterial color={theme.id === 'theme_marble' ? '#a88a62' : '#8a6a52'} roughness={0.6} />
      </mesh>
      {[-0.22, -0.08, 0.06, 0.2].map((x, i) => (
        <mesh key={i} position={[x, -0.3 + 0.05, 0]} castShadow>
          <boxGeometry args={[0.1, 0.075, 0.1]} />
          <meshStandardMaterial color={['#f3ede5', '#e5d4c6', theme.accent, '#ffffff'][i]} roughness={0.5} />
        </mesh>
      ))}
    </group>
  );
}

function RingLight({ theme }) {
  return (
    <group position={[-0.02, 0.06, -1.05]}>
      <mesh>
        <torusGeometry args={[0.46, 0.018, 16, 96]} />
        <meshStandardMaterial color="#ffffff" emissive={theme.key} emissiveIntensity={2.2} toneMapped={false} />
      </mesh>
      <mesh position={[0, -0.75, -0.02]}>
        <cylinderGeometry args={[0.008, 0.008, 0.6, 8]} />
        <meshStandardMaterial color="#2a2a2a" metalness={0.6} roughness={0.4} />
      </mesh>
    </group>
  );
}

function lotusCurves() {
  const curves = [];
  const petal = (angle, len, width) => {
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const t = (i / 24) * Math.PI;
      const r = Math.sin(t);
      const along = (1 - Math.cos(t)) / 2;
      const x = Math.sin(angle) * along * len + Math.cos(angle) * r * width * (i < 12 ? 1 : -1) * 0.0;
      const y = Math.cos(angle) * along * len;
      pts.push(new THREE.Vector3(x + Math.cos(angle) * Math.sin(t * 2) * width * 0.5, y - Math.sin(angle) * Math.sin(t * 2) * width * 0.5, 0));
    }
    return new THREE.CatmullRomCurve3(pts);
  };
  [-0.9, -0.45, 0, 0.45, 0.9].forEach((a, i) => curves.push(petal(a, i === 2 ? 0.26 : 0.2, 0.09)));
  // base line
  curves.push(new THREE.CatmullRomCurve3([new THREE.Vector3(-0.2, -0.02, 0), new THREE.Vector3(0, -0.05, 0), new THREE.Vector3(0.2, -0.02, 0)]));
  return curves;
}

function NeonLotus({ theme }) {
  const geos = useMemo(() => lotusCurves().map((c) => new THREE.TubeGeometry(c, 48, 0.006, 8, false)), []);
  const mat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: theme.accent, emissive: theme.accent, emissiveIntensity: 2.6, toneMapped: false }),
    [theme.accent]
  );
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame(({ clock }) => {
    mat.emissiveIntensity = 2.6 + Math.sin(clock.elapsedTime * 2.3) * 0.15;
  });
  return (
    <group position={[-0.68, 0.42, -1.12]} scale={0.9}>
      {geos.map((g, i) => (
        <mesh key={i} geometry={g} material={mat} />
      ))}
      <pointLight color={theme.accent} intensity={0.25} distance={0.9} position={[0, 0.1, 0.1]} />
    </group>
  );
}

function Candles() {
  const flames = useRef([]);
  const light = useRef();
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    flames.current.forEach((f, i) => {
      if (!f) return;
      const k = 1 + Math.sin(t * 9 + i * 2) * 0.08 + Math.sin(t * 23 + i) * 0.05;
      f.scale.set(1, k, 1);
    });
    if (light.current) light.current.intensity = 0.35 + Math.sin(t * 11) * 0.04 + Math.sin(t * 17) * 0.03;
  });
  const cs = [
    { x: -0.06, h: 0.12 },
    { x: 0.03, h: 0.09 },
    { x: 0.1, h: 0.06 },
  ];
  return (
    <group position={[0.62, -0.06, -1.0]}>
      {cs.map((c, i) => (
        <group key={i} position={[c.x, c.h / 2 - 0.3 + 0.013, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.026, 0.026, c.h, 24]} />
            <meshStandardMaterial color="#f6efe3" roughness={0.9} />
          </mesh>
          <mesh ref={(el) => (flames.current[i] = el)} position={[0, c.h / 2 + 0.018, 0]}>
            <sphereGeometry args={[0.008, 12, 12]} />
            <meshBasicMaterial color="#ffcf7a" toneMapped={false} />
          </mesh>
        </group>
      ))}
      <pointLight ref={light} color="#ffb35c" intensity={0.35} distance={0.8} position={[0.02, -0.15, 0.08]} />
    </group>
  );
}

function ArtPrint({ theme }) {
  const tex = useMemo(() => {
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 320;
    const g = cv.getContext('2d');
    g.fillStyle = '#f2ece4';
    g.fillRect(0, 0, 256, 320);
    const blob = (x, y, r, c) => {
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, c);
      gr.addColorStop(1, 'rgba(242,236,228,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 256, 320);
    };
    blob(90, 120, 140, theme.accent);
    blob(180, 220, 120, '#e7a68f');
    blob(140, 60, 80, '#f7d9a8');
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [theme.accent]);
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <group position={[-0.7, -0.05, -1.11]}>
      <mesh castShadow>
        <boxGeometry args={[0.34, 0.42, 0.02]} />
        <meshStandardMaterial color="#d7c3a0" metalness={0.6} roughness={0.35} />
      </mesh>
      <mesh position={[0, 0, 0.011]}>
        <planeGeometry args={[0.3, 0.38]} />
        <meshStandardMaterial map={tex} roughness={0.9} />
      </mesh>
    </group>
  );
}

function SceneFog({ theme }) {
  const { scene } = useThree();
  useEffect(() => {
    scene.fog = new THREE.Fog(theme.fog, 1.3, 4.2);
    scene.background = new THREE.Color(theme.fog);
    return () => {
      scene.fog = null;
    };
  }, [scene, theme.fog]);
  return null;
}

export default function ClinicEnvironment({ theme, decorations = [], quality = 'medium' }) {
  const has = (id) => decorations.includes(id);
  return (
    <group>
      <SceneFog theme={theme} />
      <Wall theme={theme} />
      <Headrest />
      {has('deco_ringlight') && <RingLight theme={theme} />}
      {has('deco_plant') && <Plant theme={theme} />}
      {has('deco_shelf') && <Shelf theme={theme} />}
      {has('deco_neon') && <NeonLotus theme={theme} />}
      {has('deco_candles') && <Candles />}
      {has('deco_art') && !has('deco_neon') && <ArtPrint theme={theme} />}
      {has('deco_art') && has('deco_neon') && (
        <group position={[1.42, -0.12, 0]}>
          <ArtPrint theme={theme} />
        </group>
      )}
      {quality !== 'low' && (
        <Sparkles count={quality === 'high' ? 60 : 30} scale={[2.4, 1.4, 1.2]} position={[0, 0.1, -0.7]} size={2.2} speed={0.18} opacity={0.35} color={theme.key} />
      )}
    </group>
  );
}
