import { useEffect, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import * as THREE from 'three';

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
      <hemisphereLight args={[new THREE.Color(theme.key), new THREE.Color(theme.floor), theme.ambient]} />
      <directionalLight
        ref={key}
        position={[0.55, 0.75, 0.9]}
        intensity={2.4}
        color={theme.key}
        castShadow={shadows}
        shadow-mapSize-width={quality.shadowMapSize}
        shadow-mapSize-height={quality.shadowMapSize}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-radius={6}
        shadow-camera-near={0.1}
        shadow-camera-far={3}
        shadow-camera-left={-0.35}
        shadow-camera-right={0.35}
        shadow-camera-top={0.35}
        shadow-camera-bottom={-0.35}
      />
      <directionalLight position={[-0.9, 0.2, 0.6]} intensity={0.7} color="#dfe9ff" />
      <directionalLight position={[-0.3, 0.6, -1.0]} intensity={light ? 1.0 : 1.8} color={theme.rim} />
      <directionalLight position={[0.6, -0.1, -0.8]} intensity={0.8} color={theme.accent} />
      <Environment resolution={128} frames={1} files={envFile || undefined} environmentIntensity={envFile ? 0.55 : light ? 0.75 : 0.6}>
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
    </>
  );
}
