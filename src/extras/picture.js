// The before and after picture of every game: made on the player's device, then saved or shared by the player. Nothing is sent anywhere by itself.
import { drawResultCard } from '../game/resultCard.js';
import './extras.css';

const TOUCH = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
/** Phones keep a picture through their own share sheet; a computer downloads it. */
export const CAN_SHARE = TOUCH && typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof navigator.canShare === 'function';

const load = (src) =>
  new Promise((res) => {
    if (!src || typeof src !== 'string') return res(src || null); // a canvas is ready as it is
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = src;
    return undefined;
  });

const fileName = (s) => `${s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'picture'}.jpg`;

/** For browsers inside other phone apps, which can neither share nor download: the picture itself, to press and hold. */
function showPicture(blob) {
  return new Promise((done) => {
    const read = new FileReader();
    read.onerror = () => done('failed');
    read.onload = () => {
      const shade = document.createElement('div');
      shade.className = 'xt-shade xt-hold';
      shade.setAttribute('role', 'dialog');
      shade.setAttribute('aria-label', 'Your picture');
      const text = document.createElement('p');
      text.textContent = 'Press and hold the picture to save it';
      const im = document.createElement('img');
      im.src = read.result;
      im.alt = 'Before and after';
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'xt-done';
      close.textContent = 'Done';
      close.onclick = () => {
        shade.remove();
        done('shown');
      };
      shade.append(text, im, close);
      document.body.append(shade);
      close.focus();
    };
    read.readAsDataURL(blob);
  });
}

/** Shares the picture where the device can, downloads it on a computer. Resolves to 'shared', 'closed', 'shown' or 'saved'. */
export async function keepPicture(blob, name) {
  if (TOUCH && !CAN_SHARE) return showPicture(blob);
  const file = CAN_SHARE && typeof File === 'function' ? new File([blob], name, { type: blob.type }) : null;
  if (file && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'closed';
      return showPicture(blob); // the share sheet didn't open
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 20000);
  return 'saved';
}

/** Draws the card and hands it to the player. card: what drawResultCard takes, with before and after as addresses or canvases. file: its name. */
export async function saveCard({ before, after, file = 'picture', ...card }) {
  const [b, a] = await Promise.all([load(before), load(after), document.fonts?.load("60px 'Bagel Fat One'").catch(() => {}), document.fonts?.load("900 30px 'Nunito Variable'").catch(() => {})]);
  if (!b && !a) throw new Error('no picture');
  const cv = drawResultCard({ ...card, before: b, after: a, tall: window.innerHeight > window.innerWidth });
  const blob = await new Promise((res, rej) => cv.toBlob((x) => (x ? res(x) : rej(new Error('no picture'))), 'image/jpeg', 0.93));
  return keepPicture(blob, fileName(file));
}
