import { useEffect, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import * as THREE from 'three';
import { Quiet } from './RoomEnvironment.jsx';

const edge = (c) => new THREE.Color(c).lerp(new THREE.Color('#ffe9dd'), 0.7);

/** What the skin and the tools mirror: the clinic's own picture (`envFile`), or softboxes in the theme's colors. */
function Softboxes({ theme, light, envFile }) {
  return (
    <Environment resolution={128} frames={1} files={envFile || undefined} environmentIntensity={envFile ? 0.42 : light ? 0.75 : 0.6}>
      {!envFile && <color attach="background" args={[theme.wall]} />}
      {/* overhead softbox */}
      <Lightformer form="rect" intensity={2.2} color={theme.key} position={[0, 3, 1]} rotation-x={Math.PI / 2} scale={[4, 2, 1]} />
      {/* front key softbox */}
      <Lightformer form="rect" intensity={1.6} color="#fff6ee" position={[2, 1, 3]} scale={[2.5, 2.5, 1]} target={[0, 0, 0]} />
      {/* fill */}
      <Lightformer form="rect" intensity={0.7} color="#e4ecff" position={[-3, 0.5, 2]} scale={[2, 3, 1]} target={[0, 0, 0]} />
      {/* rim strips */}
      <Lightformer form="rect" intensity={1.4} color={theme.rim} position={[-2, 1, -3]} scale={[0.6, 4, 1]} target={[0, 0, 0]} />
      <Lightformer form="rect" intensity={1.0} color={theme.accent} position={[2.5, 0, -2.5]} scale={[0.6, 4, 1]} target={[0, 0, 0]} />
      {/* ring reflection gives eyes a catchlight */}
      <Lightformer form="ring" intensity={2} color="#ffffff" position={[0, 0.2, 4]} scale={0.8} target={[0, 0, 0]} />
    </Environment>
  );
}

/**
 * Soft clinic lighting: a big warm key softbox, cool fill, colored rim, plus an
 * image-based environment built from Lightformers (no network HDRI needed).
 */
export default function Lighting({ theme, quality, envFile }) {
  const key = useRef();
  const { scene } = useThree();

  useEffect(() => {
    const k = key.current;
    if (!k) return;
    k.target.position.set(0, 0, 0);
    scene.add(k.target);
    return () => scene.remove(k.target);
  }, [scene]);

  const shadows = true; // constant: turning shadows on or off would recompile every shader
  const light = theme.id === 'theme_marble';

  return (
    <>
      <hemisphereLight args={['#fff4ec', '#a8705c', theme.ambient + 0.1]} />
      <directionalLight
        ref={key}
        position={[0.6, 0.95, 0.95]}
        intensity={2.1}
        color="#fff0e2"
        castShadow={shadows}
        shadow-mapSize-width={quality.shadowMapSize}
        shadow-mapSize-height={quality.shadowMapSize}
        shadow-bias={-0.0004}
        shadow-normalBias={0.006}
        shadow-radius={6}
        shadow-camera-near={0.1}
        shadow-camera-far={3}
        shadow-camera-left={-0.2}
        shadow-camera-right={0.2}
        shadow-camera-top={0.2}
        shadow-camera-bottom={-0.2}
      />
      {/* a wide warm fill, so no side of the face goes grey */}
      <directionalLight position={[-0.9, 0.15, 0.75]} intensity={0.5} color="#ffe0d2" />
      {/* light from behind, with only a hint of the clinic's color: a strong green edge makes skin look ill */}
      <directionalLight position={[-0.45, 0.6, -1.0]} intensity={light ? 0.9 : 1.4} color={edge(theme.rim)} />
      <directionalLight position={[0.7, -0.05, -0.7]} intensity={0.7} color={edge(theme.accent)} />
      {/* a picture that can't be read must not take the face away with it: then the light comes from the softboxes */}
      <Quiet key={envFile} fallback={<Quiet><Softboxes theme={theme} light={light} /></Quiet>}>
        <Softboxes theme={theme} light={light} envFile={envFile} />
      </Quiet>
    </>
  );
}
