import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { CameraControls } from '@react-three/drei';
import * as THREE from 'three';
import CameraControlsImpl from 'camera-controls';
import { cameraApi } from './cameraApi.js';
import { useGame, gameStore } from '../../app/gameStore.js';
import { useSettings } from '../../app/settings.js';
import { LIFT } from '../../live/onStage.js';

const MENU_SCREENS = new Set(['menu', 'loading', 'select', 'profile', 'shop', 'settings', 'clinic']);
// screens where the player moves the camera freely
const FREE_SCREENS = new Set(['treatment', 'results']);

/**
 * Orbit camera: smooth damping, zoom limits, no flipping, touch drag + pinch.
 * Left drag / one finger = rotate, wheel / pinch = zoom, right drag / two fingers = pan (bounded).
 */
export default function CameraController() {
  const ref = useRef();
  const screen = useGame((s) => s.screen);
  const forehead = useGame((s) => s.character.root?.userData.manifestEntry?.anchors?.forehead?.point[1]);
  const chin = useGame((s) => s.character.root?.userData.manifestEntry?.anchors?.chin?.point[1]);
  const isBack = useGame((s) => !!s.character.root?.userData.isBack);
  const speed = useSettings((s) => s.cameraSpeed);
  const reduceMotion = useSettings((s) => s.reduceMotion);
  const { size, gl, camera } = useThree();
  const narrow = size.width < 700;
  const flat = size.height <= 480 && size.width > size.height; // a phone held sideways
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const speedRef = useRef(speed);
  speedRef.current = speed;

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const A = CameraControlsImpl.ACTION;
    // wide limits: full profile on both sides, under the chin, the top of the forehead,
    // and close enough to see a single pore
    c.minDistance = 0.045;
    c.maxDistance = 1.25;
    c.minPolarAngle = Math.PI * 0.06;
    c.maxPolarAngle = Math.PI * 0.93;
    c.minAzimuthAngle = -Math.PI * 0.97;
    c.maxAzimuthAngle = Math.PI * 0.97;
    c.smoothTime = 0.28;
    c.draggingSmoothTime = 0.1;
    c.dollyToCursor = true;
    c.infinityDolly = false;

    c.setBoundary(new THREE.Box3(new THREE.Vector3(-0.32, -0.32, -0.32), new THREE.Vector3(0.32, 0.32, 0.32)));
    c.boundaryFriction = 0.2;
    cameraApi._register(c, A);
    cameraApi.reset(false);
    // Space + drag pans at any time
    const key = (e) => {
      if (e.code !== 'Space' || /INPUT|TEXTAREA|BUTTON/.test(e.target?.tagName || '')) return;
      if (e.type === 'keydown') e.preventDefault();
      cameraApi.setSpace(e.type === 'keydown');
    };
    const blur = () => cameraApi.setSpace(false);
    const canvas = gl.domElement;
    const free = () => FREE_SCREENS.has(screenRef.current);
    // Every wheel event zooms (mouse wheel, trackpad scroll and trackpad pinch), toward the
    // cursor, even while a tool is held, and the page never scrolls.
    const onWheel = (e) => {
      if (!free()) return;
      const t = e.target;
      if (t !== canvas && t?.closest?.('.modal, .modal-backdrop, [data-scroll]')) return;
      e.preventDefault();
      const r = canvas.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * 2 - 1;
      const y = -((e.clientY - r.top) / r.height) * 2 + 1;
      let dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
      if (e.ctrlKey) dy *= 3; // pinch sends small steps
      const amount = THREE.MathUtils.clamp(dy / 28, -6, 6) * speedRef.current;
      cameraApi.zoomAt(amount, x, y - 2 * LIFT); // the middle of the lens is lower than the middle of the picture
    };
    // + / - (and = / _) zoom toward the centre
    const onZoomKey = (e) => {
      if (!free() || /INPUT|TEXTAREA|SELECT/.test(e.target?.tagName || '') || e.metaKey || e.ctrlKey) return;
      if (e.key === '+' || e.key === '=') { e.preventDefault(); cameraApi.zoom(0.22); }
      else if (e.key === '-' || e.key === '_') { e.preventDefault(); cameraApi.zoom(-0.28); }
    };
    // double-click (or double-tap) centres and zooms on that spot
    const focusAt = (clientX, clientY) => {
      if (!free()) return;
      const root = gameStore.getState().character?.root;
      const mesh = root?.userData?.faceMesh;
      if (!mesh) return;
      const r = canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
      const ray = new THREE.Raycaster();
      ray.setFromCamera(ndc, c.camera);
      const hit = ray.intersectObject(mesh, false)[0];
      if (hit) cameraApi.frame(hit.point, 0.55);
    };
    const onDbl = (e) => focusAt(e.clientX, e.clientY);
    let lastTap = { t: 0, x: 0, y: 0 };
    const onTapUp = (e) => {
      if (e.pointerType === 'mouse') return;
      const now = performance.now();
      if (now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 24) {
        focusAt(e.clientX, e.clientY);
        lastTap = { t: 0, x: 0, y: 0 };
      } else lastTap = { t: now, x: e.clientX, y: e.clientY };
    };
    window.addEventListener('keydown', key);
    window.addEventListener('keyup', key);
    window.addEventListener('keydown', onZoomKey);
    window.addEventListener('blur', blur);
    window.addEventListener('wheel', onWheel, { passive: false, capture: true });
    canvas.addEventListener('dblclick', onDbl);
    canvas.addEventListener('pointerup', onTapUp);
    return () => {
      cameraApi._unregister(c);
      window.removeEventListener('keydown', key);
      window.removeEventListener('keyup', key);
      window.removeEventListener('keydown', onZoomKey);
      window.removeEventListener('blur', blur);
      window.removeEventListener('wheel', onWheel, { capture: true });
      canvas.removeEventListener('dblclick', onDbl);
      canvas.removeEventListener('pointerup', onTapUp);
    };
  }, []);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.azimuthRotateSpeed = 0.9 * speed;
    c.polarRotateSpeed = 0.9 * speed;
    c.dollySpeed = 0.8 * speed;
  }, [speed]);

  // Frame the head differently for menus (head to the right, UI on the left) and treatment.
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    cameraApi.setNarrow(narrow);
    cameraApi.setFace(forehead, chin, isBack);
    if (MENU_SCREENS.has(screen)) {
      c.setLookAt(0.2, 0.03, narrow ? 1.45 : 0.92, 0, -0.02, 0, true);
      c.setFocalOffset(narrow ? 0 : -0.17, narrow ? 0.2 : 0, 0, true); // phones: face above the buttons
    } else if (screen === 'treatment') {
      cameraApi.reset(true);
    } else if (screen === 'results') {
      c.setLookAt(0.0, 0.02, 0.8, 0, -0.02, 0, true);
      c.setFocalOffset(narrow ? 0 : 0.16, narrow ? 0.09 : 0, 0, true);
    }
  }, [screen, narrow, flat, forehead, chin, isBack]);

  // the tall stream page: everything is drawn a little higher (onStage.js)
  useEffect(() => {
    if (!LIFT || !size.width || !size.height) return undefined;
    camera.setViewOffset(size.width, size.height, 0, size.height * LIFT, size.width, size.height);
    return () => camera.clearViewOffset();
  }, [camera, size.width, size.height]);

  // Gentle idle sway behind menus.
  const t = useRef(0);
  useFrame((_, dt) => {
    const c = ref.current;
    if (!c || reduceMotion) return;
    if (MENU_SCREENS.has(screen) && screen !== 'clinic') {
      t.current += dt;
      c.rotateAzimuthTo(Math.sin(t.current * 0.18) * 0.45, true);
    }
  });

  return <CameraControls ref={ref} makeDefault />;
}
