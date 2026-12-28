// The viewers' names on the face: which spots show one right now, and where each goes so that no two
// cover each other. Plain maths on the treatment controller's own data; LiveLayer draws them.
import { Vector3 } from 'three';

const NEW_FOR = 5; // seconds a small new spot shows its name (a giant keeps it)
export const POPPED_FOR = 1.6; // seconds "Popped for Mia!" stays
const NEWEST = 3; // small new spots with a name at once, so a busy chat doesn't cover the face
const POPPED = 2;
const GAP = 5; // px between a spot and its name, and between two names

const _v = new Vector3();

/** Names to show now, most important first: { id, by, giant, popped, x, y, r } in pixels of the 3D view. */
export function tagsOn(c) {
  if (!c?.el || !c.camera || !c.ready) return [];
  const w = c.el.clientWidth;
  const h = c.el.clientHeight;
  const popped = [];
  const giants = [];
  const small = [];
  const names = new Set();
  for (let i = c.blemishes.length - 1; i >= 0; i--) {
    const b = c.blemishes[i];
    if (!b.by) continue;
    if (b.done) {
      if (b.popT < POPPED_FOR) popped.push(b);
    } else if (b.typeId === 'giantPimple') giants.push(b);
    else if (b === c.hover || (c.auto && b.id === c.lastNext)) small.unshift(b); // the one in work: whose is it?
    else if (c.time - b.born < NEW_FOR && !names.has(b.by) && names.size < NEWEST) {
      names.add(b.by); // a gift puts several on the face: one name is enough
      small.push(b);
    }
  }
  popped.sort((a, b) => a.popT - b.popT);
  const out = [];
  for (const b of [...popped.slice(0, POPPED), ...giants, ...small]) {
    if (c.facingCamera(b.pos, b.normal) < 0.15) continue;
    _v.copy(b.pos).project(c.camera);
    const x = ((_v.x + 1) / 2) * w;
    const y = ((1 - _v.y) / 2) * h;
    if (x < 0 || x > w || y < 0 || y > h) continue;
    out.push({ id: b.id, by: b.by, giant: b.typeId === 'giantPimple', popped: b.done, x, y, r: Math.min(90, (b.r * 1.3) / Math.max(1e-6, c.worldPerPx(b.pos))) });
  }
  return out;
}

// the places a name can take around its spot, best first: over it, beside it, under it, further up
const SLOTS = [
  (t) => [0, -t.r - GAP - t.h / 2],
  (t) => [t.r + GAP + t.w / 2, -t.r * 0.5],
  (t) => [-t.r - GAP - t.w / 2, -t.r * 0.5],
  (t) => [0, t.r + GAP + t.h / 2],
  (t) => [t.w * 0.4, -t.r - GAP * 2 - t.h * 1.5],
  (t) => [-t.w * 0.4, -t.r - GAP * 2 - t.h * 1.5],
  (t) => [t.w * 0.4, t.r + GAP * 2 + t.h * 1.5],
  (t) => [-t.w * 0.4, t.r + GAP * 2 + t.h * 1.5],
];

const apart = (a, b) => Math.abs(a.cx - b.cx) >= (a.w + b.w) / 2 + GAP || Math.abs(a.cy - b.cy) >= (a.h + b.h) / 2 + GAP;

/**
 * Gives every name a place: sets cx, cy (its middle) and slot, or slot -1 when there is no free place.
 * Tags need w and h (their size); `slot` from the last time keeps a name from jumping about.
 * `view` is where names may go; `keepClear` are boxes { cx, cy, w, h } to stay off, like the spot being worked on.
 */
export function placeTags(tags, view, keepClear = []) {
  const taken = [];
  for (const t of tags) {
    let best = null;
    SLOTS.forEach((at, i) => {
      const [dx, dy] = at(t);
      const box = { w: t.w, h: t.h, cx: Math.min(view.right - t.w / 2, Math.max(view.left + t.w / 2, t.x + dx)), cy: t.y + dy };
      if (box.cy - t.h / 2 < view.top || box.cy + t.h / 2 > view.bottom) return;
      if (!taken.every((o) => apart(box, o)) || !keepClear.every((o) => o.id === t.id || apart(box, o))) return;
      const cost = i === t.slot ? -1 : i;
      if (!best || cost < best.cost) best = { cost, i, box };
    });
    t.slot = best ? best.i : -1;
    if (!best) continue;
    t.cx = best.box.cx;
    t.cy = best.box.cy;
    taken.push(best.box);
  }
  return tags;
}

/** Can the viewers see this part of the face now? New spots go where the camera looks. */
export function areaInView(c, area) {
  const a = c?.spots?.areas?.[area];
  if (!a || !c.camera) return true;
  if (c.auto && c.closeUps !== false) return a.normal.z > 0.25; // the camera goes from close-up to close-up: it comes by everywhere
  _v.copy(a.point).project(c.camera);
  return Math.abs(_v.x) < 0.95 && Math.abs(_v.y) < 0.85 && c.facingCamera(a.point, a.normal) > 0.25;
}
