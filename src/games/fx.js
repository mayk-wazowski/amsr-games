// The sound box of one game: its own sounds plus the shared ones. Sound is optional, so nothing here can break the game.
import { audio, SOUNDS } from '../game/audio/AudioManager.js';

const safe = (f) => {
  try {
    return f();
  } catch {
    return null;
  }
};

/** Wild hands set off many small sounds at once. Each one adds to a load that fades in about half a second, and the more there is, the quieter the next one plays. */
export function evenOut() {
  let load = 0;
  let at = 0;
  return (volume, now) => {
    load *= Math.exp(-Math.max(0, now - at) / 500);
    at = now;
    const k = 1 / Math.sqrt(1 + 0.05 * load * load);
    load += volume * volume;
    return volume * k;
  };
}

/** name keeps this game's loops apart from another's. own: its sounds, as its sounds.js lists them. shared: ids of shared sounds to load early. */
export function makeFx(name, own, shared) {
  Object.assign(SOUNDS, own);
  const even = evenOut();
  const used = [...Object.keys(own), ...shared];
  return {
    play: (id, opts) => safe(() => audio.play(id, opts?.force ? opts : { ...opts, volume: even(opts?.volume ?? 1, performance.now()) })),
    loop: (key, id, opts) => safe(() => audio.loop(id, { ...opts, key: `${name}-${key}` })),
    stop: (key) => safe(() => audio.isLooping(`${name}-${key}`) && audio.stopLoop(`${name}-${key}`)),
    /** The music steps back for a moment, so that a big pop is always heard. */
    makeWay: () => safe(() => audio.duck('music', 0.45, 0.7)),
    react: (mood, voice, opts) => safe(() => audio.react(mood, voice, opts)),
    unlock: () => Promise.resolve(safe(() => audio.unlock())).then(() => safe(() => audio.preload(used))),
    music: (id) => safe(() => audio.playMusic(id)),
    ambience: (id) => safe(() => audio.playAmbience(id)),
    quiet: () => safe(() => audio.stopAll({ includeMusic: true })),
    toggleMute: () => safe(() => audio.toggleMute()),
    isMuted: () => !!safe(() => audio.getSettings().muted),
  };
}
