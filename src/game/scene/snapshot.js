// Before/after captures. GameCanvas registers the renderer; the HUD calls capture().
let impl = null;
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
