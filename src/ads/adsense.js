// Loads Google's ad script once and wires up the H5 games ads API (adBreak / adConfig)
// used for full-screen and rewarded ads. Google's own consent message (AdSense > Privacy &
// messaging) comes with this script and asks players where the law needs it.

import { ADS } from './config.js';

let loading = null;

export const adsConfigured = () => ADS.enabled && /^ca-pub-\d{10,20}$/.test(ADS.client);

/** Inserts adsbygoogle.js once. */
export function loadAdScript() {
  if (!adsConfigured() || typeof document === 'undefined') return Promise.resolve(false);
  if (loading) return loading;
  window.adsbygoogle = window.adsbygoogle || [];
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
        if (ADS.gameAds) window.adConfig({ preloadAdBreaks: 'on', sound: 'on' });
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

/** The games go quiet while a full-screen ad plays (AudioManager and the bubble game listen). */
const quiet = (on) => window.dispatchEvent(new CustomEvent('asmr-ad', { detail: { on } }));

/** A full-screen ad at a natural break. Resolves when it is over (or there was none). */
export async function showInterstitial(name = 'next-customer') {
  if (!ADS.gameAds || !(await loadAdScript()) || typeof window.adBreak !== 'function') return false;
  return new Promise((resolve) => {
    let done = false;
    let timer = 0;
    const finish = (v) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(v);
    };
    // no answer from Google: carry on. Once an ad has started, wait for it to close.
    timer = setTimeout(() => finish(false), 4000);
    window.adBreak({
      type: 'next',
      name,
      beforeAd: () => {
        clearTimeout(timer);
        quiet(true);
      },
      afterAd: () => quiet(false),
      adBreakDone: (info) => finish(info?.breakStatus === 'viewed'),
    });
  });
}

/**
 * Asks for a rewarded ad. Calls onReady(show) when one is ready to show; show() plays it.
 * Resolves true only when the provider reports the ad was watched to the end.
 */
export async function prepareRewarded(name, onReady) {
  if (!ADS.gameAds || !(await loadAdScript()) || typeof window.adBreak !== 'function') return false;
  return new Promise((resolve) => {
    let viewed = false;
    window.adBreak({
      type: 'reward',
      name,
      beforeAd: () => quiet(true),
      afterAd: () => quiet(false),
      beforeReward: (showAdFn) => onReady?.(showAdFn),
      adViewed: () => { viewed = true; },
      adDismissed: () => { viewed = false; },
      adBreakDone: () => resolve(viewed),
    });
  });
}
