// Before/after captures. GameCanvas registers the renderer; the HUD calls capture().
import { Vector3 } from 'three';

let impl = null;

/** The same camera, moved in front of one place: { pos, dir (from the place to the camera), high (how much of the face fits, in metres) }. */
export function closeCamera(camera, { pos, dir, high }) {
  const c = camera.clone();
  c.clearViewOffset?.();
  const tan = Math.tan((c.fov * Math.PI) / 360) * Math.min(1, c.aspect || 1);
  c.position.copy(pos).addScaledVector(new Vector3().copy(dir).normalize(), high / 2 / tan);
  c.up.set(0, 1, 0);
  c.lookAt(pos);
  c.updateProjectionMatrix();
  c.updateMatrixWorld(true);
  return c;
}

export const snapshot = {
  _register(fn) {
    impl = fn;
  },
  /** Returns a JPEG data URL of the current 3D view, or null. */
  capture(opts) {
    try {
      return impl ? impl(opts) : null;
    } catch (e) {
      console.warn('[snapshot] failed', e);
      return null;
    }
  },
};
