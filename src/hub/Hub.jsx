import { useEffect, useState } from 'react';
import { SITE } from './site.js';
import { GAMES } from './games.js';
import PopBubbles from './PopBubbles.jsx';
import AdSlot from '../ads/AdSlot.jsx';
import { slotReady } from '../ads/config.js';
import { getSession } from '../services/auth.js';
import { useAdmin } from '../services/admin.js';
import { TodayRow } from '../extras/Daily.jsx';
import './hub.css';

const asset = (u) => (u ? (import.meta.env.BASE_URL || '/') + u.replace(/^\//, '') : u);

function AccountChip() {
  const [user, setUser] = useState(null);
  useEffect(() => {
    let live = true;
    Promise.resolve(getSession?.())
      .then((s) => live && setUser(s?.user?.username || s?.username || null))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return (
    <a className="hub-account" href="/pore-perfect?screen=profile">
      {user ? `Signed in as ${user}` : 'Sign in'}
    </a>
  );
}

export function HubShell({ children }) {
  const { admin } = useAdmin();
  useEffect(() => {
    document.body.classList.add('hub-body');
    return () => document.body.classList.remove('hub-body');
  }, []);
  return (
    <div className="hub">
      <header className="hub-header">
        <a className="hub-logo" href="/">
          <span className="hub-mark" />
          {SITE.name}
        </a>
        <nav className="hub-nav">
          <a href="/">Games</a>
          <a href="/about">About</a>
          {admin && <a href="/admin">Admin</a>}
          {SITE.accounts && <AccountChip />}
        </nav>
      </header>
      {children}
      <footer className="hub-footer">
        <span>
          © {new Date().getFullYear()} {SITE.name}
        </span>
        <a href="/privacy">Privacy policy</a>
        <a href="/about">About</a>
        <a href="/contact">Contact</a>
      </footer>
    </div>
  );
}

const lastGame = () => {
  try {
    return localStorage.getItem('asmrgames.last');
  } catch {
    return null;
  }
};

function GameCard({ g, first, last }) {
  return (
    <a className="hub-card" href={g.path} style={{ background: g.color }} onMouseEnter={() => g.load?.()} onTouchStart={() => g.load?.()}>
      <div className="hub-cover">
        <img src={asset(g.cover)} alt="" loading={first ? 'eager' : 'lazy'} fetchPriority={first ? 'high' : undefined} width="960" height="600" />
      </div>
      <div className="hub-card-body">
        <h2>{g.title}</h2>
        <p>{g.tagline}</p>
        <span className="hub-play">{last ? 'Play again' : 'Play'}</span>
      </div>
    </a>
  );
}

function SoonTile({ g }) {
  const art = g.art || { from: '#c9f2b8', to: '#f7e48f', emoji: '✨' };
  return (
    <li className="hub-soon" style={{ background: art.from }}>
      <span className="hub-soon-emoji" aria-hidden="true">{art.emoji}</span>
      <h3>{g.title}</h3>
    </li>
  );
}

export default function Hub() {
  useEffect(() => {
    document.title = `${SITE.name} · Free relaxing browser games`;
    // warm up the first game in the background once the page is idle; phones wait for a touch, to save data
    if (navigator.connection?.saveData || window.matchMedia?.('(pointer: coarse)').matches) return;
    const idle = window.requestIdleCallback || ((f) => setTimeout(f, 1500));
    idle(() => GAMES.find((g) => g.status === 'live')?.load?.());
  }, []);
  useAdmin();
  const sidebar = slotReady('hubSidebar'); // no ad, no empty column
  const last = lastGame();
  const soon = GAMES.filter((g) => g.status !== 'live');
  const cells = GAMES.filter((g) => g.status === 'live').map((g, i) => <GameCard key={g.id} g={g} first={i === 0} last={g.id === last} />);
  return (
    <HubShell>
      <AdSlot placement="hubTop" variant="wide" className="hub-top-ad" />
      <main className={`hub-main ${sidebar ? '' : 'no-side'}`}>
        <section className="hub-content">
          <div className="hub-hero">
            <h1>Choose a game</h1>
            <p>{SITE.tagline}</p>
          </div>
          {last && <TodayRow />}
          <div className="hub-grid">{cells}</div>
          {!last && <TodayRow /> /* somebody new chooses a game first */}
          <PopBubbles />
          {soon.length > 0 && (
            <>
              <h2 className="hub-soon-title">Coming soon</h2>
              <ul className="hub-soon-grid">
                {soon.map((g) => (
                  <SoonTile key={g.id} g={g} />
                ))}
              </ul>
            </>
          )}
          <AdSlot placement="hubMiddle" className="ad-spaced" />
          <section className="hub-about">
            <h2>Slow down and play</h2>
            <p>
              Every game here is built around small, satisfying moments: a pop, a peel, a clean swipe. Sessions are short, nothing is timed unless you
              want it to be, and everything runs in your browser on a phone, tablet or computer. Headphones make the sounds even better.
            </p>
            <p>
              {SITE.accounts
                ? 'Your progress saves on this device. Create a free account to keep it across devices and show up on the weekly leaderboard.'
                : 'Your progress saves on this device, so you can pick up right where you left off.'}
            </p>
          </section>
          <AdSlot placement="hubBottom" className="ad-spaced" />
        </section>
        {sidebar && (
          <aside className="hub-side">
            <AdSlot placement="hubSidebar" variant="sidebar" />
          </aside>
        )}
      </main>
    </HubShell>
  );
}
