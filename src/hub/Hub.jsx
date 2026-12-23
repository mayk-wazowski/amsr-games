import { useEffect, useState } from 'react';
import { SITE } from './site.js';
import { GAMES } from './games.js';
import AdSlot from '../ads/AdSlot.jsx';
import StickyAnchor from '../ads/StickyAnchor.jsx';
import { ADS, slotReady } from '../ads/config.js';
import { getSession } from '../services/auth.js';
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
          <AccountChip />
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
      <StickyAnchor />
    </div>
  );
}

function GameCard({ g }) {
  const live = g.status === 'live';
  const art = g.art || { from: '#2c5b52', to: '#7fe0c4', emoji: '✨' };
  const inner = (
    <>
      <div className="hub-cover" style={g.cover ? undefined : { background: `linear-gradient(135deg, ${art.from}, ${art.to})` }}>
        {g.cover ? <img src={asset(g.cover)} alt="" loading="lazy" /> : <span className="hub-cover-emoji">{art.emoji}</span>}
        {!live && <span className="hub-soon">Coming soon</span>}
      </div>
      <div className="hub-card-body">
        <h3>{g.title}</h3>
        <p>{g.tagline}</p>
        <div className="hub-card-foot">
          <span className="hub-tags">{(g.tags || []).join(' · ')}</span>
          {live && <span className="hub-play">Play</span>}
        </div>
      </div>
    </>
  );
  return live ? (
    <a className="hub-card" href={g.path} onMouseEnter={() => g.load?.()} onTouchStart={() => g.load?.()}>
      {inner}
    </a>
  ) : (
    <div className="hub-card soon" aria-disabled="true">
      {inner}
    </div>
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
  const every = ADS.placements.hubInFeed?.every || 3;
  const sidebar = slotReady('hubSidebar'); // no ad, no empty column
  const cells = [];
  GAMES.forEach((g, i) => {
    cells.push(<GameCard key={g.id} g={g} />);
    if ((i + 1) % every === 0) cells.push(<AdSlot key={`ad-${i}`} placement="hubInFeed" variant="card" className="hub-card-ad" />);
  });
  return (
    <HubShell>
      <AdSlot placement="hubTop" className="hub-top-ad" />
      <main className={`hub-main ${sidebar ? '' : 'no-side'}`}>
        <section className="hub-content">
          <div className="hub-hero">
            <h1>Choose a game</h1>
            <p>{SITE.tagline}</p>
          </div>
          <div className="hub-grid">{cells}</div>
          <section className="hub-about">
            <h2>Slow down and play</h2>
            <p>
              Every game here is built around small, satisfying moments: a pop, a peel, a clean swipe. Sessions are short, nothing is timed unless you
              want it to be, and everything runs in your browser on a phone, tablet or computer. Headphones make the sounds even better.
            </p>
            <p>
              Your progress saves on this device. Create a free account to keep it across devices and show up on the weekly leaderboard.
            </p>
          </section>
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
