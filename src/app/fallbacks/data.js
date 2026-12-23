// Built-in data used only until the TREATMENT / PROGRESSION modules exist.
export const TOOLS = [
  { id: 'towel', name: 'Warm Towel', icon: '🧖', stage: 'prep', interaction: 'wipe', unlockLevel: 1, desc: 'Drag over the face to open the pores.' },
  { id: 'extractor', name: 'Extractor Loop', icon: '➰', stage: 'treat', interaction: 'hold', unlockLevel: 1, desc: 'Press and hold on a blemish.' },
  { id: 'vacuum', name: 'Pore Vacuum', icon: '🌀', stage: 'treat', interaction: 'hover', unlockLevel: 1, desc: 'Hold over clogged pores.' },
  { id: 'brush', name: 'Cleansing Brush', icon: '🪥', stage: 'treat', interaction: 'scrub', unlockLevel: 1, desc: 'Scrub across flaky areas.' },
  { id: 'cleanser', name: 'Cleanser Pad', icon: '🫧', stage: 'clean', interaction: 'wipe', unlockLevel: 1, desc: 'Wipe the treated areas clean.' },
  { id: 'serum', name: 'Calming Serum', icon: '💧', stage: 'finish', interaction: 'wipe', unlockLevel: 1, desc: 'Smooth serum over the skin.' },
];

export const BLEMISH_TYPES = {
  whitehead: { name: 'Whitehead', tool: 'extractor', color: '#f3e7c9' },
  blackhead: { name: 'Blackhead', tool: 'vacuum', color: '#3a2a22' },
  flake: { name: 'Dry patch', tool: 'brush', color: '#e8d3c3' },
};

export const CUSTOMERS = [
  {
    id: 'maya',
    name: 'Maya Torres',
    personality: 'Calm yoga teacher, a little ticklish',
    story: 'Maya has a photo shoot tomorrow and a few stubborn spots on her chin.',
    conditions: [
      { type: 'whitehead', count: 3, area: 'chin' },
      { type: 'blackhead', count: 2, area: 'nose' },
    ],
    difficulty: 1,
    objectives: ['Clear every blemish', 'Make no more than 2 mistakes'],
    rewards: { coins: 60, xp: 40 },
    unlock: { level: 1 },
  },
  {
    id: 'daniel',
    name: 'Daniel Okafor',
    personality: 'Nervous first-timer who talks when anxious',
    story: 'Daniel has never had a facial. His forehead and nose need attention.',
    conditions: [
      { type: 'blackhead', count: 4, area: 'nose' },
      { type: 'flake', count: 2, area: 'forehead' },
      { type: 'whitehead', count: 2, area: 'forehead' },
    ],
    difficulty: 2,
    objectives: ['Clear every blemish', 'Finish in under 4 minutes'],
    rewards: { coins: 90, xp: 60 },
    unlock: { level: 2 },
  },
  {
    id: 'harriet',
    name: 'Harriet Lin',
    personality: 'Retired skincare critic with very high standards',
    story: 'Harriet wants to see whether your clinic lives up to its reviews.',
    conditions: [
      { type: 'whitehead', count: 3, area: 'leftCheek' },
      { type: 'whitehead', count: 3, area: 'rightCheek' },
      { type: 'blackhead', count: 3, area: 'nose' },
      { type: 'flake', count: 2, area: 'chin' },
    ],
    difficulty: 3,
    objectives: ['Clear every blemish', 'Accuracy above 85%'],
    rewards: { coins: 150, xp: 100 },
    unlock: { level: 3 },
  },
];
