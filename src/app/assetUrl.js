// Public asset paths work from any folder: '/assets/x' and 'assets/x' both become BASE + 'assets/x'.
const BASE = import.meta.env.BASE_URL || '/';
export const assetUrl = (u) => {
  if (!u) return u;
  if (/^(https?:|data:|blob:|\/\/)/.test(u)) return u;
  return BASE + u.replace(/^\.?\//, '');
};
