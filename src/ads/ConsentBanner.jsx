import { useEffect, useState } from 'react';
import { getConsent, setConsent, adsConfigured, loadAdScript } from './adsense.js';
import './ads.css';

/**
 * A simple cookie choice for ads. Players in the EEA, UK and Switzerland should also see
 * Google's own consent message: turn it on in AdSense (Privacy & messaging). See README.
 */
export default function ConsentBanner({ privacyHref = '/privacy' }) {
  const [choice, setChoice] = useState(getConsent);
  useEffect(() => {
    if (choice) loadAdScript();
  }, [choice]);
  if (choice || !adsConfigured()) return null;
  const pick = (v) => {
    setConsent(v);
    setChoice(v);
  };
  return (
    <div className="consent" role="dialog" aria-label="Cookie choice">
      <p>
        We use cookies to keep you signed in and, with your OK, to show ads picked for you. <a href={privacyHref}>Privacy policy</a>
      </p>
      <div className="consent-actions">
        <button className="consent-btn" onClick={() => pick('essential')}>
          Only needed cookies
        </button>
        <button className="consent-btn primary" onClick={() => pick('all')}>
          Accept all
        </button>
      </div>
    </div>
  );
}
