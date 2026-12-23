// Loads Google's ad script once, after the player's cookie choice, and wires up the
// H5 games ads API (adBreak / adConfig) used for interstitials and rewarded ads.

import { ADS } from './config.js';

const CONSENT_KEY = 'asmrgames.consent.v1';
let loading = null;

export function getConsent() {
  try {
    return localStorage.getItem(CONSENT_KEY); // 'all' | 'essential' | null
  } catch {
    return null;
  }
}

export function setConsent(v) {
  try {
    localStorage.setItem(CONSENT_KEY, v);
  } catch {
    /* private mode */
  }
  window.dispatchEvent(new Event('asmr-consent'));
  if (v) loadAdScript();
}

export const adsConfigured = () => ADS.enabled && /^ca-pub-\d{10,20}$/.test(ADS.client);

/** Inserts adsbygoogle.js once. Non-personalised ads when the player only allowed essential cookies. */
export function loadAdScript() {
  if (!adsConfigured() || typeof document === 'undefined') return Promise.resolve(false);
  if (!getConsent()) return Promise.resolve(false);
  if (loading) return loading;
  window.adsbygoogle = window.adsbygoogle || [];
  if (getConsent() !== 'all') window.adsbygoogle.requestNonPersonalizedAds = 1;
  // H5 games ads helpers (https://developers.google.com/ad-placement)
  window.adBreak = window.adConfig = function adPlacement(o) {
    window.adsbygoogle.push(o);
  };
  loading = new Promise((resolve) => {
    const s = document.createElement('script');
    s.async = true;
    s.crossOrigin = 'anonymous';
    s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(ADS.client)}`;
    if (ADS.testMode) s.setAttribute('data-adbreak-test', 'on');
    s.setAttribute('data-ad-frequency-hint', '120s');
    s.onload = () => {
      try {
        window.adConfig({ preloadAdBreaks: 'on', sound: 'on' });
        if (ADS.autoAds) window.adsbygoogle.push({ google_ad_client: ADS.client, enable_page_level_ads: true });
      } catch {
        /* ignore */
      }
      resolve(true);
    };
    s.onerror = () => resolve(false); // blocked by an ad blocker: slots stay empty
    document.head.appendChild(s);
  });
  return loading;
}

/** A full-screen ad at a natural break. Resolves when it is over (or there was none). */
export async function showInterstitial(name = 'next-customer') {
  if (!(await loadAdScript()) || typeof window.adBreak !== 'function') return false;
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    window.adBreak({ type: 'next', name, adBreakDone: (info) => finish(info?.breakStatus === 'viewed') });
    setTimeout(() => finish(false), 20000);
  });
}

/**
 * Asks for a rewarded ad. Calls onReady(show) when one is ready to show; show() plays it.
 * Resolves true only when the provider reports the ad was watched to the end.
 */
export async function prepareRewarded(name, onReady) {
  if (!(await loadAdScript()) || typeof window.adBreak !== 'function') return false;
  return new Promise((resolve) => {
    let viewed = false;
    window.adBreak({
      type: 'reward',
      name,
      beforeReward: (showAdFn) => onReady?.(showAdFn),
      adViewed: () => { viewed = true; },
      adDismissed: () => { viewed = false; },
      adBreakDone: () => resolve(viewed),
    });
  });
}
