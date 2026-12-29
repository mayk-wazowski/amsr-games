import { useEffect, useState } from 'react';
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

export default function SidePops() {
  const [list, setList] = useState([]);
  useEffect(() => {
    const add = (p) => setList((l) => [...l.slice(0, SHOWN), ...[...l.slice(SHOWN), p].slice(-WAIT)]);
    listeners.add(add);
    return () => listeners.delete(add);
  }, []);
  const first = list[0]?.id;
  useEffect(() => {
    if (!first) return undefined;
    const t = setTimeout(() => setList((l) => l.slice(1)), STAYS / (list.length > SHOWN ? 2 : 1));
    return () => clearTimeout(t);
    // the time starts with each new first one
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first]);
  return (
    <div className="side-pops" role="status">
      {list.slice(0, SHOWN).map((p) => (
        <p key={p.id} className="side-pop">
          {p.icon}
          <span><b dir="auto">{p.name}</b> {p.text}</span>
        </p>
      ))}
    </div>
  );
}
