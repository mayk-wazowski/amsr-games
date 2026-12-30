import { useEffect, useRef } from 'react';
import { gameStore, useGame } from '../app/gameStore.js';
import { audio, CUSTOMERS } from '../app/modules.js';
import { settingsStore, updateSettings } from '../app/settings.js';
import { layerRef, treatmentStore, useTreatment } from '../app/treatmentStore.js';
import { loadCharacters } from '../game/character/characters.js';
import { cameraApi } from '../game/scene/cameraApi.js';
import { startLive } from './startLive.js';
import Goodbye from './Goodbye.jsx';
import { onOrder, sendBeat } from './onStage.js';
import { keepSound, soundOf } from './sound.js';
import { NewFaces, cleanEvery } from './newFaces.js';
import { roomOf, savedLook, wearLook } from './looks.js';
import { safeStorage } from '../services/storage.js';
import { allFacts, facts, offer, perform } from './streamer.js';

const NEW_FACE_KEY = 'poreperfect.live.newface';
const NEW_FACE = 15000; // ms a new face may take before the round goes on anyway

/** What viewers see while the round waits. Calm, and nothing about how long. */
function Between({ kind }) {
  if (kind === 'bye') return <Goodbye />;
  return (
    <div className="live-between" role="status">
      <strong>{kind === 'face' ? 'Next customer!' : 'Back in a moment!'}</strong>
      <span>{kind === 'face' ? 'Your pimples are coming along.' : 'Your pimples are safe in line. Keep them coming!'}</span>
      {kind === 'break' && (
        <button className="btn btn-primary btn-lg" onClick={() => treatmentStore.setState({ between: null })}>
          Go on
        </button>
      )}
    </div>
  );
}

/**
 * Runs inside the game on the stream page: tells the page around it once a second how the game is doing, does what
 * the streamer presses on /control, and keeps the game in its Live round (nothing on a stream leads to a menu).
 */
export default function StageLink() {
  const screen = useGame((s) => s.screen);
  const { between } = useTreatment();

  // signs of life
  const note = useRef({ id: 0, text: '' });
  useEffect(() => {
    let frames = 0;
    let errors = 0;
    let raf = requestAnimationFrame(function count() {
      frames += 1;
      raf = requestAnimationFrame(count);
    });
    let from = performance.now();
    const onError = () => (errors += 1);
    window.addEventListener('error', onError);
    let fps = null;
    const tell = () => {
      const s = gameStore.getState();
      const c = layerRef.current?.controller;
      sendBeat({ up: s.screen === 'treatment' && !!c?.ready, lost: s.graphicsLost, standIn: !!s.character.ready && !!s.character.isPlaceholder, errors, fps, note: note.current, ...allFacts() });
      errors = 0;
    };
    const id = setInterval(() => {
      const now = performance.now();
      if (now - from > 900) {
        fps = Math.round((frames * 1000) / (now - from));
        frames = 0;
        from = now;
      }
      tell();
    }, 1000);
    tell();
    const stop = onOrder((cmd) => {
      const said = perform(cmd);
      if (said) note.current = { id: note.current.id + 1, text: said };
      tell();
    });
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(id);
      window.removeEventListener('error', onError);
      stop();
      sendBeat({ up: false, died: true }); // the game broke and left the page: cover it at once
    };
  }, []);

  // the picture was lost: say so at once
  const lost = useGame((s) => s.graphicsLost);
  useEffect(() => {
    if (lost) sendBeat({ up: false, lost: true });
  }, [lost]);

  // sound starts by itself where the browser lets it: Start Live and OBS do, and so does a page that was clicked before
  useEffect(() => {
    const id = setInterval(() => keepSound(audio), 3000);
    keepSound(audio);
    return () => clearInterval(id);
  }, []);

  // a stream has no menus: whatever led out of the round, it starts again
  useEffect(() => {
    if (screen === 'treatment' || screen === 'loading') return undefined;
    const id = setTimeout(() => startLive(gameStore.getState().customer || CUSTOMERS[0]), 300);
    return () => clearTimeout(id);
  }, [screen]);

  // the streamer's buttons that aren't about viewers (those are in LiveLayer.jsx)
  useEffect(() => {
    gameStore.setState({ stageRoom: roomOf(wearLook(savedLook())) });
    let faces = [];
    const turns = new NewFaces();
    turns.every = cleanEvery(safeStorage.getItem(NEW_FACE_KEY));
    const change = (id) => {
      const s = gameStore.getState();
      if (!faces.some((f) => f.id === id)) return 'That face isn’t there any more.';
      if (s.character.root?.userData?.characterId === id) return 'That face is already on.';
      if (treatmentStore.getState().between === 'face') return 'A new face is already coming.';
      if (treatmentStore.getState().between !== 'break') treatmentStore.setState({ between: 'face' });
      cameraApi.reset?.();
      gameStore.setState({ characterId: id, characterFor: s.customer?.id });
      return '';
    };
    // another face by itself after a while, between two pops
    let last = performance.now();
    const clock = setInterval(() => {
      const now = performance.now();
      const ms = Math.min(1000, now - last); // a Mac that slept doesn't count
      last = now;
      const c = layerRef.current?.controller;
      const s = gameStore.getState();
      if (s.screen !== 'treatment' || !c?.ready || treatmentStore.getState().between) return;
      const id = turns.step(ms, { face: s.character.root?.userData?.characterId, faces: faces.map((f) => f.id), working: c.inWork, show: allFacts().showing });
      if (id) change(id);
    }, 250);
    loadCharacters().then((list) => (faces = list.map((f) => ({ id: f.id, name: f.name }))), () => {});
    const undo = [
      facts('game', () => {
        const s = gameStore.getState();
        return {
          sound: soundOf(audio),
          volume: Math.round((audio.getVolume?.('master') ?? 1) * 100),
          music: audio.getSettings?.().musicEnabled !== false,
          blood: settingsStore.getState().blood !== false,
          between: treatmentStore.getState().between || null,
          face: s.character.root?.userData?.characterId || null,
          faces,
          newFace: turns.every,
          look: savedLook(),
        };
      }),
      offer('pause', ({ on }) => treatmentStore.setState((s) => (s.between === 'bye' ? {} : { between: on ? 'break' : null }))),
      offer('sound', ({ on }) => audio.mute(!on)),
      offer('volume', ({ value }) => {
        if (Number.isFinite(value)) audio.setMasterVolume(Math.max(0, Math.min(100, value)) / 100);
      }),
      offer('music', ({ on }) => audio.setMusicEnabled(!!on)),
      offer('blood', ({ on }) => updateSettings({ blood: !!on })),
      offer('face', ({ id }) => change(id)),
      offer('look', ({ id }) => {
        gameStore.setState({ stageRoom: roomOf(wearLook(id)) });
      }),
      offer('newFace', ({ every }) => {
        turns.every = cleanEvery(every, turns.every);
        safeStorage.setItem(NEW_FACE_KEY, String(turns.every));
      }),
    ];
    return () => {
      clearInterval(clock);
      undo.forEach((fn) => fn());
    };
  }, []);

  // the card for a new face goes once that face is there with its spots, or after a while in any case
  const root = useGame((s) => s.character.root);
  const wanted = useGame((s) => s.characterId);
  useEffect(() => {
    if (between !== 'face') return undefined;
    const there = root?.userData?.characterId === wanted;
    const id = setTimeout(() => treatmentStore.setState((s) => (s.between === 'face' ? { between: null } : {})), there ? 700 : NEW_FACE);
    return () => clearTimeout(id);
  }, [between, root, wanted]);

  return between ? <Between kind={between} /> : null;
}
