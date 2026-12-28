// A long stream with one face gets dull: after a while another one takes its place by itself. The streamer picks how
// often on /control, or never. What viewers sent and nobody popped yet comes along (LiveQueue.settle).

export const NEW_FACE_CHOICES = [0, 10, 20, 30, 60]; // minutes, 0: only when the streamer picks one
export const NEW_FACE_EVERY = 20;

/** Only a choice that exists, whatever was saved or sent. */
export const cleanEvery = (n, was = NEW_FACE_EVERY) => (n !== null && n !== '' && NEW_FACE_CHOICES.includes(Number(n)) ? Number(n) : was);

const CALM = 700; // ms with nothing in work: between two pops, never in the middle of one
const LATE = 90000; // ms it waits for such a moment, then any moment without a gift going on will do

/** Decides when the next face comes and which. step() is asked again and again; it returns a face's id or null. */
export class NewFaces {
  constructor(random = Math.random) {
    this.every = NEW_FACE_EVERY;
    this.random = random;
    this.face = null;
    this.shown = 0; // ms this face was there
    this.calm = 0;
    this.seen = []; // the faces that had their turn, the newest last
  }

  /** face: the one that is there. faces: all of them (ids). working: something is being popped. show: a face wash or a party. */
  step(ms, { face, faces, working, show }) {
    if (!face) return null;
    if (face !== this.face) { // a new one, also when the streamer picked it: its time starts
      this.face = face;
      this.shown = 0;
      this.calm = 0;
      this.seen = [...this.seen.filter((id) => id !== face), face];
      return null;
    }
    this.shown += ms;
    this.calm = working || show ? 0 : this.calm + ms;
    const due = this.every * 60000;
    if (!due || this.shown < due || show) return null;
    if (this.calm < CALM && this.shown < due + LATE) return null;
    const others = faces.filter((id) => id !== face);
    if (!others.length) return null;
    // one that wasn't there yet, in no fixed order; after all of them, the one that is longest ago
    const fresh = others.filter((id) => !this.seen.includes(id));
    this.shown = due - 20000; // when it doesn't come, the next try is a little later
    return fresh.length ? fresh[Math.floor(this.random() * fresh.length)] : this.seen.find((id) => others.includes(id));
  }
}
