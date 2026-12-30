import { useEffect, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { TopBar } from '../components/common.jsx';
import CountPicker, { sumCounts as sum } from '../components/CountPicker.jsx';
import PlugSliders from '../components/PlugSliders.jsx';
import CharacterPicker from '../components/CharacterPicker.jsx';
import { useGame, go } from '../app/gameStore.js';
import { BLEMISH_TYPES, sfx } from '../app/modules.js';
import { FREEPLAY_CUSTOMER, loadCounts, saveCounts, startFreeplay } from '../app/freeplay.js';
import { DailyButton } from '../extras/Daily.jsx';
import { forgetStoryFace, nextStory, playedOwn, startDaily, startStory } from '../app/stories.js';
import { clockText } from '../game/data/stories.js';
import { canStream, useAdmin } from '../services/admin.js';
import { ON_STAGE } from '../live/onStage.js';
import { startLive } from '../live/startLive.js';
import { useToolIcons } from '../app/toolIcons.js';
import { FREEPLAY_KINDS, FREEPLAY_MAX, randomCounts } from '../game/data/caseMix.js';

const HUB_HREF = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');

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

/** Freeplay setup: choose what is on the face, pick a face, play. No timer, no coins. It is home for visitors. */
export default function FreeplayScreen() {
  const charReady = useGame((s) => s.character.ready);
  const [counts, setCounts] = useState(loadCounts);
  const base = FREEPLAY_CUSTOMER;
  const who = useAdmin();
  const live = who.admin || (ON_STAGE && canStream(who)); // on the stream page this is the way back to the Live round
  const total = sum(counts);

  const change = (next) => {
    setCounts(next);
    saveCounts(next);
  };
  useEffect(forgetStoryFace, []);
  const start = (watch) => {
    playedOwn();
    startFreeplay({ watch, counts });
  };
  const [next] = useState(nextStory);

  return (
    <div className="screen dim">
      <div className="screen-body freeplay">
        <TopBar
          title="Freeplay"
          onBack={who.admin ? () => go('menu') : ON_STAGE ? false : () => window.location.assign(HUB_HREF)}
          showStats={false}
          right={
            <button className="btn btn-icon" onClick={() => go('settings')} aria-label="Settings" title="Settings">
              <Icon name="settings" />
            </button>
          }
        />
        {!ON_STAGE && (
          <button className="btn story-next" onClick={() => startStory(next)}>
            <span>
              <strong>Next customer</strong>
              <span>{clockText(next)}</span>
            </span>
            <Icon name="play" size={20} />
          </button>
        )}
        {!ON_STAGE && <DailyButton game="pore-perfect" onStart={startDaily} />}
        <p className="freeplay-intro">Or choose what’s on the face, then pick a face at the bottom. No timer, just popping.</p>
        <CasePicker counts={counts} onChange={change} />
        {counts.packedNose > 0 && <PlugSliders />}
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
          {live && (
            <button className="btn btn-warm btn-block" disabled={!charReady} onClick={() => startLive(base)}>
              <Icon name="play" size={20} /> Live
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
