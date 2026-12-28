// What a beginner sees and can do wrong while linking the chat for the first time (src/live/checks.js, chatFeed.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { checklist, headline, sessionLooksRight } from '../../src/live/checks.js';
import { cleanSession } from '../../src/live/chatFeed.js';

const page = (status) => ({ relay: 'on', stages: [{ id: 'stage-1', status: { state: 'ok', fps: 60, sound: 'on', volume: 85, linked: true, chat: 'on', heard: 3, ...status } }] });

test('while the chat is being linked, the page doesn’t say that the link dropped', () => {
  const now = headline(page({ chat: 'connecting', heard: null }));
  assert.equal(now.tone, 'wait');
  assert.doesNotMatch(now.title, /dropped/);
  assert.equal(checklist(page({ chat: 'connecting' })).find((r) => r.id === 'chat').state, 'wait');
  assert.match(headline(page({ chat: 'retry' })).title, /dropped/);
});

test('YouTube’s secret stream key goes nowhere, whichever box it is pasted in', () => {
  for (const key of ['ab1c-de2f-gh3i-jk4l-mn5o', ' ab1c-de2f-gh3i-jk4l ']) {
    assert.equal(cleanSession(key), '', 'the box on the stream page uses this one');
    assert.equal(sessionLooksRight(key), false);
  }
  for (const id of ['hT7kQm2XbR', 'my-pimple-game', 'mike-pimple-live-2026']) {
    assert.equal(cleanSession(id), id);
    assert.equal(sessionLooksRight(id), true);
  }
});
