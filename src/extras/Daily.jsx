import { useEffect, useReducer } from 'react';
import { useAdmin } from '../services/admin.js';
import { GAMES } from '../hub/games.js';
import { DAILY_NAMES, dailyDone } from './daily.js';
import './extras.css';

const Tick = () => (
  <svg className="xt-tick" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label="Done today"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
);

/** The button inside a game that starts today's special. The admin has a Daily of their own. */
export function DailyButton({ game, onStart, disabled }) {
  const { admin } = useAdmin();
  if (admin) return null;
  const done = dailyDone(game);
  return (
    <button type="button" className="xt-daily" onClick={onStart} disabled={disabled}>
      <span>
        <strong>{DAILY_NAMES[game]}</strong>
        <small>{done ? 'Done. A new one comes tomorrow' : 'The same for everyone today'}</small>
      </span>
      {done && <Tick />}
    </button>
  );
}

/** The home page's row: today's special of all four games. */
export function TodayRow() {
  const { admin } = useAdmin();
  const [, look] = useReducer((n) => n + 1, 0);
  useEffect(() => {
    // back from a game, or a new day: the ticks are looked up again
    window.addEventListener('pageshow', look);
    document.addEventListener('visibilitychange', look);
    return () => {
      window.removeEventListener('pageshow', look);
      document.removeEventListener('visibilitychange', look);
    };
  }, []);
  if (admin) return null;
  const list = GAMES.filter((g) => g.status === 'live' && DAILY_NAMES[g.id]);
  const done = list.filter((g) => dailyDone(g.id)).length;
  return (
    <section className="xt-today" aria-label="Today’s specials">
      <h2>{done === list.length ? 'All done for today!' : 'Today’s specials'}</h2>
      <p>{done === list.length ? 'Four new ones come tomorrow.' : 'The same for everyone, new every day.'}</p>
      <ul>
        {list.map((g) => (
          <li key={g.id}>
            <a href={`${g.path}?daily`} style={{ background: g.color }}>
              <span>{DAILY_NAMES[g.id]}</span>
              {dailyDone(g.id) && <Tick />}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
