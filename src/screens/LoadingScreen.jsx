import { useEffect, useState } from 'react';
import { useProgress } from '@react-three/drei';
import { useGame } from '../app/gameStore.js';
import { nextStory, opensWithStory } from '../app/stories.js';
import { clockText } from '../game/data/stories.js';
import { ON_STAGE } from '../live/onStage.js';

const TIPS = [
  'Tip: pinch or scroll to zoom right into the pores.',
  'Tip: tap the small arrow to see every tool.',
  'Tip: the tools you need next wait at the bottom. Press one to take it.',
  'Tip: Freeplay has no timer, and you choose what is on the face.',
];

export function Logo({ size }) {
  return (
    <div className="logo" style={size ? { transform: `scale(${size})`, transformOrigin: 'left center' } : undefined}>
      <span className="logo-text" role="img" aria-label="Pore Perfect">
        P<span className="logo-o" />re <em>Perfect</em>
      </span>
    </div>
  );
}

/**
 * The menu shows at once; the 3D clinic loads behind it. This shows a small progress
 * pill while that happens, and a full loading card (with its ad space) only when the
 * player starts a treatment before the chosen face has finished loading.
 */
export default function LoadingScreen() {
  const screen = useGame((s) => s.screen);
  const charReady = useGame((s) => s.character.ready);
  const toolsReady = useGame((s) => s.toolsReady);
  const { progress, active } = useProgress();
  const [tip] = useState(() => TIPS[Math.floor(Math.random() * TIPS.length)]);
  const [late, setLate] = useState(false);
  // the menu never waits for the tools; only a round does
  const starting = screen === 'treatment' || screen === 'loading';
  // once a round has opened, small things that load later must not cover it again
  const [opened, setOpened] = useState(false);
  const waiting = screen === 'loading' || !charReady || (screen === 'treatment' && !toolsReady);
  const busy = waiting || (active && !(screen === 'treatment' && opened));
  useEffect(() => {
    if (screen !== 'treatment') setOpened(false);
    else if (!busy) setOpened(true);
  }, [screen, busy]);

  // only show the full card if loading takes more than a moment
  useEffect(() => {
    if (!busy || !starting) {
      setLate(false);
      return undefined;
    }
    const t = setTimeout(() => setLate(true), 250);
    return () => clearTimeout(t);
  }, [busy, starting]);

  // the wait is for reading who comes in
  const customer = useGame((s) => s.customer);
  const story = customer ? customer.story : !ON_STAGE && !new URLSearchParams(window.location.search).get('screen') && opensWithStory() ? nextStory() : null;

  const pct = Math.round(Math.min(99, Math.max(5, progress)));
  if (!busy) return null;
  if (starting) {
    if (!late) return null;
    return (
      <div className="loading-screen">
        <div className="loading-inner">
          {story ? (
            <div className="story-card">
              <span className="chip peach">{clockText(story)}</span>
              {story.hello.map((l) => <p key={l}>{l}</p>)}
            </div>
          ) : (
            <Logo />
          )}
          <div className="progress">
            <span style={{ width: `${pct}%` }} />
          </div>
          <p className="small muted pulse">Getting your customer ready…</p>
          <p className="small muted">{tip}</p>
        </div>
      </div>
    );
  }
  if (screen === 'results' || screen === 'freeplay') return null; // Freeplay's Play button shows the loading itself
  return (
    <div className={`loading-pill ${screen === 'menu' ? 'on-menu' : ''}`} role="status">
      <span className="spinner" /> Loading the 3D clinic… {pct}%
    </div>
  );
}
