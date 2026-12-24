import { useEffect, useRef, useState } from 'react';
import { h5Ready } from './config.js';
import { prepareRewarded } from './adsense.js';
import { useAdmin } from '../services/admin.js';

/**
 * "Watch an ad to ..." button. Shows only when Google has an ad ready. onReward runs
 * only after the ad was watched to the end (the server then checks it wasn't claimed twice).
 */
export default function RewardedButton({ placement, name, label, onReward, className = 'btn btn-warm', disabled = false }) {
  const who = useAdmin();
  const [show, setShow] = useState(null);
  const [busy, setBusy] = useState(false);
  const live = useRef(true);
  const [round, setRound] = useState(0);
  const asked = useRef(false); // the player pressed the button in this round

  useEffect(() => {
    live.current = true;
    asked.current = false;
    let next = 0;
    if (!h5Ready(placement) || disabled) return undefined;
    prepareRewarded(name || placement, (fn) => live.current && setShow(() => fn)).then(async (viewed) => {
      if (!live.current) return;
      setShow(null);
      if (viewed) {
        setBusy(true);
        try {
          await onReward?.();
        } catch (e) {
          console.warn('[ads] reward', e); // for example already claimed
        } finally {
          if (live.current) setBusy(false);
        }
      }
      // the next ad is asked for only once this one is completely over
      if (live.current && asked.current) next = setTimeout(() => live.current && setRound((r) => r + 1), 1500);
    });
    return () => {
      live.current = false;
      clearTimeout(next);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placement, name, disabled, round, who]);

  if (!show || disabled || who.admin) return null;
  return (
    <button
      className={className}
      disabled={busy}
      onClick={() => {
        const fn = show;
        setShow(null);
        asked.current = true;
        fn();
      }}
    >
      ▶ {label}
    </button>
  );
}
