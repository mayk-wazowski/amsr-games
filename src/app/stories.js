// Customers with a story in Freeplay (the words are in src/game/data/stories.js). A visitor meets the next one when the
// game opens and after every result. They can be skipped in a round and switched off for good.
import { gameStore, startTreatment } from './gameStore.js';
import { FREEPLAY_CUSTOMER, forgetStoryFace } from './freeplay.js';
import { STORIES, dailyStory } from '../game/data/stories.js';
import { loadCharacters } from '../game/character/characters.js';
import { dailyAsked } from '../extras/daily.js';
import { PHONE } from './device.js';
import { readJson, writeJson } from '../services/storage.js';

const KEY = 'poreperfect.stories.v1';
const kept = () => ({ next: 0, off: false, own: false, ...(readJson(KEY) || {}) });
const keep = (patch) => writeJson(KEY, { ...kept(), ...patch });

export const storiesOn = () => !kept().off;
export const setStories = (on) => keep({ off: !on });
/** The player's own mix came last: the game opens with that again, as it always did. */
export const playedOwn = () => keep({ own: true });
export const opensWithStory = () => storiesOn() && !kept().own;

/** Who comes next. */
export const nextStory = () => STORIES[((kept().next % STORIES.length) + STORIES.length) % STORIES.length];
/** Today's customer, the same for everybody. */
export function startDaily() {
  const { story, seed, day } = dailyStory();
  return startStory(story, { daily: day, fixedSeed: seed });
}

/** Who the game opens with: today's customer when the page was opened for that, the next one otherwise, or null for the player's own mix. */
export const firstStory = () => (dailyAsked() ? dailyStory().story : opensWithStory() ? nextStory() : null);

/** This one has been: the next round brings another. */
export const storyDone = (story) => keep({ next: STORIES.findIndex((s) => s.id === story.id) + 1 });

/** The face loads before the round starts. */
export const showFace = (story) => gameStore.setState({ characterFor: FREEPLAY_CUSTOMER.id, characterId: story.face });

export async function startStory(story = nextStory(), extra = {}) {
  keep({ own: false });
  const list = await loadCharacters().catch(() => []);
  const face = list.find((c) => c.id === story.face);
  showFace(story);
  startTreatment({ ...FREEPLAY_CUSTOMER, ...(face ? { name: face.name, portrait: face.portrait || FREEPLAY_CUSTOMER.portrait } : {}), intro: null, quotes: null, sandbox: true, customCases: true, freeplay: story.cases || {}, tale: story, ...extra }, 'sandbox');
}

/** While the results are read, the next customer's face comes into the browser's store of files, so there is no wait. */
export async function fetchAhead(story = nextStory()) {
  if (navigator.connection?.saveData) return;
  const list = await loadCharacters().catch(() => []);
  const face = list.find((c) => c.id === story.face);
  const url = face && ((PHONE && face.urlLite) || face.url);
  if (url) fetch(url, { priority: 'low' }).then((r) => r.arrayBuffer()).catch(() => {});
}
export { forgetStoryFace };
