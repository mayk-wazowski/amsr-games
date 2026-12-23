import { useEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { gameStore } from '../../app/gameStore.js';
import { warmTools } from '../treatment/warmup.js';

/**
 * Prepares every tool behind the menu, once the face is up and the room lighting exists
 * (shaders are built for the lights in the scene). Runs once per canvas.
 */
export default function ToolWarmup({ ready, quality }) {
  const { gl, scene, camera } = useThree();
  const [lit, setLit] = useState(false);
  const q = useRef(quality);
  q.current = quality;

  useFrame(() => {
    if (!lit && ready && scene.environment) setLit(true);
  });

  useEffect(() => {
    if (!lit) return undefined;
    let live = true;
    const warm = warmTools({ gl, scene, camera, quality: q.current });
    warm.done.then(() => live && gameStore.setState({ toolsReady: true }));
    return () => {
      live = false;
      warm.dispose();
      gameStore.setState({ toolsReady: false });
    };
  }, [lit, gl, scene, camera]);

  // if the lighting never arrives, play anyway: the tools then load on first use
  useEffect(() => {
    if (!ready || lit) return undefined;
    const t = setTimeout(() => gameStore.setState({ toolsReady: true }), 10000);
    return () => clearTimeout(t);
  }, [ready, lit]);

  return null;
}
