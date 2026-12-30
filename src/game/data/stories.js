// The customers of Pore Perfect with a story. Every word a customer says is here, so a new one is one more block.
//
//   face    whose face it is (public/assets/characters/manifest.json). The name comes with the face.
//   clock   why they hurry: "Wedding in 60 min". It only runs along with the work and always ends just in time.
//   hello   one or two short lines when they come in
//   cases   what is on the face (the kinds of FREEPLAY_KINDS in caseMix.js), 5 to 9 of them. `where` puts them in fixed places instead.
//   first, half, almost, nose (the packed nose is empty), ouch   what they say while you work; any can be left out
//   end     beside the before and after, with a clear face. `early` is for a face that isn't finished.
//
// Keep them kind: the joke is the situation or the customer's own nerves, never how somebody looks. No real people,
// and everyone is a grown-up.

export const STORIES = [
  {
    id: 'bride',
    face: 'customer_f11',
    clock: { what: 'Wedding', from: 60 },
    hello: ['I get married in one hour.', 'And my nose picked today to act up. Help?'],
    cases: { packedNose: 1, juicyPimple: 3, whitehead: 2 },
    first: 'Oh! That was already the best part of my morning.',
    half: 'My mother is texting. I am not looking.',
    almost: 'One more. I can hear the music!',
    nose: 'My nose feels ten pounds lighter.',
    ouch: 'Ow! It’s fine. Happy tears only today.',
    end: 'I’m going to cry, and my makeup isn’t even on yet. Come to the party. There’s cake.',
    early: 'I have to run, they’re playing my song! Thank you!',
  },
  {
    id: 'passport',
    face: 'customer_f01',
    clock: { what: 'Passport photo', from: 45 },
    hello: ['My passport photo is in 45 minutes.', 'I have to look at that picture for ten years.'],
    cases: { juicyPimple: 3, blackhead: 3, milia: 2 },
    first: 'Border control will love that.',
    half: 'I’m practicing not smiling. How is it going?',
    almost: 'One more, then I go and look serious.',
    ouch: 'Ouch! That face would not be allowed.',
    end: 'Ten years? I would keep this photo for twenty.',
    early: 'The photo booth closes. This will do nicely!',
  },
  {
    id: 'interview',
    face: 'customer_m10',
    clock: { what: 'Job interview', from: 30 },
    hello: ['Video interview in 30 minutes.', 'Their camera is HD. Why is it HD?'],
    cases: { packedNose: 1, inflamedSpot: 1, whitehead: 3 },
    first: 'Nice. I’ll put that under achievements.',
    half: 'My biggest weakness? This chair. It’s too comfy.',
    almost: 'Last one. I’m wearing pajama pants, by the way.',
    nose: 'That was very well organized.',
    ouch: 'Hm! I work well under pressure.',
    end: 'I feel like I already got the job. If they ask, you’re my reference.',
    early: 'They’re calling. Camera on. Thank you!',
  },
  {
    id: 'grandma',
    face: 'customer_m09',
    clock: { what: 'Grandma’s party', from: 50 },
    hello: ['My grandma turns ninety today.', 'She pinches cheeks. She pinches them hard.'],
    where: [
      { type: 'juicyPimple', area: 'leftCheek', count: 2 },
      { type: 'juicyPimple', area: 'rightCheek', count: 2 },
      { type: 'deepBump', area: 'leftCheek', count: 1 },
      { type: 'blackhead', area: 'nose', count: 3 },
    ],
    first: 'One less thing for grandma to find!',
    half: 'She also asks when I’ll get a haircut. Every year.',
    almost: 'One more. These cheeks are nearly pinch-proof.',
    ouch: 'Ow! Okay, she’s still stronger.',
    end: 'Ready for pinching. She’ll send you cookies. You can’t say no to the cookies.',
    early: 'If I’m late she starts the photos without me. Thank you!',
  },
  {
    id: 'reunion',
    face: 'customer_f03',
    clock: { what: 'Class reunion', from: 60 },
    hello: ['Class reunion tonight. Fifteen years.', 'I wrote “I haven’t changed a bit”. Why did I write that?'],
    cases: { milia: 3, juicyPimple: 2, whitehead: 3 },
    first: 'There goes my yearbook photo.',
    half: 'Should I say I’m a pilot? I’m not a pilot.',
    almost: 'One more, and I’ll even dance.',
    ouch: 'Ouch! Nobody saw that, right?',
    end: 'I haven’t changed a bit. Now it’s true!',
    early: 'My ride is here. Wish me luck with the name tags!',
  },
  {
    id: 'graduation',
    face: 'customer_m05',
    clock: { what: 'Graduation', from: 60 },
    hello: ['My daughter graduates in an hour.', 'She wants photos. A lot of photos.'],
    cases: { ingrownHair: 3, blackhead: 4, cloggedPore: 2 },
    first: 'Huh. That’s better than coffee.',
    half: 'I’m not crying. It’s the lamp.',
    almost: 'One more. Where did I put the flowers?',
    ouch: 'Easy! I need this face for the front row.',
    end: 'She’ll ask what I did with my face. I’ll say it’s pride.',
    early: 'I can’t miss her name. Thank you, really!',
  },
  {
    id: 'teamphoto',
    face: 'customer_m04',
    clock: { what: 'Team photo', from: 20 },
    hello: ['Team photo in 20 minutes!', 'I’m the captain. I stand in the middle.'],
    cases: { bigCyst: 1, juicyPimple: 3, whitehead: 2 },
    first: 'Goal!',
    half: 'Halftime. Do I get an orange?',
    almost: 'Last one, final minute!',
    ouch: 'Foul! No, no, play on.',
    end: 'What a win. You’re in the photo next year.',
    early: 'They blew the whistle. Got to run!',
  },
  {
    id: 'firstdate',
    face: 'customer_f12',
    clock: { what: 'First date', from: 40 },
    hello: ['I have a date in 40 minutes.', 'My first one in six years. Is it warm in here?'],
    cases: { packedNose: 1, juicyPimple: 2, blackhead: 2, dryFlake: 1 },
    first: 'Oh, I needed that.',
    half: 'What do people even talk about? Soup?',
    almost: 'One more, before I cancel. I won’t cancel.',
    nose: 'Wow. I can smell confidence.',
    ouch: 'Ow! My heart is louder, don’t worry.',
    end: 'I feel like me again. And if the date is bad, I have you for an anecdote.',
    early: 'My date is already there! I’m going. I’m going!',
  },
  {
    id: 'openingnight',
    face: 'customer_m12',
    clock: { what: 'Opening night', from: 60 },
    hello: ['The curtain goes up in one hour.', 'I play the prince. The prince has a spotlight.'],
    cases: { makeupResidue: 1, deepBump: 2, juicyPimple: 3, blackhead: 3 },
    first: 'Bravo!',
    half: 'To pop, or not to pop. Pop, please.',
    almost: 'The final act! One more.',
    ouch: 'Such agony! I’m acting. Go on.',
    end: 'I bow to you. That one wasn’t in the script.',
    early: 'Places, everyone! I must fly!',
  },
];

/** What the customer's clock says: it follows the work (`frac` 0..1), so nobody is ever late. */
export function clockText(story, frac = 0) {
  const { what, from } = story.clock;
  if (frac >= 1) return `${what}: just in time`;
  const step = from > 30 ? 5 : 2;
  return `${what} in ${Math.max(step, Math.round((from * (1 - 0.92 * frac)) / step) * step)} min`;
}

/** The daily customer: the same one for everybody that day, with everything in the same place. */
export function dailyStory(date = new Date()) {
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
  // walks through all of them in another order than the usual one, so it is rarely the customer who just left
  return { story: STORIES[(((day * 4) % STORIES.length) + STORIES.length) % STORIES.length], seed: (day * 2654435761) >>> 0, day };
}
