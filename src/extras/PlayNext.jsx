import { useState } from 'react';
import { assetUrl } from '../app/assetUrl.js';
import { useAdmin } from '../services/admin.js';
import { nextGame } from './played.js';
import './extras.css';

const STREAM = typeof window !== 'undefined' && /^\/(stream|control)/.test(window.__route || window.location.pathname);

/** At the end of a round: another of the games, one tap away. Not for the admin, and never on a stream. */
export default function PlayNext({ game, small }) {
  const { admin } = useAdmin();
  const [next] = useState(() => nextGame(game));
  if (admin || STREAM || !next) return null;
  return (
    <a className={`xt-next ${small ? 'small' : ''}`} href={next.path} style={{ background: next.color }}>
      <img src={assetUrl(next.cover)} alt="" width="96" height="60" />
      <span>
        <small>Play next</small>
        <strong>{next.title}</strong>
      </span>
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
    </a>
  );
}
