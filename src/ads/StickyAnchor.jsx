import { useState } from 'react';
import AdSlot from './AdSlot.jsx';
import { slotReady } from './config.js';
import './ads.css';

/** A bottom banner the player can close. Under 30% of the screen, as Google asks. */
export default function StickyAnchor() {
  const [closed, setClosed] = useState(() => sessionStorage.getItem('asmr.anchorClosed') === '1');
  if (closed || !slotReady('stickyAnchor')) return null;
  return (
    <div className="ad-anchor">
      <button
        className="ad-anchor-close"
        aria-label="Close ad"
        onClick={() => {
          sessionStorage.setItem('asmr.anchorClosed', '1');
          setClosed(true);
        }}
      >
        ×
      </button>
      <AdSlot placement="stickyAnchor" variant="anchor" />
    </div>
  );
}
