// Wax and water on the walls of the ear: a small picture, x = around, y = depth, that the tools paint on.
import * as THREE from 'three';
import { fbm, noise3, smooth, clamp } from './noise.js';

export const LENGTH = 10; // of the tunnel
const TAU = Math.PI * 2;
export const FILM = 256;
/** Wax film (red) and water (green) painted on the tunnel walls. x = around, y = depth. */
export class Film {
  constructor() {
    this.data = new Uint8Array(FILM * FILM * 4);
    this.tex = new THREE.DataTexture(this.data, FILM, FILM, THREE.RGBAFormat);
    this.tex.wrapS = THREE.RepeatWrapping;
    this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter;
    this.tex.needsUpdate = true;
    this.start = 1;
  }
  reset(seed) {
    for (let y = 0; y < FILM; y++) {
      const s = ((y + 0.5) / FILM) * LENGTH;
      const zone = smooth(2.4, 4.2, s) * smooth(8.4, 6.6, s);
      for (let x = 0; x < FILM; x++) {
        const a = (x / FILM) * TAU;
        // bend the pattern so no straight edges show
        const w = (fbm(Math.cos(a) * 2.3, Math.sin(a) * 2.3 + seed, s * 1.1 + 9, 3) - 0.5) * 2.6;
        const n = fbm(Math.cos(a) * 1.8 + seed + w, Math.sin(a) * 1.8 - w * 0.7, s * 0.9 + w, 4);
        const streak = fbm(Math.cos(a) * 4 + seed, Math.sin(a) * 4 + w, s * 1.4 - w, 3);
        const i = (y * FILM + x) * 4;
        this.data[i] = clamp(zone * smooth(0.34, 0.6, n * 0.65 + streak * 0.4) * 1.1) * 255;
        this.data[i + 1] = 0;
        this.data[i + 3] = 255;
      }
    }
    this.tex.needsUpdate = true;
    this.mark();
  }
  /** From here on, progress counts from what is on the walls now. */
  mark() {
    this.start = Math.max(1, this.total(0));
  }
  /** How much wax is on the wall there, 0 to 1. */
  at(uv) {
    const y = clamp(Math.round(uv.y * FILM), 0, FILM - 1);
    return this.data[(y * FILM + (((Math.round(uv.x * FILM) % FILM) + FILM) % FILM)) * 4] / 255;
  }
  /** Shaves wax off in a small circle. Some of it is pushed aside into a soft ridge. Returns how much came off, 1 = a whole circle full. */
  scrape(uv, strength, reach) {
    const ry = Math.max(2, (reach * FILM) / LENGTH);
    const rx = Math.max(2, (reach * FILM) / TAU);
    const cx = Math.round(uv.x * FILM);
    const cy = Math.round(uv.y * FILM);
    const rim = [];
    let got = 0;
    let area = 0;
    const [ax, ay] = [Math.ceil(rx * 1.45), Math.ceil(ry * 1.45)];
    for (let y = -ay; y <= ay; y++) {
      const yy = cy + y;
      if (yy < 0 || yy >= FILM) continue;
      for (let x = -ax; x <= ax; x++) {
        const d = (x * x) / (rx * rx) + (y * y) / (ry * ry);
        if (d > 2.1) continue;
        const i = (yy * FILM + ((cx + x + FILM * 2) % FILM)) * 4;
        if (d > 1.1) {
          if (this.data[i] > 24) rim.push(i);
          continue;
        }
        area += 1;
        const take = Math.min(this.data[i], 255 * strength * (1.15 - d * 0.6));
        this.data[i] -= take;
        got += take;
      }
    }
    if (rim.length) {
      const each = (got * 0.22) / rim.length;
      for (const i of rim) this.data[i] = Math.min(255, this.data[i] + each);
    }
    this.tex.needsUpdate = true;
    return got / (255 * area || 1);
  }
  /** What the plug leaves behind where it was stuck: a broken ring of wax. v is the depth, 0 to 1. */
  smear(v) {
    for (let y = 0; y < FILM; y++) {
      const s = ((y + 0.5) / FILM - v) * LENGTH;
      const near = smooth(1.5, 0.3, Math.abs(s));
      if (near <= 0) continue;
      for (let x = 0; x < FILM; x++) {
        const a = (x / FILM) * TAU;
        const n = fbm(Math.cos(a) * 3.2 + 7, Math.sin(a) * 3.2, s * 0.9, 3) + 0.25 * (noise3(Math.cos(a) * 9, Math.sin(a) * 9, s * 0.8) - 0.5);
        const i = (y * FILM + x) * 4;
        this.data[i] = Math.max(this.data[i], near * smooth(0.42, 0.66, n) * 245);
      }
    }
    this.tex.needsUpdate = true;
  }
  total(ch) {
    let t = 0;
    for (let i = ch; i < this.data.length; i += 4) t += this.data[i];
    return t;
  }
  /** Changes one channel in a soft circle. reach is in tunnel units. */
  brush(uv, ch, amount, reach = 0.55) {
    const ry = Math.ceil((reach * 1.5 * FILM) / LENGTH);
    const rx = Math.ceil((reach * FILM) / TAU);
    const cx = Math.round(uv.x * FILM);
    const cy = Math.round(uv.y * FILM);
    for (let y = -ry; y <= ry; y++) {
      const yy = cy + y;
      if (yy < 0 || yy >= FILM) continue;
      for (let x = -rx; x <= rx; x++) {
        const d = (x * x) / (rx * rx) + (y * y) / (ry * ry);
        if (d > 1) continue;
        const i = (yy * FILM + ((cx + x + FILM * 2) % FILM)) * 4 + ch;
        this.data[i] = clamp(this.data[i] + amount * (1 - d * 0.7), 0, 255);
      }
    }
    this.tex.needsUpdate = true;
  }
  /** The spot with the most left on it, preferring one close to the angle x (0..1). */
  worst(ch, x = 0) {
    const N = 16;
    const cell = FILM / N;
    let best = -1;
    const out = { x: 0, y: 0.5 };
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        let t = 0;
        for (let v = 0; v < cell; v += 2) for (let u = 0; u < cell; u += 2) t += this.data[(((j * cell + v) | 0) * FILM + ((i * cell + u) | 0)) * 4 + ch];
        const cx = (i + 0.5) / N;
        const far = Math.abs(((cx - x + 1.5) % 1) - 0.5);
        t *= 1 - far * 0.9;
        if (t > best) {
          best = t;
          out.x = cx;
          out.y = (j + 0.5) / N;
        }
      }
    return out;
  }
  /** Fades one channel everywhere (used to finish off the last few specks). */
  fade(ch, k) {
    for (let i = ch; i < this.data.length; i += 4) this.data[i] *= k;
    this.tex.needsUpdate = true;
  }
  wetAll(k = 1) {
    for (let y = 0; y < FILM; y++) {
      const s = (y / FILM) * LENGTH;
      const zone = smooth(2.2, 3.6, s) * smooth(8.6, 7.4, s);
      for (let x = 0; x < FILM; x++) this.data[(y * FILM + x) * 4 + 1] = Math.max(this.data[(y * FILM + x) * 4 + 1], zone * 255 * k);
    }
    this.tex.needsUpdate = true;
    this.wetStart = Math.max(1, this.total(1));
  }
}
