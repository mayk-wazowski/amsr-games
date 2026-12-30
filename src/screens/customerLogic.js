// Pure helpers for customer lists. They read whatever the progression profile provides.
export function completedStars(profile, id) {
  const b = profile?.best?.[id] ?? profile?.customerProgress?.[id]?.stars ?? profile?.customers?.[id]?.stars;
  return typeof b === 'number' ? b : b?.stars ?? 0;
}

export function isCustomerUnlocked(c, profile) {
  if (!c) return false;
  // The progression service already knows the rules (and the server checks them).
  if (Array.isArray(profile?.unlockedCustomers)) return profile.unlockedCustomers.includes(c.id);
  const u = c.unlock || {};
  if (u.type === 'start') return true;
  const level = profile?.level || 1;
  if (u.level != null && level < u.level) return false;
  if (u.after && !completedStars(profile, u.after)) return false;
  if (u.afterCustomer && !completedStars(profile, u.afterCustomer)) return false;
  return true;
}

export function unlockText(c) {
  const u = c?.unlock || {};
  if (u.type === 'level') return `Reach level ${u.level}`;
  if (u.type === 'customer') return `Earn ${u.minStars || 1} star${(u.minStars || 1) > 1 ? 's' : ''} with ${u.customerName || u.customerId}`;
  if (c?.eventOnly) return 'Visits during a weekly event';
  const parts = [];
  if (u.level) parts.push(`Reach level ${u.level}`);
  if (u.after || u.afterCustomer) parts.push('finish the previous customer');
  if (u.text) return u.text;
  return parts.length ? parts.join(' and ') : 'Keep playing to unlock';
}

export function nextCampaignCustomer(customers, profile) {
  const ordered = [...customers].filter((c) => !c.eventOnly).sort((a, b) => (a.campaignOrder ?? 99) - (b.campaignOrder ?? 99));
  const unlocked = ordered.filter((c) => isCustomerUnlocked(c, profile) && !c.sandboxOnly);
  return unlocked.find((c) => !completedStars(profile, c.id)) || unlocked[unlocked.length - 1] || customers[0];
}

/** "Maya" of "Maya Santos"; "The back" stays whole. */
export const firstName = (name) => (/^the\s/i.test(name || '') ? name : (name || '').split(' ')[0]);

export const totalBlemishes = (c) => (c?.conditions || []).reduce((a, x) => a + (x.count || 1), 0);

export const rewardOf = (c) => ({
  coins: c?.rewards?.coins ?? c?.reward?.coins ?? 0,
  xp: c?.rewards?.xp ?? c?.reward?.xp ?? 0,
});
