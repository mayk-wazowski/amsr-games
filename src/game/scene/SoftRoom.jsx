import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

const SIZE = 256;
const BLUR = 0.4;
const DIM = 0.6; // darker than the real room, so the eye stays on the face

/**
 * During a round the room behind the face goes out of focus, like in a close-up photo. It is photographed once
 * all around and shown as a blurred picture, so it keeps the clinic's colors and decorations but takes almost
 * nothing to draw. Outside a round the real room is there.
 */
export default function SoftRoom({ on, children }) {
  const room = useRef();
  const { gl, scene } = useThree();
  const state = useRef({ target: null, camera: null, meshes: -1, next: 0, back: null });

  useEffect(() => {
    const s = state.current;
    return () => {
      s.target?.dispose();
      s.target = null;
    };
  }, []);

  useEffect(() => {
    const s = state.current;
    if (on) return undefined;
    if (room.current) room.current.visible = true;
    if (s.back !== null) scene.background = s.back;
    scene.backgroundBlurriness = 0;
    scene.backgroundIntensity = 1;
    s.back = null;
    s.meshes = -1;
    s.next = 0;
    return undefined;
  }, [on, scene]);

  useFrame(({ clock }) => {
    const s = state.current;
    if (!on || !room.current) return;
    // the lighting resets the blur when its picture arrives
    if (s.target && scene.background === s.target.texture) {
      scene.backgroundBlurriness = BLUR;
      scene.backgroundIntensity = DIM;
    }
    if (clock.elapsedTime < s.next) return;
    s.next = clock.elapsedTime + 0.7;
    // a decoration that arrives late, or another theme, is worth a new picture
    let meshes = 0;
    let colors = 0;
    room.current.traverse((o) => {
      if (!o.isMesh) return;
      meshes += 1;
      if (o.material.color) colors += o.material.color.getHex();
    });
    if (meshes < 3 || meshes + colors === s.meshes) return;
    s.meshes = meshes + colors;
    if (!s.target) {
      s.target = new THREE.WebGLCubeRenderTarget(SIZE, { type: THREE.HalfFloatType, generateMipmaps: false });
      s.camera = new THREE.CubeCamera(0.05, 20, s.target);
      s.camera.position.set(0, 0, 0.1);
    }
    if (s.back === null) s.back = scene.background;
    const hidden = [];
    for (const o of scene.children) if (o.visible && o !== room.current && !o.isLight && !o.target) { hidden.push(o); o.visible = false; }
    room.current.visible = true;
    scene.background = s.back;
    scene.backgroundBlurriness = 0;
    scene.backgroundIntensity = 1;
    s.camera.update(gl, scene);
    hidden.forEach((o) => { o.visible = true; });
    room.current.visible = false;
    s.target.texture.needsPMREMUpdate = true;
    scene.background = s.target.texture;
    scene.backgroundBlurriness = BLUR;
    scene.backgroundIntensity = DIM;
  });

  return <group ref={room} name="Room">{children}</group>;
}
