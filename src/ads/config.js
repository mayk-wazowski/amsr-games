// Google AdSense settings: the one place to turn ads on.
//
// 1. Paste your publisher id (from AdSense > Account > Account information) into `client`.
// 2. For each placement, create an ad unit in AdSense (Ads > By ad unit > Display ads),
//    copy its "data-ad-slot" number and paste it into that placement's `slot`.
// 3. Rebuild (npm run build) and upload the dist folder.
//
// Until `client` is set, every slot stays hidden (it takes no space) and no ad script loads.
// Nothing here ever shows a fake ad.
//
// Every placement has its own `on` switch. All are on, at the most Google's policies allow
// (see README, "Turning on ads"). If AdSense flags a page, turn the listed ones down first.
// Ads never show while a face is being treated.

export const ADS = {
  enabled: true,
  client: '', // e.g. 'ca-pub-1234567890123456'
  // Let Google add extra ads where it thinks they fit (Auto ads). Turn it on in your
  // AdSense account too (Ads > By site > Auto ads). Your own slots still show.
  autoAds: true,
  // Shows Google's test ads while you build. Set to false before going live.
  testMode: false,

  placements: {
    // game hub (homepage)
    hubTop: { on: true, slot: '', label: 'Top banner on the homepage' },
    hubSidebar: { on: true, slot: '', label: 'Sidebar on the homepage (stacks below on phones)' },
    hubInFeed: { on: true, slot: '', every: 3, label: 'Ad cards between game cards, after every 3 cards' },
    stickyAnchor: { on: true, slot: '', label: 'Bottom banner on the homepage and menus; players can close it' },
    // game screens (never during a treatment)
    loading: { on: true, slot: '', label: 'Loading screen banner' },
    results: { on: true, slot: '', label: 'Results screen banner, below the before/after photo' },
    picker: { on: true, slot: '', label: 'Banner on the customer and character picker' },
    shop: { on: true, slot: '', label: 'Banner in the shop' },
    clinic: { on: true, slot: '', label: 'Banner on the clinic decorating screen' },
    profile: { on: true, slot: '', label: 'Banner on the profile screen' },
    leaderboard: { on: true, slot: '', label: 'Banner above the leaderboard' },
    // full-screen ad between customers, at a natural break (Google's H5 games ads)
    interstitial: { on: true, everyRounds: 3, label: 'Full-screen ad between customers, every 3 rounds, skippable' },
    // rewarded ads: the player chooses to watch, and gets the reward only when the ad finishes
    rewardedDoubleCoins: { on: true, label: 'Watch an ad to double your coins (results screen)' },
    rewardedDailyBonus: { on: true, label: 'Watch an ad for bonus daily coins (daily screen)' },
    rewardedOutfitTrial: { on: true, label: 'Watch an ad to try every holiday outfit for a day' },
    rewardedToolUpgrade: { on: true, label: 'Watch an ad for a free tool upgrade (shop, once a day)' },
  },
};

/** True when a display slot should render: ads on, publisher id set, placement on with a slot id. */
export function slotReady(name) {
  const p = ADS.placements[name];
  return !!(ADS.enabled && /^ca-pub-\d{10,20}$/.test(ADS.client) && p?.on && p.slot);
}

/** True when the H5 games ads (interstitial / rewarded) may be asked for. */
export function h5Ready(name) {
  const p = ADS.placements[name];
  return !!(ADS.enabled && /^ca-pub-\d{10,20}$/.test(ADS.client) && p?.on);
}
