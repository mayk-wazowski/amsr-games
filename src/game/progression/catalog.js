// Progression catalog: tool unlocks and upgrades, clinic shop items, achievements.
// Pure data shared by the browser and the server. Prices live here only, so the
// server always charges what this file says, whatever a client sends.

// ---------------------------------------------------------------- tools
// Level at which each tool unlocks for free. TREATMENT's TOOLS[].unlockLevel is
// shown in the UI; for a tool listed in both, the server goes by this table.
// A tool missing from this table unlocks at its own TOOLS[].unlockLevel (default 1).
export const TOOL_UNLOCKS = {
  towel: 1,
  extractor: 1,
  vacuum: 1,
  brush: 1,
  cleanser: 1,
  serum: 1,
  tweezers: 1,
  swabs: 1,
  strip: 1,
  mask: 1,
  patch: 1,
  lancet: 1,
  spatula: 1,
  cotton: 1,
  needle: 1,
  // add new tools here with the level they unlock at (ids must match src/game/data/tools.js)
};

// Upgrades: each level costs coins and gives a small, forgiving bonus.
// speed: interactions finish faster (multiplier on hold/drag time needed).
// forgiveness: extra tolerance before an action counts as a mistake (0..1).
export const TOOL_UPGRADE_LEVELS = [
  { level: 1, cost: 150, speed: 1.1, forgiveness: 0.1, label: 'Polished' },
  { level: 2, cost: 400, speed: 1.2, forgiveness: 0.2, label: 'Pro grade' },
  { level: 3, cost: 900, speed: 1.35, forgiveness: 0.3, label: 'Master' },
];
export const MAX_TOOL_UPGRADE = TOOL_UPGRADE_LEVELS.length;

/** Gameplay modifiers for a tool at an upgrade level (0 = not upgraded). */
export function toolModifiers(upgradeLevel = 0) {
  const row = TOOL_UPGRADE_LEVELS[Math.min(upgradeLevel, MAX_TOOL_UPGRADE) - 1];
  return row ? { speed: row.speed, forgiveness: row.forgiveness, label: row.label } : { speed: 1, forgiveness: 0, label: 'Standard' };
}

// ---------------------------------------------------------------- clinic shop
// Ids match CORE's src/game/scene/clinicThemes.js (CLINIC_THEMES, DECORATIONS).
// slot 'theme' holds one item; slot 'decorations' holds any number.
export const SHOP_ITEMS = [
  { id: 'theme_mint', slot: 'theme', name: 'Mint Spa', desc: 'Fresh mint walls and soft daylight.', price: 0, unlockLevel: 1, starter: true },
  { id: 'theme_rose', slot: 'theme', name: 'Rose Quartz', desc: 'Warm blush tones and golden lamps.', price: 300, unlockLevel: 2 },
  { id: 'theme_sakura', slot: 'theme', name: 'Sakura Studio', desc: 'Cherry blossom prints and paper lanterns.', price: 600, unlockLevel: 4 },
  { id: 'theme_marble', slot: 'theme', name: 'Marble Suite', desc: 'Polished marble and brass trim.', price: 900, unlockLevel: 6 },
  { id: 'theme_midnight', slot: 'theme', name: 'Midnight Lounge', desc: 'Deep blue walls and moody accent light.', price: 1200, unlockLevel: 8 },
  { id: 'deco_plant', slot: 'decorations', name: 'Monstera Plant', desc: 'A big leafy friend in the corner.', price: 0, unlockLevel: 1, starter: true },
  { id: 'deco_shelf', slot: 'decorations', name: 'Tool Shelf', desc: 'Neat storage for your tools and towels.', price: 0, unlockLevel: 1, starter: true },
  { id: 'deco_candles', slot: 'decorations', name: 'Spa Candles', desc: 'A cluster of flickering candles.', price: 150, unlockLevel: 1 },
  { id: 'deco_art', slot: 'decorations', name: 'Wall Art', desc: 'Calming framed prints above the bed.', price: 250, unlockLevel: 2 },
  { id: 'deco_ringlight', slot: 'decorations', name: 'Ring Light', desc: 'Studio light for perfect close-ups.', price: 400, unlockLevel: 3 },
  { id: 'deco_neon', slot: 'decorations', name: 'Neon Sign', desc: 'A glowing "glow up" neon sign.', price: 700, unlockLevel: 5 },
];
export const SHOP_BY_ID = Object.fromEntries(SHOP_ITEMS.map((i) => [i.id, i]));
export const STARTER_ITEMS = SHOP_ITEMS.filter((i) => i.starter).map((i) => i.id);
export const MAX_DECORATIONS_EQUIPPED = 6;

// ---------------------------------------------------------------- achievements
// test(state) reads only the saved profile state (see state.js), so the server can
// re-check every achievement itself. Coins are granted once, when first earned.
export const ACHIEVEMENTS = [
  { id: 'first_glow', name: 'First Glow', desc: 'Finish your first treatment.', coins: 25, test: (s) => s.stats.treatments >= 1 },
  { id: 'three_stars', name: 'Star Treatment', desc: 'Earn 3 stars on any customer.', coins: 50, test: (s) => s.stats.threeStars >= 1 },
  { id: 'flawless', name: 'Steady Hands', desc: 'Finish a treatment with no mistakes.', coins: 50, test: (s) => s.stats.flawless >= 1 },
  { id: 'regulars_5', name: 'Word of Mouth', desc: 'Finish 5 treatments.', coins: 60, test: (s) => s.stats.treatments >= 5 },
  { id: 'regulars_25', name: 'Booked Solid', desc: 'Finish 25 treatments.', coins: 150, test: (s) => s.stats.treatments >= 25 },
  { id: 'blemish_50', name: 'Pore Patrol', desc: 'Clear 50 blemishes.', coins: 75, test: (s) => s.stats.blemishes >= 50 },
  { id: 'blemish_250', name: 'Extraction Expert', desc: 'Clear 250 blemishes.', coins: 200, test: (s) => s.stats.blemishes >= 250 },
  { id: 'gold_1', name: 'Gold Standard', desc: 'Win a gold medal.', coins: 100, test: (s) => Object.values(s.customers).some((c) => c.medal === 'gold') },
  { id: 'campaign_half', name: 'Rising Clinic', desc: 'Complete 5 campaign customers.', coins: 120, test: (s, ctx) => ctx.campaignCleared >= 5 },
  { id: 'campaign_all', name: 'Pore Perfect', desc: 'Complete every campaign customer.', coins: 300, test: (s, ctx) => ctx.campaignCleared >= ctx.campaignTotal },
  { id: 'all_gold', name: 'Hall of Fame', desc: 'Gold medals on every campaign customer.', coins: 500, test: (s, ctx) => ctx.campaignGold >= ctx.campaignTotal },
  { id: 'decorator', name: 'Interior Designer', desc: 'Buy a clinic item.', coins: 30, test: (s) => s.clinic.owned.length > STARTER_ITEMS.length },
  { id: 'upgrader', name: 'Tool Tinkerer', desc: 'Upgrade a tool.', coins: 30, test: (s) => Object.values(s.tools.upgrades).some((v) => v > 0) },
  { id: 'level_5', name: 'Licensed Pro', desc: 'Reach level 5.', coins: 100, test: (s) => s.level >= 5 },
  { id: 'level_10', name: 'Clinic Legend', desc: 'Reach level 10.', coins: 250, test: (s) => s.level >= 10 },
  { id: 'daily_3', name: 'Creature of Habit', desc: 'Claim 3 daily challenges.', coins: 60, test: (s) => s.stats.dailyClaims >= 3 },
  { id: 'event_1', name: 'Special Guest', desc: 'Treat a weekly event customer.', coins: 75, test: (s) => s.stats.eventTreatments >= 1 },
];
export const ACHIEVEMENTS_BY_ID = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));
