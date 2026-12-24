// Loads Google's ad script once and wires up the H5 games ads API (adBreak / adConfig)
// used for full-screen and rewarded ads. Google's own consent message (AdSense > Privacy &
// messaging) comes with this script and asks players where the law needs it.

import { ADS } from './config.js';
import { adsAllowed } from '../services/admin.js';

let loading = null;

export const adsConfigured = () => adsAllowed() && ADS.enabled && /^ca-pub-\d{10,20}$/.test(ADS.client);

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

const AD_LIMIT = 180000; // an ad that never reports back is treated as over after this long

/** The games go quiet while a full-screen ad plays (AudioManager and the bubble game listen). */
let hushed = false;
const quiet = (on) => {
  if (on === hushed) return;
  hushed = on;
  window.dispatchEvent(new CustomEvent('asmr-ad', { detail: { on } }));
};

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
      quiet(false); // whatever Google did or didn't report, the sound comes back
      resolve(v);
    };
    // no answer from Google: carry on. Once an ad has started, wait for it to close.
    timer = setTimeout(() => finish(false), 4000);
    try {
      window.adBreak({
        type: 'next',
        name,
        beforeAd: () => {
          if (done) return;
          clearTimeout(timer);
          timer = setTimeout(() => finish(false), AD_LIMIT);
          quiet(true);
        },
        afterAd: () => quiet(false),
        adBreakDone: (info) => finish(info?.breakStatus === 'viewed'),
      });
    } catch {
      finish(false);
    }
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
    let done = false;
    let timer = 0;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      quiet(false);
      resolve(viewed);
    };
    try {
      window.adBreak({
        type: 'reward',
        name,
        beforeAd: () => quiet(true),
        afterAd: () => quiet(false),
        beforeReward: (showAdFn) => onReady?.(() => {
          timer = setTimeout(finish, AD_LIMIT);
          showAdFn();
        }),
        adViewed: () => { viewed = true; },
        adDismissed: () => { viewed = false; },
        adBreakDone: finish,
      });
    } catch {
      finish();
    }
  });
}
