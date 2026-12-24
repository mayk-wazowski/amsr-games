// What the game shows to whom (src/services/admin.js): visitors get Freeplay and no stream controls.
import test from 'node:test';
import assert from 'node:assert/strict';
import { adsAllowed, canStream, homeScreen, isThisComputer, screenAllowed } from '../../src/services/admin.js';

const visitor = { known: true, admin: false };
const admin = { known: true, admin: true };
const unknown = { known: false, admin: false };

test('visitors have Freeplay, the admin has every mode', () => {
  for (const s of ['freeplay', 'treatment', 'results', 'settings']) assert.ok(screenAllowed(s, visitor), s);
  for (const s of ['menu', 'select', 'shop', 'clinic', 'profile']) {
    assert.ok(!screenAllowed(s, visitor), s);
    assert.ok(!screenAllowed(s, unknown), s);
    assert.ok(screenAllowed(s, admin), s);
  }
  assert.equal(homeScreen(visitor), 'freeplay');
  assert.equal(homeScreen(admin), 'menu');
});

test('stream controls: the admin, or the computer the game runs on', () => {
  assert.equal(canStream(visitor, false), false);
  assert.equal(canStream(unknown, false), false);
  assert.equal(canStream(admin, false), true);
  assert.equal(canStream(visitor, true), true); // OBS on the Mac, signed in or not
  assert.ok(isThisComputer('localhost'));
  for (const h of ['localhost.example.com', 'example.com', '192.168.1.5', '']) assert.ok(!isThisComputer(h), h);
});

test('no ads for the admin, on the admin page or on the stream', () => {
  assert.equal(adsAllowed(visitor, '/'), true);
  assert.equal(adsAllowed(unknown, '/'), false);
  assert.equal(adsAllowed(admin, '/'), false);
  for (const p of ['/admin', '/stream', '/pore-perfect?screen=live&stage=1']) assert.equal(adsAllowed(visitor, p), false, p);
});
