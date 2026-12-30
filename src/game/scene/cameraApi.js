import * as THREE from 'three';
import { ON_STAGE } from '../../live/onStage.js';

// Shared camera handle. CameraController registers the drei <CameraControls>
// instance here; anything (HUD, TreatmentLayer) can call these safely.
const DEFAULT_POS = new THREE.Vector3(0, 0.015, 0.52);
const DEFAULT_TARGET = new THREE.Vector3(0, 0, 0);

// A round starts close up: from the hairline to the chin, between the top bar (or the Live message) and the
// buttons below. On a narrow screen the width decides, and the ears may leave the picture.
let narrowView = false;
const HEADROOM = 66;
let headroom = HEADROOM; // px kept free above the face
let faceTop = 0.084; // this customer's hairline and chin, in metres
let faceEnd = -0.112;
let wideOne = false; // a back: its sides stay in the picture on a phone too
let footroom = 0; // px the buttons below need at least (they are larger in a big stream window)
const FOOT = { narrow: 170, wide: 84 }; // px kept free below the chin
const HALF_FACE = 0.088;
const CLOSE_FACE = 0.071; // a phone held upright: the ears leave the picture, so every spot is a quarter bigger
const FLAT = { head: 12, foot: 14 }; // a phone held sideways: the buttons stand beside the face, so it gets the whole height
const PLANE = 0.06; // how far the face is in front of the middle of the head
const TAN = Math.tan(THREE.MathUtils.degToRad(15)); // half of the camera's 30 degree view
function faceFraming() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const flat = h <= 480 && w > h && headroom === HEADROOM && !footroom && !ON_STAGE;
  const top = flat ? FLAT.head : headroom;
  const foot = flat ? FLAT.foot : Math.max(footroom, narrowView ? FOOT.narrow : FOOT.wide);
  const free = Math.max(120, h - top - foot);
  const perMetre = Math.min(free / (faceTop - faceEnd), w / 2 / (narrowView && !ON_STAGE && !wideOne ? CLOSE_FACE : HALF_FACE));
  const distance = THREE.MathUtils.clamp(h / perMetre / (2 * TAN) + PLANE, flat ? 0.3 : 0.42, 1.2);
  const scale = h / (2 * TAN * (distance - PLANE));
  // extra room goes mostly above the head, so the end of the shoulders never shows
  const y = top + Math.max(0, free - (faceTop - faceEnd) * scale) * 0.7;
  const middle = faceTop - (h / 2 - y) / scale; // the height that belongs at the middle of the screen
  return { distance, lift: DEFAULT_TARGET.y - middle };
}

const SMOOTH = 0.28; // seconds the camera takes to settle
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
  focus(point, normal, distance = 0.3, seconds = SMOOTH) {
    if (!controls || !point) return;
    controls.smoothTime = seconds;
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
  /** Where this customer's hairline and chin are, in metres. */
  setFace(forehead, chin, isBack = false) {
    wideOne = isBack;
    faceTop = forehead != null ? forehead + 0.03 : 0.084;
    faceEnd = chin != null ? chin - 0.012 : -0.112;
  },
  /** Free pixels above the face; the Live message needs more. */
  setHeadroom(px = 66, foot = 0, move = true) {
    if (px === headroom && foot === footroom) return;
    headroom = px;
    footroom = foot;
    if (move) cameraApi.reset(true);
  },

  reset(enableTransition = true) {
    if (!controls) return;
    controls.smoothTime = SMOOTH;
    const { distance, lift } = faceFraming();
    controls.setFocalOffset(0, lift, 0, enableTransition);
    controls.setLookAt(DEFAULT_POS.x, DEFAULT_POS.y, distance, DEFAULT_TARGET.x, DEFAULT_TARGET.y, DEFAULT_TARGET.z, enableTransition);
  },

  /** Zoom toward the centre of the view. step > 0 moves closer (a share of the distance). */
  zoom(step) {
    if (!controls) return;
    controls.smoothTime = SMOOTH;
    if (Math.abs(step) < 1) controls.dolly(controls.distance * step, true);
    else controls.dolly(step, true);
  },

  /** Zoom toward the point under the cursor. ndc = canvas coordinates -1..1; amount > 0 zooms out. */
  zoomAt(amount, x, y) {
    if (!controls) return;
    controls.smoothTime = SMOOTH;
    if (typeof controls._dollyInternal === 'function') controls._dollyInternal(amount, x, y);
    else controls.dolly(-amount * controls.distance * 0.05, true);
  },

  /** Centre the view on a point and move in, keeping the current viewing direction. */
  frame(point, closer = 0.55) {
    if (!controls || !point) return;
    controls.smoothTime = SMOOTH;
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
