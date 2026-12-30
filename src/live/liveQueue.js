// Turns what stream viewers type and send into spots on the face, and keeps the ones that don't fit
// yet in a waiting line. Plain data and rules, no React and no 3D.
//
// An event: { kind: 'comment' | 'like' | 'follow' | 'gift' | 'member', name, who?, user?, platform?, text?, size?: 'small' | 'big' | 'wash' | 'party', worth?: dollars }
// `who` is the viewer's account ID on that platform, `user` their username (see accountOf). Commands need it, because two people can have the same name.
// Likes and follows never put anything on the face: YouTube's spam policy doesn't allow rewards for them.
// They are only counted and shown beside the game (chatWall.js).

import { randomAreaFor } from '../game/data/caseMix.js';
import { nameOnScreen } from './viewerNames.js';

/** What each action puts on the face. Change the amounts here. */
export const LIVE_RULES = {
  comment: { pimple: { juicyPimple: 1 }, blackhead: { blackhead: 1 }, giant: { giantPimple: 1 } },
  // a face wash and a pimple party are shows of their own (specials.js), not spots
  // The small ones are tiny (MINI) and gone in one touch. The giant one of a gift grows with what it is worth (sizeOf),
  // after a face wash too, and the biggest one of a party does the same. Few spots each, so many gifts still fit.
  gift: { small: { juicyPimple: 2, blackhead: 1 }, big: { giantPimple: 1, juicyPimple: 2, blackhead: 2 }, wash: { wash: 1 }, party: { party: 1 } },
  member: { giantPimple: 1, noseCongestion: 1 },
};
/** What a gift does, by its worth in US dollars. Change the amounts here: the game, the hints on screen and the admin page follow. */
export const GIFT_LEVELS = [
  { level: 'small', from: 0, label: 'Three tiny ones' },
  { level: 'big', from: 1, label: 'A giant one and four more' },
  { level: 'wash', from: 5, label: 'Face wash and a bigger giant one' },
  { level: 'party', from: 10, label: 'Pimple party' },
];
const RANK = GIFT_LEVELS.map((g) => g.level);
export const giftLevel = (dollars) => GIFT_LEVELS.filter((g) => dollars >= g.from).at(-1)?.level || 'small';
/** Is `a` worth more than `b`? (A TikTok gift can grow while it is being sent.) */
export const outranks = (a, b) => RANK.indexOf(a) > RANK.indexOf(b);
const MINI = 'small'; // the gifts whose spots are tiny
/** How big the giant one of a gift is, 1 = a giant one from the chat: $1 a bit smaller, $5 bigger, $20 half as big again, and so on up to $75. */
export const sizeOf = (worth) => Math.round(100 * Math.max(0.8, Math.min(1.8, 0.8 + 0.16 * Math.log2(Math.max(1, Number(worth) || 1))))) / 100;
const SPECIAL = new Set(['wash', 'party']);
const GIFT_SAID = { small: 'sent 3 tiny ones!', big: 'sent a giant one!', wash: 'sent a face wash!', party: 'sent a pimple party!' };
/** Seconds a viewer waits after a command before the next one counts. The streamer changes them on /control. */
export const COOLDOWN = { regular: 30, giant: 60 };
export const COOLDOWN_CHOICES = [15, 30, 45, 60, 90, 120, 180, 300];
/** Only cooldowns that make sense, whatever was saved or sent. */
export function cleanCooldown(c, was = COOLDOWN) {
  const one = (n, old) => {
    const v = typeof n === 'number' || typeof n === 'string' ? Math.round(Number(n)) : 0;
    return v > 0 ? Math.max(5, Math.min(600, v)) : old;
  };
  return { regular: one(c?.regular, was.regular), giant: one(c?.giant, was.giant) };
}
/** "30 seconds", "2 minutes" */
export const inWords = (seconds) => (seconds >= 120 && seconds % 60 === 0 ? `${seconds / 60} minutes` : `${seconds} seconds`);
const COMMENT_LINE = 30; // commands waiting at most
const GIANT_LINE = 6; // giant ones among them: few fit on the face at once, and they must not crowd out the rest
const BUSY_LINE = 20; // from here on the places left are for viewers who had none lately, or the fastest typers would take them all
const LATELY = 10 * 60e3; // ms
const CROWD = 60; // paid spots waiting: with more, each gift brings fewer, so everyone's own spot comes soon
const TOGETHER = 4; // face washes (or parties) waiting at most: with more, one is from several people (from all of them while the stream ends)
const LAST_SPOTS = 25; // while the stream ends, everyone who paid comes on with about this many spots, a few names on each
const GIFT_LINE = 3000; // spots from gifts and members: paid for, so there is always room (this only stops a runaway)
const MAX_GIANTS = 3;
const MAX_ASKED = 40000; // accounts whose cooldown is remembered; past it the oldest are forgotten
const TRIES = 3; // a spot that didn't fit this many times lets others go first
const LINE_KEY = 'poreperfect.live.line';
const SAME_LINE = 15 * 60e3; // a line this old is not picked up again after a reload
// Whose turn it is. The first spot of a gift goes ahead of everything (see next). With a row of gifts waiting, one turn in
// six still goes to the people who type, so the chat never stands still.
const TURNS = ['paid', 'paid', 'paid', 'paid', 'paid', 'named'];

const GIFTS_SHOWN = 20;
const partOf = (i) => (i.free ? 'named' : 'paid');
const SPOT_TYPES = { juicyPimple: 1, blackhead: 1, giantPimple: 1, noseCongestion: 1 };
const FROM = new Set(['comment', 'gift', 'member', 'goal']); // a line saved by an older version can hold spots for likes and follows: they are left out

/** The same name however it is written: "@mia-santos" in a comment, "Mia Santos" in an alert. */
const nameKey = (name) => {
  const t = String(name || '').trim().toLowerCase();
  return t.replace(/[^\p{L}\p{N}]/gu, '') || t;
};
// a handle belongs to one channel only, and capital letters make no difference (support.google.com/youtube/answer/11585688)
// Today's rules want a letter or number in front; older handles can begin with a line or a dot (@_vector_), and keep it.
const HANDLE = /^@(?=.*[\p{L}\p{N}])[\p{L}\p{M}\p{N}_.·-]{1,41}$/u;
const handleIn = (text) => {
  const t = String(text ?? '').trim().slice(0, 80).normalize('NFC').toLowerCase();
  return HANDLE.test(t) ? t : '';
};
/**
 * Whose account a message comes from: { id, handle }, each '' when the message doesn't tell. On YouTube, Social Stream
 * Ninja sends the channel ID only in its YouTube API mode. Reading the open chat page it sends no ID, and the name there
 * is the viewer's @handle. A plain name is never an account: others can copy it.
 */
export function accountOf({ who, user, name, platform }) {
  const id = String(who ?? '').trim().slice(0, 120);
  if (platform !== 'youtube') return { id, handle: '' };
  return { id: /^UC[\w-]{22}$/.test(id) ? id : '', handle: handleIn(id) || handleIn(user) || handleIn(name) };
}

/** "Ana, Ben and 3 more" */
export const together = (names) => (names.length < 3 ? names.join(' and ') : `${names[0]}, ${names[1]} and ${names.length - 2} more`);

const COMMANDS = { pimple: 'pimple', blackhead: 'blackhead', giant: 'giant' };
/**
 * The command in a comment: 'pimple', 'blackhead', 'giant', or null. The word has to be the whole comment, in small or
 * capital letters; a ! or / in front and signs or emoji around it are fine. "I hate pimples" is just a comment.
 */
export function readCommand(text) {
  const raw = String(text ?? '');
  if (raw.length > 200) return null;
  const word = raw.normalize('NFKC').toLowerCase().replace(/\p{Cf}/gu, '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  return Object.hasOwn(COMMANDS, word) ? COMMANDS[word] : null;
}

export class LiveQueue {
  constructor(store = null) {
    this.store = store;
    this.items = []; // { type, by, kind, free, test?, gift?, due }
    this.face = new Map(); // spot on the face -> its item, until it is popped
    this.playing = null; // the face wash or pimple party going on now
    this.gifts = []; // the newest gifts, for the admin page: { id, name, level, at }
    this.giftId = Date.now() % 1e9;
    // Sharing the line: every viewer's first spot goes on soon, and a batch is spread out behind the others.
    this.clock = { paid: 0, named: 0 };
    this.even = {};
    this.booked = new Map(); // viewer -> the turn after their last spot
    this.turn = 0;
    this.testing = false;
    this.cooldown = { ...COOLDOWN };
    this.byName = false; // the streamer can let viewers in whose message has no account at all, by their name
    this.commands = true; // off: gifts and members only, what people type does nothing
    this.closed = false; // the stream is ending: no more commands (ending.js)
    this.over = false; // viewers see the goodbye: gifts are only thanked for
    this.lotId = 0;
    this.lastFull = -Infinity; // when a command found no place
    this.lastShare = 1; // how many who paid share a spot while the stream ends
    this.asked = new Map(); // viewer -> { at, want, id? }: their last command that counted (see keysOf)
    this.pickUp();
  }

  /**
   * After a reload mid-stream the line goes on where it was, and so do the cooldowns. What was still on the face, or
   * playing, waits in front again.
   */
  pickUp() {
    try {
      const saved = JSON.parse(this.store?.getItem(LINE_KEY) || 'null');
      if (!saved || Date.now() - saved.at > SAME_LINE) return;
      const known = (i) => i && typeof i.by === 'string' && FROM.has(i.kind) && (SPECIAL.has(i.type) || Object.hasOwn(SPOT_TYPES, i.type));
      this.items = saved.items.filter(known).slice(0, GIFT_LINE + 1000).map((i) => ({ ...i, due: Number(i.due) || 0, tries: 0, rest: 0 }));
      const asked = Array.isArray(saved.asked) ? saved.asked : [];
      for (const a of asked.slice(-MAX_ASKED)) {
        if (typeof a?.[0] === 'string' && Number.isFinite(a[1]?.at) && Object.hasOwn(COMMANDS, a[1].want)) this.asked.set(a[0], { at: a[1].at, want: a[1].want, ...(typeof a[1].id === 'string' && { id: a[1].id }) });
      }
      this.gifts = Array.isArray(saved.gifts) ? saved.gifts.slice(0, GIFTS_SHOWN) : [];
      for (const i of this.items) {
        const part = partOf(i);
        this.clock[part] = this.items.reduce((m, x) => (partOf(x) === part ? Math.min(m, x.due) : m), i.due);
      }
    } catch {
      this.items = [];
    }
  }

  /** Saves the line soon, not on every change. A new gift at once, so a crash right after it doesn't lose it. */
  keep(paid = false) {
    if (!this.store) return;
    if (paid && !this.soon) {
      clearTimeout(this.saving);
      this.saving = undefined;
      this.soon = true;
    }
    this.saving ??= setTimeout(() => this.save(), !this.soon ? 1000 : this.asked.size > 2000 ? 300 : 40);
    this.saving.unref?.();
  }

  save() {
    clearTimeout(this.saving);
    this.saving = undefined;
    this.soon = false;
    const unpopped = [...this.face].filter(([b, i]) => !b.done && !this.replays(i)).map(([, i]) => ({ ...i, due: 0 }));
    const items = [...(this.playing ? [this.playing] : []), ...unpopped, ...this.items].filter((i) => !i.test);
    const now = Date.now();
    const asked = [...this.asked].filter(([id, a]) => !id.startsWith('test:') && this.cooling(a, now));
    // when the browser's storage is full, the cooldowns can be missed, the gifts can't
    for (const who of [asked, []]) {
      try {
        if (this.store?.setItem(LINE_KEY, JSON.stringify({ at: now, items, asked: who, gifts: this.gifts })) !== false) return; // (safeStorage says false)
      } catch {
        /* once more with less */
      }
    }
  }

  /** A spot is on the face now. It is kept in mind until it is popped. */
  landed(item, spot) {
    this.face.set(spot, item);
    this.keep();
  }

  /**
   * The spots there are on the face. One that vanished without being popped (a restart, another face) waits in front
   * again. Returns how many did.
   */
  settle(spots) {
    if (!this.face.size) return 0;
    const here = new Set(spots);
    const back = [];
    for (const [spot, item] of this.face) {
      if (!spot.done && here.has(spot)) continue;
      this.face.delete(spot);
      if (!spot.done && !this.replays(item)) back.push(item);
      this.keep(); // a popped one must not come back after a reload
    }
    if (back.length) this.putFront(back);
    return back.length;
  }

  /** How many viewers' spots are on the face, still to be popped. */
  get onFace() {
    return [...this.face.keys()].filter((b) => !b.done).length;
  }

  /** These spots make way for a pimple party, unpopped: their viewers are next in line again. */
  giveBack(spots) {
    // what the party before it left over is not: it had its show, and a row of parties would fill the line for good
    const back = spots.map((b) => this.face.get(b)).filter((i) => i && !i.show);
    spots.forEach((b) => this.face.delete(b));
    this.putFront(back);
  }

  /** A face wash or a pimple party that nobody paid for: the team goal's. */
  addSpecial(type, by) {
    this.items.push({ type, by, kind: 'goal', free: false, due: this.clock.paid });
    this.keep();
  }

  putFront(items) {
    this.items.unshift(...items.filter((i) => !i.test || this.testing).map((i) => ({ ...i, tries: 0, rest: 0, due: this.clock[partOf(i)], ...(!i.free && !SPECIAL.has(i.type) && { lead: true }) })));
    this.keep();
  }

  /** The next face wash or pimple party, if one is waiting. It stays ours until done() is called. */
  takeSpecial() {
    const at = this.playing ? -1 : this.items.findIndex((i) => SPECIAL.has(i.type));
    if (at < 0) return null;
    [this.playing] = this.items.splice(at, 1);
    this.joinIn(this.playing);
    this.playing.show = ++this.giftId; // the party's own spots carry this too
    this.keep();
    return this.playing;
  }

  /** Many sent the same show at once: some of them share this one, or the last would wait for an hour. */
  joinIn(show) {
    const same = this.items.filter((i) => i.type === show.type && !!i.test === !!show.test);
    const more = same.slice(0, Math.ceil((same.length + 1) / (this.closed ? 1 : TOGETHER)) - 1);
    if (!more.length) return;
    const all = [show, ...more];
    show.names = [...new Set(all.flatMap((i) => i.names || [i.by]))];
    show.by = together(show.names);
    show.also = all.flatMap((i) => [i.gift, ...(i.also || [])]);
    const size = Math.max(...all.map((i) => i.size || 0)); // the team goal's own show has none
    if (size) show.size = size;
    if (show.kind === 'goal') show.kind = more.find((i) => i.kind !== 'goal')?.kind || 'goal';
    this.items = this.items.filter((i) => !more.includes(i));
  }

  /** Hundreds who paid are waiting for one spot each: a few of them share this one, with their names on it. */
  share(item, giantsOnFace = 0) {
    if (!this.closed && this.items.length < 2 * CROWD) return;
    const big = item.type === 'giantPimple' || giantsOnFace < MAX_GIANTS;
    const waiting = this.items.filter((i) => !i.free && !SPECIAL.has(i.type) && !!i.test === !!item.test && (big || i.type !== 'giantPimple'));
    waiting.sort((a, b) => !!b.lead - !!a.lead); // whoever hasn't been on yet comes first
    const more = waiting.slice(0, (this.closed ? this.lastShare : Math.floor(waiting.length / CROWD)) - 1);
    if (!more.length) return;
    const all = [item, ...more];
    const giants = all.filter((i) => i.type === 'giantPimple'); // whoever paid for a giant one gets one
    if (giants.length) Object.assign(item, { type: 'giantPimple', mini: undefined, size: Math.max(...giants.map((i) => i.size || 0)) || undefined });
    item.names = [...new Set(all.flatMap((i) => i.names || [i.by]))];
    item.by = together(item.names);
    item.also = all.flatMap((i) => [i.gift, ...(i.also || [])]);
    const gone = new Set(more);
    this.items = this.items.filter((i) => !gone.has(i));
  }

  /**
   * At most about `most` paid spots wait: when hundreds of gifts come at once, each brings fewer. Every gift keeps at
   * least one spot with its name, and a big one keeps its giant.
   */
  squeeze(most) {
    if (this.closed) this.lastShare = Math.max(1, Math.ceil(this.items.filter((i) => !i.free && !SPECIAL.has(i.type)).length / LAST_SPOTS));
    const lots = new Map();
    let n = 0;
    for (const i of this.items) {
      if (i.free || SPECIAL.has(i.type)) continue;
      n += 1;
      lots.set(i.lot ?? i, (lots.get(i.lot ?? i) || 0) + 1);
    }
    if (n <= most) return;
    let each = 1;
    for (const x of lots.values()) each = Math.max(each, x);
    if (each === 1) return;
    if (lots.size >= most) each = 1;
    const size = (k) => [...lots.values()].reduce((a, x) => a + Math.min(x, k), 0);
    while (each > 1 && size(each) > most) each -= 1;
    const kept = new Map();
    this.items = this.items.filter((i) => {
      if (i.free || SPECIAL.has(i.type)) return true;
      const k = (kept.get(i.lot ?? i) || 0) + 1;
      kept.set(i.lot ?? i, k);
      return k <= each;
    });
  }

  specialWaits() {
    return !this.playing && this.items.some((i) => SPECIAL.has(i.type));
  }

  /** A spot of the party that is still going on: if the party has to start over, it brings this one again itself. */
  replays(item) {
    return !!this.playing && item.show === this.playing.show;
  }

  /** The show is over, or (with `again`) it was cut short and has to start over. */
  specialDone(again = false) {
    if (again && this.playing) {
      for (const [spot, item] of this.face) if (this.replays(item)) this.face.delete(spot);
      this.putFront([this.playing]);
    } else if (this.playing?.type === 'wash' && this.playing.size && !this.closed) {
      // the face is clean: now the giant one of who sent the wash, as big as the gift
      const { by, names, kind, test, gift, also, size } = this.playing;
      this.putFront([{ type: 'giantPimple', by, names, kind, free: false, test, gift, also, size }]);
    }
    this.playing = null;
    this.keep();
  }

  /** The newest gifts and whether everything they bring is on the face already. */
  giftLog() {
    const open = new Set([...(this.playing ? [this.playing] : []), ...this.items].flatMap((i) => [i.gift, ...(i.also || [])]));
    return this.gifts.map((g) => ({ ...g, state: open.has(g.id) ? 'waiting' : 'done' }));
  }

  /** The first real viewer never waits behind the pretend ones. */
  dropTests() {
    this.testing = false;
    this.items = this.items.filter((i) => !i.test);
    this.gifts = this.gifts.filter((g) => !g.test);
  }

  get length() {
    return this.items.length;
  }

  /** The streamer clears the line: commands go, gifts and members keep their place. */
  clearFree() {
    this.items = this.items.filter((i) => !i.free);
    this.save();
  }

  /** The stream ends: what still waits doesn't come any more. The newest gifts stay known for the goodbye. */
  sweep() {
    this.items = [];
  }

  /** An empty line, and nobody has to wait. */
  newStream() {
    this.closed = false;
    this.over = false;
    this.lastFull = -Infinity;
    this.asked.clear();
    this.items = [];
    this.face.clear();
    this.playing = null;
    this.gifts = [];
    this.booked.clear();
    this.save();
  }

  /** Does the viewer behind this last command still have to wait? (A clock that was set back never locks anyone out.) */
  cooling(last, now) {
    const passed = now - last.at;
    return passed >= 0 && passed < 1000 * (last.want === 'giant' ? this.cooldown.giant : this.cooldown.regular);
  }

  /**
   * The keys this viewer's cooldown is kept under. Most have one; someone whose message has both a channel ID and a
   * handle gets both, so they are the same viewer when their next message has only the handle.
   */
  keysOf(evt) {
    const at = evt.platform || '';
    const { id, handle } = accountOf(evt);
    const keys = [id && `${at}:id:${id}`, handle && `${at}:handle:${handle}`].filter(Boolean);
    if (!keys.length && this.byName && evt.name) keys.push(`${at}:name:${nameKey(evt.name)}`);
    return keys;
  }

  /**
   * Puts an event in the line. Returns what to say on screen, or null when it asks for nothing.
   * A command that doesn't count comes back as { ignored: 'cooldown' | 'full' | 'noid' }: the viewer has to wait, the
   * line is full (then no cooldown starts, so they can try again), or the message doesn't tell whose it is.
   * It only promises a spot that is really in the line: when even the gifts' line is full, it is a plain thank you ({ full: true }).
   */
  push(evt, now = Date.now()) {
    const name = nameOnScreen(evt.name);
    if (evt.platform === 'test') this.testing = true;
    else if (this.testing && evt.kind !== 'viewers' && evt.kind !== 'likesCounted') this.dropTests(); // a count is not a viewer
    let give;
    let said;
    let size; // of its giant one
    let mini = false;
    if (evt.kind === 'comment') {
      const want = readCommand(evt.text);
      if (!want) return null;
      if (!this.commands) return { ignored: 'off' };
      const keys = this.keysOf(evt);
      if (!keys.length) return { ignored: 'noid' };
      const { id } = accountOf(evt);
      for (const key of keys) {
        const last = this.asked.get(key);
        // a channel ID counts for more than a handle: with another ID on it, it was somebody else
        if (last && this.cooling(last, now) && !(id && last.id && last.id !== id)) return { ignored: 'cooldown' };
      }
      if (this.closed) return { ignored: 'ending' };
      const line = this.items.filter((i) => i.kind === 'comment');
      const again = keys.some((key) => now - this.asked.get(key)?.at < LATELY);
      if (line.length >= BUSY_LINE && again) return this.noRoom(now);
      if (line.length >= COMMENT_LINE || (want === 'giant' && line.filter((i) => i.type === 'giantPimple').length >= GIANT_LINE)) return this.noRoom(now);
      for (const key of keys) {
        this.asked.delete(key); // newest last
        this.asked.set(key, { at: now, want, ...(id && { id }) });
      }
      while (this.asked.size > MAX_ASKED) this.asked.delete(this.asked.keys().next().value);
      give = LIVE_RULES.comment[want];
      said = want === 'giant' ? 'added a giant pimple!' : `added a ${want}!`;
    } else if (evt.kind === 'gift') {
      const level = Object.hasOwn(LIVE_RULES.gift, evt.size) ? evt.size : 'small';
      if (this.over || this.items.length >= GIFT_LINE) {
        if (this.over) this.logGift(name, level, now, evt);
        return { name, said: 'sent a gift. Thank you!', big: true, full: true };
      }
      give = LIVE_RULES.gift[level];
      said = GIFT_SAID[level];
      size = sizeOf(evt.worth ?? GIFT_LEVELS.find((g) => g.level === level).from);
      mini = level === MINI;
      this.logGift(name, level, now, evt);
    } else if (evt.kind === 'member') {
      if (this.over || this.items.length >= GIFT_LINE) return { name, said: 'joined. Thank you!', big: true, full: true };
      give = LIVE_RULES.member;
      said = 'joined: a giant one and a cluster!';
    } else return null; // likes and follows are only shown beside the game
    const free = evt.kind === 'comment';
    const test = evt.platform === 'test' || undefined;
    const gift = evt.kind === 'gift' ? this.giftId : undefined;
    const part = free ? 'named' : 'paid';
    const { id, handle } = accountOf(evt);
    const who = `${part}:${evt.platform || ''}:${id || handle || nameKey(evt.name)}`;
    const lot = free ? undefined : `${this.giftId}-${++this.lotId}`; // what came together
    let due = Math.max(this.clock[part], this.booked.get(who) || 0);
    // someone who paid and has nothing else in the line: their first spot goes before the rest of anybody's batch
    let lead = !free && !SPECIAL.has(Object.keys(give)[0]) && !this.items.some((i) => !i.free && i.by === name);
    for (const [type, n] of Object.entries(give)) for (let i = 0; i < n; i++) {
      this.items.push({ type, by: name, kind: evt.kind, free, test, gift, lot, ...(lead && { lead }), ...(mini && { mini }), ...(size && (type === 'giantPimple' || SPECIAL.has(type)) && { size }), due: due++ });
      lead = false;
    }
    if (!free) {
      this.squeeze(CROWD);
      // it brings fewer than usual now: then it is a plain thank you, not a promise
      const all = Object.values(give).reduce((a, n) => a + n, 0);
      if (this.items.filter((i) => i.lot === lot).length < all && !mini) said = evt.kind === 'gift' ? 'sent a gift. Thank you!' : 'joined. Thank you!';
    }
    this.booked.delete(who);
    this.booked.set(who, due);
    if (this.booked.size > 2000) this.booked.delete(this.booked.keys().next().value);
    this.keep(!free && !test);
    return { name, said, big: !free, as: evt.kind, ...(mini && { mini }) };
  }

  logGift(name, level, at, evt) {
    this.gifts = [{ id: ++this.giftId, name, level, at, test: evt.platform === 'test' || undefined }, ...this.gifts].slice(0, GIFTS_SHOWN);
  }

  noRoom(now) {
    this.lastFull = now;
    return { ignored: 'full' };
  }

  /** Did somebody's command find no place just now? */
  isFull(now = Date.now()) {
    const passed = now - this.lastFull;
    return passed >= 0 && passed < 8000;
  }

  /**
   * Takes the next spot that can go on now. Gifts and members come first, but everyone gets turns (TURNS),
   * and someone who sent a whole batch shares the line with the viewers right behind them.
   */
  next(giantsOnFace) {
    const first = {}; // the next one in each part of the line: who has had the least so far
    const oldest = {}; // and who came first
    let lead = null; // someone who paid and hasn't been on yet
    this.items.forEach((i, at) => {
      if (SPECIAL.has(i.type)) return;
      if (i.rest > 0) i.rest -= 1;
      else if (i.type !== 'giantPimple' || giantsOnFace < MAX_GIANTS) {
        const part = partOf(i);
        if (i.lead) lead ||= { at, due: i.due };
        oldest[part] ||= { at };
        if (!first[part] || i.due < first[part].due) first[part] = { at, due: i.due };
      }
    });
    for (let k = 0; k < TURNS.length; k++) {
      const part = first.paid && (lead || this.closed) ? 'paid' : TURNS[(this.turn + k) % TURNS.length]; // in the last minutes gifts go first altogether
      let pick = first[part];
      if (!pick) continue;
      // every other turn goes to whoever came first, so new viewers can't keep the rest of a batch waiting for ever
      this.even[part] = !this.even[part];
      if (part === 'paid' && lead) pick = lead;
      else if (this.even[part]) this.clock[part] = Math.max(this.clock[part], pick.due);
      else pick = oldest[part];
      this.turn = (this.turn + k + 1) % TURNS.length;
      this.keep();
      const item = this.items.splice(pick.at, 1)[0];
      if (part === 'paid') this.share(item, giantsOnFace);
      return item;
    }
    return null;
  }

  /** Puts a spot back when it didn't fit. After a few tries it sits out some turns, so the others can go. */
  putBack(item) {
    item.tries = (item.tries || 0) + 1;
    if (item.tries % TRIES === 0) item.rest = 5;
    this.items.unshift(item);
  }
}

const PAID = new Set(['gift', 'member']);
/**
 * Takes in a rush of events a few at a time, so hundreds of viewers at once never hold up a frame.
 * `each` gets every event, gifts and members before comments. When far too many wait, the oldest comments are dropped.
 */
export class Inbox {
  constructor(each, { perTurn = 20, every = 30, most = 3000 } = {}) {
    Object.assign(this, { each, perTurn, every, most, waiting: [], paid: 0, timer: 0 });
  }

  add(evt) {
    if (PAID.has(evt.kind)) this.waiting.splice(this.paid++, 0, evt); // gifts don't wait behind thousands of comments
    else this.waiting.push(evt);
    if (this.waiting.length > this.most) {
      const at = this.paid < this.waiting.length ? this.paid : 0; // the oldest comment
      this.waiting.splice(at, 1);
      this.paid = Math.min(this.paid, this.waiting.length);
    }
    this.timer ||= setTimeout(() => this.turn(), 0);
  }

  turn() {
    this.timer = 0;
    const now = this.waiting.splice(0, this.perTurn);
    this.paid = Math.max(0, this.paid - now.length);
    now.forEach((e) => this.give(e));
    if (this.waiting.length) this.timer = setTimeout(() => this.turn(), this.every);
  }

  /** One message that goes wrong must not take the ones behind it along. */
  give(evt) {
    try {
      this.each(evt);
    } catch (e) {
      console.error('[live] a message was skipped', e);
    }
  }

  /** The round is closing: everything that already came in still counts. */
  finish() {
    clearTimeout(this.timer);
    this.timer = 0;
    this.paid = 0;
    this.waiting.splice(0).forEach((e) => this.give(e));
  }

  clear() {
    clearTimeout(this.timer);
    this.timer = 0;
    this.paid = 0;
    this.waiting = [];
  }
}

/** Did it come in through the chat link? Not what a test button or the streamer's own hand made. */
export const fromChat = (evt) => evt.platform !== 'test' && evt.platform !== 'studio';

/** What the streamer adds by hand: { kind: 'gift' | 'member', size?, name? } as an event, or null when it makes no sense. */
let hand = 0;
export function byHand(cmd) {
  const { kind, size, name } = cmd || {};
  if (!['gift', 'member'].includes(kind) || (kind === 'gift' && !RANK.includes(size))) return null;
  return { kind, name: String(name || '').slice(0, 100).trim() || 'A viewer', who: `hand-${Date.now()}-${++hand}`, platform: 'studio', ...(kind === 'gift' && { size }) };
}

/** Where a spot goes. `inView(area)` tells which parts of the face the viewers can see, so nobody's pimple lands out of the picture. */
export function spotFor(item, inView = () => true) {
  let area = randomAreaFor(item.type);
  for (let i = 0; i < 6 && !item.tries && !inView(area); i++) area = randomAreaFor(item.type);
  return [{ type: item.type, area, count: 1, size: item.size, mini: item.mini, paid: item.free === false && item.kind !== 'goal' }];
}

/** How much faster the hands work while viewers wait: 0 up to five spots in the line, 1 from twenty on. */
export function rushFor(waiting) {
  return Math.max(0, Math.min(1, (waiting - 5) / 15));
}
