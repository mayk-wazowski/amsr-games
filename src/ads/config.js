// Google AdSense settings: the one place to turn ads on.
//
// 1. Paste your publisher id (from AdSense > Account > Account information) into `client`.
// 2. Make four ad units in AdSense (Ads > By ad unit > Display ads) and paste each one's
//    "data-ad-slot" number into `units`. Several places share a unit, which Google allows.
// 3. Set `gameAds` to true only after Google approves the site for H5 Games Ads.
//
// Until `client` is set, every spot stays hidden (it takes no space) and no ad script loads.
// Nothing here ever shows a fake ad. Ads never show while someone is popping or cleaning.
// The admin login never gets ads, on any page (src/services/admin.js). Use useAdmin() in a component that
// asks slotReady or h5Ready, so it draws again once we know who is signed in.
// Auto ads are switched on in AdSense, not here. Exclude every game's address there, or
// Google may put an ad over a treatment (see README, "Turning on ads").

import { adsAllowed } from '../services/admin.js';

export const ADS = {
  enabled: true,
  client: '', // e.g. 'ca-pub-1234567890123456'
  // Full-screen and reward ads. They need Google's separate H5 Games Ads approval.
  gameAds: false,
  // Shows Google's test ads while you build. Set to false before going live.
  testMode: false,

  units: {
    home: '',
    homeSide: '',
    results: '',
    menus: '',
  },

  placements: {
    // homepage: one banner, plus a tall one at the side on computers. Start light: a page with more
    // ads than games is refused by Google and scares players off. Switch the others on later, one by one.
    hubTop: { on: false, unit: 'home', label: 'Homepage, above the games' },
    hubMiddle: { on: true, unit: 'home', label: 'Homepage, under "Coming soon"' },
    hubBottom: { on: false, unit: 'home', label: 'Homepage, at the end' },
    hubSidebar: { on: true, unit: 'homeSide', label: 'Homepage side column, computers only' },
    // results screen of Pore, Ear and Smile Perfect: one banner, well away from the buttons
    resultsMiddle: { on: false, unit: 'results', label: 'Results, between the score and the details' },
    results: { on: true, unit: 'results', label: 'Results, well below the buttons' },
    resultsBottom: { on: false, unit: 'results', label: 'Results, under "More games"' },
    // Pore Perfect's long screens: three banners each
    shop: { on: true, unit: 'menus', label: 'Shop, top' },
    shopMiddle: { on: true, unit: 'menus', label: 'Shop, halfway down the tools' },
    shopBottom: { on: true, unit: 'menus', label: 'Shop, at the end' },
    profile: { on: true, unit: 'menus', label: 'Profile, top' },
    leaderboard: { on: true, unit: 'menus', label: 'Profile, above the leaderboard' },
    profileBottom: { on: true, unit: 'menus', label: 'Profile, at the end' },
    // short screens: one each. Google does not allow more ads than content.
    picker: { on: true, unit: 'menus', label: 'Pore Perfect customer picker and Pop Perfect sheet picker, at the end' },
    clinic: { on: true, unit: 'menus', label: 'Clinic decorating, at the end' },
    // full-screen ad between customers, at a natural break
    interstitial: { on: true, everyRounds: 3, label: 'Full-screen ad between customers, every 3 rounds, skippable' },
    // rewarded ads: the player chooses to watch, and gets the reward only when the ad finishes
    rewardedDoubleCoins: { on: true, label: 'Watch an ad to double your coins (results screen)' },
    rewardedDailyBonus: { on: true, label: 'Watch an ad for bonus daily coins (daily screen)' },
    rewardedOutfitTrial: { on: true, label: 'Watch an ad to try every holiday outfit for a day' },
    rewardedToolUpgrade: { on: true, label: 'Watch an ad for a free tool upgrade (shop, once a day)' },
  },
};

const hasClient = () => !!(adsAllowed() && ADS.enabled && /^ca-pub-\d{10,20}$/.test(ADS.client));

/** The AdSense ad unit number a banner uses. */
export const slotId = (name) => ADS.units[ADS.placements[name]?.unit] || '';

/** True when a banner should render: ads on, publisher id set, placement on with a unit number. */
export function slotReady(name) {
  return hasClient() && !!ADS.placements[name]?.on && !!slotId(name);
}

/** True when the H5 games ads (interstitial / rewarded) may be asked for. */
export function h5Ready(name) {
  return hasClient() && ADS.gameAds && !!ADS.placements[name]?.on;
}
