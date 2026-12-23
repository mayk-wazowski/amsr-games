// XP and level curve. Pure functions shared by the browser and the server.
//
// XP needed to go from level L to L+1 = 80 + 40 * (L - 1)
//   L1->2: 80, L2->3: 120, L3->4: 160, L4->5: 200 ...
// Cumulative XP to reach level L = 20 * (L - 1) * (L + 2)
//   L2: 80, L3: 200, L4: 360, L5: 560, L6: 800, L10: 2160, L30: 17360

export const MAX_LEVEL = 30;

export function xpToNext(level) {
  return 80 + 40 * (level - 1);
}

export function totalXpForLevel(level) {
  const l = Math.max(1, Math.min(MAX_LEVEL, Math.floor(level)));
  return 20 * (l - 1) * (l + 2);
}

export function levelForXp(xp) {
  const x = Math.max(0, Math.floor(Number(xp) || 0));
  let level = 1;
  while (level < MAX_LEVEL && x >= totalXpForLevel(level + 1)) level += 1;
  return level;
}

/** For progress bars: { level, xpIntoLevel, xpForLevel, ratio, isMax } */
export function levelProgress(xp) {
  const level = levelForXp(xp);
  if (level >= MAX_LEVEL) return { level, xpIntoLevel: 0, xpForLevel: 0, ratio: 1, isMax: true };
  const start = totalXpForLevel(level);
  const need = xpToNext(level);
  const into = Math.max(0, Math.floor(xp) - start);
  return { level, xpIntoLevel: into, xpForLevel: need, ratio: Math.min(1, into / need), isMax: false };
}
