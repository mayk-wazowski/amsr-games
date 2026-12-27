// The sound of the stream page, where nobody is there to click: how it is, and starting it (again) by itself.

/** 'off' (switched off), 'on', or 'waiting' when nothing can be heard: not started yet, or stopped by the Mac. */
export const soundOf = (audio) => {
  if (audio.muted) return 'off';
  return audio.isUnlocked && (audio.ctx?.state ?? 'running') === 'running' ? 'on' : 'waiting';
};

/**
 * Once every few seconds: starts the sound where the browser lets it, and wakes it when it stopped later on. Sleep, a
 * call or headphones pulled out can do that. While the page is hidden it is quiet on purpose.
 */
export function keepSound(audio, hidden = document.hidden) {
  if (audio.isUnlocked && (hidden || soundOf(audio) !== 'waiting')) return;
  Promise.resolve(audio.unlock?.()).catch(() => {});
}
