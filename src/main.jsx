import './extras/older.js';
import { StrictMode, Suspense, lazy } from 'react';
import '@fontsource/bagel-fat-one/latin.css';
import '@fontsource-variable/nunito/index.css';
import { createRoot } from 'react-dom/client';
import ErrorScreen from './components/ErrorScreen.jsx';
import Hub from './hub/Hub.jsx';
import { Privacy, About, Contact } from './hub/Pages.jsx';
import { findGameByPath } from './hub/games.js';
import { notePlayed } from './extras/played.js';
import { STREAM as ON_STREAM } from './extras/prefs.js';
import { steadyFiles } from './extras/steady.js';
import { ADMIN_POSSIBLE, canStream, useAdmin } from './services/admin.js';

// Routes: "/" is the game hub (no 3D code), "/privacy", "/about", "/contact" are plain
// pages, and each game lives on its own path (see src/hub/games.js), loaded only there.
// "/stream" is the Live round laid out for streaming from a computer ("/stream/tall" in phone shape) and "/control"
// the streamer's own page beside it: open to anyone on that computer, and to the admin login anywhere else. "/admin" exists only where an account server can answer.
// (A page that can't have its own addresses, such as a private test page, names the route itself.)
const path = (window.__route || window.location.pathname).replace(/\/+$/, '') || '/';
const PAGES = { '/': Hub, '/privacy': Privacy, '/about': About, '/contact': Contact };

function NotFound() {
  return (
    <div style={{ font: '16px system-ui', padding: 40, color: '#eaf4f1', background: '#0d1715', minHeight: '100vh' }}>
      <h1>Page not found</h1>
      <a href="/" style={{ color: '#8fe3cf' }}>
        Back to all games
      </a>
    </div>
  );
}

function GameLoading() {
  return (
    <div style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', background: '#0f1a1c', color: '#cfe8e1', font: '600 15px system-ui' }}>
      Loading…
    </div>
  );
}

const StreamPage = lazy(() => import('./live/Stage.jsx'));
const ControlPage = lazy(() => import('./live/Control.jsx'));
const STREAM = { '/stream': <StreamPage />, '/stream/tall': <StreamPage tall />, '/control': <ControlPage /> };
function Stream() {
  const who = useAdmin();
  if (canStream(who)) return STREAM[path];
  return who.known ? <NotFound /> : <GameLoading />;
}
if (ADMIN_POSSIBLE) PAGES['/admin'] = lazy(() => import('./hub/Admin.jsx'));

if (!ON_STREAM) steadyFiles(); // (a stream has files on its own computer)

const game = findGameByPath(path);
if (game) {
  try {
    localStorage.setItem('asmrgames.last', game.id); // the home page offers it again
  } catch {
    /* optional */
  }
  notePlayed(game.id);
}
// two fingers on the trackpad zoom the face (CameraController.jsx), never the page around it that viewers see
if (path.startsWith('/stream')) window.addEventListener('wheel', (e) => e.ctrlKey && e.preventDefault(), { passive: false });
const Page = game ? lazy(game.load) : STREAM[path] ? Stream : PAGES[path] || NotFound;

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorScreen atHome={path === '/'}>
      <Suspense fallback={<GameLoading />}>
        <Page />
      </Suspense>
    </ErrorScreen>
  </StrictMode>
);
