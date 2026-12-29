import { useEffect } from 'react';

const KEY = 'poreperfect.guide.v1';

/** The guide shows only after "Show again" in Settings; a round otherwise starts straight away. */
export function guideWanted() {
  try {
    return localStorage.getItem(KEY) === 'show';
  } catch {
    return false;
  }
}

function markSeen() {
  try {
    localStorage.setItem(KEY, 'done');
  } catch {
    /* optional */
  }
}

export function resetGuide() {
  try {
    localStorage.setItem(KEY, 'show');
  } catch {
    /* optional */
  }
}

const TOUCH = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;

const STEPS = [
  { title: 'Pop your first one', text: 'Pick a tool at the bottom, then press and hold a spot.' },
  { title: 'Follow the arrow', text: 'Some spots need a pull: drag along the arrow until it comes out.' },
  { title: 'Find the next one', text: 'Press "Next case". The tool that spot needs lights up at the bottom.' },
  { title: "You've got it", text: `Drag clear skin to turn the head. ${TOUCH ? 'Pinch' : 'Scroll or pinch'} to zoom. Take your time.` },
];

/** The short how-to. Each step moves on by itself when the player does it. */
export default function RoundGuide({ step, onStep }) {
  const last = step >= STEPS.length - 1;
  const s = STEPS[Math.min(step, STEPS.length - 1)];
  const close = () => {
    markSeen();
    onStep(-1);
  };
  useEffect(() => {
    if (last) markSeen();
  }, [last]);
  return (
    <div className="hint-bar panel round-guide" data-step={step} role="status">
      <div className="hint-text">
        <strong>{s.title}</strong>
        <span>{s.text}</span>
      </div>
      {!last && (
        <button className="btn btn-ghost" onClick={close}>
          Skip
        </button>
      )}
      <button className="btn btn-primary" onClick={() => (last ? close() : onStep(step + 1))}>
        {last ? 'Start' : 'Next'}
      </button>
    </div>
  );
}
