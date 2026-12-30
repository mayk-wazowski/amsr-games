import { Suspense, useEffect, useMemo, useState, Component } from 'react';
import { useThree } from '@react-three/fiber';
import { useGLTF, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { assetUrl } from '../../app/assetUrl.js';
import { COMING } from './roomState.js';

// The modelled clinic room from ASSETS (public/assets/environments/). Room units are metres
// with the floor at y=0; the customer's head sits at HEAD_IN_ROOM, so the room is offset by its negative.
export const HEAD_IN_ROOM = new THREE.Vector3(0, 1.22, -0.35);

// Where each decoration goes, in room coordinates (chosen so they read well behind the customer).
const DECO_PLACES = {
  deco_plant: { position: [-1.35, 0, -1.75], rotation: [0, 0.6, 0], scale: 1.15 },
  deco_shelf: { position: [1.15, 1.5, -2.48], rotation: [0, 0, 0] },
  deco_art: { position: [-1.05, 1.55, -2.49], rotation: [0, 0, 0] },
  deco_neon: { position: [-0.55, 1.95, -2.48], rotation: [0, 0, 0] },
  deco_ringlight: { position: [1.2, 0, -1.55], rotation: [0, -0.5, 0] },
  deco_candles: { position: [0.55, 0.97, -2.4], rotation: [0, 0, 0] },
};
const FURNITURE = [
  { id: 'tool_cart', position: [0.85, 0, -0.55], rotation: [0, -0.4, 0] },
  { id: 'vase_flowers', position: [-0.4, 0.97, -2.38], rotation: [0, 0.3, 0] },
];

let manifestPromise = null;
export function loadEnvironmentManifest() {
  if (!manifestPromise) {
    manifestPromise = fetch(assetUrl('assets/environments/manifest.json'))
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
  }
  return manifestPromise;
}

export function useEnvironmentManifest() {
  const [m, setM] = useState(undefined);
  useEffect(() => {
    let live = true;
    loadEnvironmentManifest().then((x) => live && setM(x));
    return () => {
      live = false;
    };
  }, []);
  return m;
}

/** Leaves out what can't be loaded, or shows `fallback` in its place. */
export class Quiet extends Component {
  constructor(p) {
    super(p);
    this.state = { failed: false };
  }
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(e) {
    console.warn('[room] asset failed to load:', e?.message || e);
  }
  render() {
    return this.state.failed ? this.props.fallback ?? null : this.props.children;
  }
}

function prepare(scene, shadows) {
  scene.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = shadows;
      o.receiveShadow = true;
    }
  });
}

function Glb({ url, shadows, ...props }) {
  const { scene } = useGLTF(assetUrl(url), assetUrl('/draco/'));
  const obj = useMemo(() => {
    const c = scene.clone(true);
    prepare(c, shadows);
    return c;
  }, [scene, shadows]);
  return <primitive object={obj} {...props} />;
}

function Room({ url, theme, themeTextures, shadows }) {
  const { scene } = useGLTF(assetUrl(url), assetUrl('/draco/'));
  const marble = themeTextures?.marble?.map;
  const room = useMemo(() => {
    const c = scene.clone(true);
    prepare(c, false);
    c.traverse((o) => {
      if (!o.isMesh) return;
      o.material = o.material.clone();
      o.receiveShadow = true;
    });
    return c;
  }, [scene]);
  const marbleTex = useMarbleTexture(theme.id === 'theme_marble' && marble ? assetUrl(marble) : null);

  useEffect(() => {
    room.traverse((o) => {
      if (!o.isMesh) return;
      const n = o.material.name || '';
      if (/wall/i.test(n)) {
        o.material.color.set(theme.wall2);
        o.material.roughness = 0.95;
      } else if (/floor/i.test(n)) {
        if (!o.material.userData.origMap) o.material.userData.origMap = o.material.map || 'none';
        const orig = o.material.userData.origMap === 'none' ? null : o.material.userData.origMap;
        o.material.map = marbleTex || orig;
        o.material.color.set(marbleTex ? '#ffffff' : theme.id === 'theme_midnight' ? '#8d8a9c' : '#ffffff');
        o.material.needsUpdate = true;
      } else if (/skirt|rail|trim/i.test(n)) {
        o.material.color.set(theme.id === 'theme_marble' ? theme.accent : '#f1ece6');
      }
    });
  }, [room, theme, marbleTex]);
  return <primitive object={room} />;
}

function useMarbleTexture(url) {
  const [tex, setTex] = useState(null);
  useEffect(() => {
    if (!url) return setTex(null);
    let live = true;
    new THREE.TextureLoader().load(url, (t) => {
      if (!live) return;
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(3, 3);
      setTex(t);
    });
    return () => {
      live = false;
    };
  }, [url]);
  return tex;
}

function Fog({ theme }) {
  const { scene } = useThree();
  useEffect(() => {
    scene.fog = new THREE.Fog(theme.fog, 2.6, 7.5);
    scene.background = new THREE.Color(theme.fog);
    return () => {
      scene.fog = null;
    };
  }, [scene, theme.fog]);
  return null;
}

function Headrest() {
  return (
    <group position={[0, -0.05, -0.2]}>
      <RoundedBox args={[0.3, 0.22, 0.06]} radius={0.028} smoothness={4} castShadow receiveShadow>
        <meshPhysicalMaterial color="#efe6da" roughness={0.55} sheen={0.6} sheenColor="#ffffff" />
      </RoundedBox>
    </group>
  );
}

function AccentGlow({ theme }) {
  // soft coloured light on the back wall, like a cove light, to separate the customer from the room
  const ref = useMemo(() => new THREE.Object3D(), []);
  return (
    <>
      <spotLight position={[0, 0.9, -0.6]} angle={0.9} penumbra={1} intensity={6} distance={4} color={theme.accent} target={ref} />
      <primitive object={ref} position={[0, -0.3, -2.1]} />
    </>
  );
}

/** `light`: a phone in a round. The room is only a blurred background there, so it comes small and without furniture. */
export default function RoomEnvironment({ manifest, theme, decorations = [], quality = 'medium', light = false }) {
  const shadows = true; // constant, so switching quality never recompiles shaders
  const offset = HEAD_IN_ROOM.clone().negate();
  return (
    <group>
      <Fog theme={theme} />
      <AccentGlow theme={theme} />
      <group position={offset.toArray()}>
        <Quiet>
          <Suspense fallback={<group name={COMING} />}>
            <Room url={(light && manifest.room.urlLite) || manifest.room.url} theme={theme} themeTextures={manifest.themeTextures} shadows={shadows} />
          </Suspense>
        </Quiet>
        {!light && decorations.map((id) => {
          const d = manifest.decorations?.[id];
          const place = DECO_PLACES[id];
          if (!d?.url || !place) return null;
          return (
            <Quiet key={id}>
              <Suspense fallback={<group name={COMING} />}>
                <Glb url={d.url} shadows={shadows} position={place.position} rotation={place.rotation} scale={place.scale || 1} />
              </Suspense>
            </Quiet>
          );
        })}
        {quality !== 'low' && !light &&
          FURNITURE.map((f) => {
            const d = (manifest.furniture || []).find((x) => x.id === f.id);
            if (!d?.url) return null;
            return (
              <Quiet key={f.id}>
                <Suspense fallback={<group name={COMING} />}>
                  <Glb url={d.url} shadows={shadows} position={f.position} rotation={f.rotation} />
                </Suspense>
              </Quiet>
            );
          })}
      </group>
    </group>
  );
}
