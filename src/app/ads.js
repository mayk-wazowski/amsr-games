// Rewarded-ad hook (Phase 9). DISABLED: no ad provider is set up in this build.
// Rules from the roadmap: never interrupt a treatment, never force an ad, never
// fake a completed ad, grant rewards only after the provider confirms completion
// (server-side), and hide every ad button when the provider is unavailable.
export const ADS_ENABLED = false;

export function adsAvailable() {
  return ADS_ENABLED && typeof window !== 'undefined' && !!window.__PORE_PERFECT_AD_PROVIDER__;
}

/** Ask the provider to show a rewarded ad. Resolves { completed, token } from the provider only. */
export async function showRewardedAd(placement) {
  if (!adsAvailable()) return { completed: false, reason: 'unavailable' };
  return window.__PORE_PERFECT_AD_PROVIDER__.showRewarded(placement);
}
