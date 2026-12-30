import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { Avatar, Modal, Slider, Toggle } from '../components/common.jsx';
import { useGame, go, toast, showResults, refreshProfile, setSnapshot, gameStore } from '../app/gameStore.js';
import { fixDroppedTaps } from '../components/tapFix.js';
import { treatmentStore, useTreatment, layerRef } from '../app/treatmentStore.js';
import { TOOLS, BLEMISH_TYPES, sfx, progress, SoundSettingsPanel } from '../app/modules.js';
import { useSettings, updateSettings } from '../app/settings.js';
import { cameraApi } from '../game/scene/cameraApi.js';
import { uvLamp } from '../game/treatment/store.js';
import { snapshot } from '../game/scene/snapshot.js';
import { reactions } from '../game/character/reactions.js';
import { AREA_LABELS, BACK_LABELS } from '../game/character/faceAreas.js';
import { firstName, totalBlemishes, rewardOf } from './customerLogic.js';
import { computeScore } from './scoring.js';
import { useToolIcons } from '../app/toolIcons.js';
import { CasePicker } from './FreeplayScreen.jsx';
import { randomCounts, spreadCounts } from '../game/data/caseMix.js';
import PlugSliders from '../components/PlugSliders.jsx';
import { plugStore } from '../app/plugs.js';
import RoundGuide, { guideWanted } from './RoundGuide.jsx';
import LiveLayer from '../live/LiveLayer.jsx';
import { loadCharacters } from '../game/character/characters.js';
import { isAdmin } from '../services/admin.js';
import { ON_STAGE, ON_TALL, wholePage } from '../live/onStage.js';
import { offer } from '../live/streamer.js';
import { theTally } from '../live/theTally.js';
import { clockText } from '../game/data/stories.js';
import { nextStory, setStories, startStory, storiesOn, storyDone } from '../app/stories.js';
import { markDaily } from '../extras/daily.js';
import { LessGoreRow, VibrationRow } from '../extras/Settings.jsx';

const DEFAULT_LINES = {
  greeting: ['Hi! I have heard great things about this clinic.', 'Hello. Please be gentle with me today.'],
  wince: ['Ouch! Careful…', 'Mmh, that one stung a little.', 'Oof. Easy there.'],
  relief: ['Oh, that feels so much better.', 'Wow, that is satisfying.', 'Ahh, much better.'],
  happy: ['My skin feels amazing!', 'I can already see the difference!', 'You are really good at this.'],
  neutral: ['Hmm.', 'Okay.'],
};

// what to do with a spot, in a few words (by its way of working)
const HOW = {
  pull: 'Hold, then drag along the arrow.',
  pressure: 'Hold in the green, let go before red.',
  squeeze: 'Hold until it pops.',
  suction: 'Hold and move over it.',
  scrub: 'Rub it clean.',
  patch: 'Tap, wait, then peel it off.',
  strip: 'Hold until it sets, then peel slowly.',
  mask: 'Paint it on, let it dry, then wipe it off.',
  pores: 'Hold and glide over the pores.',
  pluck: 'Grab a hair and drag it away.',
  cut: 'Draw the tip along the dotted line.',
  sac: 'Grab the sac and draw it out slowly.',
};

const isImg = (icon) => typeof icon === 'string' && /\.(png|svg|webp|jpg)$/i.test(icon);
const iconSrc = (icon) => (/^(https?:|data:|\/)/.test(icon) ? icon : `${import.meta.env.BASE_URL}${icon.replace(/^\.\//, '')}`);
const toolStage = (t) => t.stage || 'treat';
const pick = (arr) => (Array.isArray(arr) && arr.length ? arr[Math.floor(Math.random() * arr.length)] : arr || '');

function ToolIcon({ tool }) {
  const icons = useToolIcons();
  if (icons[tool.id]) return <img src={icons[tool.id]} alt="" draggable={false} />;
  if (isImg(tool.icon)) return <img src={iconSrc(tool.icon)} alt="" />;
  return <span>{tool.icon || '✦'}</span>;
}

function AddButton({ counts, onClick }) {
  const n = Object.values(counts).reduce((a, x) => a + x, 0);
  return (
    <button className="btn btn-primary btn-lg btn-block" disabled={!n} onClick={onClick}>
      {n ? `Add ${n} to the face` : 'Pick something to add'}
    </button>
  );
}

export function toggleFullscreen() {
  try {
    const doc = wholePage();
    const el = doc.documentElement;
    if (!doc.fullscreenElement) (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el);
    else (doc.exitFullscreen || doc.webkitExitFullscreen)?.call(doc);
  } catch {
    toast('Fullscreen is not available in this browser.', 'bad');
  }
}


// case tools first, then the optional care tools
const TOOL_KEYS = ['extractor', 'swabs', 'tweezers', 'vacuum', 'strip', 'brush', 'mask', 'patch', 'lancet', 'spatula', 'towel', 'cleanser', 'serum', 'tissue', 'cotton', 'needle'];
const TOUCH = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
const OPTIONAL_TOOLS = new Set(['towel', 'tissue', 'cleanser', 'serum', 'cotton', 'spatula', 'needle']);

const pauseStream = (on) => treatmentStore.setState((s) => {
  if (s.between === 'bye') return {}; // the stream has ended: only /control turns back
  const next = typeof on === 'function' ? on(!!s.between) : on;
  return { between: next ? s.between || 'break' : null };
});

export default function TreatmentScreen() {
  const customer = useGame((s) => s.customer);
  const mode = useGame((s) => s.mode);
  const profile = useGame((s) => s.profile);
  const root = useGame((s) => s.character.root);
  const isPlaceholder = useGame((s) => s.character.isPlaceholder);
  const isBack = useGame((s) => !!s.character.root?.userData.isBack);
  const { activeTool, between } = useTreatment();
  const hudMode = useSettings((s) => s.hud);
  const showHints = useSettings((s) => s.showHints);
  const autoTool = useSettings((s) => s.autoTool);
  const toolsReady = useGame((s) => s.toolsReady);
  const master = useSettings((s) => s.master);

  const [hidden, setHidden] = useState(false);
  const [uv, setUv] = useState(false);
  useEffect(() => { uvLamp.on = uv; return () => { uvLamp.on = false; }; }, [uv]);
  const toggleUv = () => { setUv((v) => !v); };
  const [pausedHere, setPausedHere] = useState(false);
  // on a stream viewers see everything: a pause is a calm card there, and the settings are on the streamer's page
  const paused = pausedHere && !ON_STAGE;
  const setPaused = ON_STAGE ? pauseStream : setPausedHere;
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [adding, setAdding] = useState(null); // Freeplay: null, 'add' or 'clear' (the face is done)
  const [more, setMore] = useState({});
  const [focusOpen, setFocusOpen] = useState(false);
  const [watching, setWatching] = useState(false); // "Just watch": the game plays itself
  const [camLocked, setCamLocked] = useState(false);
  const [speech, setSpeech] = useState(null);
  const [hover, setHover] = useState(null);
  const [counts, setCounts] = useState({ done: 0, total: 0 });
  const [holes, setHoles] = useState(0); // popped spots still to be cleaned out and closed
  const [bigHoles, setBigHoles] = useState(0); // the ones among them that can be sewn
  const [leftByType, setLeftByType] = useState({});
  const [faceNames, setFaceNames] = useState({});
  useEffect(() => {
    loadCharacters().then((list) => setFaceNames(Object.fromEntries(list.map((c) => [c.id, c.name])))).catch(() => {});
  }, []);
  const [elapsed, setElapsed] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [pores, setPores] = useState(null); // a packed nose or hairs being worked on: { out, total, longest }
  const poresTimer = useRef();
  const [streak, setStreak] = useState(0); // cases cleared in a row without a mistake
  const [guide, setGuide] = useState(() => (guideWanted() && !ON_STAGE ? 0 : -1)); // how-to step, -1 = off
  const [wanted, setWanted] = useState(null); // the tool that the spot just pressed needs: it lights up, the player takes it
  const wantTimer = useRef(0);
  const want = (id) => {
    clearTimeout(wantTimer.current);
    setWanted(id);
    wantTimer.current = setTimeout(() => setWanted(null), 6000);
  };
  useEffect(() => () => clearTimeout(wantTimer.current), []);
  useEffect(() => setWanted(null), [activeTool]);
  const [toolsOpen, setToolsOpen] = useState(false); // the tray and the view buttons are tucked behind the arrow
  const [waitSlot, setWaitSlot] = useState(null); // on the stream page: where LiveLayer shows how many wait
  const [goalSlot, setGoalSlot] = useState(null); // and the team goal, off the face
  // a customer with a story: what they said already in this round, and whether the player skipped the talking
  const [quiet, setQuiet] = useState(false);
  const [tales, setTales] = useState(storiesOn);
  const story = !quiet && !ON_STAGE ? customer?.tale : null;
  const said = useRef(new Set());
  const stats = useRef({ mistakes: 0, completed: 0, total: 0, startedAt: 0, treatStats: null, streak: 0, bestStreak: 0 });
  const speechTimer = useRef();
  const greeting = useRef([]);
  const finished = useRef(false);
  const treatmentId = useRef(null);
  const closeUp = useRef(null); // where the close before and after pictures are taken
  const snapTaken = useRef(false);

  const sandbox = mode === 'sandbox' || !!customer?.sandbox;
  const live = !!customer?.live; // stream viewers add the spots
  const lines = useMemo(() => {
    const q = customer?.quotes || {};
    const l = { ...DEFAULT_LINES, ...(customer?.lines || {}) };
    if (customer?.intro) l.greeting = [customer.intro];
    if (q.ouch) l.wince = [q.ouch, ...DEFAULT_LINES.wince.slice(0, 1)];
    if (q.happy) l.relief = [q.happy, ...DEFAULT_LINES.relief];
    if (q.done) l.happy = [q.done];
    const tale = customer?.tale;
    if (tale) {
      if (tale.ouch) l.wince = [tale.ouch, ...DEFAULT_LINES.wince.slice(0, 1)];
      l.happy = ['Can I see? Can I see?'];
    }
    return l;
  }, [customer]);
  const plannedTotal = useMemo(() => totalBlemishes(customer), [customer]);
  const unlocked = profile?.unlockedTools;
  const level = profile?.level || 1;

  const say = useCallback((text, ms = 2600) => {
    if (!text) return;
    clearTimeout(speechTimer.current);
    setSpeech({ text, k: Math.random() });
    speechTimer.current = setTimeout(() => setSpeech(null), ms);
  }, []);

  /* ---------- start: straight into play ---------- */
  useEffect(() => {
    if (!customer) {
      go('menu');
      return;
    }
    finished.current = false;
    snapTaken.current = false;
    closeUp.current = null;
    treatmentId.current = null;
    stats.current = { mistakes: 0, completed: 0, total: plannedTotal, startedAt: performance.now(), treatStats: null, streak: 0, bestStreak: 0 };
    setStreak(0);
    setAdding(null);
    setWatching(!!customer.watch);
    setCounts({ done: 0, total: plannedTotal });
    setHoles(0);
    setBigHoles(0);
    setMistakes(0);
    setPores(null);
    setElapsed(0);
    cameraApi.setUserLock(false);
    treatmentStore.setState((s) => ({ stage: 'treat', activeTool: 'extractor', sessionKey: s.sessionKey + 1 }));
    Promise.resolve(progress.startTreatment(customer.id, mode)).then(
      (t) => (treatmentId.current = t?.treatmentId || null),
      (e) => {
        if (customer.live) return; // a stream needs no saving, so nothing about it can end the round
        toast(e?.message || 'This customer is not available yet.', 'bad', 3200);
        go('select');
      }
    );
    said.current = new Set();
    setQuiet(!!customer.hushed);
    const hello = customer.hushed ? [] : customer.tale?.hello || [pick(lines.greeting)];
    const g = hello.map((line, i) => setTimeout(() => say(line, 3300), 700 + i * 3500));
    greeting.current = g;
    return () => {
      g.forEach(clearTimeout);
      treatmentStore.setState({ stage: 'intro', activeTool: null });
      cameraApi.setUserLock(false);
      clearTimeout(speechTimer.current);
      clearTimeout(poresTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customer]);

  useEffect(fixDroppedTaps, []);
  useEffect(() => cameraApi.onLockChange(() => setCamLocked(cameraApi.isLocked())), []);

  // time on the pause or "Finish now?" screen doesn't count
  const stopped = paused || confirmFinish || !!adding || !!between;
  useEffect(() => {
    if (!stopped) return undefined;
    const from = performance.now();
    return () => {
      const ms = performance.now() - from;
      stats.current.startedAt += ms;
      if (stats.current.poppedAt) stats.current.poppedAt += ms;
      layerRef.current?.shiftClock?.(ms);
    };
  }, [stopped]);

  useEffect(() => {
    if (stopped) return;
    const id = setInterval(() => setElapsed(Math.round((performance.now() - stats.current.startedAt) / 1000)), 500);
    return () => clearInterval(id);
  }, [stopped]);

  /* ---------- Just watch ---------- */
  const watchNow = watching && !stopped;
  const watchRef = useRef(false);
  watchRef.current = watching;
  useEffect(() => {
    treatmentStore.setState({ watch: watchNow });
    return () => treatmentStore.setState({ watch: false });
  }, [watchNow]);
  const keepAwake = watchNow || (live && !stopped);
  // keep the phone's screen on while nobody touches it
  useEffect(() => {
    if (!keepAwake) return undefined;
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
  }, [keepAwake]);
  // a fresh set of cases a moment after the face is clear
  const [refill, setRefill] = useState(0);
  useEffect(() => {
    if (!refill || !watchNow) return undefined;
    cameraApi.reset();
    const id = setTimeout(() => {
      layerRef.current?.addCases?.(spreadCounts(randomCounts(10)));
      setRefill(0);
    }, 3500);
    return () => clearTimeout(id);
  }, [refill, watchNow]);

  /* ---------- the customer's story ---------- */
  /** Says a line of the story, each one once. Returns false when there is none (or it was said). */
  const tell = useCallback((part) => {
    const line = customer?.tale?.[part];
    if (!line || quiet || ON_STAGE || said.current.has(part)) return false;
    said.current.add(part);
    greeting.current.forEach(clearTimeout);
    say(line, 3300);
    return true;
  }, [customer, quiet, say]);
  const hush = () => {
    customer.hushed = true; // Restart and Replay stay quiet too
    if (customer.tale && !customer.daily) storyDone(customer.tale); // skipped is skipped: somebody else comes next
    setQuiet(true);
    greeting.current.forEach(clearTimeout);
    setSpeech(null);
    sfx(['ui_click']);
  };

  /* ---------- results ---------- */
  const finishTreatment = useCallback(async () => {
    if (finished.current) return;
    finished.current = true;
    treatmentStore.setState({ activeTool: null });
    cameraApi.setUserLock(false);
    cameraApi.reset(true);
    sfx(['treatment_complete', 'success_chime']);
    reactions.emit('happy');
    say(pick(lines.happy), 2200);
    layerRef.current?.tidy?.();
    await new Promise((r) => setTimeout(r, 900));
    setSnapshot('after', snapshot.capture());
    if (closeUp.current) setSnapshot('closeAfter', snapshot.capture({ close: closeUp.current, width: 1000, quality: 0.9 }));
    const s = stats.current;
    const t = s.treatStats || {};
    const completed = t.completed ?? s.completed;
    const totalB = t.total ?? (s.total || plannedTotal);
    const mistakesN = Math.max(t.mistakes ?? 0, s.mistakes);
    const timeMs = (s.poppedAt || performance.now()) - s.startedAt; // closing the holes doesn't count
    const score = computeScore({ completed, total: totalB, mistakes: mistakesN, timeMs, difficulty: customer.difficulty || 1, sandbox });
    if (typeof t.score === 'number' && completed >= totalB) {
      score.score = Math.round(t.score);
      score.stars = t.stars ?? score.stars;
    }
    treatmentStore.setState({ stage: 'done' });
    if (customer.daily && completed >= totalB) markDaily('pore-perfect', customer.daily);
    if (customer.tale && (!customer.daily || customer.tale.id === nextStory().id)) storyDone(customer.tale); // nobody comes twice in a row
    const result = {
      story: quiet ? null : customer.tale || null,
      customerId: customer.id,
      treatmentId: treatmentId.current,
      customerName: faceNames[root?.userData?.characterId] || customer.name,
      mode: mode === 'daily' ? 'campaign' : mode,
      sandbox,
      daily: mode === 'daily' ? customer.dailyId || true : false,
      score: score.score,
      breakdown: score.breakdown,
      stars: score.stars,
      stats: { completed, total: totalB, mistakes: mistakesN, accuracy: score.accuracy, timeMs },
      completed,
      total: totalB,
      mistakes: mistakesN,
      accuracy: score.accuracy,
      timeMs,
      bestStreak: s.bestStreak,
      pores: s.pores || 0,
      longest: s.longest || 0,
      hairs: s.hairs || 0,
      rewards: rewardOf(customer),
      stagesDone: ['treat'],
    };
    let saved = null;
    try {
      saved = await progress.saveTreatmentResult(result);
    } catch (e) {
      console.warn('[treatment] save failed', e);
      toast(e?.message ? `Not saved: ${e.message}` : 'Could not save this result.', 'bad', 3500);
    }
    await refreshProfile();
    const now = gameStore.getState();
    if (now.screen !== 'treatment' || now.customer !== customer) return; // the player has left in the meantime
    showResults({ ...result, saved: saved || null });
  }, [customer, mode, sandbox, plannedTotal, lines, say, faceNames, root, quiet]);

  // a close look at the best case, before and after, for the picture at the end
  const takeCloseUp = useCallback(() => {
    if (finished.current) return;
    const best = layerRef.current?.showpiece?.();
    if (!best || (closeUp.current && closeUp.current.rank <= best.rank)) return;
    const url = snapshot.capture({ close: best, width: 1000, quality: 0.9 });
    if (!url) return;
    closeUp.current = best;
    setSnapshot('closeBefore', url);
  }, []);

  /* ---------- events from the 3D layer ---------- */
  const onEvent = useCallback(
    (evt) => {
      if (!evt || finished.current) return;
      switch (evt.type) {
        case 'ready':
          stats.current.total = evt.total ?? stats.current.total;
          if (customer?.freeplay && evt.total < plannedTotal) toast(`Only ${evt.total} fit on the face. Big patches need more room.`, 'info', 2800);
          setLeftByType((evt.blemishes || []).reduce((m, b) => ((m[b.type] = (m[b.type] || 0) + (b.state === 'done' ? 0 : 1)), m), {}));
          setCounts({ done: 0, total: evt.total ?? stats.current.total });
          // (not in Live: it has no results page, and taking the photo holds the picture still for a moment)
          if (!snapTaken.current && !customer?.live) {
            snapTaken.current = true;
            // the before photo, taken from the starting view once the cases are on the face
            setTimeout(() => { setSnapshot('before', snapshot.capture()); takeCloseUp(); }, 900);
          }
          break;
        case 'casesAdded':
          stats.current.poppedAt = 0;
          stats.current.total = evt.total;
          {
            const open = (evt.blemishes || []).filter((b) => b.state !== 'done');
            setLeftByType(open.reduce((m, b) => ((m[b.type] = (m[b.type] || 0) + 1), m), {}));
            setCounts({ done: evt.total - open.length, total: evt.total });
          }
          // something worth a close-up may have come: its picture is taken once the new plugs have grown
          if (!customer?.live) setTimeout(takeCloseUp, 1900);
          break;
        case 'allClear':
          sfx(['treatment_complete', 'success_chime']);
          if (customer?.live) break; // viewers send the next ones
          if (watchRef.current) {
            setRefill((n) => n + 1);
            break;
          }
          if (customer?.tale) { finishTreatment(); break; } // they have somewhere to be: straight to the before and after
          setMore(randomCounts(8));
          setHidden(false);
          setAdding('clear');
          break;
        case 'holes':
          setHoles(evt.left);
          setBigHoles(evt.big || 0);
          break;
        case 'allPopped':
          stats.current.poppedAt = performance.now();
          if (!customer?.live && !watchRef.current) toast('All popped! Press the holes to clean them out and close them.', 'info', 3200);
          break;
        case 'progress':
          if (evt.stage === 'treat' && evt.total != null) setCounts({ done: evt.done ?? 0, total: evt.total });
          break;
        case 'blemishDone':
          if (customer?.live) theTally().hear(evt);
          stats.current.completed += 1;
          if (evt.blemishType) setLeftByType((m) => ({ ...m, [evt.blemishType]: Math.max(0, (m[evt.blemishType] || 0) - 1) }));
          setCounts((c) => ({ ...c, done: Math.max(c.done, stats.current.completed) }));
          stats.current.streak += 1;
          stats.current.bestStreak = Math.max(stats.current.bestStreak, stats.current.streak);
          setStreak(stats.current.streak);
          setGuide((g) => (g === 0 || g === 1 ? 2 : g));
          {
            const { completed: did, total: all } = stats.current;
            const told = (did >= all - 1 && did < all && tell('almost')) || (did >= all / 2 && tell('half')) || (did >= 1 && tell('first'));
            if (!told && !quiet && Math.random() < (customer?.tale ? 0.2 : 0.35)) say(pick(lines.relief), 1800);
          }
          break;
        case 'mistake': {
          stats.current.mistakes += 1;
          setMistakes(stats.current.mistakes);
          stats.current.streak = 0;
          setStreak(0);
          if (evt.text || evt.message) toast(evt.text || evt.message, 'bad', 1800);
          break;
        }
        case 'wrongTool':
          want(evt.tool);
          break;
        case 'toolSwitch':
          treatmentStore.setState({ activeTool: evt.tool });
          break;
        case 'hairs':
          if (customer?.live) theTally().hear(evt);
          // one hair at a time: the counter counts those too
          stats.current.hairs = (stats.current.hairs || 0) + 1;
          clearTimeout(poresTimer.current);
          setPores({ ...evt, hairs: true });
          poresTimer.current = setTimeout(() => setPores(null), evt.out >= evt.total ? 2500 : 5000);
          break;
        case 'pores':
          if (customer?.live) theTally().hear(evt);
          // while the pores come out, the counter at the top counts them
          stats.current.pores = Math.max(evt.out, stats.current.pores || 0);
          stats.current.longest = Math.max(evt.longest, stats.current.longest || 0);
          clearTimeout(poresTimer.current);
          if (evt.out) {
            setPores(evt);
            if (evt.out >= evt.total) tell('nose');
            poresTimer.current = setTimeout(() => setPores(null), evt.out >= evt.total ? 3500 : 6000);
          } else setPores(null);
          break;
        case 'hint':
          if (evt.text) toast(evt.text, 'info', 2000);
          break;
        case 'hover':
          setHover(evt.blemish || null);
          break;
        case 'reaction':
          reactions.emit(evt.mood || 'neutral', evt.text);
          if (evt.text) say(evt.text);
          else if (evt.mood === 'wince') say(pick(lines.wince), 1600);
          break;
        case 'treatmentDone':
          stats.current.treatStats = evt.stats || null;
          if (evt.stats?.allDone !== false) finishTreatment();
          break;
        default:
          break;
      }
    },
    [say, lines, finishTreatment, customer, plannedTotal, tell, quiet]
  );

  useEffect(() => {
    treatmentStore.setState({ onEvent });
  }, [onEvent]);

  /* ---------- tools ---------- */
  const tools = useMemo(() => {
    const list = TOOLS.filter((t) => TOOL_KEYS.includes(t.id));
    return list.length ? list.sort((a, b) => TOOL_KEYS.indexOf(a.id) - TOOL_KEYS.indexOf(b.id)) : TOOLS;
  }, []);
  const toolLocked = (t) => {
    if (sandbox) return false;
    if (Array.isArray(unlocked) && unlocked.includes(t.id)) return false;
    return (t.unlockLevel || 1) > level;
  };
  const selectTool = (t) => {
    if (toolLocked(t)) {
      sfx(['ui_error']);
      toast(`${t.name} unlocks at level ${t.unlockLevel}.`, 'bad');
      return;
    }
    sfx(['tool_select', 'ui_click']);
    treatmentStore.setState({ activeTool: t.id });
    setToolsOpen(false);
  };
  const nextCase = () => {
    const n = layerRef.current?.nextCase?.();
    if (!n) return;
    sfx(['ui_click']);
    const t = tools.find((x) => x.id === n.tool);
    // the player picks the tools: this one only lights up, unless the one in hand works there too
    if (t && !toolLocked(t) && !autoTool) !n.fits && want(t.id);
    else if (t && !toolLocked(t)) treatmentStore.setState({ activeTool: t.id });
    setGuide((g) => (g === 2 ? 3 : g));
  };

  const nextRef = useRef();
  nextRef.current = nextCase;
  useEffect(() => offer('next', () => nextRef.current()), []);

  /* ---------- Freeplay: more cases mid-round ---------- */
  const openAdd = () => {
    const room = layerRef.current?.roomForMore?.() ?? 0;
    if (!room) return toast('The face is full. Clear a few cases first.', 'info', 2200);
    sfx(['ui_click']);
    setMore(randomCounts(Math.min(6, room)));
    setAdding('add');
  };
  const addMore = () => {
    const wanted = Object.values(more).reduce((a, n) => a + n, 0);
    layerRef.current?.setPlugs?.(plugStore.getState());
    const added = layerRef.current?.addCases?.(spreadCounts(more)) ?? 0;
    if (added < wanted) toast(`Only ${added} fit on the face. Big patches need more room.`, 'info', 2800);
    sfx(['success_chime']);
    setAdding(null);
    if (cameraApi.reset) cameraApi.reset();
  };

  // touching the face puts the tools away again
  useEffect(() => {
    if (!toolsOpen) return undefined;
    const shut = (e) => {
      if (e.target?.tagName === 'CANVAS') {
        setToolsOpen(false);
        setFocusOpen(false);
      }
    };
    window.addEventListener('pointerdown', shut);
    return () => window.removeEventListener('pointerdown', shut);
  }, [toolsOpen]);

  /* ---------- keyboard ---------- */
  const keyRef = useRef();
  keyRef.current = (e) => {
    if (e.target?.tagName === 'INPUT') return;
    if (e.metaKey || e.ctrlKey || e.altKey) return; // leave browser shortcuts alone
    const k = e.key.toLowerCase();
    if (k === 'escape') {
      if (watching) stopWatching();
    else if (adding) setAdding(null);
      else if (confirmFinish) setConfirmFinish(false);
      else if (hidden && !paused) setHidden(false); // a pause behind a hidden interface could not be seen
      else setPaused((p) => !p);
      return;
    }
    if (stopped) return;
    if (k === 'n') nextCase();
    else if (k === 'h') setHidden((h) => !h);
    else if (k === 'u') toggleUv();
    else if (k === 'f') toggleFullscreen();
    else if (k === 'r') cameraApi.reset();
    else if (/^[0-9]$/.test(k)) {
      const t = tools[k === '0' ? 9 : parseInt(k, 10) - 1];
      if (t) selectTool(t);
    }
  };
  useEffect(() => {
    const onKey = (e) => keyRef.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const stopWatching = () => {
    setWatching(false);
    customer.watch = false; // Restart and Play again are for the player from here on
    if (refill) {
      setRefill(0);
      setMore(randomCounts(8));
      setAdding('clear');
    } else if (!left && holes) toast('Your turn. Press a hole to clean it out and close it.', 'info', 2200);
    else toast('Your turn. Press on a case to treat it.', 'info', 2200);
  };

  // the phone's Back button: close what is open, then pause, then leave
  const backRef = useRef();
  backRef.current = () => {
    if (adding) setAdding(null);
    else if (confirmFinish) setConfirmFinish(false);
    else if (hidden) setHidden(false);
    else if (paused) go('menu');
    else setPaused(true);
  };
  useEffect(() => {
    if (ON_STAGE) return undefined; // a swipe back must not stop a stream
    const onBack = () => backRef.current();
    window.addEventListener('pp:back', onBack);
    return () => window.removeEventListener('pp:back', onBack);
  }, []);

  /* ---------- derived ---------- */
  const total = counts.total || plannedTotal;
  const left = Math.max(0, total - counts.done);
  const frac = total ? counts.done / total : 0;
  const minimal = hudMode === 'minimal';
  const activeToolDef = TOOLS.find((t) => t.id === activeTool);
  const fmtTime = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')}`;
  const blemishName = (type) => BLEMISH_TYPES?.[type]?.name || BLEMISH_TYPES?.[type]?.label || type;
  const areaCounts = useMemo(() => {
    const m = {};
    (customer?.conditions || []).forEach((c) => {
      m[c.area] = (m[c.area] || 0) + (c.count || 1);
    });
    return m;
  }, [customer]);
  const focusArea = (a, d = 0.26) => {
    const area = root?.userData?.areas?.[a];
    if (area) cameraApi.focus(area.point, area.normal, d);
    sfx(['ui_click']);
  };
  const how = hover && (hover.how || BLEMISH_TYPES?.[hover.type]?.interaction); // (a big cyst changes with each step)
  const hintText = HOW[how]
    ? HOW[how]
    : hover
    ? `${hover.name || blemishName(hover.type)}: ${hover.hint || `use the ${TOOLS.find((t) => t.id === hover.tool)?.name || 'right tool'}`}`
    : counts.done > 0
      ? '' // they know how it works: leave the face clear
      : autoTool
        ? 'Press and hold a spot to pop it.'
        : 'Pick a tool, then press on a spot.';
  const askFinish = () => (left > 0 ? setConfirmFinish(true) : finishTreatment());

  if (!customer) return null;

  // cases left for each tool (counted by the tool each case is best treated with)
  const toolWork = {};
  for (const [type, n] of Object.entries(leftByType)) {
    const best = BLEMISH_TYPES?.[type]?.tools?.[0];
    if (best && n > 0) toolWork[best] = (toolWork[best] || 0) + n;
  }
  // the tools for what is left on the face, one press away
  const byId = (id) => tools.find((t) => t.id === id && !toolLocked(t));
  const needed = Object.entries(toolWork).sort((a, b) => b[1] - a[1]).map(([id]) => id);
  const quick = autoTool ? [] : [...new Set([wanted, ...needed, holes > 0 && 'cleanser', bigHoles > 0 && 'needle', 'extractor', 'swabs'])].filter((id) => id && id !== activeTool && byId(id)).slice(0, 3).map(byId);
  const tray = (dim) => (
    <div className="hud-left panel" style={dim ? { opacity: 0.55 } : undefined}>
      {tools.map((t, i) => (
        <button
          key={t.id}
          className={`tool-btn ${activeTool === t.id ? 'active' : ''} ${toolLocked(t) ? 'locked' : ''} ${!OPTIONAL_TOOLS.has(t.id) && !toolWork[t.id] && counts.total ? 'idle' : ''} ${OPTIONAL_TOOLS.has(t.id) ? 'optional' : ''}`}
          onClick={() => selectTool(t)}
          title={`${t.name}${t.desc ? ` · ${t.desc}` : ''}${i < 10 ? ` (${(i + 1) % 10})` : ''}`}
          aria-label={`${t.name}${toolWork[t.id] ? `, ${toolWork[t.id]} left` : ''}`}
          aria-pressed={activeTool === t.id}
        >
          {!dim && i < 10 && <span className="key">{(i + 1) % 10}</span>}
          <span className="tool-ico">{toolLocked(t) ? <Icon name="lock" size={20} /> : <ToolIcon tool={t} />}</span>
          {!dim && <span className="tool-name">{t.short || t.name.split(' ').slice(-1)[0]}</span>}
          {!dim && toolWork[t.id] > 0 && <span className="tool-count">{toolWork[t.id]}</span>}
        </button>
      ))}
      {!dim && (
        <button
          className={`tool-btn auto-tool ${autoTool ? 'active' : ''}`}
          onClick={() => {
            updateSettings({ autoTool: !autoTool });
            sfx([autoTool ? 'ui_toggle_off' : 'ui_toggle_on', 'ui_click']);
            toast(autoTool ? 'Auto tool off. You pick the tools.' : 'Auto tool on. Press any case and the right tool is picked for you.', 'info', 2600);
          }}
          title="Auto tool: pressing a case picks the right tool"
          aria-pressed={autoTool}
          aria-label="Auto tool"
        >
          <span className="tool-ico"><Icon name="sparkle" size={20} /></span>
          <span className="tool-name">{autoTool ? 'Auto on' : 'Auto off'}</span>
        </button>
      )}
    </div>
  );

  if (watching) {
    return (
      <div className="hud">
        <button className="watch-cover" onClick={stopWatching} aria-label="Stop watching and take over">
          <span className="watch-tip">Watching. Tap to take over</span>
        </button>
      </div>
    );
  }

  // the same one with the interface hidden (H): the chat stays linked and the pimples keep coming
  const liveLayer = live && <LiveLayer key="live" running={toolsReady && !stopped} tucked={toolsOpen || hidden} waitSlot={waitSlot} goalSlot={goalSlot} />;

  /* ---------- hidden (recording) mode ---------- */
  if (hidden) {
    return (
      <div className="hud">
        <div className="mini-progress">
          <div className="progress">
            <span style={{ width: `${frac * 100}%` }} />
          </div>
        </div>
        {liveLayer}
        {tray(true)}
        <button className="btn btn-icon hud-mini-toggle" onClick={() => setHidden(false)} aria-label="Show interface (H)">
          <Icon name="eye" />
        </button>
      </div>
    );
  }

  return (
    <div className="hud">
      <div className="hud-top">
        {!minimal && !ON_TALL && !story && (
          <div className="hud-customer panel">
            <Avatar customer={customer} size={40} />
            <div className="col" style={{ gap: 1, minWidth: 0 }}>
              <strong className="who-name">{faceNames[root?.userData?.characterId] || customer.name}</strong>
              <span className="tiny muted who-sub">
                {live ? 'Live' : sandbox ? 'Freeplay · no timer' : `${fmtTime} · ${mistakes} mistake${mistakes === 1 ? '' : 's'}`}
              </span>
            </div>
          </div>
        )}
        <div className="stepper">
          <div className="cases-pill panel">
            <span className={`cases-num ${pores ? 'wide' : ''}`}>{pores ? pores.out : left || holes}</span>
            <span className="col" style={{ gap: 4, minWidth: 90 }}>
              <span className="tiny" style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                {pores
                  ? <>of {pores.total} {pores.hairs ? 'hairs' : 'pores'}<span className="hide-mobile"> · longest {pores.longest.toFixed(1)} mm</span></>
                  : left || !holes ? (left === 1 ? 'case left' : 'cases left') : holes === 1 ? 'hole to close' : 'holes to close'}
              </span>
              {ON_STAGE && <span className="stage-waiting" ref={setWaitSlot} />}
              <span className="progress" style={{ height: 5 }}>
                <span style={{ width: `${(pores ? pores.out / pores.total : frac) * 100}%` }} />
              </span>
            </span>
            {streak >= 3 && !live && (
              <span className="streak" key={streak}>
                {streak} in a row
              </span>
            )}
          </div>
        </div>
        <div className="row" style={{ pointerEvents: 'auto', gap: 8 }}>
          {!live && (
            <button className="btn btn-primary finish-btn" onClick={askFinish} title="Finish and see the results">
              <Icon name="check" size={16} /> <span className="lbl">Finish</span>
            </button>
          )}
          <button className="btn btn-icon pause-btn" onClick={() => setPaused(true)} aria-label="Pause" title="Pause (Esc)">
            <Icon name="pause" size={16} />
          </button>
        </div>
      </div>

      {liveLayer}

      {story && !minimal && (
        <div className="story-chip panel">
          <Avatar customer={customer} size={34} />
          <span className="story-who">
            <strong>{firstName(faceNames[root?.userData?.characterId] || customer.name)}</strong>
            <span>{clockText(story, left || !counts.total ? frac : 1)}</span>
          </span>
          <button className="story-skip" onClick={hush} aria-label="Skip the story" title="Skip the story: just popping">
            ✕
          </button>
        </div>
      )}

      {speech && !live && (
        <div className="speech" key={speech.k}>
          {speech.text}
        </div>
      )}

      {toolsOpen && tray(false)}

      {(toolsOpen || (customer.freeplay && !live)) && (
      <div className="hud-right panel">
        {customer.freeplay && !live && (
          <button className="btn btn-warm add-btn" onClick={openAdd} title="Put more cases on the face">
            <Icon name="plus" size={20} /> Add
          </button>
        )}
        {toolsOpen && (
          <>
            <button className="btn btn-icon" onClick={() => cameraApi.reset()} title="Reset camera (R)" aria-label="Reset camera">
              <Icon name="reset" size={18} />
            </button>
            <button className="btn btn-icon hide-mobile" onClick={() => cameraApi.zoom(0.22)} title="Zoom in" aria-label="Zoom in">
              <Icon name="zoomIn" size={18} />
            </button>
            <button className="btn btn-icon hide-mobile" onClick={() => cameraApi.zoom(-0.28)} title="Zoom out" aria-label="Zoom out">
              <Icon name="zoomOut" size={18} />
            </button>
            <button className={`btn btn-icon ${focusOpen ? 'active' : ''}`} onClick={() => setFocusOpen((o) => !o)} title="Look at an area" aria-label="Look at an area">
              <Icon name="focus" size={18} />
            </button>
            <button
              className={`btn btn-icon ${camLocked ? 'active' : ''}`}
              onClick={() => {
                cameraApi.setUserLock(!cameraApi.isLocked());
                toast(cameraApi.isLocked() ? 'Left-drag now only uses the tool. Zoom and right-drag still move the view.' : 'Drag clear skin to turn the head.', 'info', 2200);
              }}
              title="Optional: stop left-drag from turning the head"
              aria-label="Lock rotation"
            >
              <Icon name={camLocked ? 'lock' : 'hand'} size={18} />
            </button>
            <button className={`btn btn-icon ${uv ? 'active' : ''}`} onClick={toggleUv} title="UV light: clogged pores glow (U)" aria-label="UV light" aria-pressed={uv}>
              <Icon name="bulb" size={18} />
            </button>
            <button className="btn btn-icon" onClick={() => setHidden(true)} title="Hide interface (H)" aria-label="Hide interface">
              <Icon name="eyeOff" size={18} />
            </button>
            <button className="btn btn-icon hide-mobile" onClick={toggleFullscreen} title="Fullscreen (F)" aria-label="Fullscreen">
              <Icon name="fullscreen" size={18} />
            </button>
          </>
        )}
      </div>
      )}

      {focusOpen && (
        <div className="panel focus-menu" style={{ position: 'absolute', right: 80, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'auto' }}>
          {Object.keys(AREA_LABELS).map((a) => (
            <button key={a} className="btn" style={{ minHeight: 38, justifyContent: 'space-between', gap: 14 }} onClick={() => focusArea(a)}>
              {(isBack ? BACK_LABELS : AREA_LABELS)[a]}
              {areaCounts[a] ? <span className="chip peach">{areaCounts[a]}</span> : null}
            </button>
          ))}
        </div>
      )}

      {isPlaceholder && !minimal && (
        <div className="placeholder-badge">
          {ON_STAGE ? (
            <span className="placeholder-tag">Placeholder head · realistic model not loaded</span>
          ) : (
            <button className="btn" style={{ pointerEvents: 'auto' }} onClick={() => window.location.reload()}>
              <Icon name="reset" size={16} /> The face didn’t load. Try again
            </button>
          )}
        </div>
      )}

      <div className="hud-bottom">
        <button
          className="btn tool-now"
          onClick={() => {
            sfx(['ui_click']);
            setToolsOpen((o) => !o);
            setFocusOpen(false);
          }}
          aria-expanded={toolsOpen}
          aria-label={`${toolsOpen ? 'Hide' : 'Show'} the tools. In hand: ${activeToolDef?.name || 'none'}`}
        >
          {activeToolDef && <ToolIcon tool={activeToolDef} />}
          <Icon name="chevronUp" size={18} />
        </button>
        {guide >= 0 && toolsReady ? (
          <RoundGuide step={guide} onStep={setGuide} />
        ) : (
          !ON_STAGE && // viewers can't press anything: that room is for the team goal
          showHints &&
          hintText &&
          !toolsOpen &&
          !minimal && (
            <div className={`hint-bar panel ${quick.length ? 'over' : ''}`}>
              <span className="hint-text">{hintText}</span>
            </div>
          )
        )}
        {ON_STAGE && <div className="stage-goal" ref={setGoalSlot} />}
        {quick.length > 0 && !(guide >= 0 && toolsReady && guide > 2) && (
          <div className="quick-tools">
            {quick.map((t) => (
              <button key={t.id} className={`btn quick-tool ${wanted === t.id ? 'want' : ''}`} onClick={() => selectTool(t)} title={t.name} aria-label={`Take the ${t.name}`}>
                <ToolIcon tool={t} />
                <span>{t.short || t.name.split(' ').slice(-1)[0]}</span>
              </button>
            ))}
          </div>
        )}
        {(left > 0 || holes > 0) && (
          <button className="btn next-case" onClick={nextCase} title={`Go to the next ${left ? 'case' : 'hole'} (N)`}>
            <Icon name="target" size={18} /> Next {left ? 'case' : 'hole'}
          </button>
        )}
      </div>

      {adding && (
        <Modal title={adding === 'clear' ? 'All clear!' : 'Add more'} onClose={() => setAdding(null)}>
          <div className="col" style={{ gap: 12 }}>
            <CasePicker counts={more} onChange={setMore} max={layerRef.current?.roomForMore?.() ?? 24} adding />
            {more.packedNose > 0 && <PlugSliders />}
            <div className="freeplay-go">
              <AddButton counts={more} onClick={addMore} />
              {adding === 'clear' && (
                <button
                  className="btn btn-block"
                  onClick={() => {
                    setAdding(null);
                    finishTreatment();
                  }}
                >
                  Finish and see results
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}

      {confirmFinish && (
        <Modal title="Finish now?" onClose={() => setConfirmFinish(false)}>
          <div className="col" style={{ gap: 10 }}>
            <p className="small" style={{ lineHeight: 1.5 }}>
              {left} {left === 1 ? 'case is' : 'cases are'} still on the face. You can finish now; the score counts what you cleared.
            </p>
            <button className="btn btn-primary btn-block" onClick={() => setConfirmFinish(false)}>
              Keep cleaning
            </button>
            <button
              className="btn btn-block"
              onClick={() => {
                setConfirmFinish(false);
                finishTreatment();
              }}
            >
              Finish and see results
            </button>
          </div>
        </Modal>
      )}

      {paused && (
        <Modal title="Paused" onClose={() => setPaused(false)}>
          <div className="col" style={{ gap: 10 }}>
            <button className="btn btn-primary btn-block" onClick={() => setPaused(false)}>
              <Icon name="play" size={16} /> Resume
            </button>
            <button
              className="btn btn-block"
              onClick={() => {
                setPaused(false);
                gameStore.setState({ customer: { ...customer } });
              }}
            >
              <Icon name="reset" size={16} /> Restart
            </button>
            {SoundSettingsPanel ? (
              <SoundSettingsPanel compact />
            ) : (
              <div className="col" style={{ gap: 4, padding: '6px 2px' }}>
                <span className="small muted">Master volume</span>
                <Slider value={master} onChange={(v) => updateSettings({ master: v })} label="Master volume" />
              </div>
            )}
            <VibrationRow />
            <LessGoreRow sub="No blood after a pop" onChange={(v) => updateSettings({ blood: !v })} />
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span className="small">Minimal interface</span>
              <Toggle on={minimal} onChange={(v) => updateSettings({ hud: v ? 'minimal' : 'full' })} label="Minimal interface" />
            </div>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span className="small">Auto tool: press a case, get the right tool</span>
              <Toggle on={autoTool} onChange={(v) => updateSettings({ autoTool: v })} label="Auto tool" />
            </div>
            <div className="controls-help small">
              {TOUCH ? (
                <>
                  <div><b>Zoom:</b> pinch</div>
                  <div><b>Turn the head:</b> drag clear skin</div>
                  <div><b>Look closer:</b> double-tap a spot</div>
                  <div><b>Tools:</b> press on a case</div>
                </>
              ) : (
                <>
                    <div><b>Zoom:</b> scroll wheel, trackpad pinch, or + and −</div>
                    <div><b>Turn the head:</b> drag clear skin, or right-drag</div>
                    <div><b>Move the view:</b> Space + drag, or middle-drag</div>
                    <div><b>Look closer:</b> double-click a spot. R resets the view.</div>
                    <div><b>Tools:</b> press on a case. Number keys pick a tool.</div>
                    <div><b>Shortcuts:</b> N next case, H hide the buttons, U UV light, F fullscreen</div>
                </>
              )}
            </div>
            {customer.freeplay && !live && (
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className="small">Customers with a story</span>
                <Toggle
                  on={tales}
                  onChange={(v) => {
                    setStories(v);
                    setTales(v);
                    if (!v && customer.tale) hush();
                    else if (v && (!customer.tale || customer.hushed)) {
                      setPaused(false);
                      startStory();
                    }
                  }}
                  label="Customers with a story"
                />
              </div>
            )}
            {customer.freeplay && !live && (
              <button
                className="btn btn-block"
                onClick={() => {
                  setPaused(false);
                  setWatching(true);
                }}
              >
                <Icon name="eye" size={16} /> Just watch
              </button>
            )}
            <button className="btn btn-danger btn-block" onClick={() => go('menu')}>
              <Icon name="home" size={16} /> {isAdmin() ? 'Quit to menu' : 'Leave this round'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
