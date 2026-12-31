// Ear Perfect (/ear-perfect): pick a customer, clean both ears, see the before and after.
import { useCallback, useEffect, useRef, useState } from 'react';
import { CUSTOMERS } from '../../game/data/customers.js';
import { voiceFor } from '../../game/audio/voices.js';
import { assetUrl } from '../../app/assetUrl.js';
import { CREDITS } from '../../app/credits.js';
import { loadProfile, startTreatment, saveTreatmentResult, claimAdReward, subscribe } from '../../services/progress.js';
import AdSlot from '../../ads/AdSlot.jsx';
import ResultsAds from '../../ads/ResultsAds.jsx';
import RewardedButton from '../../ads/RewardedButton.jsx';
import { ADS, h5Ready } from '../../ads/config.js';
import { showInterstitial } from '../../ads/adsense.js';
import { EarEngine } from './engine.js';
import { makeVisit, makeEar, trayFor, TOOLS, STAGES, STAGE_INFO, KINDS, SURPRISES } from './cases.js';
import { LOOKS } from './wax.js';
import { fx } from './sound.js';
import { resumeBox } from '../resume.js';
import { DailyButton } from '../../extras/Daily.jsx';
import { dailyAsked, dailySeed, dayNumber, markDaily } from '../../extras/daily.js';
import SettingsButton from '../../extras/Settings.jsx';
import PlayNext from '../../extras/PlayNext.jsx';
import SavePicture from '../../extras/SavePicture.jsx';
import { buzz } from '../../extras/prefs.js';
import '../../styles/variables.css';
import './ear.css';

const PEOPLE = CUSTOMERS.filter((c) => !c.eventOnly);
const first = (c) => (c.name.startsWith('Grandma') ? c.name : c.name.split(' ')[0]);
const THANKS = ['Wow, I can hear again!', 'Oh, that feels so much better.', 'It was that big?!', 'Everything sounds so clear now.'];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const DONE_KEY = 'earperfect.done.v1';

const cut = resumeBox('earperfect.visit.v1'); // a visit the phone cut off
const readCut = () => cut.read((v) => PEOPLE.some((c) => c.id === v.who) && v.ears?.[v.index] && v.ears.every((e) => KINDS[e.kind]) && STAGES.includes(v.stage) && Array.isArray(v.results));

const FOUND_KEY = 'earperfect.found.v1';
const FIND_ICON = { pearl: '🫧', ladybug: '🐞', star: '⭐', brick: '🧱', cotton: '☁️', ring: '💍', heart: '❤️', duck: '🦆' };

const readFound = () => {
  try {
    const list = JSON.parse(localStorage.getItem(FOUND_KEY));
    return Array.isArray(list) ? list.filter((k) => SURPRISES[k]) : [];
  } catch {
    return [];
  }
};

const readDone = () => {
  try {
    return JSON.parse(localStorage.getItem(DONE_KEY)) || {};
  } catch {
    return {};
  }
};

function Icon({ name }) {
  const p = {
    drop: <path d="M12 3s6 6.6 6 11a6 6 0 0 1-12 0c0-4.4 6-11 6-11z" />,
    pick: <path d="M20 4 9.5 14.5M9.6 14.4a3.2 3.2 0 1 0-1.8 5.4 3.2 3.2 0 0 0 1.8-5.4z" />,
    tweezers: <path d="M12 3c-1 5-4 9-6.5 17.5M12 3c1 5 4 9 6.5 17.5M9.5 11h5" />,
    suction: <path d="M20 4l-8 8M14 10l-5 1-2.5 6.5L13 15l1-5zM4 20l2-2M3.5 16l1.5-.5M8 20.5l.5-1.5" />,
    rinse: <path d="M20 4l-6 6M16 12l-4-4-3 3 4 4zM8 14l-3 3M10 16l-2 4M7 12l-4 1.5" />,
    swab: <path d="M19 5 10 14M10.5 13.5c1.5 1.5-1.5 6-4 6s-3.5-2.5-2-4 4.5-3.5 6-2z" />,
    brush: <path d="M20 4l-7 7M13.5 10.5c2 2-.5 8.5-5 9.5-2.5.5-4.5-1.5-4-4 1-4.5 7-7.5 9-5.5zM8 13.5l2.5 2.5M6 16l2 2" />,
    sound: <path d="M4 10v4h4l5 4V6L8 10zM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11" />,
    muted: <path d="M4 10v4h4l5 4V6L8 10zM17 10l4 4M21 10l-4 4" />,
    back: <path d="M15 5l-7 7 7 7" />,
    check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  }[name];
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {p}
    </svg>
  );
}

function Stars({ n }) {
  return (
    <span className="ear-stars" role="img" aria-label={`${n} of 3 stars`}>
      {[1, 2, 3].map((i) => (
        <span key={i} className={i <= n ? 'on' : ''} style={{ animationDelay: `${i * 0.25}s` }}>
          ★
        </span>
      ))}
    </span>
  );
}

const CARD = { game: 'Ear Perfect', square: true, back: '#ffd76e', note: 'A made-up ear in a cleaning game' };
/** One cleaned ear as a picture to keep. */
const SaveEar = ({ ear, who, stars }) => (
  <SavePicture
    className="ear-btn smile-share" onClick={() => fx.play('ui_click')}
    card={() => ({ ...ear.photos, ...CARD, stars, name: first(who), facts: [{ value: `${ear.lengthMm} mm`, label: KINDS[ear.kind].name.toLowerCase() }], file: `ear-perfect-${first(who)}` })}
  />
);

function BeforeAfter({ before, after }) {
  const [x, setX] = useState(50);
  return (
    <div className="ear-ba">
      <img src={after} alt="After: the clean ear" draggable="false" />
      <img src={before} alt="Before: the ear full of wax" draggable="false" style={{ clipPath: `inset(0 ${100 - x}% 0 0)` }} />
      <i style={{ left: `${x}%` }} />
      <b className="l">Before</b>
      <b className="r">After</b>
      <input type="range" min="0" max="100" value={x} onChange={(e) => setX(Number(e.target.value))} aria-label="Slide between before and after" />
    </div>
  );
}

/** Which wax should be in the next ear (Freeplay). */
function WaxPicker({ value, onChange }) {
  return (
    <div className="ear-wax" role="group" aria-label="Wax">
      {['any', ...Object.keys(KINDS)].map((k) => (
        <button key={k} className={value === k ? 'on' : ''} aria-pressed={value === k} onClick={() => onChange(k)}>
          <i style={{ background: k === 'any' ? 'conic-gradient(#e39a30, #f2dca6, #6b3a16, #ffc4dc, #e39a30)' : `radial-gradient(circle at 36% 30%, ${LOOKS[k].light}, ${LOOKS[k].mid} 48%, ${LOOKS[k].deep})` }} />
          <span>{k === 'any' ? 'Surprise me' : KINDS[k].name}</span>
        </button>
      ))}
    </div>
  );
}

/** The little shelf of things found inside ears. */
function Finds({ found, fresh }) {
  const all = Object.keys(SURPRISES);
  return (
    <div className="ear-finds" role="img" aria-label={`${found.length} of ${all.length} hidden things found`}>
      {all.map((k) => (
        <span key={k} className={`${found.includes(k) ? 'got' : ''} ${fresh === k ? 'fresh' : ''}`}>{found.includes(k) ? FIND_ICON[k] : '?'}</span>
      ))}
      <b>{found.length} of {all.length} found</b>
    </div>
  );
}

/** Is a tool in hand that works in this step? The player picks each one, so the game only says which is next. */
const fits = ({ stage, tool }) => tool === STAGE_INFO[stage].tool || (stage === 'pull' && tool === 'suction') || (stage === 'crumbs' && tool === 'tweezers');

export default function EarGame() {
  const canvas = useRef(null);
  const eng = useRef(null);
  const [screen, setScreen] = useState('loading'); // loading | menu | pick | relax | travel | play | between | results
  const [loaded, setLoaded] = useState(0);
  const [error, setError] = useState(null);
  const [unfinished, setUnfinished] = useState(readCut);
  const [customer, setCustomer] = useState(() => PEOPLE.find((c) => c.id === unfinished?.who) || PEOPLE[Math.floor(Math.random() * 4)] || PEOPLE[0]);
  const [faceReady, setFaceReady] = useState(false);
  const [profile, setProfile] = useState(null);
  const [hud, setHud] = useState({ stage: 'drops', progress: 0, tool: 'drops', mistakes: 0 });
  const [ear, setEar] = useState(null);
  const [bubble, setBubble] = useState(null);
  const [hint, setHint] = useState(null);
  const [big, setBig] = useState(null);
  const [result, setResult] = useState(null);
  const [shown, setShown] = useState(0);
  const [doubled, setDoubled] = useState(false);
  const [muted, setMuted] = useState(fx.isMuted);
  const [done, setDone] = useState(readDone);
  const [found, setFound] = useState(readFound);
  const [fresh, setFresh] = useState(null); // a thing found for the first time
  const [wax, setWax] = useState('any');
  const [auto, setAuto] = useState(false); // Watch mode: the ears clean themselves
  const visit = useRef(null);
  const timers = useRef({});
  const handler = useRef(() => {});
  const busy = useRef(false);
  const trip = useRef(0); // goes up each time the player leaves, so nothing late pulls them back in
  const back = useRef(() => {});
  const [lost, setLost] = useState(false);

  const flash = useCallback((set, key, value, ms) => {
    clearTimeout(timers.current[key]);
    set(value);
    timers.current[key] = setTimeout(() => set(null), ms);
  }, []);

  // ------------------------------------------------------------- engine
  useEffect(() => {
    let live = true;
    let e;
    document.title = 'Ear Perfect · ASMR Games';
    document.body.classList.add('ear-body');
    try {
      e = new EarEngine(canvas.current, {
        onState: (p) => live && setHud((h) => ({ ...h, ...p })),
        onEvent: (name, data) => live && handler.current(name, data),
        fx,
        reduceMotion: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
      });
    } catch {
      setError('This game needs 3D graphics (WebGL), and this browser has them turned off.');
      return undefined;
    }
    eng.current = e;
    if (import.meta.env.DEV) window.__ear = e;
    e.load((k) => live && setLoaded(k))
      .then(() => {
        if (!live) return;
        setLoaded(1);
        setScreen('menu');
        e.start();
      })
      .catch((err) => {
        if (!live) return;
        console.error(err);
        setError('The game could not load. Please refresh the page.');
      });
    const onResize = () => e.resize();
    window.addEventListener('resize', onResize);
    // Phones can take the graphics chip away while the game is in the background.
    const cv = canvas.current;
    const onLost = () => {
      if (!live) return;
      e.stop();
      fx.quiet();
      setLost(true);
    };
    cv.addEventListener('webglcontextlost', onLost);
    // The phone's Back button goes to the game's menu first, not off the site.
    const onBack = () => live && !window.history.state?.xt && back.current(); // (xt: the settings panel's own step)
    window.addEventListener('popstate', onBack);
    loadProfile().then((p) => live && setProfile(p)).catch(() => {});
    const off = subscribe((p) => live && setProfile(p));
    const unlock = () => {
      fx.unlock().then(() => {
        if (!live) return;
        setMuted(fx.isMuted());
        fx.music('music_spa');
        fx.ambience('amb_spa');
      });
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    const pending = timers.current;
    return () => {
      live = false;
      Object.values(pending).forEach(clearTimeout);
      document.body.classList.remove('ear-body');
      window.removeEventListener('resize', onResize);
      window.removeEventListener('popstate', onBack);
      cv.removeEventListener('webglcontextlost', onLost);
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
      off();
      fx.quiet();
      e.dispose();
    };
  }, []);

  useEffect(() => {
    if (loaded < 1) return;
    if (eng.current.customerId !== customer.id) setFaceReady(false);
    eng.current.showCustomer(customer);
  }, [customer, loaded]);

  // ------------------------------------------------------------- visit
  const travel = useCallback(
    async (index, who, from = null) => {
      const mine = visit.current;
      const def = mine.ears[index];
      mine.index = index;
      setEar({ ...def, index });
      setHud({ stage: 'drops', progress: 0, tool: 'drops', mistakes: 0 });
      setScreen('travel');
      await eng.current.flyToEar(def.side);
      if (visit.current !== mine) return;
      await wait(60); // let the dark iris close before the ear is built
      if (visit.current !== mine) return; // they went back to the menu just now
      eng.current.startEar(def, who, !!mine.relax);
      if (from) eng.current.skipTo(from.stage, from.mistakes);
      fx.play('glove_snap', { volume: 0.5 });
      setScreen('play');
    },
    []
  );

  const begin = useCallback(
    async (who = customer, seed) => {
      if (busy.current) return;
      busy.current = true;
      fx.play('ui_confirm');
      if (who.id !== customer.id) setCustomer(who);
      eng.current.happy = false;
      eng.current.showHead();
      const mine = trip.current;
      await eng.current.showCustomer(who);
      if (mine !== trip.current) {
        busy.current = false;
        return;
      }
      visit.current = { ears: makeVisit(seed), daily: seed === undefined ? 0 : dayNumber(), results: [], startedAt: Date.now(), who };
      setUnfinished(null);
      setResult(null);
      setDoubled(false);
      setFresh(null);
      startTreatment(who.id, 'ear').catch(() => {});
      fx.music('music_lofi');
      fx.ambience('amb_treatment');
      busy.current = false;
      travel(0, who);
    },
    [customer, travel]
  );

  // today's ears: the same customer and the same wax for everybody
  const beginDaily = () => {
    const seed = dailySeed('ear-perfect');
    begin(PEOPLE[seed % PEOPLE.length], seed);
  };
  const asked = useRef(dailyAsked() && !unfinished);
  useEffect(() => {
    if (!asked.current || !faceReady || screen !== 'menu') return;
    asked.current = false;
    beginDaily();
  });

  // carry on with the visit the phone cut off, at the step it was in
  const carryOn = async () => {
    const v = unfinished;
    if (busy.current || !v) return;
    busy.current = true;
    fx.play('ui_confirm');
    const who = PEOPLE.find((c) => c.id === v.who);
    if (who.id !== customer.id) setCustomer(who);
    eng.current.happy = false;
    eng.current.showHead();
    await eng.current.showCustomer(who);
    visit.current = { ears: v.ears, results: v.results, startedAt: Date.now() - v.playedMs, who, daily: v.daily };
    setUnfinished(null);
    setResult(null);
    setDoubled(false);
    fx.music('music_lofi');
    fx.ambience('amb_treatment');
    busy.current = false;
    travel(v.index, who, v);
  };

  // Every step is remembered, so nothing is lost but the step itself. Freeplay has nothing to lose.
  useEffect(() => {
    const v = visit.current;
    if (screen !== 'play' || !v || v.relax || !STAGES.includes(hud.stage)) return;
    cut.save({ who: v.who.id, ears: v.ears, index: v.index, results: v.results, stage: hud.stage, mistakes: hud.mistakes, playedMs: Date.now() - v.startedAt, daily: v.daily });
  }, [screen, hud.stage, hud.mistakes, ear]);

  // Freeplay: one ear after another, no stars, no coins, nothing to get wrong
  const beginRelax = useCallback(async (watch) => {
    if (busy.current) return;
    setAuto(watch);
    eng.current.setAuto(watch);
    busy.current = true;
    fx.play('ui_confirm');
    eng.current.happy = false;
    visit.current = { relax: true, ears: [makeEar('left', wax)], results: [], who: customer };
    setResult(null);
    fx.music('music_spa');
    fx.ambience('amb_spa');
    busy.current = false;
    travel(0, customer);
  }, [customer, travel, wax]);

  const anotherEar = () => {
    const v = visit.current;
    fx.play('ui_confirm');
    v.ears.push(makeEar(v.ears.length % 2 ? 'right' : 'left', wax));
    travel(v.ears.length - 1, v.who);
  };

  // Watching: the next ear comes by itself, and the phone's screen stays on.
  const next = useRef(() => {});
  next.current = anotherEar;
  useEffect(() => {
    if (!auto || screen !== 'between') return undefined;
    const t = setTimeout(() => next.current(), 4000);
    return () => clearTimeout(t);
  }, [auto, screen]);
  useEffect(() => {
    if (!auto) return undefined;
    let lock = null;
    let on = true;
    const keep = () => {
      if (document.hidden) return;
      navigator.wakeLock?.request('screen').then((l) => {
        if (on) lock = l;
        else l.release();
      }).catch(() => {});
    };
    keep();
    document.addEventListener('visibilitychange', keep);
    return () => {
      on = false;
      document.removeEventListener('visibilitychange', keep);
      lock?.release().catch(() => {});
    };
  }, [auto]);

  const finishVisit = useCallback(async () => {
    const v = visit.current;
    cut.clear();
    if (v.daily) markDaily('ear-perfect', v.daily);
    const mistakes = v.results.reduce((a, r) => a + r.mistakes, 0);
    const base = { ears: v.results, mistakes, who: v.who, daily: v.daily };
    setResult({ ...base, saving: true });
    setShown(0);
    setScreen('results');
    eng.current.happy = true;
    eng.current.showHead();
    fx.music('music_results');
    fx.ambience('amb_spa');
    fx.play('treatment_complete');
    fx.react('happy', voiceFor(v.who));
    let saved = null;
    let problem = null;
    try {
      saved = await saveTreatmentResult({ customerId: v.who.id, mode: 'ear', stats: { completed: v.results.length * STAGES.length, mistakes, timeMs: Date.now() - v.startedAt }, stagesDone: ['prep', 'clean', 'finish'] });
    } catch (e) {
      problem = e?.message || 'Your coins could not be saved.';
    }
    setResult({ ...base, saved, problem });
    const stars = saved?.stars ?? 0;
    for (let i = 1; i <= stars; i++) fx.play(`star_${i}`, { delay: i * 0.25 });
    if (stars) {
      const next = { ...readDone(), [v.who.id]: Math.max(stars, readDone()[v.who.id] || 0) };
      setDone(next);
      try {
        localStorage.setItem(DONE_KEY, JSON.stringify(next));
      } catch {
        /* private mode */
      }
    }
  }, []);

  handler.current = (name, data) => {
    const voice = voiceFor(customer);
    if (name === 'customerReady') setFaceReady(true);
    if (name === 'hint') flash(setHint, 'hint', data, 2600);
    if (name === 'ouch') {
      fx.react(data.mood, voice, { interrupt: true });
      flash(setBubble, 'bubble', data.text, 2200);
      buzz(60);
    }
    if (name === 'pop') {
      buzz([30, 40, 70]);
      if (!visit.current?.relax) timers.current.relief = setTimeout(() => fx.react('relief', voice), 700);
      flash(setBig, 'big', { title: 'Got it!', sub: `${data.kindName}, ${data.lengthMm} mm` }, data.surprise ? 1500 : 2300);
    }
    if (name === 'surprise') {
      const list = readFound();
      if (!list.includes(data)) {
        list.push(data);
        setFresh(data);
        setFound(list);
        try {
          localStorage.setItem(FOUND_KEY, JSON.stringify(list));
        } catch {
          /* private mode */
        }
      }
      flash(setBig, 'big', { title: 'What’s that?', sub: `It’s ${SURPRISES[data].name}!` }, 2700);
    }
    if (name === 'earDone' && visit.current) {
      visit.current.results.push(data);
      flash(setBubble, 'bubble', THANKS[Math.floor(Math.random() * THANKS.length)], 2600);
      const v = visit.current;
      if (!v.relax && v.index + 1 < v.ears.length) cut.save({ who: v.who.id, ears: v.ears, index: v.index + 1, results: v.results, stage: STAGES[0], mistakes: 0, playedMs: Date.now() - v.startedAt, daily: v.daily });
      if (!visit.current.relax) fx.react('content', voice);
      timers.current.next = setTimeout(() => {
        if (!visit.current) return;
        if (visit.current.relax || visit.current.results.length < visit.current.ears.length) setScreen('between');
        else finishVisit();
      }, 2300);
    }
  };

  const leave = () => {
    trip.current += 1;
    if (visit.current && !visit.current.relax) cut.clear(); // a visit still waiting to be carried on stays
    visit.current = null;
    setFresh(null);
    setAuto(false);
    eng.current.setAuto(false);
    clearTimeout(timers.current.next);
    eng.current.happy = false;
    eng.current.showHead();
    fx.music('music_spa');
    fx.ambience('amb_spa');
    fx.play('ui_click');
    setScreen('menu');
  };

  const away = screen !== 'loading' && screen !== 'menu';
  useEffect(() => {
    if (away && !window.history.state?.ear) window.history.pushState({ ear: true }, '');
  }, [away]);
  back.current = () => away && leave();
  const goMenu = () => {
    if (window.history.state?.ear) window.history.back();
    else leave();
  };

  const nextCustomer = async () => {
    const mine = trip.current;
    let n = 0;
    try {
      n = Number(sessionStorage.getItem('asmr.rounds') || 0) + 1;
      sessionStorage.setItem('asmr.rounds', String(n));
    } catch {
      /* private mode */
    }
    if (h5Ready('interstitial') && n % (ADS.placements.interstitial?.everyRounds || 3) === 0) await showInterstitial('next-customer').catch(() => {});
    if (mine === trip.current) begin(PEOPLE[(PEOPLE.findIndex((c) => c.id === customer.id) + 1) % PEOPLE.length]);
  };

  const pickTool = (id) => {
    fx.play('tool_select');
    eng.current.setTool(id);
    flash(setHint, 'hint', TOOLS.find((t) => t.id === id).how, 2600);
  };

  // ------------------------------------------------------------- pointer, wheel, pinch, keys
  const touches = useRef(new Map());
  const pinch = useRef(null);
  const at = (e) => {
    const r = canvas.current.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const spread = () => {
    const [a, b] = [...touches.current.values()];
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  };
  const onDown = (e) => {
    if (screen !== 'play' || e.button > 0) return;
    if (auto) {
      // a touch takes the tools back
      setAuto(false);
      eng.current.setAuto(false);
      flash(setHint, 'hint', 'Your turn!', 1800);
    }
    e.currentTarget.setPointerCapture?.(e.pointerId);
    touches.current.set(e.pointerId, at(e));
    if (touches.current.size === 2) {
      eng.current.pointerUp();
      pinch.current = { d: spread(), z: eng.current.zoom };
      return;
    }
    eng.current.pointerDown(...at(e), e.pointerType === 'touch');
  };
  const onMove = (e) => {
    if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, at(e));
    if (pinch.current && touches.current.size === 2) {
      eng.current.setZoom(pinch.current.z + (spread() / pinch.current.d - 1) * 2.4);
      return;
    }
    if (!pinch.current && !auto) eng.current?.pointerMove(...at(e));
  };
  const onUp = (e) => {
    if (!touches.current.delete(e.pointerId)) return;
    if (touches.current.size === 0) pinch.current = null;
    eng.current?.pointerUp();
  };

  useEffect(() => {
    if (screen !== 'play') return undefined;
    const el = canvas.current;
    const wheel = (e) => {
      e.preventDefault();
      eng.current.setZoom(eng.current.zoom - e.deltaY * 0.003);
    };
    const key = (e) => {
      const t = trayFor(eng.current.stage)[Number(e.key) - 1];
      if (t && !eng.current.auto) pickTool(t.id);
      if (e.key === '+' || e.key === '=') eng.current.setZoom(eng.current.zoom + 0.4);
      if (e.key === '-') eng.current.setZoom(eng.current.zoom - 0.4);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('keydown', key);
    return () => {
      el.removeEventListener('wheel', wheel);
      window.removeEventListener('keydown', key);
      touches.current.clear();
      pinch.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen]);

  const stageIndex = STAGES.indexOf(hud.stage);
  const info = STAGE_INFO[hud.stage];
  const saved = result?.saved;

  // Phones drop the click of a quick tap that follows a rub, so a tool change can get lost.
  // When a finger lifts from a button and no click comes, press the button here.
  const missed = useRef(0);
  const onTapEnd = (e) => {
    clearTimeout(missed.current);
    const button = e.pointerType === 'touch' && screen === 'play' && e.target.closest?.('button');
    if (!button || !button.contains(document.elementFromPoint(e.clientX, e.clientY))) return;
    missed.current = setTimeout(() => button.isConnected && button.click(), 90);
  };

  return (
    <div className={`ear-root is-${screen}${eng.current?.earCovered ? ' ear-covered' : ''}`} onPointerUpCapture={onTapEnd} onClickCapture={() => clearTimeout(missed.current)}>
      <canvas ref={canvas} className="ear-canvas" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onPointerLeave={() => eng.current && (eng.current.pointer.inside = false)} onContextMenu={(e) => e.preventDefault()} />
      <div className="ear-iris" />

      {lost && (
        <div className="ear-load ear-lost" role="alert">
          <h2>The picture stopped</h2>
          <p>Your phone or browser paused the 3D graphics. Your saved coins are safe, and you can carry on with this customer.</p>
          <button className="ear-btn main" onClick={() => window.location.reload()}>Reload the game</button>
        </div>
      )}

      {screen === 'loading' && (
        <div className="ear-load">
          <h1>Ear <em>Perfect</em></h1>
          {error ? <p role="alert">{error}</p> : <div className="ear-bar"><i style={{ width: `${loaded * 100}%` }} /></div>}
          {error && <a className="ear-btn" href="/">All games</a>}
        </div>
      )}

      {screen !== 'loading' && (
        <header className="ear-top">
          {screen === 'menu' ? (
            <a className="ear-chip" href="/"><Icon name="back" />All games</a>
          ) : (
            <button className="ear-chip" onClick={goMenu}><Icon name="back" />Menu</button>
          )}
          <span className="ear-gap" />
          {profile && screen !== 'play' && screen !== 'travel' && <span className="ear-chip gold" title="Shared with Pore Perfect">{profile.coins} coins</span>}
          <button
            className="ear-chip round"
            aria-label={muted ? 'Turn sound on' : 'Turn sound off'}
            onClick={() => {
              fx.toggleMute();
              setMuted(fx.isMuted());
            }}
          >
            <Icon name={muted ? 'muted' : 'sound'} />
          </button>
          <SettingsButton className="ear-chip round" sound={fx} sample="pop" gore="Clean, milky wax instead of brown" onSound={() => setMuted(fx.isMuted())} />
        </header>
      )}

      {screen === 'menu' && (
        <main className="ear-menu">
          <h1>Ear <em>Perfect</em></h1>
          <p>Go in with a tiny camera, soften the wax and slowly pull it all out.</p>
          <button className="ear-btn main" disabled={!faceReady} onClick={() => (unfinished ? carryOn() : begin())}>
            {!faceReady ? 'Getting ready…' : unfinished ? 'Carry on' : 'Play'}
          </button>
          <div className="ear-next"><img src={assetUrl(customer.portrait)} alt="" />{first(customer)} is waiting</div>
          {unfinished && <button className="ear-btn" disabled={!faceReady} onClick={() => begin()}>Start over</button>}
          <button className="ear-btn" onClick={() => { fx.play('ui_click'); setScreen('pick'); }}>Choose a customer</button>
          <button className="ear-btn calm" disabled={!faceReady} onClick={() => { fx.play('ui_click'); setScreen('relax'); }}>Freeplay</button>
          <DailyButton game="ear-perfect" disabled={!faceReady} onStart={beginDaily} />
          {found.length > 0 && <Finds found={found} />}
          <small>Best with headphones: you hear each ear on its own side.</small>
          <details>
            <summary>Credits</summary>
            {CREDITS.filter((c) => c.what !== 'Potted plant').map((c) => <p key={c.what}>{c.text}</p>)}
            <p>A pretend game, not medical advice. Never put tools in a real ear.</p>
          </details>
        </main>
      )}

      {screen === 'pick' && (
        <main className="ear-panel">
          <h2>Choose a customer</h2>
          <div className="ear-people">
            {PEOPLE.map((c) => (
              <button key={c.id} className={c.id === customer.id ? 'on' : ''} onClick={() => { fx.play('ui_click'); setCustomer(c); }}>
                <img src={assetUrl(c.portrait)} alt="" loading="lazy" />
                <span>{first(c)}</span>
                <em>{done[c.id] ? '★'.repeat(done[c.id]) : 'New'}</em>
              </button>
            ))}
          </div>
          <button className="ear-btn main" disabled={!faceReady} onClick={() => begin()}>{faceReady ? `Start with ${first(customer)}` : 'Getting ready…'}</button>
        </main>
      )}

      {screen === 'relax' && (
        <main className="ear-panel ear-relax">
          <h2>Freeplay</h2>
          <p>No stars, no ouches, no rush. Clean as many ears as you like.</p>
          <WaxPicker value={wax} onChange={(k) => { fx.play('ui_click'); setWax(k); }} />
          <div className="ear-go">
            <button className="ear-btn main" disabled={!faceReady} onClick={() => beginRelax(false)}>Start</button>
            <button className="ear-btn calm" disabled={!faceReady} onClick={() => beginRelax(true)}>Just watch</button>
          </div>
        </main>
      )}

      {screen === 'play' && ear && (
        <>
          <div className="ear-status">
            <strong>{ear.side === 'left' ? 'Left' : 'Right'} ear<span className="ear-now">{info ? info.label : ''}</span></strong>
            <ol>
              {STAGES.map((s, i) => (
                <li key={s} className={i < stageIndex || hud.stage === 'done' ? 'done' : i === stageIndex ? 'now' : ''}>
                  <span>{STAGE_INFO[s].label}</span>
                  <i><b style={{ width: `${i < stageIndex || hud.stage === 'done' ? 100 : i === stageIndex ? hud.progress * 100 : 0}%` }} /></i>
                </li>
              ))}
            </ol>
          </div>
          {auto && <p className="ear-hint ear-watch">Watching. Tap to take over</p>}
          {!auto && !big && hud.stage !== 'done' && (
            <p className="ear-hint" role="status">{hint || (info && !fits(hud) ? `Next tool: ${TOOLS.find((t) => t.id === info.tool).name}` : info?.hint)}</p>
          )}
          {!auto && <nav className="ear-tools" aria-label="Tools">
            {trayFor(hud.stage).map((t) => (
              <button key={t.id} className={`${hud.tool === t.id ? 'on' : ''} ${info?.tool === t.id ? 'next' : ''}`} aria-pressed={hud.tool === t.id} onClick={() => pickTool(t.id)}>
                <Icon name={t.icon} />
                <span>{t.name}</span>
              </button>
            ))}
          </nav>}
          {!auto && hud.stage === 'drops' && hud.progress === 0 && !hint && <p className="ear-kind">{KINDS[ear.kind].name}. {KINDS[ear.kind].tip}</p>}
        </>
      )}

      {big && screen === 'play' && (
        <div className="ear-big" role="status">
          <h2>{big.title}</h2>
          <p>{big.sub}</p>
        </div>
      )}
      {bubble && screen === 'play' && (
        <div className="ear-bubble" role="status">
          <img src={assetUrl(customer.portrait)} alt="" />
          <span>{bubble}</span>
        </div>
      )}

      {screen === 'between' && visit.current && !visit.current.relax && (
        <main className="ear-card">
          <h2>Left ear is clean</h2>
          {visit.current.results[0].photos && <BeforeAfter {...visit.current.results[0].photos} />}
          <button className="ear-btn main" onClick={() => { fx.play('ui_confirm'); travel(1, customer); }}>Now the right ear</button>
        </main>
      )}
      {screen === 'between' && visit.current?.relax && (
        <main className="ear-card ear-again">
          <h2>{visit.current.results.length === 1 ? 'All clear!' : `${visit.current.results.length} ears clean!`}</h2>
          <BeforeAfter {...visit.current.results.at(-1).photos} />
          {visit.current.results.at(-1).photos && <SaveEar ear={visit.current.results.at(-1)} who={visit.current.who} />}
          <WaxPicker value={wax} onChange={(k) => { fx.play('ui_click'); setWax(k); }} />
          <button className="ear-btn main" onClick={anotherEar}>Another ear</button>
          <button className="ear-btn" onClick={goMenu}>Finish</button>
          <PlayNext game="ear-perfect" small />
        </main>
      )}

      {screen === 'results' && result && (
        <main className="ear-card wide">
          <h2>{first(result.who)} can hear everything!</h2>
          {saved && <Stars n={saved.stars} />}
          <div className="ear-tabs">
            {result.ears.map((r, i) => (
              <button key={r.side} className={i === shown ? 'on' : ''} onClick={() => setShown(i)}>{r.side === 'left' ? 'Left ear' : 'Right ear'}</button>
            ))}
          </div>
          {result.ears[shown].photos && <BeforeAfter key={shown} {...result.ears[shown].photos} />}
          {result.ears[shown].photos && <SaveEar ear={result.ears[shown]} who={result.who} stars={saved?.stars} />}
          <p className="ear-found">
            {KINDS[result.ears[shown].kind].name}, {result.ears[shown].lengthMm} mm{result.ears[shown].surprise ? `, and ${SURPRISES[result.ears[shown].surprise].name}` : ''}
          </p>
          <AdSlot placement="resultsMiddle" />
          <div className="ear-pay">
            {saved && <span className="ear-chip gold">+{saved.coins * (doubled ? 2 : 1)} coins</span>}
            {saved && <span className="ear-chip">+{saved.xp} XP</span>}
            <span className="ear-chip">{result.mistakes === 0 ? 'No ouches' : `${result.mistakes} ${result.mistakes === 1 ? 'ouch' : 'ouches'}`}</span>
          </div>
          {fresh && <Finds found={found} fresh={fresh} />}
          {result.problem && <p role="alert">{result.problem}</p>}
          {saved?.coins > 0 && !doubled && (
            <RewardedButton
              placement="rewardedDoubleCoins"
              name="double-coins"
              className="ear-btn"
              label={`Watch an ad to double your coins (+${saved.coins})`}
              onReward={async () => {
                await claimAdReward('doubleCoins');
                setDoubled(true);
                fx.play('coin');
              }}
            />
          )}
          <button className="ear-btn main" onClick={nextCustomer} disabled={result.saving}>Next customer</button>
          <button className="ear-btn" onClick={() => begin(result.who)} disabled={result.saving}>Clean {first(result.who)}’s ears again</button>
          <PlayNext game="ear-perfect" daily={!!result.daily} />
          <ResultsAds game="ear-perfect" />
        </main>
      )}
    </div>
  );
}
