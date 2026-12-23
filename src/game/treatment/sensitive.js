// Sensitive spots on the face (CORE): eyes, lips and nostrils, worked out from
// the face anchors CORE puts on root.userData.areas (world space). Touching one
// with a tool makes the customer flinch. Positions are relative to the nose,
// cheeks, forehead and chin, so they fit every head.

import * as THREE from 'three';

export function sensitiveZones(areas, scale = 1) {
  const f = areas?.forehead?.point;
  const n = areas?.nose?.point;
  const c = areas?.chin?.point;
  const l = areas?.leftCheek?.point;
  const r = areas?.rightCheek?.point;
  if (!f || !n || !c) return [];
  const s = scale;
  const zones = [];
  const eyeY = n.y + (f.y - n.y) * 0.42;
  const eyeZ = (f.z + n.z) * 0.5 - 0.009 * s;
  for (const [side, cheek] of [['left', l], ['right', r]]) {
    if (!cheek) continue;
    const x = n.x + (cheek.x - n.x) * 0.87;
    zones.push({ id: 'eye', side, pos: new THREE.Vector3(x, eyeY, eyeZ), r: 0.0148 * s });
  }
  // the mouth is wide, so three circles side by side
  const lipY = n.y + (c.y - n.y) * 0.47;
  const lipZ = (n.z + c.z) * 0.5 - 0.004 * s;
  for (const k of [0, -1, 1]) {
    zones.push({ id: 'lips', side: k ? (k < 0 ? 'right' : 'left') : 'mid', pos: new THREE.Vector3(n.x + k * 0.012 * s, lipY, lipZ - (k ? 0.005 * s : 0)), r: (k ? 0.0085 : 0.0105) * s });
  }
  for (const side of [-1, 1]) {
    zones.push({ id: 'nostril', side: side < 0 ? 'right' : 'left', pos: new THREE.Vector3(n.x + side * 0.0085 * s, n.y - 0.011 * s, n.z - 0.008 * s), r: 0.0062 * s });
  }
  return zones;
}

export const OUCH_LINES = {
  eye: [['Ow, my eye!', 'Ah! Not the eye!'], ['Hey, watch the eyes!', 'Careful, that was my eye!'], ['Seriously, stay away from my eyes!', 'That is the third time, my eye!']],
  lips: [['Mmph! My lips!', 'Ouch, my lip!'], ['Hey, that is my mouth!', 'Not the lips, please.'], ['Ugh, stop poking my mouth!', 'Can you not touch my lips?']],
  nostril: [['Ah! Ouch, my nose!', 'Eek, that tickles!'], ['Hey, not up my nose!', 'Watch the nostrils!'], ['Stop poking my nose!', 'Okay, that is annoying.']],
};
