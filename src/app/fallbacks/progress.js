// Local-only save used until the PROGRESSION thread's src/services/progress.js exists.
const KEY = 'poreperfect.fallback.profile.v1';
const base = () => ({
  username: null,
  coins: 100,
  xp: 0,
  level: 1,
  unlockedTools: ['towel', 'extractor', 'vacuum', 'brush', 'cleanser', 'serum'],
  unlockedCustomers: ['maya'],
  owned: ['theme_mint'],
  equipped: { theme: 'theme_mint', decorations: ['deco_plant', 'deco_shelf'] },
  history: [],
  best: {},
  settings: null,
});
const read = () => {
  try {
    return { ...base(), ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return base();
  }
};
const write = (p) => localStorage.setItem(KEY, JSON.stringify(p));
const levelFor = (xp) => 1 + Math.floor(Math.sqrt(xp / 50));

export async function loadProfile() {
  return read();
}
export async function saveTreatmentResult(r) {
  const p = read();
  const score = Math.round(r.score ?? 0);
  const stars = score >= 90 ? 3 : score >= 70 ? 2 : score >= 40 ? 1 : 0;
  const coins = r.sandbox ? 0 : Math.round((r.rewards?.coins ?? 50) * (0.4 + stars * 0.2));
  const xp = r.sandbox ? 0 : Math.round((r.rewards?.xp ?? 30) * (0.5 + stars * 0.17));
  p.coins += coins;
  p.xp += xp;
  p.level = levelFor(p.xp);
  p.history = [{ customerId: r.customerId, score, stars, at: Date.now() }, ...p.history].slice(0, 30);
  p.best[r.customerId] = Math.max(p.best[r.customerId] || 0, stars);
  write(p);
  return { coins, xp, level: p.level, stars, totalCoins: p.coins, totalXp: p.xp };
}
export async function getShopItems() {
  return [];
}
export async function purchase() {
  throw new Error('Shop is not available in this build yet.');
}
export async function equip(itemId, slot) {
  const p = read();
  if (slot === 'theme' || itemId.startsWith('theme_')) p.equipped.theme = itemId;
  else {
    const set = new Set(p.equipped.decorations);
    set.has(itemId) ? set.delete(itemId) : set.add(itemId);
    p.equipped.decorations = [...set];
  }
  write(p);
  return p;
}
export async function getDailyChallenge() {
  return null;
}
export async function getAchievements() {
  return [];
}
export async function getHistory() {
  return read().history;
}
export async function saveSettings(s) {
  const p = read();
  p.settings = s;
  write(p);
}
export async function resetProgress() {
  localStorage.removeItem(KEY);
  return read();
}
