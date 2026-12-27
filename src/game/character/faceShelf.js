// A face brings about 90 MB of pictures and shapes for the graphics chip, and the pictures once more in ordinary
// memory. three.js and the loader keep all of it until the page closes, so a stream that changes faces kept growing.
// This gives a face back once another one is really on screen. Picked again later, it loads again.

const PICTURES = (m) => Object.values(m).filter((v) => v?.isTexture);

/** Gives back the shapes and pictures of one model. Its materials stay: their shaders are the same for every face. */
export function freeModel(root) {
  const seen = new Set();
  root.traverse((o) => {
    if (o.geometry) seen.add(o.geometry);
    for (const m of [].concat(o.material || [])) PICTURES(m).forEach((t) => seen.add(t));
  });
  for (const x of seen) {
    x.dispose();
    x.source?.data?.close?.(); // the picture as the browser unpacked it
  }
}

/** The faces that were loaded. `forget(url)` makes the loader load that face again the next time. */
export class FaceShelf {
  constructor(forget) {
    this.forget = forget;
    this.faces = new Map(); // address -> { models, on }: what it brought, and how many times it is in the scene
    this.wanted = null;
  }

  /** This face is on its way: called before it loads. */
  want(url) {
    this.wanted = url;
    if (!this.faces.has(url)) this.faces.set(url, { models: new Set(), on: 0 });
  }

  /** It is in the scene with these models. Returns the function for when it leaves. */
  put(url, models) {
    const face = this.faces.get(url);
    models.forEach((m) => face.models.add(m));
    face.on += 1;
    return () => {
      face.on -= 1;
    };
  }

  /** This face has been drawn a few times: the others can go. Not while a next one is already loading. */
  tidy(url) {
    if (url !== this.wanted || !this.faces.get(url)?.on) return;
    for (const [other, face] of this.faces) {
      if (other === url || face.on) continue;
      this.faces.delete(other);
      this.forget(other);
      face.models.forEach(freeModel);
    }
  }
}
