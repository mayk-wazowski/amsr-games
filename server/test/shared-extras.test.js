// The extras shared by all four games (src/extras).
import test from 'node:test';
import assert from 'node:assert/strict';

const box = new Map();
globalThis.localStorage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, String(v)), removeItem: (k) => box.delete(k) };

test('play next: a game not played yet first, then the one that waited longest, never the same one', async () => {
  const { nextGame, notePlayed } = await import('../../src/extras/played.js');
  assert.equal(nextGame('pore-perfect', {}).id, 'ear-perfect');
  assert.equal(nextGame('pop-perfect', {}).id, 'pore-perfect');
  assert.equal(nextGame('pore-perfect', { 'pore-perfect': 9, 'ear-perfect': 5 }).id, 'smile-perfect');
  assert.equal(nextGame('pore-perfect', { 'pore-perfect': 9, 'ear-perfect': 5, 'smile-perfect': 3, 'pop-perfect': 7 }).id, 'smile-perfect');
  for (const g of ['pore-perfect', 'ear-perfect', 'smile-perfect', 'pop-perfect']) assert.notEqual(nextGame(g, { [g]: 0, 'ear-perfect': 'odd' }).id, g);
  notePlayed('ear-perfect', 50);
  assert.equal(nextGame('pore-perfect').id, 'smile-perfect');
  box.set('asmrgames.played.v1', '{broken');
  assert.equal(nextGame('pore-perfect').id, 'ear-perfect');
});

test('the picture to keep: every game, on a phone and on a computer', async () => {
  const { drawResultCard } = await import('../../src/game/resultCard.js');
  const seen = [];
  const ctx = new Proxy({}, { get: (_, k) => (k === 'measureText' ? (t) => ({ width: String(t).length * 20 }) : k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : k === 'fillText' ? (t) => seen.push(t) : () => {}), set: () => true });
  const make = (width, height) => ({ width, height, getContext: () => ctx });
  const pic = { width: 800, height: 800 };
  const stack = drawResultCard({ before: pic, after: pic, game: 'Ear Perfect', square: true, tall: true, facts: [{ value: '19 mm', label: 'bubblegum wax' }], note: 'A made-up ear' }, make);
  assert.deepEqual([stack.width, stack.height], [1080, 1920]);
  const wide = drawResultCard({ before: pic, after: null, game: 'Pop Perfect', whole: true, facts: [] }, make);
  assert.deepEqual([wide.width, wide.height], [1600, 900]);
  for (const t of ['Ear Perfect', 'Pop Perfect', 'Before', 'After', '19 mm', 'A made-up ear']) assert.ok(seen.includes(t), t);
});

test('today’s special: the same for everybody that day, another one the next day, remembered when done', async () => {
  const { DAILY_NAMES, dailyDone, dailySeed, dayNumber, markDaily } = await import('../../src/extras/daily.js');
  assert.equal(dayNumber(new Date(2026, 11, 31, 0, 5)), dayNumber(new Date(2026, 11, 31, 23, 55)));
  assert.equal(dayNumber(new Date(2027, 0, 1)) - dayNumber(new Date(2026, 11, 31)), 1);
  const { makeVisit: ears } = await import('../../src/games/ear/cases.js');
  const { makeVisit: smile } = await import('../../src/games/smile/cases.js');
  const kinds = new Set();
  for (let day = 20000; day < 20030; day++) {
    for (const g of Object.keys(DAILY_NAMES)) assert.ok(Number.isInteger(dailySeed(g, day)) && dailySeed(g, day) >= 0);
    assert.notEqual(dailySeed('ear-perfect', day), dailySeed('smile-perfect', day));
    const seed = dailySeed('ear-perfect', day);
    assert.deepEqual(ears(seed), ears(seed));
    assert.deepEqual(smile(seed), smile(seed));
    kinds.add(`${ears(seed)[0].kind} ${smile(dailySeed('smile-perfect', day)).kind}`);
  }
  assert.ok(kinds.size > 8, 'the days differ');
  assert.equal(dailyDone('ear-perfect', 5), false);
  markDaily('ear-perfect', 5);
  markDaily('pop-perfect', 5);
  assert.equal(dailyDone('ear-perfect', 5), true);
  assert.equal(dailyDone('ear-perfect', 6), false);
});

test('today’s sheet: the same colours and gifts from the same seed, on every screen size', async () => {
  const { dailySheet, hideGifts } = await import('../../src/games/pop/sheets.js');
  const { rng } = await import('../../src/games/ear/noise.js');
  const looks = new Set();
  for (let seed = 1; seed < 25; seed++) {
    const make = (w, h) => {
      const r = rng(seed);
      const s = dailySheet(r);
      const { bubbles } = s.layout(w, h);
      hideGifts(bubbles, '🦆', r);
      return { s, bubbles };
    };
    const a = make(370, 700);
    const b = make(370, 700);
    assert.deepEqual(a.bubbles, b.bubbles);
    assert.ok(a.bubbles.every((x) => /^#/.test(x.color)), 'every bubble has a colour');
    assert.equal(a.bubbles.filter((x) => x.gift?.type === 'toy').length, 1);
    assert.equal(make(1300, 640).s.theme, a.s.theme);
    looks.add(a.s.theme + a.bubbles.map((x) => x.color).join());
  }
  assert.ok(looks.size > 20);
});

test('vibration and less gore: one choice for all games, kept on the device', async () => {
  const taps = [];
  Object.defineProperty(globalThis, 'navigator', { value: { vibrate: (p) => taps.push(p) }, configurable: true });
  const { buzz, canVibrate, cleaner, getPrefs, goreChosen, setPrefs } = await import('../../src/extras/prefs.js');
  assert.deepEqual(getPrefs(), { vibration: true, lessGore: false });
  buzz(8);
  setPrefs({ vibration: false });
  buzz(9);
  assert.deepEqual(taps, [8]);
  setPrefs({ vibration: true });
  buzz([30, 40]);
  assert.deepEqual(taps, [8, [30, 40]]);
  assert.equal(canVibrate(), false, 'a computer shows no switch');
  assert.equal(goreChosen(), false, 'a choice about vibration says nothing about gore');
  assert.deepEqual(JSON.parse(box.get('asmrgames.prefs.v1')), { vibration: true });
  setPrefs({ lessGore: false });
  assert.equal(goreChosen(), true);
  const looks = { rock: { deep: '#1c0d05', mid: '#40200d', light: '#6b3a16', rough: 0.6 } };
  assert.equal(cleaner(looks, false).rock.deep, '#1c0d05');
  const clean = cleaner(looks, true).rock;
  for (const k of ['deep', 'mid', 'light']) assert.ok(/^#[0-9a-f]{6}$/.test(clean[k]) && parseInt(clean[k].slice(1, 3), 16) > 120, k);
  assert.ok(clean.deep < clean.mid && clean.mid < clean.light, 'it keeps its shape');
  assert.equal(clean.rough, 0.6);
});

test('a dropped download is asked for again, and only the game’s own files are', async () => {
  const { steady } = await import('../../src/extras/steady.js');
  const waits = [];
  const wait = async (ms) => void waits.push(ms);
  const run = (answers) => {
    let n = 0;
    const f = steady(async () => {
      const a = answers[Math.min(n++, answers.length - 1)];
      if (a instanceof Error) throw a;
      return { status: a };
    }, wait);
    return { f, tries: () => n };
  };
  const drop = new TypeError('Failed to fetch');
  let t = run([drop, drop, 200]);
  assert.equal((await t.f('/assets/characters/customer_f11_lite.glb')).status, 200);
  assert.equal(t.tries(), 3);
  t = run([drop]);
  await assert.rejects(t.f('https://games.example/assets/a.mp3'), /Failed/);
  assert.equal(t.tries(), 4);
  t = run([404]);
  assert.equal((await t.f('/assets/none.png')).status, 404);
  assert.equal(t.tries(), 1, 'a file that isn’t there is not asked for again');
  t = run([503, 200]);
  assert.equal((await t.f('/assets/a.png')).status, 200);
  t = run([drop]);
  await assert.rejects(t.f('/api/session'));
  await assert.rejects(t.f('/assets/upload', { method: 'POST' }));
  assert.equal(t.tries(), 2, 'everything else is left alone');
  t = run([Object.assign(new Error('stop'), { name: 'AbortError' })]);
  await assert.rejects(t.f('/assets/a.png'));
  assert.equal(t.tries(), 1);
  assert.ok(waits.every((w) => w <= 3500));
});

test('the extras look right on the home page too, which has none of the games’ colours', async () => {
  const { readFile } = await import('node:fs/promises');
  const css = await readFile(new URL('../../src/extras/extras.css', import.meta.url), 'utf8');
  assert.deepEqual(css.match(/var\(--(?!at\b)[a-z0-9-]+\)/g), null, 'every colour and font names its own value');
});

test('keeping the picture: shared on a phone, shown to press and hold where a phone can’t share, never lost', async () => {
  const made = [];
  const el = () => ({ style: {}, setAttribute() {}, append(...k) { this.kids = k; }, focus() {}, remove() { this.gone = true; }, click() { made.push(`saved ${this.download}`); } });
  const page = (nav) => {
    globalThis.window = { matchMedia: () => ({ matches: true }), innerWidth: 390, innerHeight: 844 };
    globalThis.document = { createElement: el, body: { append: (x) => made.push(x) } };
    globalThis.FileReader = class { readAsDataURL() { this.result = 'data:x'; this.onload(); } };
    Object.defineProperty(globalThis, 'navigator', { value: nav, configurable: true });
  };
  const { registerHooks } = await import('node:module');
  registerHooks?.({ load: (url, ctx, next) => (url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, ctx)) });
  if (!registerHooks) return;
  const blob = new Blob(['x'], { type: 'image/jpeg' });
  let shared = 0;
  page({ canShare: () => true, share: async () => void (shared += 1) });
  let m = await import('../../src/extras/picture.js?share');
  assert.equal(await m.keepPicture(blob, 'a.jpg'), 'shared');
  page({ canShare: () => true, share: async () => { throw Object.assign(new Error('no'), { name: 'AbortError' }); } });
  m = await import('../../src/extras/picture.js?closed');
  assert.equal(await m.keepPicture(blob, 'a.jpg'), 'closed');
  assert.equal(shared, 1);
  page({});
  m = await import('../../src/extras/picture.js?none');
  const shown = m.keepPicture(blob, 'a.jpg');
  const shade = made.at(-1);
  assert.match(shade.kids[0].textContent, /Press and hold/);
  assert.equal(shade.kids[1].src, 'data:x');
  shade.kids[2].onclick();
  assert.equal(await shown, 'shown');
  assert.ok(shade.gone);
});

test('today’s sheet has a colour for every bubble on any window, also a big square one', async () => {
  const { dailySheet } = await import('../../src/games/pop/sheets.js');
  const { rng } = await import('../../src/games/ear/noise.js');
  for (let seed = 1; seed < 300; seed++) {
    const s = dailySheet(rng(seed));
    for (const [w, h] of [[980, 914], [370, 700], [1900, 900], [300, 260]]) assert.ok(s.layout(w, h).bubbles.every((b) => /^#[0-9a-f]{6}$/.test(b.color)), `${seed} ${w}x${h}`);
  }
});

test('a file that breaks off half way is asked for again', async () => {
  const { steady } = await import('../../src/extras/steady.js');
  let n = 0;
  const f = steady(async () => {
    n += 1;
    const half = new ReadableStream({ start(c) { c.enqueue(new Uint8Array([1])); if (n < 3) c.error(new TypeError('network')); else c.close(); } });
    return new Response(half, { status: 200, headers: { 'content-type': 'model/gltf-binary' } });
  }, async () => {});
  const r = await f('/assets/face.glb');
  assert.equal((await r.arrayBuffer()).byteLength, 1);
  assert.equal(r.headers.get('content-type'), 'model/gltf-binary');
  assert.equal(n, 3);
});

test('nothing in the site keeps an iPhone before iOS 16.4 out: no look-behind in any pattern', async () => {
  const { readdir, readFile } = await import('node:fs/promises');
  const src = new URL('../../src/', import.meta.url);
  for (const f of await readdir(src, { recursive: true })) if (/\.jsx?$/.test(f)) assert.ok(!/\(\?<[!=]/.test(await readFile(new URL(f, src), 'utf8')), f);
});
