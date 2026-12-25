// Which viewers' spots are on the face right now. A spot leaves the waiting line when it lands, so when the face
// is made new (a reload, Restart, another face, a lost picture) the ones nobody popped yet would be gone, gifts too.
// This remembers them, and gives them back to go to the front of the line.
export class FaceBook {
  constructor() {
    this.spots = new Map(); // blemish -> its place in the line, as LiveQueue made it
  }

  /** A viewer's spot landed. */
  add(blemish, item) {
    if (blemish && item) this.spots.set(blemish, item);
  }

  /**
   * Compares with the face as it is now. Popped spots are settled. Returns the places of the spots that are
   * neither popped nor on the face any more. `onFace` is null while there is no face: then all of them are.
   */
  check(onFace) {
    const lost = [];
    this.changed = false;
    if (!this.spots.size) return lost;
    const here = new Set(onFace || []);
    for (const [b, item] of this.spots) {
      if (b.done) this.changed = true;
      else if (here.has(b)) continue;
      else lost.push(item);
      this.spots.delete(b);
    }
    return lost;
  }

  /** The places of the spots still to be popped, for saving. */
  open() {
    return [...this.spots].filter(([b]) => !b.done).map(([, item]) => item);
  }

  clear() {
    this.spots.clear();
  }
}
