// Pretend viewers, to try the Live round without a real chat: buttons on the streamer's page (/control)
// and behind the T key on the stream page. Each one makes Live events (see liveQueue.js).
// Add a new gift or event here and it shows up in both places.

const FAKE_NAMES = ['Mia', 'Jun', 'Carlo', 'Bea', 'Nico', 'Trish', 'Paolo', 'Kim', 'Ella', 'Migs', 'Aya', 'Ramon'];
const any = (list) => list[Math.floor(Math.random() * list.length)];
export const fakeName = () => `${any(FAKE_NAMES)}${Math.floor(Math.random() * 900) + 100}`;
const HELLOS = ['hello from Cebu!', 'that one was so satisfying', 'do the nose next', 'first time here, hi!', 'the sound is so good', 'who else is watching at 2 am', 'pop the big one please', 'so relaxing'];

// `now` tells what the round knows: { likes: pretend likes so far, wait: ms between two comment turns }
export const TESTS = [
  { id: 'gift-small', group: 'gifts', label: 'Small gift', make: () => [{ kind: 'gift', size: 'small' }] },
  { id: 'gift-big', group: 'gifts', label: 'Big gift', make: () => [{ kind: 'gift', size: 'big' }] },
  { id: 'gift-wash', group: 'gifts', label: 'Face wash gift', make: () => [{ kind: 'gift', size: 'wash' }] },
  { id: 'gift-party', group: 'gifts', label: 'Party gift', make: () => [{ kind: 'gift', size: 'party' }] },
  { id: 'member', group: 'gifts', label: 'Paid sub', make: () => [{ kind: 'member' }] },
  { id: 'follow', group: 'chat', label: 'Subscribe', make: () => [{ kind: 'follow' }] },
  { id: 'like', group: 'chat', label: 'Like', make: () => [{ kind: 'like' }] },
  // YouTube gives only a number, no names
  { id: 'likes', group: 'chat', label: '+25 likes', make: (now) => [{ kind: 'likesCounted', total: now.likes + 25 }] },
  { id: 'hello', group: 'chat', label: 'Say hello', make: () => [{ kind: 'comment', text: any(HELLOS) }] },
  { id: 'subbed', group: 'chat', label: 'Say “subbed”', make: () => [{ kind: 'comment', text: 'subbed' }] },
  { id: 'pimple', group: 'chat', label: 'Say “pimple”', make: () => [{ kind: 'comment', text: 'pimple' }] },
  { id: 'blackhead', group: 'chat', label: 'Say “blackhead”', make: () => [{ kind: 'comment', text: 'blackhead' }] },
  // the same viewer likes and follows twice, and only the first of each counts
  { id: 'twice', group: 'more', label: 'Like twice', make: () => ['like', 'like', 'follow', 'follow'].map((kind) => ({ kind })) },
  // one viewer who stays for five turns
  { id: 'five', group: 'more', label: '5 comments', make: (now) => [4, 3, 2, 1, 0].map((i) => ({ kind: 'comment', text: 'pimple', at: Date.now() - i * now.wait })) },
  // 250 comments, 120 likes, 80 subscribes and 50 gifts, all at once
  { id: 'crowd', group: 'more', label: '500 viewers', make: () => Array.from({ length: 500 }, (_, i) => {
    const k = i % 50;
    if (k < 25) return { kind: 'comment', text: any(['pimple', 'blackhead']), name: `Fan${i}` };
    if (k < 37) return { kind: 'like', name: `Fan${i}` };
    if (k < 45) return { kind: 'follow', name: `Fan${i}` };
    return { kind: 'gift', size: k === 49 ? 'big' : 'small', name: `Fan${i}` };
  }) },
];

/** The events of one test, all from one made-up viewer unless they bring their own names. */
export function pretend(id, now) {
  const test = TESTS.find((t) => t.id === id);
  if (!test) return [];
  const name = fakeName();
  return test.make(now).map((e) => ({ name, ...e, platform: 'test' }));
}
