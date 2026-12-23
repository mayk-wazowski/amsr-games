import { useState } from 'react';
import Icon from '../components/Icon.jsx';
import { TopBar } from '../components/common.jsx';
import CharacterPicker from '../components/CharacterPicker.jsx';
import { useGame, gameStore, startTreatment, go } from '../app/gameStore.js';
import { CUSTOMERS, BLEMISH_TYPES, TOOLS, sfx } from '../app/modules.js';
import { useToolIcons } from '../app/toolIcons.js';
import { loadCharacters, suggestedCharacter } from '../game/character/characters.js';
import { FREEPLAY_KINDS, FREEPLAY_MAX, randomCounts } from '../game/data/caseMix.js';

const KEY = 'poreperfect.freeplay.v1';
const sum = (counts) => Object.values(counts).reduce((a, n) => a + n, 0);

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

/** Quick picks plus a − and + for every kind of case. Used here and by "Add" during a round. */
export function CasePicker({ counts, onChange, max = FREEPLAY_MAX, compact = false }) {
  const icons = useToolIcons();
  const total = sum(counts);
  const quick = [
    { label: 'A few', n: () => 6 },
    { label: 'A lot', n: () => 14 },
    { label: compact ? 'Fill it up' : 'Full face', n: () => max },
    { label: 'Surprise me', n: () => 4 + Math.floor(Math.random() * (FREEPLAY_MAX - 3)) },
  ];
  const bump = (type, d) => {
    sfx(['ui_click']);
    onChange({ ...counts, [type]: Math.max(0, (counts[type] || 0) + d) });
  };
  return (
    <div className={`case-picker ${compact ? 'compact' : ''}`}>
      <div className="quick-row">
        {quick.map((q) => (
          <button
            key={q.label}
            className="btn"
            onClick={() => {
              sfx(['ui_click']);
              onChange(randomCounts(Math.min(max, q.n())));
            }}
          >
            {q.label}
          </button>
        ))}
      </div>
      <div className="row case-total">
        <span aria-live="polite">
          {total} of {max}
          {total >= max ? ' (full)' : ''}
        </span>
        <button className="btn btn-ghost" disabled={!total} onClick={() => onChange({})}>
          Clear all
        </button>
      </div>
      <ul className="case-list">
        {FREEPLAY_KINDS.map(({ type, label, max: most }) => {
          const n = counts[type] || 0;
          const tool = BLEMISH_TYPES?.[type]?.tools?.[0];
          return (
            <li key={type} className={n ? 'on' : ''}>
              {icons[tool] ? <img src={icons[tool]} alt="" title={TOOLS.find((t) => t.id === tool)?.name} /> : <span className="case-dot" />}
              <span className="case-name">{label}</span>
              <button className="btn btn-icon" disabled={!n} onClick={() => bump(type, -1)} aria-label={`Fewer ${label.toLowerCase()}`}>
                −
              </button>
              <span className="case-n">{n}</span>
              <button className="btn btn-icon" disabled={n >= most || total >= max} onClick={() => bump(type, 1)} aria-label={`More ${label.toLowerCase()}`}>
                +
              </button>
            </li>
          );
        })}
      </ul>
    </div>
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

  const start = async () => {
    // the customer carries the chosen face's own name and picture
    const { characterId, characterFor, customer } = gameStore.getState();
    const picked = characterFor === base.id || customer?.id === base.id ? characterId : null;
    const [list, usual] = await Promise.all([loadCharacters(), suggestedCharacter(base.id)]).catch(() => [[], null]);
    const face = list.find((c) => c.id === (picked || usual));
    startTreatment({ ...base, ...(face ? { name: face.name, portrait: face.portrait || base.portrait } : {}), intro: null, quotes: null, sandbox: true, customCases: true, freeplay: counts }, 'sandbox');
  };

  return (
    <div className="screen dim">
      <div className="screen-body freeplay">
        <TopBar title="Freeplay" onBack={() => go('menu')} showStats={false} />
        <p className="freeplay-intro">Choose what’s on the face. No timer, and no coins or XP. Pick a face at the bottom.</p>
        <CasePicker counts={counts} onChange={change} />
        <CharacterPicker defaultId={base.modelKey || 'head'} customerId={base.id} />
        <div className="freeplay-go">
          <button className="btn btn-primary play-btn btn-block" disabled={!total || !charReady} onClick={start}>
            <Icon name="play" size={24} /> {!charReady ? 'Loading…' : total ? 'Play' : 'Add a case first'}
          </button>
        </div>
      </div>
    </div>
  );
}
