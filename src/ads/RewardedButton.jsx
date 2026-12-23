import { useEffect, useRef, useState } from 'react';
import { h5Ready } from './config.js';
import { prepareRewarded } from './adsense.js';

/**
 * "Watch an ad to ..." button. Shows only when Google has an ad ready. onReward runs
 * only after the ad was watched to the end (the server then checks it wasn't claimed twice).
 */
export default function RewardedButton({ placement, name, label, onReward, className = 'btn btn-warm', disabled = false }) {
  const [show, setShow] = useState(null);
  const [busy, setBusy] = useState(false);
  const live = useRef(true);
  const [round, setRound] = useState(0);

  useEffect(() => {
    live.current = true;
    if (!h5Ready(placement) || disabled) return undefined;
    prepareRewarded(name || placement, (fn) => live.current && setShow(() => fn)).then(async (viewed) => {
      if (!live.current) return;
      setShow(null);
      if (viewed) {
        setBusy(true);
        try {
          await onReward?.();
        } finally {
          if (live.current) setBusy(false);
        }
      }
    });
    return () => {
      live.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placement, name, disabled, round]);

  if (!show || disabled) return null;
  return (
    <button
      className={className}
      disabled={busy}
      onClick={() => {
        const fn = show;
        setShow(null);
        fn();
        setTimeout(() => live.current && setRound((r) => r + 1), 1500);
      }}
    >
      ▶ {label}
    </button>
  );
}
