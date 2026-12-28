import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { reactions } from './reactions.js';
import { express } from './expression.js';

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
    if (still && !reduceMotion) rz += Math.sin(t * 33) * 0.0012 * reactions.strain; // it trembles a little while it hurts
    const fast = r.mood === 'flinch' || r.mood === 'annoyed' ? 22 : 8;
    g.rotation.x = THREE.MathUtils.damp(g.rotation.x, rx, fast, dt);
    g.rotation.y = THREE.MathUtils.damp(g.rotation.y, ry, 4, dt);
    g.rotation.z = THREE.MathUtils.damp(g.rotation.z, rz, fast + 2, dt);
    g.position.y = py;

    const root = targetRef?.current;
    if (root?.userData?.setExpression) {
      const out = express(weights.current, r.mood, k, { strain: reactions.strain * (reduceMotion ? 0.5 : 1), hold: reactions.hold }, still, dt);
      root.userData.setExpression(out);
    }
  });

  return <group ref={grp}>{children}</group>;
}
