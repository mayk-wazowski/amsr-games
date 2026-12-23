import * as THREE from 'three';

// Shared camera handle. CameraController registers the drei <CameraControls>
// instance here; anything (HUD, TreatmentLayer) can call these safely.
const DEFAULT_POS = new THREE.Vector3(0, 0.02, 0.64);
const DEFAULT_TARGET = new THREE.Vector3(0, 0.005, 0);

// Phones: step back and lift the face, so the chin isn't behind the tool tray.
let narrowView = false;
const NARROW = { distance: 0.8, lift: 0.05 };

let controls = null;
let lockCount = 0;
let userLocked = false;
const listeners = new Set();
const _p = new THREE.Vector3();
const _n = new THREE.Vector3();

let spaceDown = false;
let ACTION = null;
/**
 * A lock only stops left-drag / one-finger rotate (so a tool stroke doesn't spin the head).
 * Wheel and pinch zoom, right-drag and two-finger rotate, and Space + drag pan always work.
 */
const apply = () => {
  if (controls && ACTION) {
    const locked = lockCount > 0 || userLocked;
    controls.enabled = true;
    controls.mouseButtons.left = spaceDown ? ACTION.TRUCK : locked ? ACTION.NONE : ACTION.ROTATE;
    controls.mouseButtons.right = ACTION.ROTATE;
    controls.mouseButtons.middle = ACTION.TRUCK;
    controls.mouseButtons.wheel = ACTION.NONE; // CameraController handles every wheel event itself (zoom to cursor)
    controls.touches.one = locked ? ACTION.NONE : ACTION.TOUCH_ROTATE;
    controls.touches.two = ACTION.TOUCH_DOLLY_ROTATE;
    controls.touches.three = ACTION.TOUCH_TRUCK;
  }
  listeners.forEach((l) => l(cameraApi.isLocked()));
};

export const cameraApi = {
  _register(c, actions) {
    controls = c;
    ACTION = actions || ACTION;
    apply();
  },
  setSpace(v) {
    if (spaceDown === !!v) return;
    spaceDown = !!v;
    apply();
  },
  _unregister(c) {
    if (controls === c) controls = null;
  },
  get controls() {
    return controls;
  },
  defaults: { position: DEFAULT_POS, target: DEFAULT_TARGET },

  /** Stop orbiting while a tool drag runs. Calls are counted, so pair each lock with unlock. */
  lock() {
    lockCount += 1;
    apply();
  },
  unlock() {
    lockCount = Math.max(0, lockCount - 1);
    apply();
  },
  /** HUD "hand / tool" toggle: when on, the camera stays still until switched off. */
  setUserLock(v) {
    userLocked = !!v;
    apply();
  },
  isLocked() {
    return lockCount > 0 || userLocked;
  },
  onLockChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  /** Smoothly frame a point on the face. normal points out of the skin. */
  focus(point, normal, distance = 0.3) {
    if (!controls || !point) return;
    _p.copy(point);
    _n.copy(normal || new THREE.Vector3(0, 0, 1));
    // keep the view in front of the face so it never ends up inside the head
    _n.z = Math.max(_n.z, 0.35);
    _n.normalize();
    const cam = _p.clone().addScaledVector(_n, distance);
    controls.setFocalOffset(0, 0, 0, true);
    controls.setLookAt(cam.x, cam.y, cam.z, _p.x, _p.y, _p.z, true);
  },

  setNarrow(v) {
    narrowView = !!v;
  },

  reset(enableTransition = true) {
    if (!controls) return;
    controls.setFocalOffset(0, narrowView ? NARROW.lift : 0, 0, enableTransition);
    controls.setLookAt(DEFAULT_POS.x, DEFAULT_POS.y, narrowView ? NARROW.distance : DEFAULT_POS.z, DEFAULT_TARGET.x, DEFAULT_TARGET.y, DEFAULT_TARGET.z, enableTransition);
  },

  /** Zoom toward the centre of the view. step > 0 moves closer (a share of the distance). */
  zoom(step) {
    if (!controls) return;
    if (Math.abs(step) < 1) controls.dolly(controls.distance * step, true);
    else controls.dolly(step, true);
  },

  /** Zoom toward the point under the cursor. ndc = canvas coordinates -1..1; amount > 0 zooms out. */
  zoomAt(amount, x, y) {
    if (!controls) return;
    if (typeof controls._dollyInternal === 'function') controls._dollyInternal(amount, x, y);
    else controls.dolly(-amount * controls.distance * 0.05, true);
  },

  /** Centre the view on a point and move in, keeping the current viewing direction. */
  frame(point, closer = 0.55) {
    if (!controls || !point) return;
    const cam = controls.camera;
    const t = new THREE.Vector3();
    controls.getTarget(t);
    const dir = cam.position.clone().sub(t).normalize();
    const dist = Math.max(controls.minDistance * 1.6, Math.min(controls.distance, 0.5) * closer);
    const p = point.clone().addScaledVector(dir, dist);
    controls.setFocalOffset(0, 0, 0, true);
    controls.setLookAt(p.x, p.y, p.z, point.x, point.y, point.z, true);
  },
};
