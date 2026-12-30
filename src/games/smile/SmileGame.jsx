// Smile Perfect (/smile-perfect): pick a customer, clean their teeth, see the before and after.
// The screens share Ear Perfect's styles (the ear- classes).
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
import { SmileEngine } from './engine.js';
import CountPicker, { sumCounts } from '../../components/CountPicker.jsx';
import { makeVisit, makeFreeplay, randomCounts, FREE_KINDS, FREE_MAX, TOOLS, STAGES, STAGE_INFO, KINDS, SURPRISES } from './cases.js';
import { LOOKS } from './tartar.js';
import { fx } from './sound.js';
import { resumeBox } from '../resume.js';
import '../../styles/variables.css';
import '../ear/ear.css';
import './smile.css';

const PEOPLE = CUSTOMERS.filter((c) => !c.eventOnly);
const first = (c) => (c.name.startsWith('Grandma') ? c.name : c.name.split(' ')[0]);
const THANKS = ['Wow, they feel so smooth!', 'I can’t stop smiling.', 'So fresh and minty!', 'That was stuck in there?!'];
/** What the customer says as each step begins. */
const CHAT = {
  food: ['Ahh… that feels lighter already.', 'I heard that crack from in here!', 'Is there spinach? I had spinach.'],
  polish: ['Ooh, minty.', 'Hehe, that tickles.', 'This is my favorite part.'],
  rinse: ['So many bubbles!', 'Mmm, foamy.', 'It smells like fresh mint.'],
  suction: ['Glub glub…', 'It’s getting full in here!', 'Ooh, that’s cold.'],
};
const START = { stage: 'scrape', progress: 0, tool: 'scaler', mistakes: 0 };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const DONE_KEY = 'smileperfect.done.v1';

const readDone = () => {
  try {
    return JSON.parse(localStorage.getItem(DONE_KEY)) || {};
  } catch {
    return {};
  }
};

const cut = resumeBox('smileperfect.visit.v1'); // a visit the phone cut off
const readCut = () => cut.read((v) => PEOPLE.some((c) => c.id === v.who) && KINDS[v.def?.kind] && STAGES.includes(v.stage));

const FOUND_KEY = 'smileperfect.treasures.v1';
const FREE_KEY = 'smileperfect.freeplay.v1';
const stored = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode */
  }
};
/** Treasures found so far on this device. */
const readFound = () => {
  try {
    const list = JSON.parse(localStorage.getItem(FOUND_KEY));
    return Array.isArray(list) ? list.filter((k) => k in SURPRISES) : [];
  } catch {
    return [];
  }
};
/** The last Freeplay setup on this device, or a medium mix the first time. */
const readCounts = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(FREE_KEY));
    const clean = {};
    for (const k of FREE_KINDS) {
      const n = Math.max(0, Math.min(k.max, Math.floor(Number(saved?.[k.type])) || 0, FREE_MAX - sumCounts(clean)));
      if (n) clean[k.type] = n;
    }
    if (sumCounts(clean)) return clean;
  } catch {
    /* no storage, or an old format */
  }
  return randomCounts(10);
};

/** Everything that can hide in a mouth. Things not found yet are only a question mark. */
function Treasures({ found, fresh }) {
  const all = Object.values(SURPRISES);
  return (
    <section className="smile-shelf" aria-label={`Treasures found: ${found.length} of ${all.length}`}>
      <strong>{found.length === all.length ? 'You found every treasure!' : found.length ? `Treasures ${found.length} of ${all.length}` : `${all.length} hidden treasures to find`}</strong>
      <ul>
        {all.map((s) => (
          <li key={s.id} className={`${found.includes(s.id) ? 'have' : ''} ${fresh === s.id ? 'fresh' : ''}`} title={found.includes(s.id) ? s.name : 'Not found yet'}>
            {found.includes(s.id) ? s.icon : '?'}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A little lump in each kind's own colours. */
const lump = ({ deep, mid, light }) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 30"><path d="M4 18 7 9l7-5 8 2 5 8-2 8-8 5-9-2z" fill="${mid}"/><path d="M7 9l7-5 8 2-5 6-8 1z" fill="${light}"/><path d="M27 14l-2 8-8 5-1-8 5-6z" fill="${deep}"/></svg>`)}`;
const PICKS = FREE_KINDS.map((k) => ({ ...k, icon: lump(LOOKS[k.type]) }));

function TartarPicker({ counts, onChange, max = FREE_MAX, adding }) {
  return (
    <CountPicker
      kinds={PICKS} counts={counts} onChange={onChange} onClick={() => fx.play('ui_click')} max={max} random={randomCounts}
      quick={[
        { label: 'A few', n: () => 5 },
        { label: 'A lot', n: () => 12 },
        { label: adding ? 'Fill it up' : 'Full mouth', n: () => max },
        { label: 'Surprise me', n: () => 4 + Math.floor(Math.random() * (FREE_MAX - 3)) },
      ]}
    />
  );
}

function Icon({ name }) {
  const p = {
    scaler: <path d="M20 4 9 15M9 15c-2 2-4.5 1.5-4.5-1 0-1.6 1.2-2.6 2.6-2.4" />,
    tweezers: <path d="M12 3c-1 5-4 9-6.5 17.5M12 3c1 5 4 9 6.5 17.5M9.5 11h5" />,
    polish: <path d="M20 4l-8.5 8.5M9 10l5 5-3.5 3.5a3.5 3.5 0 0 1-5-5zM4 20.5l1-1M8 21l.3-1M3 16l1-.3" />,
    rinse: <path d="M20 4l-6 6M16 12l-4-4-3 3 4 4zM8 14l-3 3M10 16l-2 4M7 12l-4 1.5" />,
    suction: <path d="M20 4l-8 8M14 10l-5 1-2.5 6.5L13 15l1-5zM4 20l2-2M3.5 16l1.5-.5M8 20.5l.5-1.5" />,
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

const TOOTH = 'M12 4.2C10 2.6 4 2 3.4 8c-.4 4 1.7 5.6 2.2 9 .4 2.8.9 5 2.4 5 2.2 0 1.6-6.6 4-6.6s1.8 6.6 4 6.6c1.5 0 2-2.2 2.4-5 .5-3.4 2.6-5 2.2-9C20 2 14 2.6 12 4.2z';

/** One step as a tooth that fills up from the bottom. */
function ToothStep({ id, full }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <clipPath id={`tooth-${id}`}><rect x="0" width="24" y={22.5 - full * 20.5} height="24" /></clipPath>
      <path className="back" d={TOOTH} />
      <path className="fill" d={TOOTH} clipPath={`url(#tooth-${id})`} />
    </svg>
  );
}

const Title = () => <h1 className="smile-title">Smile <em>Perfect</em></h1>;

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

/** A tall picture with the before and after, ready to send to friends or post. */
async function sharePicture({ before, after }, name) {
  const load = (src) => new Promise((yes, no) => {
    const i = new Image();
    i.onload = () => yes(i);
    i.onerror = no;
    i.src = src;
  });
  const [b, a] = await Promise.all([load(before), load(after), document.fonts?.load("60px 'Bagel Fat One'").catch(() => {})]);
  const c = document.createElement('canvas');
  c.width = 1080;
  c.height = 1920;
  const g = c.getContext('2d');
  g.fillStyle = '#17303c';
  g.fillRect(0, 0, 1080, 1920);
  const text = (t, x, y, size, color, align = 'center') => {
    g.font = `${size}px 'Bagel Fat One', sans-serif`;
    g.textAlign = align;
    g.fillStyle = color;
    g.fillText(t, x, y);
    return g.measureText(t).width;
  };
  const w = text('Smile ', 0, -99, 112, '#fff', 'left');
  const all = w + text('Perfect', 0, -99, 112, '#fff', 'left');
  text('Smile ', 540 - all / 2, 138, 112, '#fff7ea', 'left');
  text('Perfect', 540 - all / 2 + w, 138, 112, '#a9dcff', 'left');
  [[b, 190, 'Before', '#ffd166'], [a, 1052, 'After', '#7fe3c4']].forEach(([img, y, label, color]) => {
    g.save();
    g.beginPath();
    g.roundRect(120, y, 840, 840, 56);
    g.clip();
    g.drawImage(img, 120, y, 840, 840);
    g.restore();
    g.fillStyle = color;
    g.beginPath();
    g.roundRect(150, y + 30, 250, 92, 46);
    g.fill();
    text(label, 275, y + 96, 58, '#12312d');
  });
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
  const file = new File([blob], `smile-perfect-${name.toLowerCase().replace(/[^a-z]+/g, '-')}.jpg`, { type: 'image/jpeg' });
  if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file], title: 'Smile Perfect' }).catch(() => {});
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = file.name;
  link.click();
  return setTimeout(() => URL.revokeObjectURL(link.href), 4000);
}

function BeforeAfter({ before, after }) {
  const [x, setX] = useState(50);
  return (
    <div className="ear-ba">
      <img src={after} alt="After: the clean teeth" draggable="false" />
      <img src={before} alt="Before: the teeth full of tartar" draggable="false" style={{ clipPath: `inset(0 ${100 - x}% 0 0)` }} />
      <i style={{ left: `${x}%` }} />
      <b className="l">Before</b>
      <b className="r">After</b>
      <input type="range" min="0" max="100" value={x} onChange={(e) => setX(Number(e.target.value))} aria-label="Slide between before and after" />
    </div>
  );
}

export default function SmileGame() {
  const canvas = useRef(null);
  const eng = useRef(null);
  const [screen, setScreen] = useState('loading'); // loading | menu | pick | freeplay | travel | play | results
  const [loaded, setLoaded] = useState(0);
  const [error, setError] = useState(null);
  const [lost, setLost] = useState(false); // the phone took the 3D memory back while the page was in the background
  const [unfinished, setUnfinished] = useState(readCut);
  const [customer, setCustomer] = useState(() => PEOPLE.find((c) => c.id === unfinished?.who) || PEOPLE[Math.floor(Math.random() * 4)] || PEOPLE[0]);
  const [faceReady, setFaceReady] = useState(false);
  const [profile, setProfile] = useState(null);
  const [hud, setHud] = useState(START);
  const [mouth, setMouth] = useState(null);
  const [bubble, setBubble] = useState(null);
  const [hint, setHint] = useState(null);
  const [big, setBig] = useState(null);
  const [result, setResult] = useState(null);
  const [doubled, setDoubled] = useState(false);
  const [muted, setMuted] = useState(false);
  const [done, setDone] = useState(readDone);
  const [found, setFound] = useState(readFound);
  const [fresh, setFresh] = useState(null); // a treasure found for the first time in this visit
  const [counts, setCounts] = useState(readCounts);
  const [more, setMore] = useState({});
  const [adding, setAdding] = useState(null); // Freeplay: null, 'add' or 'clear' (all the tartar is gone)
  const [free, setFree] = useState(false);
  const [streak, setStreak] = useState(null); // pieces cracked off one right after the other
  const [auto, setAuto] = useState(false); // Just watch: the teeth clean themselves
  const visit = useRef(null);
  const lastKind = useRef(null);
  const timers = useRef({});
  const handler = useRef(() => {});
  const back = useRef(() => {});
  const busy = useRef(false);
  const trip = useRef(0); // goes up each time the player leaves, so nothing late pulls them back in

  const flash = useCallback((set, key, value, ms) => {
    clearTimeout(timers.current[key]);
    set(value);
    timers.current[key] = setTimeout(() => set(null), ms);
  }, []);

  // ------------------------------------------------------------- engine
  useEffect(() => {
    let live = true;
    let e;
    document.title = 'Smile Perfect · ASMR Games';
    document.body.classList.add('ear-body');
    try {
      e = new SmileEngine(canvas.current, {
        onState: (p) => live && setHud((h) => ({ ...h, ...p })),
        onEvent: (name, data) => live && handler.current(name, data),
        fx,
        reduceMotion: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
        lite: !!window.matchMedia?.('(pointer: coarse)').matches,
      });
    } catch {
      setError('This game needs 3D graphics (WebGL), and this browser has them turned off.');
      return undefined;
    }
    eng.current = e;
    if (import.meta.env.DEV) window.__smile = e;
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
    // The phone's Back button goes to the game's menu first, not off the site.
    const onBack = () => live && back.current();
    window.addEventListener('popstate', onBack);
    const pending = timers.current;
    return () => {
      live = false;
      window.removeEventListener('popstate', onBack);
      Object.values(pending).forEach(clearTimeout);
      document.body.classList.remove('ear-body');
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
      off();
      fx.quiet();
      e.dispose();
    };
  }, []);

  useEffect(() => {
    if (loaded < 1) return;
    if (eng.current.headStage.customerId !== customer.id) setFaceReady(false);
    eng.current.showCustomer(customer);
  }, [customer, loaded]);

  // ------------------------------------------------------------- visit
  const begin = useCallback(
    async (who = customer, own = null, watch = false, from = null) => {
      if (busy.current) return;
      busy.current = true;
      fx.play('ui_confirm');
      if (who.id !== customer.id) setCustomer(who);
      const e = eng.current;
      e.showHead();
      const left = trip.current;
      await e.showCustomer(who);
      if (left !== trip.current) {
        busy.current = false;
        return;
      }
      const def = from ? from.def : own ? makeFreeplay(own, readFound()) : makeVisit(undefined, lastKind.current, readFound());
      lastKind.current = def.kind;
      const mine = { def, who, startedAt: Date.now() - (from?.playedMs || 0), own: !!own };
      visit.current = mine;
      setUnfinished(null);
      if (own) cut.clear();
      setFree(!!own);
      setAuto(watch);
      e.setAuto(watch);
      setAdding(null);
      setFresh(null);
      setResult(null);
      setDoubled(false);
      setBig(null);
      setBubble(null);
      if (!own && !from) startTreatment(who.id, 'smile').catch(() => {});
      fx.music('music_lofi');
      fx.ambience('amb_treatment');
      busy.current = false;
      setMouth(def);
      setHud(START);
      setScreen('travel');
      await e.flyIn();
      if (visit.current !== mine) return;
      await wait(60); // let the dark ring close before the mouth is built
      if (visit.current !== mine) return;
      e.startMouth(def, who);
      if (from) e.skipTo(from.stage, from.mistakes);
      fx.play('glove_snap', { volume: 0.5 });
      setScreen('play');
    },
    [customer]
  );

  // Every step is remembered, so nothing is lost but the step itself. Freeplay has nothing to lose.
  useEffect(() => {
    const v = visit.current;
    if (screen !== 'play' || !v || v.own || !STAGES.includes(hud.stage)) return;
    cut.save({ who: v.who.id, def: v.def, stage: hud.stage, mistakes: hud.mistakes, playedMs: Date.now() - v.startedAt });
  }, [screen, hud.stage, hud.mistakes]);

  const finishVisit = useCallback(async (data) => {
    const v = visit.current;
    cut.clear();
    const base = { ...data, who: v.who };
    setResult({ ...base, saving: !data.free });
    setScreen('results');
    eng.current.showHead(true);
    fx.music('music_results');
    fx.ambience('amb_spa');
    fx.play('treatment_complete');
    fx.react('happy', voiceFor(v.who));
    if (data.free) return; // Freeplay has no stars, coins or XP
    let saved = null;
    let problem = null;
    try {
      saved = await saveTreatmentResult({ customerId: v.who.id, mode: 'smile', stats: { completed: STAGES.length, mistakes: data.mistakes, timeMs: Date.now() - v.startedAt }, stagesDone: ['prep', 'clean', 'finish'] });
    } catch (e) {
      problem = e?.message || 'Your coins could not be saved.';
    }
    if (visit.current === v) setResult({ ...base, saved, problem });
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
    if (name === 'lost') setLost(true);
    if (name === 'streak') flash(setStreak, 'streak', data, 1500);
    if (name === 'hint') flash(setHint, 'hint', data, 2600);
    if (name === 'ouch') {
      fx.react(data.mood, voice, { interrupt: true });
      flash(setBubble, 'bubble', data.text, 2200);
      navigator.vibrate?.(60);
    }
    if (name === 'pop') {
      navigator.vibrate?.([30, 40, 70]);
      timers.current.relief = setTimeout(() => fx.react('relief', voice), 700);
      flash(setBig, 'big', { title: 'Got it!', sub: `${data.kindName}, ${data.lengthMm} mm` }, data.hidden ? 1500 : 2300);
    }
    if (name === 'clear' && auto) eng.current.goOn();
    else if (name === 'clear') {
      setMore(randomCounts(8));
      setAdding('clear');
    }
    if (name === 'surprise') {
      const have = readFound();
      if (!have.includes(data) && !auto) {
        const next = [...have, data];
        stored(FOUND_KEY, next);
        setFound(next);
        setFresh(data);
      }
      flash(setBig, 'big', { title: 'What’s that?', sub: `It’s ${SURPRISES[data].name}!${have.includes(data) || auto ? '' : ' New treasure!'}` }, 2700);
    }
    if (name === 'done' && visit.current) {
      flash(setBubble, 'bubble', THANKS[Math.floor(Math.random() * THANKS.length)], 3200);
      fx.react('content', voice);
      timers.current.next = setTimeout(() => {
        if (!visit.current) return;
        if (eng.current.auto) begin(PEOPLE[(PEOPLE.findIndex((c) => c.id === visit.current.who.id) + 1) % PEOPLE.length], randomCounts(10), true);
        else finishVisit(data);
      }, 4200);
    }
  };

  const leave = () => {
    trip.current += 1;
    setAdding(null);
    setAuto(false);
    eng.current.setAuto(false);
    visit.current = null;
    cut.clear();
    clearTimeout(timers.current.next);
    eng.current.showHead();
    fx.music('music_spa');
    fx.ambience('amb_spa');
    fx.play('ui_click');
    setScreen('menu');
  };

  const away = screen !== 'loading' && screen !== 'menu';
  useEffect(() => {
    if (away && !window.history.state?.smile) window.history.pushState({ smile: true }, '');
  }, [away]);
  back.current = () => away && leave();
  const goMenu = () => {
    if (window.history.state?.smile) window.history.back();
    else leave();
  };

  const nextCustomer = async () => {
    let n = 0;
    try {
      n = Number(sessionStorage.getItem('asmr.rounds') || 0) + 1;
      sessionStorage.setItem('asmr.rounds', String(n));
    } catch {
      /* private mode */
    }
    if (h5Ready('interstitial') && n % (ADS.placements.interstitial?.everyRounds || 3) === 0) await showInterstitial('next-customer').catch(() => {});
    begin(PEOPLE[(PEOPLE.findIndex((c) => c.id === customer.id) + 1) % PEOPLE.length]);
  };

  const changeCounts = (next) => {
    setCounts(next);
    stored(FREE_KEY, next);
  };
  const addMore = () => {
    if (!eng.current.addTartar(more, readFound())) return;
    setAdding(null);
    flash(setHint, 'hint', 'Fresh tartar. Rub it off!', 2600);
  };

  const pickTool = (id) => {
    fx.play('tool_select');
    eng.current.setTool(id);
    flash(setHint, 'hint', TOOLS.find((t) => t.id === id).how, 2600);
  };

  useEffect(() => {
    const lines = CHAT[hud.stage];
    if (screen !== 'play' || !lines) return;
    flash(setBubble, 'bubble', lines[Math.floor(Math.random() * lines.length)], 2600);
  }, [hud.stage, screen, flash]);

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
      // the first touch takes over
      setAuto(false);
      eng.current.setAuto(false);
      flash(setHint, 'hint', `Your turn! ${STAGE_INFO[hud.stage]?.hint || ''}`, 2600);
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
    touches.current.delete(e.pointerId);
    if (touches.current.size === 0) pinch.current = null;
    if (!auto) eng.current?.pointerUp();
  };

  useEffect(() => {
    if (screen !== 'play') return undefined;
    const el = canvas.current;
    const wheel = (e) => {
      e.preventDefault();
      eng.current.setZoom(eng.current.zoom - e.deltaY * 0.003);
    };
    const key = (e) => {
      const t = TOOLS[Number(e.key) - 1];
      if (t && !auto) pickTool(t.id);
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
  }, [screen, auto]);

  // Phones drop the click of a quick tap that follows a rub, so a tool change can get lost.
  // When a finger lifts from a button and no click comes, press the button here.
  const missed = useRef(0);
  const onTapEnd = (e) => {
    clearTimeout(missed.current);
    const button = e.pointerType === 'touch' && screen === 'play' && e.target.closest?.('button');
    if (!button || !button.contains(document.elementFromPoint(e.clientX, e.clientY))) return;
    missed.current = setTimeout(() => button.isConnected && button.click(), 90);
  };

  // keep the phone's screen on while watching
  useEffect(() => {
    if (!auto) return undefined;
    let live = true;
    let lock = null;
    const ask = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock?.request('screen').then((l) => {
        if (live) lock = l;
        else l.release();
      }).catch(() => {});
    };
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => {
      live = false;
      lock?.release().catch(() => {});
      document.removeEventListener('visibilitychange', ask);
    };
  }, [auto]);

  const stageIndex = STAGES.indexOf(hud.stage);
  const info = STAGE_INFO[hud.stage];
  const saved = result?.saved;

  return (
    <div className={`ear-root smile-root is-${screen}`} onPointerUpCapture={onTapEnd} onClickCapture={() => clearTimeout(missed.current)}>
      <canvas ref={canvas} className="ear-canvas" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onPointerLeave={() => eng.current && !auto && (eng.current.pointer.inside = false)} onContextMenu={(e) => e.preventDefault()} />
      <div className="ear-iris" />

      {screen === 'loading' && (
        <div className="ear-load">
          <Title />
          {error ? <p role="alert">{error}</p> : <div className="ear-bar"><i style={{ width: `${loaded * 100}%` }} /></div>}
          {error && <a className="ear-btn" href="/">All games</a>}
        </div>
      )}

      {lost && (
        <div className="ear-load smile-lost" role="alert">
          <h2>Your phone paused the game</h2>
          <p>It needed the memory for something else. Your coins are safe, and you can carry on with this customer.</p>
          <button className="ear-btn main" onClick={() => window.location.reload()}>Reload the game</button>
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
          {profile && screen !== 'play' && screen !== 'travel' && <span className="ear-chip gold" title="Shared by all games">{profile.coins} coins</span>}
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
        </header>
      )}

      {screen === 'menu' && (
        <main className="ear-menu smile-menu">
          <Title />
          <p>Crack off the tartar, polish away the stains and make every tooth shine.</p>
          <button className="ear-btn main" disabled={!faceReady} onClick={() => (unfinished ? begin(PEOPLE.find((c) => c.id === unfinished.who), null, false, unfinished) : begin())}>
            {!faceReady ? 'Getting ready…' : unfinished ? 'Carry on' : 'Play'}
          </button>
          <div className="ear-next"><img src={assetUrl(customer.portrait)} alt="" />{first(customer)} is waiting</div>
          {unfinished && <button className="ear-btn" disabled={!faceReady} onClick={() => begin()}>Start over</button>}
          <div className="smile-pair">
            <button className="ear-btn free" onClick={() => { fx.play('ui_click'); setScreen('freeplay'); }}>Freeplay</button>
            <button className="ear-btn" onClick={() => { fx.play('ui_click'); setScreen('pick'); }}>Customers</button>
          </div>
          <Treasures found={found} />
          <small>Best with headphones: sounds move with your hand, left and right.</small>
          <details>
            <summary>Credits</summary>
            {CREDITS.filter((c) => c.what !== 'Potted plant').map((c) => <p key={c.what}>{c.text}</p>)}
            <p>A pretend game, not medical advice. Real teeth need a real dentist.</p>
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

      {screen === 'freeplay' && (
        <main className="ear-panel smile-free">
          <h2>Freeplay</h2>
          <p>Choose what’s on the teeth. No timer, and no coins or XP.</p>
          <div className="smile-faces" role="group" aria-label="Customer">
            {PEOPLE.map((c) => (
              <button key={c.id} className={c.id === customer.id ? 'on' : ''} aria-pressed={c.id === customer.id} aria-label={first(c)} onClick={() => { fx.play('ui_click'); setCustomer(c); }}>
                <img src={assetUrl(c.portrait)} alt="" loading="lazy" />
              </button>
            ))}
          </div>
          <div className="smile-scroll"><TartarPicker counts={counts} onChange={changeCounts} /></div>
          <div className="smile-go">
            <button className="ear-btn main" disabled={!faceReady || !sumCounts(counts)} onClick={() => begin(customer, counts)}>
              {!sumCounts(counts) ? 'Add some tartar first' : faceReady ? 'Play' : 'Getting ready…'}
            </button>
            <button className="ear-btn calm" disabled={!faceReady || !sumCounts(counts)} onClick={() => begin(customer, counts, true)}>Just watch</button>
          </div>
        </main>
      )}

      {screen === 'play' && free && !auto && hud.stage === 'scrape' && !adding && !big && (
        <button className="ear-chip smile-add" onClick={() => { eng.current.pointerUp(); setMore({}); setAdding('add'); fx.play('ui_click'); }}>+ Add</button>
      )}
      {screen === 'play' && adding && (
        <div className="smile-sheet" role="dialog" aria-label={adding === 'clear' ? 'All clear!' : 'Add more'}>
          <div className="ear-card">
            <h2>{adding === 'clear' ? 'All clear!' : 'Add more'}</h2>
            <div className="smile-scroll"><TartarPicker counts={more} onChange={setMore} max={eng.current.room()} adding /></div>
            <button className="ear-btn main" disabled={!sumCounts(more)} onClick={addMore}>{sumCounts(more) ? 'Add it' : 'Choose some tartar'}</button>
            {adding === 'clear' ? (
              <button className="ear-btn" onClick={() => { setAdding(null); eng.current.goOn(); }}>Finish the cleaning</button>
            ) : (
              <button className="ear-btn" onClick={() => setAdding(null)}>Keep scraping</button>
            )}
          </div>
        </div>
      )}

      {screen === 'play' && mouth && (
        <>
          <div className="smile-steps">
            <strong>{hud.stage === 'done' ? 'All clean!' : info.label}</strong>
            <ol>
              {STAGES.map((st, i) => {
                const full = i < stageIndex || hud.stage === 'done' ? 1 : i === stageIndex ? hud.progress : 0;
                return (
                  <li key={st} className={full === 1 ? 'done' : i === stageIndex ? 'now' : ''} aria-label={`${STAGE_INFO[st].label}: ${Math.round(full * 100)}%`}>
                    <ToothStep id={st} full={full} />
                  </li>
                );
              })}
            </ol>
          </div>
          {auto && <p className="ear-hint ear-watch">Watching. Tap to take over</p>}
          {!auto && !big && hud.stage !== 'done' && (
            <p className="ear-hint" role="status">{hint || (info && hud.tool !== info.tool ? `Next tool: ${TOOLS.find((t) => t.id === info.tool).name}` : info?.hint)}</p>
          )}
          {!auto && <nav className="ear-tools" aria-label="Tools">
            {TOOLS.map((t) => (
              <button key={t.id} className={`${hud.tool === t.id ? 'on' : ''} ${info?.tool === t.id ? 'next' : ''}`} aria-pressed={hud.tool === t.id} onClick={() => pickTool(t.id)}>
                <Icon name={t.icon} />
                <span>{t.name}</span>
              </button>
            ))}
          </nav>}
          {!auto && hud.stage === 'scrape' && hud.progress === 0 && !hint && <p className="ear-kind">{mouth.free ? 'Your own mix. Rub each piece until it cracks off.' : `${KINDS[mouth.kind].name}. ${KINDS[mouth.kind].tip}`}</p>}
        </>
      )}

      {streak && !big && !adding && screen === 'play' && (
        <div className="smile-streak" aria-hidden="true">
          <b key={streak}>{streak >= 12 ? 'Crackling' : streak >= 7 ? 'So crunchy' : 'Crunch'} x{streak}</b>
        </div>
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

      {screen === 'results' && result && (
        <main className="ear-card wide">
          <h2>{first(result.who)}’s teeth sparkle!</h2>
          {saved && <Stars n={saved.stars} />}
          <BeforeAfter {...result.photos} />
          <button className="ear-btn smile-share" onClick={() => { fx.play('ui_click'); sharePicture(result.photos, first(result.who)).catch(() => {}); }}>Share the before and after</button>
          <p className="ear-found">
            {KINDS[result.kind].chunk}, {result.lengthMm} mm{result.surprise ? `, and ${SURPRISES[result.surprise].name}` : ''}
          </p>
          {result.surprise && <Treasures found={found} fresh={fresh} />}
          <AdSlot placement="resultsMiddle" />
          <div className="ear-pay">
            {saved && <span className="ear-chip gold">+{saved.coins * (doubled ? 2 : 1)} coins</span>}
            {saved && <span className="ear-chip">+{saved.xp} XP</span>}
            {result.free && <span className="ear-chip gold">Freeplay</span>}
            <span className="ear-chip">{result.mistakes === 0 ? 'No ouches' : `${result.mistakes} ${result.mistakes === 1 ? 'ouch' : 'ouches'}`}</span>
          </div>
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
          {result.free ? (
            <button className="ear-btn main" onClick={() => { setScreen('freeplay'); fx.music('music_spa'); fx.play('ui_click'); }}>New Freeplay setup</button>
          ) : (
            <>
              <button className="ear-btn main" onClick={nextCustomer} disabled={result.saving}>Next customer</button>
              <button className="ear-btn" onClick={() => begin(result.who)} disabled={result.saving}>Clean {first(result.who)}’s teeth again</button>
            </>
          )}
          <ResultsAds game="smile-perfect" />
        </main>
      )}
    </div>
  );
}
