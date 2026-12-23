// Every game on the hub, in the order the homepage shows them.
//
// To add a game:
//   1. Put its code in its own folder (for example src/games/soap/) with a default React
//      component, and keep its 3D or heavy code inside that folder.
//   2. Add an entry below with status 'live', a path such as '/soap-cutting', and
//      load: () => import('../games/soap/App.jsx'). The hub only loads that code when
//      someone opens the game, so the homepage stays fast.
//   3. Add a cover image to public/assets/hub/ (16:10, about 960x600, .webp or .jpg).
//   4. If your host needs it, add the path to public/_redirects and vercel.json
//      (the account server already sends every page to the app).
//
// status: 'live' shows a Play button; 'soon' shows a "Coming soon" badge and no button.

export const GAMES = [
  {
    id: 'pore-perfect',
    title: 'Pore Perfect',
    tagline: 'Pop, squeeze, peel and clean in a relaxing 3D skincare clinic.',
    path: '/pore-perfect',
    cover: '/assets/hub/pore-perfect.jpg',
    tags: ['3D', 'Skincare', 'ASMR'],
    status: 'live',
    load: () => import('../app/GameRoute.jsx'),
  },
  {
    id: 'ear-perfect',
    title: 'Ear Perfect',
    tagline: 'Send in a tiny ear camera, soften the wax and slowly pull it all out.',
    path: '/ear-perfect',
    cover: '/assets/hub/ear-perfect.jpg',
    tags: ['3D', 'Ear cleaning', 'ASMR'],
    status: 'live',
    load: () => import('../games/ear/EarGame.jsx'),
  },
  {
    id: 'smile-perfect',
    title: 'Smile Perfect',
    tagline: 'Crack off crunchy tartar, polish away the stains and make every tooth shine.',
    path: '/smile-perfect',
    cover: '/assets/hub/smile-perfect.jpg',
    tags: ['3D', 'Teeth cleaning', 'ASMR'],
    status: 'live',
    load: () => import('../games/smile/SmileGame.jsx'),
  },
  {
    id: 'soap-cutting',
    title: 'Soap Cutting',
    tagline: 'Slice crunchy soap cubes and starch blocks into satisfying flakes.',
    path: '/soap-cutting',
    cover: null,
    art: { from: '#f6c1d5', to: '#a7d8f0', emoji: '🧼' },
    tags: ['Cutting', 'ASMR'],
    status: 'soon',
  },
  {
    id: 'slime-studio',
    title: 'Slime Studio',
    tagline: 'Stretch, poke and mix glossy slime with glitter and foam beads.',
    path: '/slime-studio',
    cover: null,
    art: { from: '#c9f2b8', to: '#f7e48f', emoji: '🫧' },
    tags: ['Slime', 'ASMR'],
    status: 'soon',
  },
];

export const findGameByPath = (path) => GAMES.find((g) => g.status === 'live' && (path === g.path || path.startsWith(`${g.path}/`))) || null;
