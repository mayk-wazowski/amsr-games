import { useState } from 'react';
import Icon from '../components/Icon.jsx';
import { TopBar } from '../components/common.jsx';
import CountPicker, { sumCounts as sum } from '../components/CountPicker.jsx';
import CharacterPicker from '../components/CharacterPicker.jsx';
import { useGame, gameStore, startTreatment, go } from '../app/gameStore.js';
import { CUSTOMERS, BLEMISH_TYPES, sfx } from '../app/modules.js';
import { useToolIcons } from '../app/toolIcons.js';
import { loadCharacters, suggestedCharacter } from '../game/character/characters.js';
import { FREEPLAY_KINDS, FREEPLAY_MAX, randomCounts } from '../game/data/caseMix.js';

const KEY = 'poreperfect.freeplay.v1';

/** The last setup on this device, or a medium mix the first time. */
function loadCounts() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    const clean = {};
    for (const k of FREEPLAY_KINDS) {
      const n = Math.max(0, Math.min(k.max, Math.floor(Number(saved?.[k.type])) || 0, FREEPLAY_MAX - sum(clean)));
      if (n) clean[k.type] = n;
    }
    if (sum(clean)) return clean;
  } catch {
    /* no storage, or an old format */
  }
  return randomCounts(14);
}

/** The shared list with this game's kinds. Used here and by "Add" during a round. */
export function CasePicker({ counts, onChange, max = FREEPLAY_MAX, adding = false }) {
  const icons = useToolIcons();
  return (
    <CountPicker
      kinds={FREEPLAY_KINDS.map((k) => ({ ...k, icon: icons[BLEMISH_TYPES?.[k.type]?.tools?.[0]] }))}
      counts={counts}
      onChange={onChange}
      onClick={() => sfx(['ui_click'])}
      max={max}
      random={randomCounts}
      quick={[
        { label: 'A few', n: () => 6 },
        { label: 'A lot', n: () => 14 },
        { label: adding ? 'Fill it up' : 'Full face', n: () => max },
        { label: 'Surprise me', n: () => 4 + Math.floor(Math.random() * (FREEPLAY_MAX - 3)) },
      ]}
    />
  );
}

/** Freeplay setup: choose what is on the face, pick a face, play. No timer, no coins. */
export default function FreeplayScreen() {
  const charReady = useGame((s) => s.character.ready);
  const [counts, setCounts] = useState(loadCounts);
  const base = CUSTOMERS[0];
  const total = sum(counts);

  const change = (next) => {
    setCounts(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* optional */
    }
  };

  const start = async (watch) => {
    // the customer carries the chosen face's own name and picture
    const { characterId, characterFor, customer } = gameStore.getState();
    const picked = characterFor === base.id || customer?.id === base.id ? characterId : null;
    const [list, usual] = await Promise.all([loadCharacters(), suggestedCharacter(base.id)]).catch(() => [[], null]);
    const face = list.find((c) => c.id === (picked || usual));
    startTreatment({ ...base, ...(face ? { name: face.name, portrait: face.portrait || base.portrait } : {}), intro: null, quotes: null, sandbox: true, customCases: true, freeplay: counts, watch }, 'sandbox');
  };

  return (
    <div className="screen dim">
      <div className="screen-body freeplay">
        <TopBar title="Freeplay" onBack={() => go('menu')} showStats={false} />
        <p className="freeplay-intro">Choose what’s on the face. No timer, and no coins or XP. Pick a face at the bottom.</p>
        <CasePicker counts={counts} onChange={change} />
        <CharacterPicker defaultId={base.modelKey || 'head'} customerId={base.id} />
        <div className="freeplay-go">
          <button className="btn btn-primary play-btn btn-block" disabled={!total || !charReady} onClick={() => start(false)}>
            <Icon name="play" size={24} /> {!charReady ? 'Loading…' : total ? 'Play' : 'Add a case first'}
          </button>
          {!!total && charReady && (
            <button className="btn btn-block watch-btn" onClick={() => start(true)}>
              <Icon name="eye" size={20} /> Just watch
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
