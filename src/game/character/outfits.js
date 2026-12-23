import { createStore } from '../../app/createStore.js';

// Holiday outfits (pieces and per-face fits come from characters/manifest.json "outfits").
export const OUTFIT_EVENTS = [
  { id: 'christmas', name: 'Christmas' },
  { id: 'halloween', name: 'Halloween' },
  { id: 'newyear', name: 'New Year' },
];

/** Which holiday is on today (local date). null outside the holiday windows. */
export function holidayFor(date = new Date()) {
  const m = date.getMonth() + 1;
  const d = date.getDate();
  if ((m === 10 && d >= 15) || (m === 11 && d <= 1)) return 'halloween';
  if (m === 12 && d >= 1 && d <= 26) return 'christmas';
  if ((m === 12 && d >= 27) || (m === 1 && d <= 7)) return 'newyear';
  return null;
}

const KEY = 'poreperfect.outfit';
const read = () => {
  try {
    return localStorage.getItem(KEY) || 'auto';
  } catch {
    return 'auto';
  }
};
export const outfitStore = createStore({ choice: read() }); // 'auto' | 'none' | event id
export const useOutfitChoice = () => outfitStore.useStore((s) => s.choice);
export function setOutfitChoice(choice) {
  outfitStore.setState({ choice });
  try {
    localStorage.setItem(KEY, choice);
  } catch {
    /* fine */
  }
}
/** The event id to dress customers in right now, or null. */
export const resolveOutfit = (choice, date) => (choice === 'none' ? null : choice === 'auto' || !choice ? holidayFor(date) : choice);
