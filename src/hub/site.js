// Site settings for the game hub. The site name appears in one place: here.
const ENV = (typeof import.meta !== 'undefined' && import.meta.env) || {};
export const SITE = {
  name: 'ASMR Games',
  tagline: 'Calm, satisfying games you play in your browser. Free, no download.',
  // Shown on the Contact and Privacy pages. Use an address you check (AdSense reviewers look for one).
  contactEmail: '',
  // Your domain, used in the privacy policy (for example 'asmrgames.com').
  domain: '',
  owner: 'the site owner',
  policyUpdated: '2026-12-22',
  // Sign-in shows only when an account server is hosted: set VITE_ACCOUNTS=on (or VITE_API_URL) for the build. Always on in `npm run dev`.
  accounts: Boolean(ENV.DEV || ENV.VITE_ACCOUNTS === 'on' || ENV.VITE_API_URL),
};
