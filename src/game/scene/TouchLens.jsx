import { useEffect } from 'react';
import { addAfterEffect, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { layerRef } from '../../app/treatmentStore.js';
import { useSettings } from '../../app/settings.js';

// Tools that work on one small spot, which a fingertip covers completely.
const SPOT_TOOLS = new Set(['extractor', 'swabs', 'tweezers', 'lancet', 'vacuum', 'patch', 'strip', 'spatula']);
const SIZE = 104; // px on screen
const AFTER = 260; // ms it stays once the spot has popped
const ZOOM = 1.6;
const _v = new THREE.Vector3();

/**
 * A close-up bubble while a tool is pressed on a touch screen, so the pop is never hidden by the finger.
 * It waits in the free corner beside the neck, on the side away from the finger, and leaves right after the pop.
 * It copies a piece of the finished frame, so the scene is not drawn twice.
 */
export default function TouchLens() {
  const on = useSettings((s) => s.touchLens);
  const { gl, camera, size } = useThree();
  useEffect(() => {
    if (!on) return undefined;
    const cv = document.createElement('canvas');
    cv.className = 'touch-lens';
    cv.setAttribute('aria-hidden', 'true');
    const px = Math.round(SIZE * Math.min(2, window.devicePixelRatio || 1));
    cv.width = cv.height = px;
    const g = cv.getContext('2d', { alpha: false });
    document.body.appendChild(cv);
    let shown = false;
    let spot = null; // the case under the tool
    let poppedAt = 0;
    let right = false;
    const stop = addAfterEffect(() => {
      const c = layerRef.current?.controller;
      const pressed = !!c?.stroke && c.pointer.type === 'touch' && SPOT_TOOLS.has(c.tool) && c.pointer.inside;
      const now = performance.now();
      const under = pressed ? c.tools?.[c.tool]?.t || c.hover : null;
      if (!pressed) spot = null;
      else if (under?.pos && under !== spot && !under.done) {
        spot = under;
        poppedAt = 0;
      }
      if (spot?.done && !poppedAt) poppedAt = now;
      const show = !!spot && !(poppedAt && now - poppedAt > AFTER);
      const fx = ((c?.pointer.x + 1) / 2) * size.width;
      const low = size.height < 500;
      if (show !== shown) {
        shown = show;
        if (show) right = fx < size.width / 2;
        cv.classList.toggle('on', show);
      }
      if (!show) return;
      const held = c.tools?.[c.tool]?.grab; // a hair, a sac or the lancet's tip: the bubble goes along with it
      _v.copy(held?.tip || spot.pos).project(camera);
      const x = ((_v.x + 1) / 2) * size.width;
      const y = ((1 - _v.y) / 2) * size.height;
      const k = gl.domElement.width / size.width;
      const src = (SIZE / ZOOM) * k;
      g.drawImage(gl.domElement, x * k - src / 2, y * k - src / 2, src, src, 0, 0, px, px);
      const left = right ? size.width - SIZE - (low ? 60 : 10) : low ? 60 : 10;
      cv.style.transform = `translate(${left}px, ${low ? 96 : size.height - SIZE - 136}px)`;
    });
    return () => {
      stop();
      cv.remove();
    };
  }, [on, gl, camera, size]);
  return null;
}
