import { useEffect, useState } from 'react';
import { useProgress } from '@react-three/drei';
import { useGame } from '../app/gameStore.js';
import AdSlot from '../ads/AdSlot.jsx';

const TIPS = [
  'Tip: a warm towel first makes every extraction easier.',
  'Tip: pinch or scroll to zoom right into the pores.',
  'Tip: press H during a treatment to hide the interface for recording.',
  'Tip: the right tool for the right blemish means fewer winces.',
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
  const busy = active || !charReady || (screen === 'treatment' && !toolsReady);

  // only show the full card if loading takes more than a moment
  useEffect(() => {
    if (!busy || screen !== 'treatment') {
      setLate(false);
      return undefined;
    }
    const t = setTimeout(() => setLate(true), 250);
    return () => clearTimeout(t);
  }, [busy, screen]);

  const pct = Math.round(Math.min(99, Math.max(5, progress)));
  if (!busy) return null;
  if (screen === 'treatment') {
    if (!late) return null;
    return (
      <div className="loading-screen">
        <div className="loading-inner">
          <Logo />
          <div className="progress">
            <span style={{ width: `${pct}%` }} />
          </div>
          <p className="small muted pulse">Getting your customer ready…</p>
          <p className="small muted">{tip}</p>
          <AdSlot placement="loading" />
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
