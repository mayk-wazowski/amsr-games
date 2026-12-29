// The looks of the stream: the colours of the stream page and of /control (colors.css), and the room behind the face.
// Which one is worn is picked on /control. Another one: a block in colors.css and a line here.
import { safeStorage } from '../services/storage.js';

export const LOOKS = [
  { id: 'night', name: 'Night', room: 'theme_midnight' },
  { id: 'cream', name: 'Cream', room: 'theme_marble' },
  { id: 'wine', name: 'Wine', room: 'theme_rose' },
];
const KEY = 'poreperfect.live.look';
export const cleanLook = (id) => (LOOKS.find((l) => l.id === id) || LOOKS[0]).id;
export const savedLook = () => cleanLook(safeStorage.getItem(KEY));
export const roomOf = (id) => LOOKS.find((l) => l.id === cleanLook(id)).room;

/** Puts it on this page and keeps it for the next time. */
export function wearLook(id) {
  const look = cleanLook(id);
  if (safeStorage.getItem(KEY) !== look) safeStorage.setItem(KEY, look);
  if (typeof document !== 'undefined') document.documentElement.dataset.look = look;
  return look;
}
