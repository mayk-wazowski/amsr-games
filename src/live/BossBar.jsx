import { useEffect, useState } from 'react';
import { BOSS_WORD } from './boss.js';
import { theBoss } from './theBoss.js';
import './boss.css';

/** The boss's health, above the head: a name, how much is left, one wide bar, and one line that says what to do or who just hit it. */
export default function BossBar({ news, commands, payLine, turn }) {
  const [left, setLeft] = useState(() => theBoss().left);
  useEffect(() => {
    const id = setInterval(() => setLeft(theBoss().left), 150);
    return () => clearInterval(id);
  }, []);
  const percent = left > 0 ? Math.max(1, Math.ceil(left * 100)) : 0;
  const lines = left <= 0 ? [<>Here it <b>comes</b>!</>] : [
    commands && <>Type <b className="word giant">{BOSS_WORD}</b> to hit it!</>,
    payLine && <>Super Chats hit it <b>harder</b>!</>,
    !commands && !payLine && <>Squeeze it down!</>,
  ].filter(Boolean);
  return (
    <div className={`boss-bar ${left <= 0.25 ? 'weak' : ''}`} role="status">
      <p className="boss-title"><b>Boss pimple</b><span>{percent}%</span></p>
      <div className="boss-health" role="progressbar" aria-label="What is left of the boss" aria-valuenow={percent} aria-valuemin="0" aria-valuemax="100">
        <i className="boss-lost" style={{ transform: `scaleX(${left})` }} />
        <i className="boss-left" style={{ transform: `scaleX(${left})` }} />
      </div>
      {news ? <p className="boss-line hit" key={news.id}><b dir="auto">{news.name}</b> {news.said}</p> : <p className="boss-line">{lines[turn % lines.length]}</p>}
    </div>
  );
}

/** After the pop: who did it. */
export function BossWon({ won }) {
  const { names, more, all } = won;
  return (
    <div className="boss-won" role="status">
      <strong>Boss popped!</strong>
      {names.length > 0 ? (
        <p className="boss-names">
          <span>Thanks to</span>
          {names.map((n) => <b key={n} dir="auto">{n}</b>)}
          {more > 0 && <span>and {more.toLocaleString('en-US')} more</span>}
        </p>
      ) : <p className="boss-names"><span>{all > 0 ? `${all.toLocaleString('en-US')} ${all === 1 ? 'viewer' : 'viewers'} helped` : 'All by hand!'}</span></p>}
    </div>
  );
}
