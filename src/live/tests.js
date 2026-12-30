// Pretend viewers, to try the Live round without a real chat: buttons on the streamer's page (/control)
// and behind the T key on the stream page. Each one makes Live events (see liveQueue.js).
// Add a new gift or event here and it shows up in both places.
// They are for trying things out, never for a public stream: made-up viewers there would be fake engagement
// (support.google.com/youtube/answer/3399767). So every name starts with "Test", and what they put beside the game goes after a minute.

const FAKE_NAMES = ['Mia', 'Jun', 'Carlo', 'Bea', 'Nico', 'Trish', 'Paolo', 'Kim', 'Ella', 'Migs', 'Aya', 'Ramon'];
const any = (list) => list[Math.floor(Math.random() * list.length)];
export const TEST_STAYS = 60000; // ms after the last press
export const fakeName = () => `Test ${any(FAKE_NAMES)}${Math.floor(Math.random() * 900) + 100}`;
const HELLOS = ['hello from Cebu!', 'that one was so satisfying', 'do the nose next', 'first time here, hi!', 'the sound is so good', 'who else is watching at 2 am', 'pop the big one please', 'so relaxing'];

// `now` tells what the round knows: { likes: pretend likes so far }
export const TESTS = [
  { id: 'gift-small', group: 'gifts', label: 'Small gift', make: () => [{ kind: 'gift', size: 'small' }] },
  { id: 'gift-big', group: 'gifts', label: 'Big gift', make: () => [{ kind: 'gift', size: 'big' }] },
  { id: 'gift-wash', group: 'gifts', label: 'Face wash gift', make: () => [{ kind: 'gift', size: 'wash' }] },
  { id: 'gift-20', group: 'gifts', label: '$50 gift', make: () => [{ kind: 'gift', size: 'party', worth: 50 }] },
  { id: 'gift-party', group: 'gifts', label: 'Party gift', make: () => [{ kind: 'gift', size: 'party' }] },
  { id: 'member', group: 'gifts', label: 'Paid sub', make: () => [{ kind: 'member' }] },
  { id: 'follow', group: 'chat', label: 'Subscribe', make: () => [{ kind: 'follow' }] },
  { id: 'like', group: 'chat', label: 'Like', make: () => [{ kind: 'like' }] },
  // YouTube gives only a number, no names
  { id: 'viewers', group: 'chat', label: '1,204 viewers', make: () => [{ kind: 'viewers', total: 1204 }] },
  { id: 'likes', group: 'chat', label: '+25 likes', make: (now) => [{ kind: 'likesCounted', total: now.likes + 25 }] },
  { id: 'hello', group: 'chat', label: 'Say hello', make: () => [{ kind: 'comment', text: any(HELLOS) }] },
  { id: 'pimple', group: 'chat', label: 'Say “pimple”', make: () => [{ kind: 'comment', text: 'pimple' }] },
  { id: 'blackhead', group: 'chat', label: 'Say “blackhead”', make: () => [{ kind: 'comment', text: 'blackhead' }] },
  { id: 'giant', group: 'chat', label: 'Say “giant”', make: () => [{ kind: 'comment', text: 'giant' }] },
  // the boss: twelve viewers hit it
  { id: 'pops', group: 'chat', label: '12 say “pop”', make: () => Array.from({ length: 12 }, (_, i) => ({ kind: 'comment', text: 'pop', name: `Test ${FAKE_NAMES[i]}`, who: `pretend-pop-${i}` })) },
  // a vote: twenty viewers type a number
  { id: 'votes', group: 'chat', label: '20 votes', make: () => Array.from({ length: 20 }, (_, i) => ({ kind: 'comment', text: any(['1', '2', '2', '3']), name: `Test Fan${i}`, who: `pretend-vote-${i}` })) },
  // one viewer, twenty commands in a row: only the first counts
  { id: 'spam', group: 'more', label: 'One viewer, 20 times', make: () => Array.from({ length: 20 }, (_, i) => ({ kind: 'comment', text: ['pimple', 'blackhead', 'giant'][i % 3] })) },
  // names that must not be seen: each shows as "A viewer"
  { id: 'rude', group: 'more', label: 'Rude names', make: () => ['F.u.c.k You', 'sh1t head', 'free-coins.com'].map((name) => ({ kind: 'comment', text: 'pimple', name, who: `pretend-${name}` })) },
  // 325 commands, 75 likes, 50 subscribers and 50 gifts, all at once
  { id: 'crowd', group: 'more', label: '500 viewers', make: () => Array.from({ length: 500 }, (_, i) => {
    const k = i % 20;
    const who = { name: `Test Fan${i}`, who: `pretend-fan-${i}` };
    if (k < 13) return { kind: 'comment', text: k === 12 ? 'giant' : any(['pimple', 'blackhead']), ...who };
    if (k < 16) return { kind: 'like', ...who };
    if (k < 18) return { kind: 'follow', ...who };
    return { kind: 'gift', size: k === 19 ? 'big' : 'small', ...who };
  }) },
];

/** The events of one test, all from one made-up viewer unless they bring their own names. */
export function pretend(id, now) {
  const test = TESTS.find((t) => t.id === id);
  if (!test) return [];
  const name = fakeName();
  return test.make(now).map((e) => ({ name, who: `pretend-${name}`, ...e, platform: 'test' }));
}
