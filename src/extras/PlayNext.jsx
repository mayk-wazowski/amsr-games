import { useState } from 'react';
import { assetUrl } from '../app/assetUrl.js';
import { useAdmin } from '../services/admin.js';
import { DAILY_NAMES, dailyDone } from './daily.js';
import { nextGame } from './played.js';
import './extras.css';

const STREAM = typeof window !== 'undefined' && /^\/(stream|control)/.test(window.__route || window.location.pathname);

/** At the end of a round: another of the games, one tap away. After a daily special it leads to the next one of today. Not for the admin, and never on a stream. */
export default function PlayNext({ game, small, daily }) {
  const { admin } = useAdmin();
  const [next] = useState(() => (daily ? nextGame(game, undefined, (g) => !dailyDone(g.id)) : nextGame(game)));
  if (admin || STREAM || !next) return null;
  const special = daily && !dailyDone(next.id);
  return (
    <a className={`xt-next ${small ? 'small' : ''}`} href={special ? `${next.path}?daily` : next.path} style={{ background: next.color }}>
      <img src={assetUrl(next.cover)} alt="" width="96" height="60" />
      <span>
        <small>{special ? `Play next in ${next.title}` : 'Play next'}</small>
        <strong>{special ? DAILY_NAMES[next.id] : next.title}</strong>
      </span>
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
    </a>
  );
}
