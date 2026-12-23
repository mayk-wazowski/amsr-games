import { useEffect } from 'react';
import { addAfterEffect, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { layerRef } from '../../app/treatmentStore.js';
import { useSettings } from '../../app/settings.js';

// Tools that work on one small spot, which a fingertip covers completely.
const SPOT_TOOLS = new Set(['extractor', 'swabs', 'tweezers', 'vacuum', 'patch', 'strip']);
const SIZE = 136; // px on screen
const ZOOM = 1.6;
const _v = new THREE.Vector3();

/**
 * A close-up bubble above the finger while a tool is pressed on a touch screen, so the pop is never hidden.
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
    const stop = addAfterEffect(() => {
      const c = layerRef.current?.controller;
      const show = !!c?.stroke && c.pointer.type === 'touch' && SPOT_TOOLS.has(c.tool) && c.pointer.inside;
      if (show !== shown) {
        shown = show;
        cv.classList.toggle('on', show);
      }
      if (!show) return;
      const fx = ((c.pointer.x + 1) / 2) * size.width;
      const fy = ((1 - c.pointer.y) / 2) * size.height;
      // look at the case being worked on, not at the finger, which wanders off while pulling
      const target = c.tools?.[c.tool]?.t || c.hover;
      let x = fx;
      let y = fy;
      if (target?.pos) {
        _v.copy(target.pos).project(camera);
        x = ((_v.x + 1) / 2) * size.width;
        y = ((1 - _v.y) / 2) * size.height;
      }
      const k = gl.domElement.width / size.width;
      const src = (SIZE / ZOOM) * k;
      g.drawImage(gl.domElement, x * k - src / 2, y * k - src / 2, src, src, 0, 0, px, px);
      // above the finger; near the top of the screen it moves to the side with more room
      const top = Math.min(fy, y) - SIZE - 44;
      const side = fx > size.width / 2 ? -1 : 1;
      const left = top < 70 ? fx + side * (SIZE / 2 + 56) : fx;
      const half = SIZE / 2 + 8;
      cv.style.transform = `translate(${Math.max(half, Math.min(size.width - half, left)) - SIZE / 2}px, ${Math.max(70, top)}px)`;
    });
    return () => {
      stop();
      cv.remove();
    };
  }, [on, gl, camera, size]);
  return null;
}
