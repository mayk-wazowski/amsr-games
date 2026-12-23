import { useSyncExternalStore, useCallback, useEffect, useRef } from 'react';
import { audio } from './AudioManager.js';

/**
 * React hook: current audio settings plus setters. Re-renders when anything changes.
 *   const { settings, setVolume, setMuted, setMusicEnabled, unlocked } = useAudioSettings();
 */
export function useAudioSettings() {
  const version = useSyncExternalStore(
    (cb) => audio.subscribe(cb),
    () => audio.version,
    () => 0,
  );
  const setVolume = useCallback((cat, v) => audio.setVolume(cat, v), []);
  const setMuted = useCallback((m) => audio.mute(m), []);
  const setMusicEnabled = useCallback((on) => audio.setMusicEnabled(on), []);
  const reset = useCallback(() => audio.resetSettings(), []);
  const setMix = useCallback((m) => audio.setMix(m), []);
  return { version, settings: audio.getSettings(), unlocked: audio.isUnlocked, setVolume, setMuted, setMusicEnabled, setMix, reset };
}

/**
 * Plays a looping sound while `active` is true; stops it when false or on unmount.
 * volume/rate can change every render (e.g. vacuum suction strength) without restarting the loop.
 *   useLoopSound('vacuum_loop', isVacuuming, { volume: 0.5 + suction * 0.5, rate: 0.9 + suction * 0.2 });
 */
export function useLoopSound(id, active, { volume = 1, rate = 1, key, fadeOut = 0.25 } = {}) {
  const k = key || id;
  const params = useRef({ volume, rate });
  params.current = { volume, rate };
  useEffect(() => {
    if (!active) return undefined;
    audio.loop(id, { key: k, ...params.current });
    return () => audio.stopLoop(k, { fadeOut });
  }, [id, k, active, fadeOut]);
  useEffect(() => {
    if (active) audio.setLoop(k, { volume, rate });
  }, [k, active, volume, rate]);
}

/** Plays a music track while the component is mounted (e.g. a screen). Music keeps going across screens that ask for the same id. */
export function useMusic(id) {
  useEffect(() => {
    if (id) audio.playMusic(id);
  }, [id]);
}

/** Plays an ambience bed while mounted; stops it on unmount. */
export function useAmbience(id) {
  useEffect(() => {
    if (!id) return undefined;
    audio.playAmbience(id);
    return () => audio.stopAmbience();
  }, [id]);
}
