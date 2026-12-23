import { useEffect, useRef, useState } from 'react';
import { ADS, slotReady } from './config.js';
import { loadAdScript, getConsent } from './adsense.js';
import './ads.css';

/**
 * One responsive display ad. It keeps its space reserved (no layout jump) and shows
 * an "Advertisement" label. Renders nothing until the publisher id and this
 * placement's slot id are set in src/ads/config.js, or before the cookie choice.
 */
export default function AdSlot({ placement, variant = 'banner', className = '' }) {
  const ready = slotReady(placement);
  const [consent, setConsentState] = useState(getConsent);
  const ins = useRef(null);
  const pushed = useRef(false);

  useEffect(() => {
    const on = () => setConsentState(getConsent());
    window.addEventListener('asmr-consent', on);
    return () => window.removeEventListener('asmr-consent', on);
  }, []);

  useEffect(() => {
    if (!ready || !consent || pushed.current) return;
    loadAdScript().then((ok) => {
      if (!ok || !ins.current || pushed.current) return;
      pushed.current = true;
      try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
      } catch {
        /* the slot stays empty */
      }
    });
  }, [ready, consent]);

  if (!ready || !consent) return null;
  return (
    <div className={`ad-slot ad-${variant} ${className}`} aria-label="Advertisement">
      <span className="ad-label">Advertisement</span>
      <ins
        ref={ins}
        className="adsbygoogle"
        style={{ display: 'block' }}
        data-ad-client={ADS.client}
        data-ad-slot={ADS.placements[placement].slot}
        data-ad-format={variant === 'sidebar' ? 'vertical' : variant === 'card' ? 'fluid' : 'auto'}
        data-full-width-responsive="true"
        {...(ADS.testMode ? { 'data-adtest': 'on' } : {})}
      />
    </div>
  );
}
