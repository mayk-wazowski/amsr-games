// Pore Perfect customer roster (PROGRESSION thread).
// Pure data: no imports from React, Vite or Three.js, because the Node server
// imports this file too (server-side reward validation).
//
// All customers are fictional, and adults (18 or older): a video that shows minors can lose its live chat on YouTube.
// Conditions are cosmetic game targets, not medical advice.
//
// Shape (see CONTRACTS.md):
// { id, name, age, personality, story, intro, quotes, look, modelKey, portrait,
//   conditions:[{type,count,area}], difficulty (1..5), parTimeSec,
//   objectives:[{id,text,kind,target?}], rewards:{coins,xp,firstClearCoins},
//   unlock:{type:'start'} | {type:'customer',customerId,minStars} | {type:'level',level},
//   campaignOrder, eventOnly? }
//
// Condition `type` values must match blemish ids in src/game/data/blemishTypes.js
// (TREATMENT thread). Current ids used here are listed in CONDITION_TYPES below.
// Areas: forehead, nose, leftCheek, rightCheek, chin (CORE finds these on the real face).

export const CONDITION_TYPES = [
  'blackhead',     // pore vacuum
  'whitehead',     // closed bump, extractor loop
  'cloggedPore',   // pore vacuum
  'oilyPatch',     // cleansing brush
  'dryFlake',      // cleansing brush
  'ingrownHair',   // extraction loop, pull slowly
  'milia',         // extraction loop, high precision
  'makeupResidue', // cleansing brush / towel
];

export const AREAS = ['forehead', 'nose', 'leftCheek', 'rightCheek', 'chin']; // matches CORE's root.userData.areas

// Placeholder portrait paths. ASSETS thread owns public/assets/; until a portrait
// exists, screens should fall back to an initials badge using look.accent.
const portrait = (id) => `/assets/characters/portraits/${id}.webp`;

export const CUSTOMERS = [
  {
    id: 'maya',
    name: 'Maya Torres',
    age: 24,
    personality: 'Cheerful barista who talks a lot when she is nervous.',
    story:
      'Maya has her best friend\u2019s wedding photos this weekend. A few stubborn blackheads on her nose keep catching the light, and she wants to feel camera-ready.',
    intro: 'Hi! First time at a clinic like this. Be gentle, okay?',
    quotes: {
      happy: 'Oh, that feels so much better!',
      ouch: 'Eep! Little pinch.',
      done: 'I\u2019m sending everyone your way.',
    },
    look: { skinTone: 'medium', hair: 'dark brown, ponytail', accent: '#f4a259' },
    modelKey: 'head',
    portrait: portrait('maya'),
    conditions: [
      { type: 'blackhead', count: 3, area: 'nose' },
      { type: 'oilyPatch', count: 1, area: 'nose' },
    ],
    difficulty: 1,
    parTimeSec: 120,
    objectives: [
      { id: 'clearAll', kind: 'clearAll', text: 'Clear every blackhead on the nose' },
      { id: 'clean', kind: 'stage', target: 'clean', text: 'Clean the T-zone afterwards' },
    ],
    rewards: { coins: 60, xp: 40, firstClearCoins: 40 },
    unlock: { type: 'start' },
    campaignOrder: 1,
  },
  {
    id: 'dev',
    name: 'Dev Kapoor',
    age: 31,
    personality: 'Calm software engineer. Says very little, notices everything.',
    story:
      'Dev spends twelve-hour days in front of a monitor and forgets to wash his face after the gym. His chin has a cluster of clogged pores he would like gone before a big presentation.',
    intro: 'My coworker recommended you. No rush.',
    quotes: { happy: 'Nice. Efficient.', ouch: 'Hm.', done: 'I\u2019ll be back. Probably next sprint.' },
    look: { skinTone: 'medium-deep', hair: 'short black, light stubble', accent: '#5aa9e6' },
    modelKey: 'head',
    portrait: portrait('dev'),
    conditions: [
      { type: 'cloggedPore', count: 4, area: 'chin' },
      { type: 'blackhead', count: 2, area: 'nose' },
    ],
    difficulty: 1,
    parTimeSec: 150,
    objectives: [
      { id: 'clearAll', kind: 'clearAll', text: 'Clear the clogged pores and blackheads' },
      { id: 'maxMistakes', kind: 'maxMistakes', target: 3, text: 'Make 3 mistakes or fewer' },
    ],
    rewards: { coins: 75, xp: 50, firstClearCoins: 50 },
    unlock: { type: 'customer', customerId: 'maya', minStars: 1 },
    campaignOrder: 2,
  },
  {
    id: 'grandma-rose',
    name: 'Rose Whitfield',
    age: 72,
    personality: 'Warm retired teacher who hands out candy and life advice.',
    story:
      'Rose treats herself to a facial every month. Today her cheeks feel dry and a little flaky from the winter wind, and she wants her glow back for bingo night.',
    intro: 'Hello, dear. Take your time, I\u2019m in no hurry at all.',
    quotes: {
      happy: 'Oh, lovely. You have magic hands.',
      ouch: 'Careful now, sweetheart.',
      done: 'Here, have a butterscotch.',
    },
    look: { skinTone: 'light', hair: 'silver bob', accent: '#c9a0dc' },
    modelKey: 'head',
    portrait: portrait('grandma-rose'),
    conditions: [
      { type: 'dryFlake', count: 4, area: 'leftCheek' },
      { type: 'dryFlake', count: 3, area: 'rightCheek' },
      { type: 'makeupResidue', count: 1, area: 'forehead' },
    ],
    difficulty: 1,
    parTimeSec: 150,
    objectives: [
      { id: 'clearAll', kind: 'clearAll', text: 'Smooth away the dry patches' },
      { id: 'finish', kind: 'stage', target: 'finish', text: 'Apply the finishing moisturizer' },
    ],
    rewards: { coins: 80, xp: 55, firstClearCoins: 50 },
    unlock: { type: 'customer', customerId: 'dev', minStars: 1 },
    campaignOrder: 3,
  },
  {
    id: 'jordan',
    voice: 'm1',
    name: 'Jordan Blake',
    age: 21,
    personality: 'Energetic college soccer player, a bit embarrassed to be here.',
    story:
      'Sweat, helmets and a packed training schedule have left Jordan with whiteheads along the forehead and jaw. Team photo day is tomorrow, and a teammate booked the appointment.',
    intro: 'Uh, hey. My teammate made me come. ...Can you actually fix this?',
    quotes: { happy: 'Wait, that\u2019s actually sick.', ouch: 'Ow, okay, okay!', done: 'Don\u2019t tell my team I liked that.' },
    look: { skinTone: 'deep', hair: 'short curls', accent: '#3ddc97' },
    modelKey: 'head',
    portrait: portrait('jordan'),
    conditions: [
      { type: 'whitehead', count: 4, area: 'forehead' },
      { type: 'whitehead', count: 2, area: 'chin' },
      { type: 'oilyPatch', count: 1, area: 'forehead' },
    ],
    difficulty: 2,
    parTimeSec: 180,
    objectives: [
      { id: 'clearAll', kind: 'clearAll', text: 'Clear the whiteheads' },
      { id: 'prep', kind: 'stage', target: 'prep', text: 'Start with a warm towel' },
      { id: 'maxMistakes', kind: 'maxMistakes', target: 4, text: 'Make 4 mistakes or fewer' },
    ],
    rewards: { coins: 95, xp: 65, firstClearCoins: 60 },
    unlock: { type: 'customer', customerId: 'grandma-rose', minStars: 1 },
    campaignOrder: 4,
  },
  {
    id: 'aiko',
    name: 'Aiko Mori',
    age: 28,
    personality: 'Perfectionist beauty streamer who live-streams everything.',
    story:
      'Aiko is filming a "come with me to a facial" video for her followers. She has tiny milia under her eyes and wants the result to look flawless on camera.',
    intro: 'Hi chat! ...Sorry, hi! Pretend the camera isn\u2019t here.',
    quotes: { happy: 'Chat, look at this glow!', ouch: 'Edit that out later.', done: 'Five stars. Subscribed.' },
    look: { skinTone: 'light-medium', hair: 'black, long with bangs', accent: '#ff7eb6' },
    modelKey: 'head',
    portrait: portrait('aiko'),
    conditions: [
      { type: 'milia', count: 4, area: 'leftCheek' },
      { type: 'milia', count: 3, area: 'rightCheek' },
      { type: 'makeupResidue', count: 2, area: 'forehead' },
    ],
    difficulty: 3,
    parTimeSec: 210,
    objectives: [
      { id: 'clearAll', kind: 'clearAll', text: 'Remove every milia bump' },
      { id: 'accuracy', kind: 'minAccuracy', target: 0.8, text: 'Keep accuracy at 80% or higher' },
    ],
    rewards: { coins: 120, xp: 85, firstClearCoins: 80 },
    unlock: { type: 'customer', customerId: 'jordan', minStars: 1 },
    campaignOrder: 5,
  },
  {
    id: 'marcus',
    name: 'Marcus Bell',
    age: 45,
    personality: 'Gruff food-truck owner with a soft heart.',
    story:
      'Long shifts over a hot grill leave Marcus with oily skin and clogged pores across his cheeks. His daughter gifted him this appointment and he refuses to admit he is excited.',
    intro: 'Daughter booked this. I don\u2019t do spa stuff. ...Is that cucumber water?',
    quotes: { happy: 'Huh. Not bad. Not bad at all.', ouch: 'Easy, chief.', done: 'Free tacos next time you\u2019re by.' },
    look: { skinTone: 'medium', hair: 'buzz cut, full beard', accent: '#e76f51' },
    modelKey: 'head',
    portrait: portrait('marcus'),
    conditions: [
      { type: 'cloggedPore', count: 4, area: 'leftCheek' },
      { type: 'cloggedPore', count: 4, area: 'rightCheek' },
      { type: 'oilyPatch', count: 2, area: 'nose' },
      { type: 'ingrownHair', count: 2, area: 'chin' },
    ],
    difficulty: 3,
    parTimeSec: 240,
    objectives: [
      { id: 'clearAll', kind: 'clearAll', text: 'Clear the clogged pores and ingrown hairs' },
      { id: 'underPar', kind: 'underPar', text: 'Finish within the par time' },
    ],
    rewards: { coins: 140, xp: 95, firstClearCoins: 90 },
    unlock: { type: 'customer', customerId: 'aiko', minStars: 1 },
    campaignOrder: 6,
  },
  {
    id: 'lena',
    name: 'Lena Fischer',
    age: 35,
    personality: 'Anxious wedding planner juggling three phones.',
    story:
      'Lena organizes everyone else\u2019s perfect day and forgets about herself. Stress has left blackheads and whiteheads across her T-zone, and she has exactly forty minutes before her next client.',
    intro: 'Hi, sorry, one sec \u2014 okay, phone\u2019s away. We have forty minutes, right?',
    quotes: { happy: 'Oh thank goodness.', ouch: 'Nope! Fine! I\u2019m fine!', done: 'You just saved my whole week.' },
    look: { skinTone: 'light', hair: 'auburn, messy bun', accent: '#ffd166' },
    modelKey: 'head',
    portrait: portrait('lena'),
    conditions: [
      { type: 'blackhead', count: 4, area: 'nose' },
      { type: 'whitehead', count: 3, area: 'forehead' },
      { type: 'cloggedPore', count: 3, area: 'chin' },
      { type: 'oilyPatch', count: 1, area: 'nose' },
    ],
    difficulty: 4,
    parTimeSec: 240,
    objectives: [
      { id: 'clearAll', kind: 'clearAll', text: 'Clear the whole T-zone' },
      { id: 'underPar', kind: 'underPar', text: 'Finish within the par time' },
      { id: 'maxMistakes', kind: 'maxMistakes', target: 3, text: 'Make 3 mistakes or fewer' },
    ],
    rewards: { coins: 165, xp: 110, firstClearCoins: 100 },
    unlock: { type: 'customer', customerId: 'marcus', minStars: 1 },
    campaignOrder: 7,
  },
  {
    id: 'theo',
    name: 'Theo Laurent',
    age: 26,
    personality: 'Dramatic stage actor who narrates his own treatment.',
    story:
      'Opening night is in three days. Heavy stage makeup has left residue and clogged pores everywhere, and Theo insists the audience will notice from the back row.',
    intro: 'Behold! A face in crisis. Do your worst \u2014 no, your best!',
    quotes: { happy: 'Bravo! Encore!', ouch: 'Such agony! ...Kidding. Continue.', done: 'I shall thank you in my speech.' },
    look: { skinTone: 'light', hair: 'swept-back blond', accent: '#9b5de5' },
    modelKey: 'head',
    portrait: portrait('theo'),
    conditions: [
      { type: 'makeupResidue', count: 3, area: 'forehead' },
      { type: 'cloggedPore', count: 4, area: 'nose' },
      { type: 'whitehead', count: 3, area: 'chin' },
      { type: 'blackhead', count: 3, area: 'nose' },
    ],
    difficulty: 4,
    parTimeSec: 270,
    objectives: [
      { id: 'clearAll', kind: 'clearAll', text: 'Remove all residue and blemishes' },
      { id: 'allStages', kind: 'allStages', text: 'Complete prep, cleaning and finishing' },
    ],
    rewards: { coins: 185, xp: 125, firstClearCoins: 110 },
    unlock: { type: 'customer', customerId: 'lena', minStars: 1 },
    campaignOrder: 8,
  },
  {
    id: 'sofia',
    name: 'Sofia Reyes',
    age: 39,
    personality: 'Precise surgeon who critiques your technique (politely).',
    story:
      'Sofia knows exactly what a steady hand looks like. She has milia and ingrown hairs that she refuses to touch herself, and she will be watching every move.',
    intro: 'I\u2019ve read your reviews. Let\u2019s see the technique.',
    quotes: { happy: 'Clean work. Good angle.', ouch: 'Adjust your approach.', done: 'Textbook. I\u2019m impressed.' },
    look: { skinTone: 'medium', hair: 'dark, tight bun', accent: '#00bbf9' },
    modelKey: 'head',
    portrait: portrait('sofia'),
    conditions: [
      { type: 'milia', count: 4, area: 'forehead' },
      { type: 'ingrownHair', count: 3, area: 'chin' },
      { type: 'blackhead', count: 3, area: 'nose' },
      { type: 'dryFlake', count: 2, area: 'forehead' },
    ],
    difficulty: 5,
    parTimeSec: 300,
    objectives: [
      { id: 'clearAll', kind: 'clearAll', text: 'Clear every target' },
      { id: 'accuracy', kind: 'minAccuracy', target: 0.9, text: 'Keep accuracy at 90% or higher' },
      { id: 'maxMistakes', kind: 'maxMistakes', target: 2, text: 'Make 2 mistakes or fewer' },
    ],
    rewards: { coins: 220, xp: 150, firstClearCoins: 130 },
    unlock: { type: 'customer', customerId: 'theo', minStars: 2 },
    campaignOrder: 9,
  },
  {
    id: 'kai',
    name: 'Kai Nakamura',
    age: 22,
    personality: 'Laid-back surfer who falls asleep on the treatment bed.',
    story:
      'Salt, sun and sunscreen have built up all season. Kai has a bit of everything going on and promised his sister he would finally get a proper facial before their trip.',
    intro: 'Duuude, this bed is comfy. Wake me when it\u2019s gnarly.',
    quotes: { happy: 'Whoa... like a fresh wave.', ouch: 'Wipeout!', done: 'Stoked. Totally stoked.' },
    look: { skinTone: 'tan', hair: 'sun-bleached, shaggy', accent: '#06d6a0' },
    modelKey: 'head',
    portrait: portrait('kai'),
    conditions: [
      { type: 'blackhead', count: 3, area: 'nose' },
      { type: 'whitehead', count: 3, area: 'forehead' },
      { type: 'cloggedPore', count: 3, area: 'leftCheek' },
      { type: 'dryFlake', count: 3, area: 'rightCheek' },
      { type: 'ingrownHair', count: 2, area: 'chin' },
    ],
    difficulty: 5,
    parTimeSec: 330,
    objectives: [
      { id: 'clearAll', kind: 'clearAll', text: 'Give Kai the full treatment' },
      { id: 'allStages', kind: 'allStages', text: 'Complete prep, cleaning and finishing' },
      { id: 'underPar', kind: 'underPar', text: 'Finish within the par time' },
    ],
    rewards: { coins: 260, xp: 180, firstClearCoins: 160 },
    unlock: { type: 'customer', customerId: 'sofia', minStars: 1 },
    campaignOrder: 10,
  },

  // Weekly-event customers: playable only while their event runs (see progression/events.js).
  {
    id: 'blaze',
    voice: 'm1',
    name: 'Blaze Okafor',
    age: 29,
    personality: 'Pro gamer fresh off a 48-hour charity stream.',
    story:
      'Energy drinks, a headset and no sleep. Blaze\u2019s forehead and chin took the hit, and the finals are streamed in HD next week.',
    intro: 'GG, I\u2019m alive. Barely. Speedrun this facial?',
    quotes: { happy: 'Clutch!', ouch: 'Lag spike!', done: 'Shoutout on stream. Promise.' },
    look: { skinTone: 'deep', hair: 'short locs, headset marks', accent: '#ef476f' },
    modelKey: 'head',
    portrait: portrait('blaze'),
    conditions: [
      { type: 'whitehead', count: 4, area: 'forehead' },
      { type: 'cloggedPore', count: 3, area: 'chin' },
      { type: 'oilyPatch', count: 2, area: 'nose' },
    ],
    difficulty: 3,
    parTimeSec: 200,
    objectives: [
      { id: 'clearAll', kind: 'clearAll', text: 'Clear everything' },
      { id: 'underPar', kind: 'underPar', text: 'Speedrun: finish within the par time' },
    ],
    rewards: { coins: 200, xp: 120, firstClearCoins: 150 },
    unlock: { type: 'level', level: 3 },
    eventOnly: true,
    campaignOrder: null,
  },
  {
    id: 'celeste',
    name: 'Celeste Moreau',
    age: 33,
    personality: 'Glamorous red-carpet stylist with impossibly high standards.',
    story:
      'Celeste dresses movie stars for a living. Tonight is her own premiere, and she needs her skin to look like it has never seen a single late night.',
    intro: 'Darling. Tonight is everything. Make me luminous.',
    quotes: { happy: 'Luminous! Yes!', ouch: 'Darling, no.', done: 'You\u2019re on my list now.' },
    look: { skinTone: 'medium-light', hair: 'platinum waves', accent: '#ffcad4' },
    modelKey: 'head',
    portrait: portrait('celeste'),
    conditions: [
      { type: 'milia', count: 3, area: 'forehead' },
      { type: 'blackhead', count: 3, area: 'nose' },
      { type: 'makeupResidue', count: 2, area: 'forehead' },
      { type: 'dryFlake', count: 2, area: 'leftCheek' },
    ],
    difficulty: 4,
    parTimeSec: 260,
    objectives: [
      { id: 'clearAll', kind: 'clearAll', text: 'Make Celeste luminous' },
      { id: 'accuracy', kind: 'minAccuracy', target: 0.85, text: 'Keep accuracy at 85% or higher' },
    ],
    rewards: { coins: 230, xp: 140, firstClearCoins: 170 },
    unlock: { type: 'level', level: 5 },
    eventOnly: true,
    campaignOrder: null,
  },
];

export const CUSTOMERS_BY_ID = Object.fromEntries(CUSTOMERS.map((c) => [c.id, c]));

export const CAMPAIGN_CUSTOMERS = CUSTOMERS.filter((c) => !c.eventOnly).sort(
  (a, b) => a.campaignOrder - b.campaignOrder,
);

export function getCustomer(id) {
  return CUSTOMERS_BY_ID[id] || null;
}

/**
 * Cases per round by difficulty. Every round gets a fresh random mix of this many
 * cases (src/game/data/caseMix.js); the server counts the same way, so rewards match.
 */
export const CASES_BY_DIFFICULTY = { 1: 12, 2: 13, 3: 14, 4: 15, 5: 16 };

/** Total number of treatment targets a customer starts with. */
export function countTargets(customer) {
  if (!customer) return 0;
  if (customer.customCases || customer.sandbox) return (customer.conditions || []).reduce((sum, c) => sum + c.count, 0);
  if (customer.caseCount) return customer.caseCount;
  const d = Math.max(1, Math.min(5, Math.round(customer.difficulty || 1)));
  return CASES_BY_DIFFICULTY[d];
}

/** { blackhead: 3, oilyPatch: 1, ... } (the customer's usual conditions; a round's mix is random) */
export function countTargetsByType(customer) {
  const out = {};
  for (const c of customer.conditions) out[c.type] = (out[c.type] || 0) + c.count;
  return out;
}
