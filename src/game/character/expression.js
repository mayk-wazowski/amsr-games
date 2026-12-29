import * as THREE from 'three';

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

/**
 * How much of each blend shape the face shows now. w: what it showed last, kept between calls. k: how much of the
 * reaction is left (1 to 0). strain: 0..1, how much the treatment pulls right now, whatever else the face does. hold:
 * something lies on the skin that would crumple, so the face stays as it is.
 */
export function express(w, mood, k, { strain, hold }, still, dt) {
  if (hold) return { ...w };
  const target = EXPRESSIONS[k > 0 ? mood : 'neutral'] || {};
  for (const key of ALL_KEYS) {
    // customers relax with their eyes closed while they are treated
    const rest = key === 'eyesClosed' && still ? 1 : 0;
    let to = k > 0 && mood !== 'neutral' ? target[key] || (mood === 'happy' && !still ? 0 : rest) : rest;
    if (strain > 0.01) to = key === 'eyesClosed' ? Math.max(to, rest) : Math.max(to * (1 - 0.6 * strain), (EXPRESSIONS.wince[key] || 0) * strain);
    w[key] = THREE.MathUtils.damp(w[key] || 0, to, 10, dt);
  }
  return { ...w };
}
