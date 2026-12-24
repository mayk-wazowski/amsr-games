import { useEffect, useRef } from 'react';
import { ADS, slotId, slotReady } from './config.js';
import { loadAdScript } from './adsense.js';
import { useAdmin } from '../services/admin.js';
import './ads.css';

/**
 * One responsive display ad. It keeps its space reserved (no layout jump) and shows
 * an "Advertisement" label. Renders nothing until the publisher id and this
 * placement's ad unit are set in src/ads/config.js.
 */
export default function AdSlot({ placement, variant = 'banner', className = '' }) {
  useAdmin();
  const ready = slotReady(placement);
  const ins = useRef(null);
  const pushed = useRef(false);

  useEffect(() => {
    if (!ready || pushed.current) return;
    loadAdScript().then((ok) => {
      // a hidden spot (the side column on phones) has no width, and Google reports an error for it
      if (!ok || pushed.current || !ins.current?.offsetWidth) return;
      pushed.current = true;
      try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
      } catch {
        /* the slot stays empty */
      }
    });
  }, [ready]);

  if (!ready) return null;
  return (
    <div className={`ad-slot ad-${variant} ${className}`} aria-label="Advertisement">
      <span className="ad-label">Advertisement</span>
      <ins
        ref={ins}
        className="adsbygoogle"
        style={{ display: 'block' }}
        data-ad-client={ADS.client}
        data-ad-slot={slotId(placement)}
        data-ad-format={variant === 'sidebar' ? 'vertical' : variant === 'wide' ? 'horizontal' : 'auto'}
        data-full-width-responsive={variant === 'wide' ? 'false' : 'true'}
        {...(ADS.testMode ? { 'data-adtest': 'on' } : {})}
      />
    </div>
  );
}
