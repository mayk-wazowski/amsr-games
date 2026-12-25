import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { reactions } from './reactions.js';

// Common blend-shape names (ARKit / Ready Player Me / CC style) for expressions.
const EXPRESSIONS = {
  // 'wince' / 'relief' / 'happy' are the blend shapes on the Pore Perfect head; the rest are ARKit-style fallbacks.
  wince: { wince: 1, eyeSquintLeft: 0.8, eyeSquintRight: 0.8, browDownLeft: 0.7, browDownRight: 0.7, mouthStretchLeft: 0.4, mouthStretchRight: 0.4, noseSneerLeft: 0.4, noseSneerRight: 0.4, eyesClosed: 0.6 },
  relief: { relief: 1, eyesClosed: 1, eyeBlinkLeft: 0.7, eyeBlinkRight: 0.7, mouthSmileLeft: 0.25, mouthSmileRight: 0.25, browInnerUp: 0.2 },
  happy: { happy: 1, mouthSmileLeft: 0.7, mouthSmileRight: 0.7, cheekSquintLeft: 0.4, cheekSquintRight: 0.4, eyeSquintLeft: 0.25, eyeSquintRight: 0.25 },
  // touched a sensitive spot: a hard flinch, eyes screwed shut
  flinch: { wince: 1, eyesClosed: 1, eyeBlinkLeft: 1, eyeBlinkRight: 1, eyeSquintLeft: 1, eyeSquintRight: 1, browDownLeft: 0.9, browDownRight: 0.9, noseSneerLeft: 0.6, noseSneerRight: 0.6, mouthStretchLeft: 0.5, mouthStretchRight: 0.5 },
  annoyed: { eyesClosed: 0.45, wince: 0.5, browDownLeft: 1, browDownRight: 1, eyeSquintLeft: 0.6, eyeSquintRight: 0.6, mouthPressLeft: 0.6, mouthPressRight: 0.6 },
  neutral: {},
};
const ALL_KEYS = [...new Set(Object.values(EXPRESSIONS).flatMap((e) => Object.keys(e)))];

/** Wraps the character: idle breathing, small head moves and reactions. */
export default function CharacterRig({ children, targetRef, reduceMotion, still = false }) {
  const grp = useRef();
  const react = useRef({ mood: 'neutral', t: 0 });
  const weights = useRef({});

  useEffect(
    () =>
      reactions.on((mood) => {
        react.current = { mood, t: 0, side: Math.random() < 0.5 ? -1 : 1 };
      }),
    []
  );

  useFrame(({ clock }, dt) => {
    const g = grp.current;
    if (!g) return;
    const t = clock.elapsedTime;
    const r = react.current;
    r.t += dt;
    const k = Math.max(0, 1 - r.t / 1.1); // reaction fades over ~1s
    // During treatment the customer holds still so tools line up; idle sway only in menus.
    const idle = reduceMotion || still ? 0 : 1;
    let rx = Math.sin(t * 0.9) * 0.006 * idle; // breathing nod
    let ry = Math.sin(t * 0.37) * 0.012 * idle;
    let rz = 0;
    let py = Math.sin(t * 0.9) * 0.0012 * idle;
    if (r.mood === 'flinch' || r.mood === 'annoyed') {
      // a quick jerk back and away, then settle (smaller while tools are in use)
      const jerk = Math.exp(-r.t * 7) * Math.sin(Math.min(1, r.t * 9) * Math.PI * 0.5);
      const a = still ? 0.6 : 1;
      rx -= 0.07 * a * jerk;
      rz += (r.side || 1) * 0.045 * a * jerk + Math.sin(r.t * 30) * 0.004 * k;
      py += 0.004 * a * jerk;
    } else if (r.mood === 'wince') {
      rz += Math.sin(r.t * 38) * (still ? 0.006 : 0.02) * k;
      rx -= (still ? 0.008 : 0.03) * k;
    } else if (r.mood === 'relief') {
      rx += Math.sin(Math.min(1, r.t * 2) * Math.PI) * 0.035;
    } else if (r.mood === 'happy') {
      rx += Math.sin(Math.min(1, r.t * 1.6) * Math.PI * 2) * 0.03 * k;
      rz += 0.02 * k;
    }
    const fast = r.mood === 'flinch' || r.mood === 'annoyed' ? 22 : 8;
    g.rotation.x = THREE.MathUtils.damp(g.rotation.x, rx, fast, dt);
    g.rotation.y = THREE.MathUtils.damp(g.rotation.y, ry, 4, dt);
    g.rotation.z = THREE.MathUtils.damp(g.rotation.z, rz, fast + 2, dt);
    g.position.y = py;

    const root = targetRef?.current;
    if (root?.userData?.setExpression) {
      const target = EXPRESSIONS[k > 0 ? r.mood : 'neutral'] || {};
      const w = weights.current;
      const out = {};
      for (const key of ALL_KEYS) {
        // customers relax with their eyes closed while they are treated
        const rest = key === 'eyesClosed' && still ? 1 : 0;
        w[key] = THREE.MathUtils.damp(w[key] || 0, k > 0 && r.mood !== 'neutral' ? target[key] || (r.mood === 'happy' ? 0 : rest) : rest, 10, dt);
        out[key] = w[key];
      }
      root.userData.setExpression(out);
    }
  });

  return <group ref={grp}>{children}</group>;
}
