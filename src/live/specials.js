// The two big gifts, each a few seconds long: a face wash (foam over the whole face, everything under it pops
// and closes) and a pimple party (the face fills up at once). They only use what the player's tools use.
import { Vector3 } from 'three';
import { SurfaceAnchor, castOnto } from '../game/treatment/Surface.js';
import { MAX_BLOBS } from '../game/treatment/SkinOverlay.js';
import { spotFor } from './liveQueue.js';

const PARTY = ['giantPimple', 'juicyPimple', 'blackhead', 'juicyPimple', 'giantPimple', 'juicyPimple', 'blackhead', 'juicyPimple', 'giantPimple',
  'blackhead', 'juicyPimple', 'juicyPimple', 'blackhead', 'juicyPimple', 'blackhead', 'juicyPimple', 'blackhead', 'juicyPimple'];
const PARTY_ON_FACE = 19; // of the 24 places; the rest are for holes
const FOAM = { forehead: [10, 0.038], leftCheek: [10, 0.036], rightCheek: [10, 0.036], nose: [3, 0.012], chin: [6, 0.021] }; // dabs, and how far apart (metres)
const DABS = MAX_BLOBS - 1;

const _o = new Vector3();
const _u = new Vector3();
const _v = new Vector3();

/** Points spread over the face, from the top down. */
function dabs(c) {
  const out = [];
  for (const [id, [n, wide]] of Object.entries(FOAM)) {
    const a = c.spots?.areas?.[id] || c.areas?.[id];
    if (!a) continue;
    const normal = a.normal.clone().normalize();
    _u.set(0, 1, 0);
    if (Math.abs(normal.dot(_u)) > 0.9) _u.set(1, 0, 0);
    _v.crossVectors(normal, _u).normalize();
    _u.crossVectors(_v, normal).normalize();
    for (let i = 0; i < n; i++) {
      const r = Math.sqrt(i / n) * wide * c.scale;
      const t = i * 2.4; // the golden angle: even, without rows
      _o.copy(a.point).addScaledVector(_u, Math.sin(t) * r * 0.8).addScaledVector(_v, Math.cos(t) * r).addScaledVector(normal, 0.05 * c.scale);
      const hit = castOnto(c.faceMesh, _o, normal.clone().negate(), 0.12 * c.scale);
      if (!hit?.face || (c.sensitive || []).some((z) => z.id !== 'nostril' && z.pos.distanceTo(hit.point) < z.r + (z.id === 'lips' ? 0.018 : 0.008) * c.scale)) continue;
      if (id === 'forehead' && c.spots?.reach && !c.spots.reach(hit, 0)) continue; // not into the hair
      out.push({ id, anchor: new SurfaceAnchor(c.faceMesh, hit), pos: hit.point.clone(), normal: (hit.wn || normal).clone() });
    }
  }
  // the skin shows a limited number of dabs: the widest areas give up their outer ones
  while (out.length > DABS) {
    const many = (id) => out.filter((p) => p.id === id).length;
    const id = Object.keys(FOAM).reduce((m, x) => (many(x) > many(m) ? x : m));
    out.splice(out.findLastIndex((p) => p.id === id), 1);
  }
  return out.sort((a, b) => b.pos.y - a.pos.y);
}

/** Spots nobody works on at this moment. */
const idle = (c) => c.blemishes.filter((b) => !b.done && !b.field && !b.hairs && !b.cyst && b.state !== 'working' && b !== c.hover && !c.tools?.patch?.on?.has(b));

class FaceWash {
  constructor(c) {
    this.c = c;
    this.t = 0;
    c.auto?.rest(4.7); // no tool pokes at the foam meanwhile
    c.wholeFace?.(4.8, 0.3); // the gift is all over the face: everybody sees it
    this.points = dabs(c);
    this.foam = [];
    this.popped = 0;
    c.sfx.play('pump', { volume: 0.6 });
    this.loop = c.sfx.loop('latherLoop', { volume: 0.5 });
  }

  step(dt) {
    const { c } = this;
    this.t += dt;
    const t = this.t;
    // foam spreads from the forehead down
    while (this.foam.length < this.points.length && t > (this.foam.length / this.points.length) * 1.5) {
      const p = this.points[this.foam.length];
      const blob = { kind: 'foam', anchor: p.anchor, pos: p.pos.clone(), normal: p.normal.clone(), r: 0.006 * c.scale, amount: 0.3, fade: 1 };
      this.foam.push(blob);
      c.blobs.push(blob);
    }
    if (t < 3) {
      for (const b of this.foam) {
        b.amount = Math.min(1, b.amount + dt * 1.8);
        b.r = Math.min(0.022 * c.scale, b.r + dt * 0.0185 * c.scale);
        if (Math.random() < dt * 5) {
          _o.copy(b.pos).addScaledVector(_u.set(Math.random() - 0.5, Math.random() - 0.5, 0), b.r * 1.4);
          c.fx.bubbles.spawn(_o, b.normal, (0.0008 + Math.random() * 0.0018) * c.scale, 1.5 + Math.random() * 2);
        }
      }
    }
    // what is under the foam pops, one after the other
    if (t > 0.9 && t < 3) {
      const left = idle(c);
      this.many ??= left.length;
      while (left.length && this.popped < ((t - 0.9) / 1.9) * this.many) {
        const b = left.shift();
        this.popped += 1;
        const giant = b.typeId === 'giantPimple';
        c.complete(b, 1);
        c.sfx.play(giant ? 'popGiant' : 'pop', { volume: giant ? 0.7 : 0.45, gap: 70 });
      }
    }
    if (t > 3 && !this.rinsed) {
      this.rinsed = true;
      c.rinsing = true;
      this.quiet();
      c.sfx.play('rinse', { volume: 0.8 });
      c.fx.bubbles.popAll(0.8);
      c.closeAllHoles();
      for (const b of this.foam) b.out = 1.1;
    }
    if (this.rinsed && t < 4 && Math.random() < 0.95) {
      const p = this.points[Math.floor(Math.random() * this.points.length)];
      if (p) c.fx.droplets.spawn(p.pos, _v.set(0, -0.02, 0.01).multiplyScalar(c.scale), { r: (0.0004 + 0.0005 * Math.random()) * c.scale, life: 0.8, color: 0xdfeefc, gravity: -0.35 * c.scale, stretch: 1 });
    }
    if (t > 4.1) c.rinsing = false;
    if (t < 4.4) return false;
    for (const p of this.points.filter((_, i) => i % 3 === 0)) c.fx.sparkle(p.pos, p.normal, 5, 0.012 * c.scale);
    c.sfx.play('sparkle', { volume: 0.5 });
    c.react?.('happy', 'So fresh!');
    return true;
  }

  quiet() {
    if (this.loop) this.c.sfx.stopLoop('latherLoop');
    this.loop = false;
  }

  stop() {
    this.quiet();
    this.c.rinsing = false;
    for (const b of this.foam) b.out ??= 2;
  }
}

class PimpleParty {
  constructor(c, names, land, size) {
    Object.assign(this, { c, names, land, size, t: 0, at: 0, tries: 0 });
    c.auto?.rest(4); // hands off while the spots land; feast() below calls them back
    c.wholeFace?.(2.8, 0.3);
    this.back = []; // spots that make way; the line gets them back
    const off = idle(c);
    const room = PARTY_ON_FACE - (c.blemishes.filter((b) => !b.done).length - off.length);
    this.list = PARTY.slice(0, Math.max(6, room));
    for (const b of off) {
      this.back.push(b);
      if (b.out) c.yard?.fade([b.out], 3); // what was half out goes with it
      b.out = null;
      c.fx.sparkle(b.pos, b.normal, 4, b.r * 1.5);
      // off the face without a pop: makeRoom() below takes it away
      Object.assign(b, { state: 'done', healed: 1, popT: 99 });
    }
    c.makeRoom(Math.min(this.list.length, 24 - c.blemishes.filter((b) => !b.done).length));
    c.sfx.play('stageDone', { volume: 0.6 });
  }

  step(dt, layer) {
    this.t += dt;
    if (this.t > 0.35 + this.at * 0.09 && this.at < this.list.length) {
      // one search in a step: a place that isn't found is looked for again in the next one, and a giant becomes a small one
      const type = this.tries && this.list[this.at] === 'giantPimple' ? 'juicyPimple' : this.list[this.at];
      const by = this.names[this.at % this.names.length]; // several people can share a party
      const landed = layer.addLiveSpot(spotFor({ type, tries: 1, free: false, ...(type === 'giantPimple' && !this.had && this.size && { size: this.size }) }), by); // the first giant one is as big as the gift
      if (landed) this.land(type, by);
      if (landed && type === 'giantPimple') this.had = true;
      this.tries = landed ? 0 : this.tries + 1;
      if (landed || this.tries > 4) {
        this.at += 1;
        this.tries = 0;
      }
    }
    if (!this.fed && this.t > 2 && this.at > 3) { this.fed = true; this.c.feast?.(20); } // the hands come right away, whatever they were at
    return this.at >= this.list.length && this.t > 2.6;
  }

  stop() {}
}

/**
 * A show: step(seconds, layer) until it returns true; stop() when it can't go on. `land(type)` is told about every new spot.
 * canGoOn() is false once the face it began on is gone: another face has none of its foam or spots.
 */
export function startSpecial(item, c, land) {
  const face = c.faceMesh;
  const show = item.type === 'wash' ? new FaceWash(c) : new PimpleParty(c, item.names || [item.by], land, item.size);
  show.canGoOn = () => !!c.ready && c.faceMesh === face;
  return show;
}
