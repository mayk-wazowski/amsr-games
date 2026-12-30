// The few settings that all games share: vibration and less gore. Volume lives with the sounds (porePerfect.audio.v1), which the games share too.
import { useSyncExternalStore } from 'react';

const KEY = 'asmrgames.prefs.v1';
/** This page is the stream, or the streamer's page beside it: none of the players' extras there. */
export const STREAM = typeof window !== 'undefined' && !!window.location && (/^\/(stream|control)/.test(window.__route || window.location.pathname) || /[?&]stage\b/.test(window.location.search));
/** Only what the player has chosen. */
const kept = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
};
const read = () => {
  const p = kept();
  return { vibration: p.vibration !== false, lessGore: p.lessGore === true };
};
let prefs = read();
const listeners = new Set();

export const getPrefs = () => prefs;
/** True once the player has chosen with or without gore in any game. */
export const goreChosen = () => typeof kept().lessGore === 'boolean';
export function setPrefs(patch) {
  prefs = { ...prefs, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...kept(), ...patch }));
  } catch {
    /* it holds for this visit */
  }
  listeners.forEach((f) => f());
}
export const onPrefs = (f) => {
  listeners.add(f);
  return () => listeners.delete(f);
};
export const usePrefs = () => useSyncExternalStore(onPrefs, getPrefs, getPrefs);

/** Phones with a browser that can vibrate (not iPhones: their browsers can't). Computers have the call but nothing to shake. */
export const canVibrate = () => typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function' && !!globalThis.matchMedia?.('(pointer: coarse)').matches;

/** A small tap from the phone: milliseconds, or a pattern. Does nothing when it is switched off, on a stream, or where a phone can't. */
export function buzz(ms) {
  if (!prefs.vibration || STREAM) return;
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* optional */
  }
}

/** Less gore outside Pore Perfect: the same shapes in clean, milky colours. A stream keeps the streamer's own choice. */
export const lessGore = () => prefs.lessGore && !STREAM;

const MILK = [244, 235, 214];
const LIFT = { deep: 0.5, mid: 0.66, light: 0.78, film: 0.72, stain: 0.72 }; // how far each colour of a look goes towards milk
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** Turns the colours of wax or tartar ({ kind: { deep, mid, light… } }) into clean, milky ones, only while Less gore is on. */
export function cleaner(looks, on = lessGore()) {
  if (!on) return looks;
  for (const look of Object.values(looks)) for (const [k, t] of Object.entries(LIFT)) if (look[k]) look[k] = `#${rgb(look[k]).map((v, i) => Math.round(v + (MILK[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
  return looks;
}
