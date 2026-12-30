import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { AnimatedNumber, Avatar, Stars } from '../components/common.jsx';
import { useGame, go, startTreatment, toast } from '../app/gameStore.js';
import { CUSTOMERS, TOOLS, sfx } from '../app/modules.js';

const TOOL_OR_CUSTOMER_NAME = (id) => TOOLS.find((t) => t.id === id)?.name || CUSTOMERS.find((c) => c.id === id)?.name || id;
import AdSlot from '../ads/AdSlot.jsx';
import ResultsAds from '../ads/ResultsAds.jsx';
import RewardedButton from '../ads/RewardedButton.jsx';
import { ADS, h5Ready } from '../ads/config.js';
import { showInterstitial } from '../ads/adsense.js';
import { fetchAhead, nextStory, startStory, storiesOn } from '../app/stories.js';
import { clockText } from '../game/data/stories.js';
import { progress } from '../app/modules.js';
import { refreshProfile } from '../app/gameStore.js';
import { useAdmin } from '../services/admin.js';

/** Next round, with a full-screen ad between customers every few rounds (never mid-round). */
async function nextRound(customer, start = () => startTreatment(customer)) {
  let n = 0;
  try {
    n = Number(sessionStorage.getItem('asmr.rounds') || 0) + 1;
    sessionStorage.setItem('asmr.rounds', String(n));
  } catch {
    /* private mode */
  }
  const every = ADS.placements.interstitial?.everyRounds || 3;
  if (h5Ready('interstitial') && n % every === 0) await showInterstitial('next-customer');
  start();
}
import { medalFor } from './scoring.js';
import { cardFacts, drawResultCard } from '../game/resultCard.js';
import { isCustomerUnlocked } from './customerLogic.js';

function BeforeAfter({ before, after }) {
  const [x, setX] = useState(0.5);
  const box = useRef();
  const drag = useRef(false);
  const move = (e) => {
    if (!drag.current || !box.current) return;
    const r = box.current.getBoundingClientRect();
    setX(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)));
  };
  useEffect(() => {
    // little reveal sweep on open
    let t0;
    let raf;
    const run = (t) => {
      t0 = t0 || t;
      const k = Math.min(1, (t - t0) / 1600);
      setX(0.5 + Math.sin(k * Math.PI * 2) * 0.32 * (1 - k));
      if (k < 1) raf = requestAnimationFrame(run);
    };
    raf = requestAnimationFrame(run);
    return () => cancelAnimationFrame(raf);
  }, []);
  if (!before || !after) {
    return (
      <div className="ba-wrap" style={{ display: 'grid', placeItems: 'center', cursor: 'default' }}>
        {after ? <img src={after} alt="After treatment" /> : <span className="muted">No snapshot available</span>}
      </div>
    );
  }
  return (
    <div
      ref={box}
      className="ba-wrap"
      onPointerDown={(e) => {
        drag.current = true;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        move(e);
      }}
      onPointerMove={move}
      onPointerUp={() => (drag.current = false)}
      onPointerCancel={() => (drag.current = false)}
    >
      <img src={after} alt="After treatment" />
      <img src={before} alt="Before treatment" style={{ clipPath: `inset(0 ${(1 - x) * 100}% 0 0)` }} />
      <div className="ba-handle" style={{ left: `${x * 100}%` }} />
      <span className="ba-label" style={{ left: 12 }}>
        Before
      </span>
      <span className="ba-label" style={{ right: 12 }}>
        After
      </span>
    </div>
  );
}

const loadPicture = (src) =>
  new Promise((res) => {
    if (!src) return res(null);
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = src;
    return undefined;
  });

/** The card as a file: tall on a phone held upright, wide everywhere else. */
async function makeCard({ pictures, result, stars, customer }) {
  const [before, after] = await Promise.all(pictures.map(loadPicture));
  await document.fonts?.ready;
  const cv = drawResultCard({ before, after, result, stars, name: (result.customerName || customer?.name || '').split(' ')[0], tall: window.innerHeight > window.innerWidth });
  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('no picture'))), 'image/png'));
}

/** Phones keep a picture through their own share sheet ("Save image"); a computer downloads it. */
async function keepPicture(blob, name) {
  const file = typeof File === 'function' ? new File([blob], name, { type: 'image/png' }) : null;
  if (file && window.matchMedia?.('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'closed';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 20000);
  return 'saved';
}

export default function ResultsScreen() {
  const result = useGame((s) => s.result);
  const customer = useGame((s) => s.customer);
  const snapshots = useGame((s) => s.snapshots);
  const profile = useGame((s) => s.profile);
  const mode = useGame((s) => s.mode);
  const { admin } = useAdmin();
  const [revealed, setRevealed] = useState(false);
  const [doubled, setDoubled] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!result) {
      go('menu');
      return;
    }
    const t = setTimeout(() => setRevealed(true), 250);
    const timers = [];
    for (let i = 0; i < (customer?.freeplay ? result.stars : result.saved?.stars ?? result.stars); i++) timers.push(setTimeout(() => sfx([`star_${i + 1}`, 'success_chime']), 600 + i * 280));
    if (!result.sandbox) timers.push(setTimeout(() => sfx(['coin']), 1500), setTimeout(() => sfx(['xp_tick']), 1750));
    if (result.saved?.leveledUp || result.saved?.levelUp) timers.push(setTimeout(() => sfx(['level_up']), 2300));
    return () => {
      clearTimeout(t);
      timers.forEach(clearTimeout);
    };
  }, [result]);

  const nextCustomer = useMemo(() => {
    if (!customer) return null;
    const list = CUSTOMERS.filter((c) => isCustomerUnlocked(c, profile));
    const i = list.findIndex((c) => c.id === customer.id);
    return list[i + 1] || null;
  }, [customer, profile]);

  const [comes] = useState(nextStory); // the customer after this one
  const tells = !!customer?.freeplay && storiesOn();
  useEffect(() => {
    if (tells) fetchAhead(comes);
  }, [tells, comes]);

  if (!result) return null;
  const saved = result.saved || {};
  // Freeplay is scored here: the saved result counts against the customer's usual number of cases
  const own = !!customer?.freeplay;
  const stars = own ? result.stars : saved.stars ?? result.stars;
  const score = !own && typeof saved.score === 'number' ? saved.score : result.score;
  const unlocks = [...(saved.newTools || []), ...(saved.newCustomers || []), ...(saved.unlocks || [])];
  const achievements = saved.achievements || [];
  const coins = result.sandbox ? 0 : saved.coins ?? saved.coinsEarned ?? 0;
  const xp = result.sandbox ? 0 : saved.xp ?? saved.xpEarned ?? 0;
  const medal = (!own && saved.medal) || medalFor(stars);
  // a customer is only as happy as the share of the face that got treated
  const cleared = result.total ? result.completed / result.total : 1;
  const happy = Math.round(score * cleared);
  const sat = revealed ? happy : 0;
  const satisfaction = happy >= 90 ? 'Delighted' : happy >= 70 ? 'Very happy' : happy >= 40 ? 'Satisfied' : 'Not impressed';
  const missed = Math.max(0, (result.total || 0) - (result.completed || 0));
  const tip =
    missed > 0
      ? `${missed} ${missed === 1 ? 'case was' : 'cases were'} left. Clear the whole face to earn stars.`
      : result.mistakes > 0 && stars < 3
        ? 'Whole face cleared. Go slower on the pulls to avoid mistakes and earn more stars.'
        : null;

  // the close look at the nose, the cyst or the hairs shows more than the whole face
  const pictures = snapshots.closeBefore && snapshots.closeAfter ? [snapshots.closeBefore, snapshots.closeAfter] : [snapshots.before, snapshots.after];
  const share = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const blob = await makeCard({ pictures, result: { ...result, score }, stars, customer });
      const how = await keepPicture(blob, `pore-perfect-${customer?.id || 'result'}.png`);
      if (how === 'saved') toast('Picture saved.', 'good');
    } catch {
      toast('The picture could not be made. Try it once more.', 'bad');
    }
    setSaving(false);
  };

  return (
    <div className="screen" style={{ background: 'rgba(10,37,33,0.94)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)' }}>
      <div className="results-layout">
        <div className="col" style={{ gap: 14 }}>
          <div className="results-head">
            <Avatar customer={customer} size={52} />
            <h2>
              {(result.customerName || customer?.name || '').split(' ')[0]} is {satisfaction.toLowerCase()}
              {happy >= 40 ? '!' : '.'}
            </h2>
          </div>
          <BeforeAfter before={pictures[0]} after={pictures[1]} />
          {result.story && <p className="story-end">“{missed > 0 ? result.story.early : result.story.end}”</p>}
          <p className="tiny muted">Drag across the picture to compare before and after.</p>
        </div>

        <div className="panel pad col" style={{ gap: 16 }}>
          <div className="results-score" style={{ position: 'relative' }}>
            <Stars count={stars} size={44} animate />
            <span className="score-big">
              <AnimatedNumber value={score} duration={1200} />
            </span>
            <span className="muted">points</span>
            {medal && <div className={`medal ${medal}`}>{medal[0].toUpperCase() + medal.slice(1)}</div>}
            {(result.pores > 0 || result.hairs > 0) && (
              <div className="results-facts">
                {cardFacts(result).map((f) => <span key={f.label} className="chip peach"><b>{f.value}</b> {f.label}</span>)}
              </div>
            )}
            {result.bestStreak >= 3 && <span className="chip mint">Best streak: {result.bestStreak} in a row</span>}
          </div>
          {tip && <p className="small results-tip">{tip}</p>}

          <div className="col" style={{ gap: 8 }}>
            <span className="small muted">How happy they are</span>
            <div className="satisfaction">
              <span style={{ left: `${sat}%` }} />
            </div>
          </div>

          <AdSlot placement="resultsMiddle" />

          <div>
            {result.breakdown?.map((b) => (
              <div key={b.label} className="breakdown-row">
                <span className="muted">
                  {b.label} <span style={{ color: 'var(--text-1)' }}>{b.value}</span>
                </span>
                <strong>
                  {b.points}/{b.max}
                </strong>
              </div>
            ))}
          </div>

          {result.sandbox ? (
            admin && <span className="chip">Freeplay doesn't earn coins or XP</span>
          ) : (
            <div className="row" style={{ gap: 10 }}>
              <span className="stat-pill" style={{ flex: 1, justifyContent: 'center' }}>
                <span className="ico coin">●</span>
                <AnimatedNumber value={coins} prefix="+" duration={1400} />
              </span>
              <span className="stat-pill" style={{ flex: 1, justifyContent: 'center' }}>
                <span className="ico lvl">XP</span>
                <AnimatedNumber value={xp} prefix="+" duration={1400} />
              </span>
            </div>
          )}
          {(saved.leveledUp || saved.levelUp) && <span className="chip mint">Level up! You reached level {saved.level}.</span>}
          {unlocks.length > 0 && (
            <span className="chip gold">New: {unlocks.map((u) => (typeof u === 'string' ? TOOL_OR_CUSTOMER_NAME(u) : u.name)).join(', ')}</span>
          )}
          {achievements.length > 0 && (
            <span className="chip peach">
              <Icon name="trophy" size={14} /> {achievements.map((a) => (typeof a === 'string' ? a : a.name)).join(', ')}
            </span>
          )}
          {saved.message && <span className="small muted">{saved.message}</span>}
          {(saved.pending || saved.offline) && <span className="tiny muted">Saved on this device. It will sync when the server is reachable.</span>}

          {!result.sandbox && coins > 0 && !doubled && progress.claimAdReward && (
            <RewardedButton
              placement="rewardedDoubleCoins"
              name="double-coins"
              label={`Watch an ad to double your coins (+${coins})`}
              onReward={async () => {
                try {
                  const r = await progress.claimAdReward('doubleCoins');
                  setDoubled(true);
                  sfx(['coin', 'success_chime']);
                  toast(`+${r?.coins ?? coins} bonus coins!`, 'good');
                  await refreshProfile();
                } catch (e) {
                  toast(e?.message || 'Could not add the bonus.', 'bad');
                }
              }}
            />
          )}
          {doubled && <span className="chip gold">Coins doubled</span>}

          <div className="col" style={{ gap: 8 }}>
            {nextCustomer && mode !== 'sandbox' && (
              <button className="btn btn-primary btn-lg btn-block" onClick={() => nextRound(nextCustomer)}>
                Next customer: {nextCustomer.name.split(' ')[0]}
              </button>
            )}
            {tells && (
              <button className="btn btn-primary btn-lg btn-block story-go" onClick={() => nextRound(null, () => startStory(comes))}>
                <span>Next customer</span>
                <span className="story-go-why">{clockText(comes)}</span>
              </button>
            )}
            {customer?.freeplay && (
              <button className={`btn btn-block ${tells ? '' : 'btn-primary btn-lg'}`} onClick={() => go('freeplay')}>
                {tells ? 'Choose the face myself' : 'New Freeplay setup'}
              </button>
            )}
            <div className="row results-actions">
              <button className="btn" style={{ flex: 1 }} onClick={() => nextRound({ ...customer })}>
                <Icon name="reset" size={16} /> Replay
              </button>
              <button className="btn" style={{ flex: 1 }} onClick={share} disabled={saving}>
                <Icon name="download" size={16} /> Save picture
              </button>
              {admin ? (
                <button className="btn" style={{ flex: 1 }} onClick={() => go('menu')}>
                  <Icon name="home" size={16} /> Menu
                </button>
              ) : (
                <a className="btn" style={{ flex: 1 }} href={import.meta.env.BASE_URL || '/'}>
                  <Icon name="home" size={16} /> All games
                </a>
              )}
            </div>
          </div>
          <ResultsAds game="pore-perfect" />
        </div>
      </div>
    </div>
  );
}
