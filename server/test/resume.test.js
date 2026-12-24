// The box that remembers an unfinished visit (src/games/resume.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { resumeBox } from '../../src/games/resume.js';

function storage(room = Infinity) {
  const m = new Map();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => {
      if (v.length > room) throw new Error('QuotaExceededError');
      m.set(k, v);
    },
    removeItem: (k) => m.delete(k),
  };
}

test('a visit is kept, checked and cleared', () => {
  const s = storage();
  const box = resumeBox('x', () => s);
  assert.equal(box.read(), null);
  box.save({ who: 'maya', stage: 'rinse', results: [] });
  assert.equal(box.read().stage, 'rinse');
  assert.equal(box.read((v) => v.who === 'someone else'), null);
  box.clear();
  assert.equal(box.read(), null);
});

test('without room for the pictures the rest is still kept, and blocked storage is no problem', () => {
  const s = storage(300);
  const box = resumeBox('x', () => s);
  box.save({ who: 'maya', results: [{ mistakes: 1, photos: { before: 'x'.repeat(5000) } }] });
  assert.deepEqual(box.read().results, [{ mistakes: 1, photos: null }]);
  const blocked = resumeBox('x', () => { throw new Error('SecurityError'); });
  blocked.save({ who: 'maya' });
  assert.equal(blocked.read(), null);
  blocked.clear();
});

test('an old visit is forgotten', (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const s = storage();
  const box = resumeBox('x', () => s);
  box.save({ who: 'maya' });
  t.mock.timers.tick(31 * 60e3);
  assert.equal(box.read(), null);
});
