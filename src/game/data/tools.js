// Pore Perfect tools (TREATMENT thread). Pure data.
// stage: which treatment stage offers the tool. treat tools work on blemishes,
// the others drive prep (towel), clean (cleanser) and finish (serum).
// upgrades: per level, `speed` multiplies how fast the tool works and `grace` widens
// the forgiving zones. TreatmentLayer reads levels from its `toolLevels` prop.

export const TOOLS = [
  {
    id: 'towel', name: 'Warm Towel', icon: '♨️', stage: 'prep', interaction: 'press', unlockLevel: 1,
    desc: 'Press and hold on the face to lay the warm towel and soften the skin.',
    hint: 'Hold the towel on the face until the warmth meter fills.',
  },
  {
    id: 'extractor', name: 'Extraction Loop', icon: '➰', stage: 'treat', interaction: 'pull', unlockLevel: 1,
    desc: 'Centre the loop on a bump, press, then pull along the arrow.',
    hint: 'Whiteheads, deep bumps, milia and ingrown hairs.',
    targets: ['whitehead', 'deepBump', 'milia', 'ingrownHair', 'blackhead', 'juicyPimple', 'packedNose'],
    upgrades: [{ level: 1, speed: 1, grace: 1 }, { level: 2, speed: 1.15, grace: 1.15 }, { level: 3, speed: 1.3, grace: 1.3 }],
  },
  {
    id: 'vacuum', name: 'Pore Vacuum', icon: '🌀', stage: 'treat', interaction: 'suction', unlockLevel: 1,
    desc: 'Hold the nozzle over blackheads and clogged pores. It only pulls on real targets.',
    hint: 'Blackheads and clogged pores.',
    targets: ['blackhead', 'cloggedPore', 'packedNose'],
    upgrades: [{ level: 1, speed: 1, grace: 1 }, { level: 2, speed: 1.2, grace: 1.1 }, { level: 3, speed: 1.4, grace: 1.2 }],
  },
  {
    id: 'spatula', name: 'Spatula', icon: '🥄', stage: 'treat', interaction: 'scrape', unlockLevel: 1,
    desc: 'Slide it over a packed nose or blackheads. It pushes several plugs out at once and carries them along on its edge.',
    hint: 'Packed noses, blackheads and clogged pores.',
    targets: ['packedNose', 'blackhead', 'cloggedPore'],
  },
  {
    id: 'brush', name: 'Cleansing Brush', icon: '🪥', stage: 'treat', interaction: 'scrub', unlockLevel: 1,
    desc: 'Drag the spinning brush across oily, flaky or dirty patches.',
    hint: 'Oily patches, dry flakes, makeup residue and grime.',
    targets: ['oilyPatch', 'dryFlake', 'makeupResidue', 'dirtPatch'],
    upgrades: [{ level: 1, speed: 1, grace: 1 }, { level: 2, speed: 1.2, grace: 1.1 }, { level: 3, speed: 1.4, grace: 1.2 }],
  },
  {
    id: 'tweezers', name: 'Tweezers', icon: '🪮', stage: 'treat', interaction: 'tweeze', unlockLevel: 1,
    desc: 'Grab a hair and pull: one at a time for nose hair, brows and beards, slowly along the arrow for ingrown ones.',
    hint: 'Nose hair, unibrows, beards and ingrown hairs.',
    targets: ['ingrownHair', 'noseHair', 'browHair', 'beardHair', 'bigCyst'],
    upgrades: [{ level: 1, speed: 1, grace: 1 }, { level: 2, speed: 1.15, grace: 1.15 }, { level: 3, speed: 1.3, grace: 1.3 }],
  },
  {
    id: 'swabs', name: 'Cotton Swabs', icon: '🦴', stage: 'treat', interaction: 'squeeze', unlockLevel: 1,
    desc: 'Hold the two swabs on a juicy pimple or a blackhead to squeeze it out.',
    hint: 'Juicy pimples and blackheads.',
    targets: ['juicyPimple', 'blackhead', 'bigCyst'],
    upgrades: [{ level: 1, speed: 1, grace: 1 }, { level: 2, speed: 1.2, grace: 1.1 }, { level: 3, speed: 1.4, grace: 1.2 }],
  },
  {
    id: 'lancet', name: 'Lancet', icon: '🖊️', stage: 'treat', interaction: 'cut', unlockLevel: 1,
    desc: 'Open a big cyst: draw the tip along the dotted line. Then squeeze it with the swabs and take the sac out with the tweezers.',
    hint: 'Big cysts.',
    targets: ['bigCyst'],
  },
  {
    id: 'strip', name: 'Pore Strip', icon: '🩹', stage: 'treat', interaction: 'strip', unlockLevel: 1,
    desc: 'Press the strip on the nose, hold until it sets, then drag to peel it off.',
    hint: 'Blackhead clusters on the nose. On a unibrow or a beard it is a wax strip.',
    targets: ['noseCongestion', 'blackhead', 'packedNose', 'browHair', 'beardHair'],
    upgrades: [{ level: 1, speed: 1, grace: 1 }, { level: 2, speed: 1.2, grace: 1.1 }, { level: 3, speed: 1.4, grace: 1.2 }],
  },
  {
    id: 'mask', name: 'Clay Mask', icon: '🟢', stage: 'treat', interaction: 'mask', unlockLevel: 1,
    desc: 'Paint clay over congested skin, let it dry, then wipe it off.',
    hint: 'Congested skin.',
    targets: ['congestedZone'],
    upgrades: [{ level: 1, speed: 1, grace: 1 }, { level: 2, speed: 1.2, grace: 1.1 }, { level: 3, speed: 1.4, grace: 1.2 }],
  },
  {
    id: 'patch', name: 'Pimple Patch', icon: '⚪', stage: 'treat', interaction: 'patch', unlockLevel: 1,
    desc: 'Stick a patch on an angry spot, wait a moment, then peel it off.',
    hint: 'Angry spots.',
    targets: ['inflamedSpot'],
    upgrades: [{ level: 1, speed: 1, grace: 1 }, { level: 2, speed: 1.2, grace: 1.1 }, { level: 3, speed: 1.4, grace: 1.2 }],
  },
  {
    id: 'tissue', name: 'Tissue', icon: '🧻', stage: 'clean', interaction: 'wipe', unlockLevel: 1,
    desc: 'Wipe up the strands and blood that pops leave on the skin, then see what it picked up.',
    hint: 'Loose strands and blood.',
  },
  {
    id: 'cotton', name: 'Cold Cotton', icon: '❄️', stage: 'clean', interaction: 'chill', unlockLevel: 1,
    desc: 'Hold the ice cold cotton on empty pores and watch them close.',
    hint: 'Open pores and holes.',
  },
  {
    id: 'needle', name: 'Needle', icon: '🪡', stage: 'clean', interaction: 'sew', unlockLevel: 1,
    desc: 'Press a big hole to put in a stitch, or hold on, until it is sewn closed.',
    hint: 'The big hole of a giant pimple or a cyst.',
  },
  {
    id: 'cleanser', name: 'Foam Cleanser', icon: '🫧', stage: 'clean', interaction: 'lather', unlockLevel: 1,
    desc: 'Rub foam over every treated area, then it rinses away by itself.',
    hint: 'Cover the glowing zones with foam.',
  },
  {
    id: 'serum', name: 'Glow Serum', icon: '💧', stage: 'finish', interaction: 'apply', unlockLevel: 1,
    desc: 'Tap to drop serum, then smooth it over each zone.',
    hint: 'Spread serum over the glowing zones.',
  },
];

export const TOOL_BY_ID = Object.fromEntries(TOOLS.map((t) => [t.id, t]));
export const STAGE_TOOLS = TOOLS.reduce((acc, t) => ((acc[t.stage] = acc[t.stage] || []).push(t.id), acc), {});

export function toolUpgrade(toolId, level = 1) {
  const ups = TOOL_BY_ID[toolId]?.upgrades;
  if (!ups) return { speed: 1, grace: 1 };
  return ups[Math.max(0, Math.min(ups.length - 1, (level || 1) - 1))];
}

export default TOOLS;
