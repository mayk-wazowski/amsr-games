// Gets the graphics chip ready while the game loads. Drawing everything at once builds every shader in one go, which
// froze the page for seconds; here a few things are drawn at a time, and the page can breathe in between.
import { Vector2 } from 'three';

const STEP = 40; // milliseconds of drawing before the page gets a turn

export async function warmUp(gl, scene, camera, breathe = () => Promise.resolve(), onStep) {
  const things = [];
  const state = [];
  scene.traverse((o) => {
    state.push([o, o.visible, o.frustumCulled]);
    if (o.isMesh || o.isPoints || o.isLine || o.isSprite) things.push(o);
    o.visible = true;
    o.frustumCulled = false;
  });
  const size = gl.getSize(new Vector2());
  const ratio = gl.getPixelRatio();
  try {
    gl.setPixelRatio(1);
    gl.setSize(64, 64, false); // the shaders are the same, and there is nothing to see yet
    // the browser may build these beside the page, all at the same time
    try {
      await gl.compileAsync(scene, camera);
    } catch {
      /* the drawing below builds them */
    }
    // one thing for each kind of surface is enough, and it is drawn with its shadow
    const seen = new Set();
    things.forEach((o) => (o.visible = false));
    let from = performance.now();
    for (let i = 0; i < things.length; i++) {
      const o = things[i];
      const key = [].concat(o.material).map((m) => m.uuid).join() + (o.isInstancedMesh ? 'i' : '') + (o.geometry?.attributes.color ? 'c' : '');
      if (seen.has(key)) continue;
      seen.add(key);
      o.visible = true;
      gl.shadowMap.needsUpdate = true;
      gl.render(scene, camera);
      o.visible = false;
      if (performance.now() - from < STEP) continue;
      onStep?.(i / things.length);
      await breathe();
      from = performance.now();
    }
  } finally {
    state.forEach(([o, visible, cull]) => {
      o.visible = visible;
      o.frustumCulled = cull;
    });
    gl.setPixelRatio(ratio);
    gl.setSize(size.x, size.y, false);
  }
}
