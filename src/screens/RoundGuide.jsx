import { useEffect } from 'react';

const KEY = 'poreperfect.guide.v1';

/** True once the player has finished or skipped the guide on this device. */
export function guideSeen() {
  try {
    return localStorage.getItem(KEY) === 'done';
  } catch {
    return true; // storage blocked: never nag
  }
}

function markSeen() {
  try {
    localStorage.setItem(KEY, 'done');
  } catch {
    /* optional */
  }
}

/** Settings can bring the guide back for the next round. */
export function resetGuide() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* optional */
  }
}

const TOUCH = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;

const STEPS = [
  { title: 'Pick a tool', text: 'The number on a tool shows how many cases it can clear.' },
  { title: 'Clear your first case', text: 'Press on a ringed spot and follow the arrow, or hold until it finishes.' },
  { title: 'Find the next one', text: 'Press "Next case". It takes you there with the right tool in hand.' },
  { title: "You've got it", text: `Drag clear skin to turn the head. ${TOUCH ? 'Pinch' : 'Scroll or pinch'} to zoom. Take your time.` },
];

/** First-round guide. Each step moves on by itself when the player does it. */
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
