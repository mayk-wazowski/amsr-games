// Pop Perfect (/pop-perfect): opens on a sheet of bubbles, and a new one slides in when it is done.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ADS, h5Ready } from '../../ads/config.js';
import { showInterstitial } from '../../ads/adsense.js';
import AdSlot from '../../ads/AdSlot.jsx';
import { PopEngine, preview } from './engine.js';
import { SHEETS, TOYS, dailySheet, themeFor } from './sheets.js';
import { rng } from '../ear/noise.js';
import { sound } from './sound.js';
import { DailyButton } from '../../extras/Daily.jsx';
import { dailyAsked, dailySeed, dayNumber, markDaily } from '../../extras/daily.js';
import SettingsButton from '../../extras/Settings.jsx';
import PlayNext from '../../extras/PlayNext.jsx';
import SavePicture from '../../extras/SavePicture.jsx';
import '../../styles/variables.css';
import './pop.css';

const SAVE_KEY = 'popperfect.v1';
const TOTAL_KEY = 'asmrgames.popped'; // shared with the small sheet on the home page

function readSave() {
  let s = null;
  try {
    s = JSON.parse(localStorage.getItem(SAVE_KEY));
  } catch {
    /* start fresh */
  }
  const whole = (v, max) => Math.max(0, Math.min(max, Math.floor(Number(v)) || 0));
  return {
    open: Math.max(1, whole(s?.open, SHEETS.length)), // how many kinds of sheet can be picked
    at: whole(s?.at, SHEETS.length - 1),
    done: whole(s?.done, 1e9),
    toys: Array.isArray(s?.toys) ? TOYS.map((t) => t.icon).filter((i) => s.toys.includes(i)) : [],
  };
}
function readTotal() {
  try {
    return Math.max(0, Math.floor(Number(localStorage.getItem(TOTAL_KEY))) || 0);
  } catch {
    return 0;
  }
}
const write = (key, v) => {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* optional */
  }
};

/** The next toy to hide: one not found yet, in most sheets. The very first sheet always has one. */
function nextToy(found) {
  const missing = TOYS.filter((t) => !found.includes(t.icon));
  if (!missing.length || (found.length && Math.random() > 0.6)) return null;
  return missing[Math.floor(Math.random() * missing.length)].icon;
}

const LINGER = 3200; // ms an empty sheet stays, with its picture to keep; a tap brings the next one at once

const ICONS = {
  back: <path d="M15 5l-7 7 7 7" />,
  sound: <path d="M4 10v4h4l5 4V6L8 10zM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11" />,
  muted: <path d="M4 10v4h4l5 4V6L8 10zM17 10l4 4M21 10l-4 4" />,
  sheets: <path d="M7.5 4.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM16.5 4.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM7.5 13.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM16.5 13.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6z" />,
  lock: <path d="M6.5 11h11v8.5h-11zM9 11V8a3 3 0 0 1 6 0v3" />,
};
const Icon = ({ name }) => (
  <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {ICONS[name]}
  </svg>
);

function SheetTile({ sheet, i, locked, current, onPick }) {
  const canvas = useRef(null);
  useEffect(() => {
    preview(canvas.current, sheet, themeFor(sheet, i), 96);
  }, [sheet, i]);
  return (
    <button type="button" className="pop-tile" disabled={locked} aria-current={current || undefined} onClick={() => onPick(i)}>
      <span className="pop-thumb">
        <canvas ref={canvas} aria-hidden="true" />
        {locked && <Icon name="lock" />}
      </span>
      <b>{sheet.name}</b>
      {locked && <small>Finish {SHEETS[i - 1].name} first</small>}
    </button>
  );
}

export default function PopGame() {
  const root = useRef(null);
  const canvas = useRef(null);
  const eng = useRef(null);
  const dialog = useRef(null);
  const [save, setSave] = useState(readSave);
  const saved = useRef(save);
  const [total, setTotal] = useState(readTotal);
  const count = useRef(total);
  const [round, setRound] = useState(save.done); // moves the colours along
  const [hint, setHint] = useState('Tap or slide to pop');
  const [picking, setPicking] = useState(false);
  const [muted, setMuted] = useState(sound.isMuted);
  const [left, setLeft] = useState(0);
  const [end, setEnd] = useState(null); // the sheet that was just finished
  const onward = useRef(null);
  const stay = useRef(false);
  const turn = useRef(0); // moves on when the player picks a sheet
  const lastAd = useRef(performance.now());
  const [today, setToday] = useState(null); // today's sheet, while it is on the table
  const special = useRef(null);
  const sheet = today || SHEETS[save.at];
  const theme = themeFor(sheet, round);

  const store = useCallback((change) => {
    saved.current = { ...saved.current, ...change };
    write(SAVE_KEY, JSON.stringify(saved.current));
    setSave(saved.current);
  }, []);

  /** Puts sheet number `at` on the table. */
  const lay = useCallback((at, n) => {
    special.current = null;
    setToday(null);
    store({ at });
    setRound(n);
    eng.current.show(SHEETS[at], themeFor(SHEETS[at], n), nextToy(saved.current.toys));
    setLeft(eng.current.left);
  }, [store]);

  /** Today's sheet: the same colours, pattern and toy for everybody. */
  const layToday = useCallback(() => {
    const r = rng(dailySeed('pop-perfect'));
    const s = dailySheet(r);
    s.day = dayNumber();
    special.current = s;
    setToday(s);
    eng.current.show(s, themeFor(s), TOYS[Math.floor(r() * TOYS.length)].icon, r);
    setLeft(eng.current.left);
  }, []);

  useEffect(() => {
    document.title = 'Pop Perfect · ASMR Games';
    document.body.classList.add('pop-body');
    let live = true;
    let hintTimer = 0;
    let writeTimer = 0;
    const keepTotal = () => {
      clearTimeout(writeTimer);
      writeTimer = 0;
      write(TOTAL_KEY, String(count.current));
    };
    const say = (text) => {
      setHint(text);
      clearTimeout(hintTimer);
      hintTimer = setTimeout(() => live && setHint(''), 2400);
    };
    const e = new PopEngine(canvas.current, {
      onward: () => onward.current?.(),
      pop: () => {
        count.current += 1;
        setTotal(count.current);
        setLeft(e.left);
        setHint((h) => (h.startsWith('Tap') ? '' : h));
        writeTimer = writeTimer || setTimeout(keepTotal, 400);
      },
      toy: (icon) => {
        if (saved.current.toys.includes(icon)) return;
        store({ toys: [...saved.current.toys, icon] });
        const { name } = TOYS.find((t) => t.icon === icon);
        say(`You found ${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name}!`);
      },
      cleared: async () => {
        const { at, open, done } = saved.current;
        const daily = special.current;
        if (daily) markDaily('pop-perfect', daily.day);
        const next = daily ? at : (at + 1) % SHEETS.length;
        const fresh = !daily && at + 1 === open && open < SHEETS.length;
        store({ done: done + 1, at: next, open: fresh ? open + 1 : open });
        const mine = turn.current;
        setEnd({ name: (daily || SHEETS[at]).name, daily: !!daily, theme: e.last.theme, n: e.last.bubbles.length });
        await new Promise((go) => {
          onward.current = go;
          const wait = () => setTimeout(() => (stay.current ? wait() : go()), LINGER);
          wait();
        });
        if (!live || turn.current !== mine) return;
        onward.current = null;
        setEnd(null);
        // a full-screen ad only fits here, between two sheets
        if (h5Ready('interstitial') && (done + 1) % (ADS.placements.interstitial?.everyRounds || 3) === 0 && performance.now() - lastAd.current > 180000) {
          lastAd.current = performance.now();
          await showInterstitial('next-sheet').catch(() => {}); // the next sheet comes either way
        }
        if (!live || turn.current !== mine) return;
        lay(next, done + 1);
        if (fresh) say(`New sheet: ${SHEETS[next].name}`);
      },
    });
    eng.current = e;
    const fit = () => {
      const { clientWidth: w, clientHeight: h } = root.current;
      const css = getComputedStyle(root.current);
      const top = parseFloat(css.paddingTop) || 0;
      const side = parseFloat(css.paddingLeft) || 0;
      const bottom = parseFloat(css.paddingBottom) || 0;
      e.resize(w, h, { x: side, y: top, w: Math.max(200, w - side * 2), h: Math.max(160, h - top - bottom) });
    };
    fit();
    if (dailyAsked()) layToday();
    else lay(saved.current.at, saved.current.done);
    const watch = new ResizeObserver(fit);
    watch.observe(root.current);

    sound.load();
    const unlock = () => sound.unlock();
    const hide = () => {
      if (document.hidden) {
        keepTotal();
        sound.pause();
      } else {
        sound.unlock();
      }
    };
    // the phone's Back button closes the sheet picker first
    const onBack = () => setPicking(false);
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    window.addEventListener('pagehide', keepTotal);
    window.addEventListener('popstate', onBack);
    document.addEventListener('visibilitychange', hide);
    return () => {
      live = false;
      clearTimeout(hintTimer);
      keepTotal();
      watch.disconnect();
      e.destroy();
      document.body.classList.remove('pop-body');
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
      window.removeEventListener('pagehide', keepTotal);
      window.removeEventListener('popstate', onBack);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [lay, layToday, store]);

  useEffect(() => {
    const d = dialog.current;
    eng.current.paused = picking;
    if (picking && !d.open) {
      d.showModal();
      window.history.pushState({ popSheets: true }, '');
    } else if (!picking && d.open) {
      d.close();
      if (window.history.state?.popSheets) window.history.back();
    }
  }, [picking]);

  const pickNone = () => {
    turn.current += 1;
    onward.current = null;
    setEnd(null);
    setPicking(false);
  };
  const pick = (at) => {
    pickNone();
    lay(at, round + 1);
  };

  return (
    <div className="pop-root" ref={root} style={{ background: theme.page }}>
      <h1 className="pop-hidden">Pop Perfect</h1>
      <canvas ref={canvas} className="pop-canvas" tabIndex={0} role="application" aria-label={`${sheet.name}, ${left} bubbles left. Use the arrow keys to move and Space to pop.`} />
      <header className="pop-top">
        <a className="pop-round" href="/" aria-label="Back to all games">
          <Icon name="back" />
        </a>
        <p className="pop-count" aria-label={`${total.toLocaleString()} popped`}>{total.toLocaleString()}</p>
        <button type="button" className="pop-round" aria-label={muted ? 'Turn sound on' : 'Turn sound off'} onClick={() => setMuted(sound.toggleMute())}>
          <Icon name={muted ? 'muted' : 'sound'} />
        </button>
        <SettingsButton className="pop-round" sound={sound} sample="pop" onSound={() => setMuted(sound.isMuted())} />
        <button type="button" className="pop-round" aria-label="Pick a sheet" onClick={() => setPicking(true)}>
          <Icon name="sheets" />
        </button>
      </header>
      <p className={`pop-hint ${hint && !end ? 'on' : ''}`} role="status">{end ? 'All popped!' : hint}</p>
      {end && (
        <div className="pop-end">
          <SavePicture
            className="pop-main" onClick={() => { stay.current = true; setTimeout(() => { stay.current = false; }, 4000); }}
            card={() => ({ before: eng.current.photo(false), after: eng.current.photo(true), whole: true, game: 'Pop Perfect', back: end.theme.page, picBack: '#ffffff', note: '', name: end.name, facts: [{ value: String(end.n), label: 'bubbles popped' }], file: `pop-perfect-${end.name}` })}
          />
          <PlayNext game="pop-perfect" small daily={end.daily} />
        </div>
      )}

      <dialog ref={dialog} className="pop-picker" aria-labelledby="pop-pick" onCancel={(e) => { e.preventDefault(); setPicking(false); }} onClose={() => setPicking(false)} onClick={(e) => e.target === dialog.current && setPicking(false)}>
        {picking && (
          <div className="pop-inner">
            <h2 id="pop-pick">Pick a sheet</h2>
            <div className="pop-tiles">
              {SHEETS.map((s, i) => (
                <SheetTile key={s.id} sheet={s} i={i} locked={i >= save.open} current={!today && i === save.at} onPick={pick} />
              ))}
            </div>
            <DailyButton game="pop-perfect" onStart={() => { pickNone(); layToday(); }} />
            <h2>Toys found</h2>
            <ul className="pop-toys" aria-label={`${save.toys.length} of ${TOYS.length} toys found`}>
              {TOYS.map((t) => (
                <li key={t.icon} className={save.toys.includes(t.icon) ? 'got' : ''}>{save.toys.includes(t.icon) ? t.icon : '?'}</li>
              ))}
            </ul>
            <button type="button" className="pop-main" onClick={() => setPicking(false)}>Keep popping</button>
            <AdSlot placement="picker" className="ad-far" />
          </div>
        )}
      </dialog>
    </div>
  );
}
