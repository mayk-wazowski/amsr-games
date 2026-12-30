import { useCallback, useEffect, useState } from 'react';
import { GiftIcon } from './StageArt.jsx';

const STAYS = 3200; // ms one stays
const SHOWN = 2; // at once
const WAIT = 4; // behind them; when more come, the oldest give way (they are thanked beside the game too)
let id = 0;
const listeners = new Set();

/** Lets a small card slide in from the side: a name and a few words. Anything in Live can use it. */
export function sidePop({ name, text, icon = <GiftIcon /> }) {
  id += 1;
  for (const fn of listeners) fn({ id, name, text, icon });
}

/** One card. Its own time runs from when it shows, as its movement does. */
function Pop({ p, done }) {
  useEffect(() => {
    const t = setTimeout(() => done(p.id), STAYS);
    return () => clearTimeout(t);
  }, [p.id, done]);
  return (
    <p className="side-pop">
      {p.icon}
      <span><b dir="auto">{p.name}</b> {p.text}</span>
    </p>
  );
}

export default function SidePops() {
  const [list, setList] = useState([]);
  useEffect(() => {
    const add = (p) => setList((l) => [...l.slice(0, SHOWN), ...[...l.slice(SHOWN), p].slice(-WAIT)]);
    listeners.add(add);
    return () => listeners.delete(add);
  }, []);
  const done = useCallback((gone) => setList((l) => l.filter((p) => p.id !== gone)), []);
  return (
    <div className="side-pops" role="status">
      {list.slice(0, SHOWN).map((p) => <Pop key={p.id} p={p} done={done} />)}
    </div>
  );
}
