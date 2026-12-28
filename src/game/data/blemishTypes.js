// Pore Perfect blemish catalogue (TREATMENT thread).
// Pure data, no imports, so the Node server can read it too.
// Everything here is a fictional, cosmetic game target. It is not medical advice.
//
// Fields
//   id, name, short (one-line hint for the HUD), tools (valid tool ids, best first),
//   interaction: 'pull' | 'pressure' | 'suction' | 'scrub'
//   radius: visual radius in metres at a head height of 0.24 (the layer rescales)
//   category: 'bump' (raised, has a 3D dome), 'spot' (flat, in the skin shader), 'patch' (area)
//   redness: 0..1 inflamed halo strength, difficulty: 1..5 base difficulty
//   parTimeSec: comfortable time to finish one, points: score weight
//   content: what comes out ('sebum' | 'plug' | 'hair' | 'pearl' | null)
//   colors: hex colours used by the visuals

export const BLEMISH_TYPES = {
  whitehead: {
    id: 'whitehead', name: 'Whitehead', short: 'Loop it, press, then pull along the arrow.',
    tools: ['extractor'], interaction: 'pull', category: 'bump',
    radius: 0.0034, redness: 0.55, difficulty: 1, parTimeSec: 7, points: 100, content: 'sebum',
    colors: { head: '#f2e3b3', core: '#efe2b6' },
  },
  deepBump: {
    id: 'deepBump', name: 'Deep bump', short: 'Hold the loop and keep the pressure in the green.',
    tools: ['extractor'], interaction: 'pressure', category: 'bump',
    radius: 0.0062, redness: 0.8, difficulty: 2, parTimeSec: 10, points: 150, content: 'sebum',
    colors: { head: '#f0d9a8', core: '#e9d6a4' },
  },
  milia: {
    id: 'milia', name: 'Milia', short: 'Tiny and firm: line the loop up exactly, then pull.',
    tools: ['extractor'], interaction: 'pull', category: 'bump',
    radius: 0.0019, redness: 0.12, difficulty: 3, parTimeSec: 7, points: 120, content: 'pearl',
    colors: { head: '#fbf6ea', core: '#fffaf0' },
  },
  ingrownHair: {
    id: 'ingrownHair', name: 'Ingrown hair', short: 'Grab it with the tweezers and pull slowly along the arrow.',
    tools: ['tweezers', 'extractor'], interaction: 'pull', category: 'bump',
    radius: 0.003, redness: 0.5, difficulty: 2, parTimeSec: 8, points: 120, content: 'hair',
    colors: { head: '#e7b9a6', core: '#2b1d16' },
  },
  blackhead: {
    id: 'blackhead', name: 'Blackhead', short: 'Hold the vacuum over it until the plug lifts out.',
    tools: ['vacuum', 'extractor', 'swabs', 'strip', 'spatula'], interaction: 'suction', category: 'spot',
    radius: 0.0016, redness: 0.05, difficulty: 1, parTimeSec: 4, points: 60, content: 'plug',
    colors: { core: '#2a1f19' },
  },
  cloggedPore: {
    id: 'cloggedPore', name: 'Clogged pores', short: 'Sweep the vacuum slowly across the cluster.',
    tools: ['vacuum', 'spatula'], interaction: 'suction', category: 'patch',
    radius: 0.0105, redness: 0.1, difficulty: 1, parTimeSec: 7, points: 90, content: 'plug',
    colors: { core: '#3b2c22' },
  },
  oilyPatch: {
    id: 'oilyPatch', name: 'Oily patch', short: 'Scrub across the shine with the brush.',
    tools: ['brush'], interaction: 'scrub', category: 'patch',
    radius: 0.017, redness: 0, difficulty: 1, parTimeSec: 6, points: 70, content: null,
    colors: { film: '#e6c27a' },
  },
  dryFlake: {
    id: 'dryFlake', name: 'Dry flakes', short: 'Brush gently over the flakes.',
    tools: ['brush'], interaction: 'scrub', category: 'patch',
    radius: 0.014, redness: 0.15, difficulty: 1, parTimeSec: 6, points: 70, content: null,
    colors: { film: '#f4ece2' },
  },
  makeupResidue: {
    id: 'makeupResidue', name: 'Makeup residue', short: 'Brush away the leftover makeup.',
    tools: ['brush'], interaction: 'scrub', category: 'patch',
    radius: 0.016, redness: 0, difficulty: 1, parTimeSec: 6, points: 70, content: null,
    colors: { film: '#b5736b' },
  },
  dirtPatch: {
    id: 'dirtPatch', name: 'Grime', short: 'Scrub the grime off with the brush.',
    tools: ['brush'], interaction: 'scrub', category: 'patch',
    radius: 0.016, redness: 0, difficulty: 1, parTimeSec: 6, points: 70, content: null,
    colors: { film: '#7d6a55' },
  },
  // Cases for the newer tools (CORE).
  juicyPimple: {
    id: 'juicyPimple', name: 'Juicy pimple', short: 'Hold the cotton swabs on it and squeeze until it pops.',
    tools: ['swabs', 'extractor'], interaction: 'squeeze', category: 'bump',
    radius: 0.0044, redness: 0.62, difficulty: 1, parTimeSec: 6, points: 110, content: 'sebum',
    colors: { head: '#f5e7b9', core: '#f1e3b2' },
  },
  // Only in Live rounds, when a viewer sends it.
  giantPimple: {
    id: 'giantPimple', name: 'Giant pimple', short: 'Hold the cotton swabs on it and keep squeezing.',
    tools: ['swabs', 'extractor'], interaction: 'squeeze', category: 'bump',
    radius: 0.0115, redness: 0.8, difficulty: 5, parTimeSec: 12, points: 250, content: 'sebum',
    colors: { head: '#f5e7b9', core: '#f1e3b2' },
  },
  // Three steps with three tools (Cyst.js): open it, squeeze it empty, take the sac out. Freeplay only.
  bigCyst: {
    id: 'bigCyst', name: 'Big cyst', short: 'Open it along the dotted line with the lancet.',
    tools: ['lancet', 'swabs', 'tweezers'], interaction: 'cut', category: 'bump',
    radius: 0.0125, redness: 0.55, difficulty: 3, parTimeSec: 22, points: 350, content: 'sebum',
    colors: { head: '#e9d3a2', core: '#e6d2a0' },
  },
  inflamedSpot: {
    id: 'inflamedSpot', name: 'Angry spot', short: 'Stick a pimple patch on it, wait, then peel it off.',
    tools: ['patch'], interaction: 'patch', category: 'bump',
    radius: 0.0048, redness: 0.95, difficulty: 1, parTimeSec: 7, points: 100, content: null,
    colors: { head: '#ead2a6', core: '#e6cfa0' },
  },
  noseCongestion: {
    id: 'noseCongestion', name: 'Blackhead cluster', short: 'Press a pore strip on, hold until it sets, then peel it off slowly.',
    tools: ['strip'], interaction: 'strip', category: 'patch',
    radius: 0.0062, redness: 0.05, difficulty: 1, parTimeSec: 8, points: 120, content: null,
    colors: { core: '#2a1f19' },
  },
  // Hundreds of small pores, treated as one case. The loop, the vacuum and the strip all work on it.
  packedNose: {
    id: 'packedNose', name: 'Packed nose', short: 'Hold the loop and glide over the pores. The spatula, the vacuum and the strip work too.',
    tools: ['extractor', 'vacuum', 'strip', 'spatula'], interaction: 'pores', category: 'patch',
    radius: 0.0125, redness: 0.05, difficulty: 1, parTimeSec: 30, points: 400, content: null,
    colors: { core: '#2a1f19' },
  },
  // Hairs, one at a time (HairField.js). Freeplay only.
  noseHair: {
    id: 'noseHair', name: 'Nose hair', short: 'Grab one hair with the tweezers and drag it away until it lets go.',
    tools: ['tweezers'], interaction: 'pluck', category: 'patch',
    radius: 0.011, redness: 0, difficulty: 1, parTimeSec: 18, points: 200, content: null,
    colors: { core: '#1d130d' },
  },
  browHair: {
    id: 'browHair', name: 'Unibrow', short: 'Grab one hair with the tweezers and drag it away, or put a strip on and rip them out together.',
    tools: ['tweezers', 'strip'], interaction: 'pluck', category: 'patch',
    radius: 0.0105, redness: 0, difficulty: 1, parTimeSec: 26, points: 240, content: null,
    colors: { core: '#1d130d' },
  },
  beardHair: {
    id: 'beardHair', name: 'Beard hairs', short: 'Grab one hair with the tweezers and drag it away, or put a strip on and rip them out together.',
    tools: ['tweezers', 'strip'], interaction: 'pluck', category: 'patch',
    radius: 0.0165, redness: 0, difficulty: 1, parTimeSec: 32, points: 280, content: null,
    colors: { core: '#1d130d' },
  },
  congestedZone: {
    id: 'congestedZone', name: 'Congested skin', short: 'Paint clay mask over it, let it dry, then wipe it off.',
    tools: ['mask'], interaction: 'mask', category: 'patch',
    radius: 0.014, redness: 0.08, difficulty: 1, parTimeSec: 9, points: 110, content: null,
    colors: { film: '#d9b77a', core: '#3b2c22' },
  },
};

// Other spellings a customer file might use.
export const BLEMISH_ALIASES = {
  pimple: 'whitehead', pimples: 'whitehead', pustule: 'whitehead', whiteheads: 'whitehead', zit: 'whitehead',
  cyst: 'deepBump', cysts: 'deepBump', bump: 'deepBump', deep_bump: 'deepBump', 'deep-bump': 'deepBump', deepbump: 'deepBump',
  blackheads: 'blackhead',
  cloggedPores: 'cloggedPore', clogged_pore: 'cloggedPore', clogged_pores: 'cloggedPore', pores: 'cloggedPore', pore: 'cloggedPore',
  oil: 'oilyPatch', oily: 'oilyPatch', oilyPatches: 'oilyPatch', shine: 'oilyPatch',
  flake: 'dryFlake', flakes: 'dryFlake', dryFlakes: 'dryFlake', dryPatch: 'dryFlake', dry: 'dryFlake',
  makeup: 'makeupResidue', residue: 'makeupResidue',
  dirt: 'dirtPatch', grime: 'dirtPatch',
  ingrown: 'ingrownHair', juicy: 'juicyPimple', angrySpot: 'inflamedSpot', inflamed: 'inflamedSpot',
  noseBlackheads: 'noseCongestion', packed: 'packedNose', congested: 'congestedZone', mask: 'congestedZone', ingrownHairs: 'ingrownHair', ingrown_hair: 'ingrownHair', noseHairs: 'noseHair', unibrow: 'browHair', beard: 'beardHair',
};

export function getBlemishType(type) {
  if (!type) return null;
  if (BLEMISH_TYPES[type]) return BLEMISH_TYPES[type];
  const alias = BLEMISH_ALIASES[type] || BLEMISH_ALIASES[String(type).toLowerCase()];
  return alias ? BLEMISH_TYPES[alias] : null;
}

// Face areas. CORE finds forehead, nose, leftCheek, rightCheek and chin on the real head.
// spread: how far from the area's centre blemishes may be scattered (metres at head height 0.24).
export const FACE_AREAS = {
  forehead: { id: 'forehead', name: 'Forehead', spread: 0.03 },
  nose: { id: 'nose', name: 'Nose', spread: 0.009 },
  leftCheek: { id: 'leftCheek', name: 'Left cheek', spread: 0.02 },
  rightCheek: { id: 'rightCheek', name: 'Right cheek', spread: 0.02 },
  chin: { id: 'chin', name: 'Chin', spread: 0.015 },
};

export const AREA_ALIASES = {
  cheekLeft: 'leftCheek', left_cheek: 'leftCheek', cheekL: 'leftCheek', lcheek: 'leftCheek',
  cheekRight: 'rightCheek', right_cheek: 'rightCheek', cheekR: 'rightCheek', rcheek: 'rightCheek',
  jaw: 'chin', jawline: 'chin', temple: 'forehead', brow: 'forehead',
  cheeks: ['leftCheek', 'rightCheek'],
  tZone: ['forehead', 'nose', 'chin'], tzone: ['forehead', 'nose', 'chin'], 't-zone': ['forehead', 'nose', 'chin'],
  face: ['forehead', 'nose', 'leftCheek', 'rightCheek', 'chin'],
  any: ['forehead', 'nose', 'leftCheek', 'rightCheek', 'chin'],
  all: ['forehead', 'nose', 'leftCheek', 'rightCheek', 'chin'],
  random: ['forehead', 'nose', 'leftCheek', 'rightCheek', 'chin'],
};

/** Returns the list of area ids a customer's `area` value stands for. */
export function resolveAreas(area) {
  if (!area) return AREA_ALIASES.face;
  if (FACE_AREAS[area]) return [area];
  const a = AREA_ALIASES[area] || AREA_ALIASES[String(area).toLowerCase()];
  if (!a) return AREA_ALIASES.face;
  return Array.isArray(a) ? a : [a];
}

export default BLEMISH_TYPES;
