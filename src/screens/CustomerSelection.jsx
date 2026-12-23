import { useEffect, useMemo, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { TopBar, Avatar, Difficulty, Stars } from '../components/common.jsx';
import { useGame, gameStore, startTreatment, go, toast, refreshProfile } from '../app/gameStore.js';
import { CUSTOMERS, BLEMISH_TYPES, progress, sfx } from '../app/modules.js';
import { AREA_LABELS } from '../game/character/faceAreas.js';
import CharacterPicker from '../components/CharacterPicker.jsx';
import { completedStars, isCustomerUnlocked, unlockText, rewardOf } from './customerLogic.js';
import AdSlot from '../ads/AdSlot.jsx';
import RewardedButton from '../ads/RewardedButton.jsx';

// cases per round (the mix itself is random every time)
const caseCount = (c) => ({ 1: 14, 2: 16, 3: 18, 4: 20, 5: 22 })[Math.max(1, Math.min(5, Math.round(c?.difficulty || 1)))];

const MODES = [
  { id: 'campaign', label: 'Campaign', icon: 'user' },
  { id: 'free', label: 'Free treatment', icon: 'reset' },
  { id: 'sandbox', label: 'Sandbox', icon: 'flask' },
  { id: 'daily', label: 'Daily & events', icon: 'calendar' },
];

const typeName = (t) => BLEMISH_TYPES?.[t]?.name || BLEMISH_TYPES?.[t]?.label || t;

function CustomerCard({ c, profile, selected, onSelect }) {
  const unlocked = isCustomerUnlocked(c, profile);
  const stars = completedStars(profile, c.id);
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={`card clickable customer-card ${selected ? 'selected' : ''} ${unlocked ? '' : 'locked'}`}
      onClick={() => {
        sfx(['ui_click']);
        onSelect(c);
      }}
    >
      <Avatar customer={c} size={52} />
      <div className="col" style={{ gap: 4, flex: 1, minWidth: 0 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <strong>{c.name}</strong>
          {unlocked ? <Stars count={stars} size={14} /> : <Icon name="lock" size={16} />}
        </div>
        <span className="small muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {c.personality}
        </span>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <Difficulty value={c.difficulty || 1} />
          <span className="tiny muted">{caseCount(c)} cases</span>
        </div>
      </div>
    </button>
  );
}

function Detail({ c, profile, mode, onStart }) {
  if (!c) return <div className="panel pad muted">Pick a customer to see their details.</div>;
  const unlocked = isCustomerUnlocked(c, profile) || mode === 'sandbox';
  const r = rewardOf(c);
  return (
    <div className="panel pad customer-detail col" style={{ gap: 14 }}>
      <div className="row" style={{ gap: 14 }}>
        <Avatar customer={c} size={64} />
        <div className="col" style={{ gap: 4 }}>
          <h3>{c.name}</h3>
          <span className="small muted">{c.personality}</span>
          <Difficulty value={c.difficulty || 1} />
        </div>
      </div>
      {c.story && <p style={{ lineHeight: 1.55 }}>{c.story}</p>}
      <div className="condition-row">
        <span>
          <Icon name="sparkle" size={14} /> {caseCount(c)} cases in a random mix
        </span>
        <span className="muted">New every visit</span>
      </div>
      <CharacterPicker defaultId={c.modelKey || 'head'} customerId={c.id} />
      {mode !== 'sandbox' && (
        <div className="row">
          <span className="chip gold">+{r.coins} coins</span>
          <span className="chip mint">+{r.xp} XP</span>
          {mode === 'free' && <span className="chip">Replay rewards may be lower</span>}
        </div>
      )}
      {unlocked ? (
        <button className="btn btn-primary btn-lg btn-block" onClick={() => onStart(c)}>
          <Icon name="play" size={16} /> Play
        </button>
      ) : (
        <div className="chip" style={{ justifyContent: 'center', padding: 12 }}>
          <Icon name="lock" size={14} /> {unlockText(c)}
        </div>
      )}
    </div>
  );
}

const SANDBOX_TYPES = () => Object.keys(BLEMISH_TYPES || {}).slice(0, 16);

function SandboxBuilder({ base, onStart }) {
  const [custom, setCustom] = useState(false);
  if (!custom) {
    return (
      <div className="panel pad col" style={{ gap: 12 }}>
        <div className="row">
          <h3 style={{ flex: 1 }}>Sandbox</h3>
          <span className="chip mint">No timer, no coins</span>
        </div>
        <p className="small muted">A random mix of cases, nothing timed. Relax and play.</p>
        <CharacterPicker defaultId={base?.modelKey || 'head'} customerId={base?.id} />
        <button className="btn btn-primary btn-lg" onClick={() => onStart({ ...base, sandbox: true, objectives: ['Relax and enjoy. Nothing is timed.'] })}>
          <Icon name="play" size={16} /> Play
        </button>
        <button className="btn btn-ghost" onClick={() => setCustom(true)}>
          <Icon name="flask" size={16} /> Custom setup instead
        </button>
      </div>
    );
  }
  return <CustomSandbox base={base} onStart={onStart} onBack={() => setCustom(false)} />;
}

function CustomSandbox({ base, onStart, onBack }) {
  const types = SANDBOX_TYPES();
  const [setup, setSetup] = useState(() => {
    const m = {};
    (base?.conditions || []).forEach((c) => {
      m[`${c.type}|${c.area}`] = c.count || 1;
    });
    return m;
  });
  useEffect(() => {
    const m = {};
    (base?.conditions || []).forEach((c) => {
      m[`${c.type}|${c.area}`] = c.count || 1;
    });
    setSetup(m);
  }, [base]);
  const bump = (k, d) => setSetup((s) => ({ ...s, [k]: Math.max(0, Math.min(8, (s[k] || 0) + d)) }));
  const conditions = Object.entries(setup)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => {
      const [type, area] = k.split('|');
      return { type, area, count: n };
    });
  const total = conditions.reduce((a, c) => a + c.count, 0);
  return (
    <div className="panel pad col" style={{ gap: 12 }}>
      <div className="row">
        <button className="btn btn-icon" onClick={onBack} aria-label="Back to random"><Icon name="back" size={16} /></button>
        <h3 style={{ flex: 1 }}>Custom setup</h3>
        <span className="chip mint">{total} spots</span>
      </div>
      <p className="small muted">Choose what {base?.name?.split(' ')[0] || 'the customer'} comes in with. No timer, no coins, no pressure.</p>
      <CharacterPicker defaultId={base?.modelKey || 'head'} customerId={base?.id} />
      <div className="case-table">
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13.5 }}>
          <thead>
            <tr>
              <th style={{ textAlign: 'left', padding: 6 }} className="muted">
                Blemish
              </th>
              {Object.keys(AREA_LABELS).map((a) => (
                <th key={a} style={{ padding: 6, fontWeight: 600 }} className="muted">
                  {AREA_LABELS[a]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {types.map((t) => (
              <tr key={t} style={{ borderTop: '1px solid var(--panel-border)' }}>
                <td style={{ padding: 6, fontWeight: 600, whiteSpace: 'nowrap' }}>{typeName(t)}</td>
                {Object.keys(AREA_LABELS).map((a) => {
                  const k = `${t}|${a}`;
                  return (
                    <td key={a} style={{ padding: 3, textAlign: 'center' }}>
                      <span className="row" style={{ gap: 2, justifyContent: 'center' }}>
                        <button className="btn btn-icon" style={{ width: 36, height: 44, borderRadius: 10 }} onClick={() => bump(k, -1)} aria-label={`Fewer: ${typeName(t)}, ${AREA_LABELS[a]}`}>
                          −
                        </button>
                        <span style={{ width: 14, textAlign: 'center', color: setup[k] ? 'var(--text-0)' : 'var(--text-2)' }}>{setup[k] || 0}</span>
                        <button className="btn btn-icon" style={{ width: 36, height: 44, borderRadius: 10 }} onClick={() => bump(k, 1)} aria-label={`More: ${typeName(t)}, ${AREA_LABELS[a]}`}>
                          +
                        </button>
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button
        className="btn btn-primary btn-lg"
        disabled={!total}
        onClick={() => onStart({ ...base, id: `${base.id}`, conditions, sandbox: true, customCases: true, objectives: ['Relax and enjoy. Nothing is timed.'] })}
      >
        <Icon name="play" size={16} /> Start sandbox session
      </button>
    </div>
  );
}

function GoalCard({ icon, title, desc, progress: prog = 0, target = 1, reward, claimed, completed, endsAt, onClaim, extra }) {
  const frac = Math.min(1, (prog || 0) / Math.max(1, target || 1));
  return (
    <div className="panel pad col" style={{ gap: 12 }}>
      <div className="row">
        <Icon name={icon} size={22} style={{ color: 'var(--peach)' }} />
        <h3 style={{ flex: 1 }}>{title}</h3>
        {endsAt && <span className="chip">Ends {new Date(endsAt).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</span>}
      </div>
      {desc && <p style={{ lineHeight: 1.55 }}>{desc}</p>}
      <div className="col" style={{ gap: 6 }}>
        <div className="row small" style={{ justifyContent: 'space-between' }}>
          <span className="muted">Progress</span>
          <strong>
            {Math.min(prog || 0, target)} / {target}
          </strong>
        </div>
        <div className="progress warm">
          <span style={{ width: `${frac * 100}%` }} />
        </div>
      </div>
      {reward && (
        <div className="row">
          {reward.coins ? <span className="chip gold">+{reward.coins} coins</span> : null}
          {reward.xp ? <span className="chip mint">+{reward.xp} XP</span> : null}
        </div>
      )}
      {extra}
      {claimed ? (
        <span className="chip mint" style={{ justifyContent: 'center', padding: 12 }}>
          <Icon name="check" size={14} /> Reward claimed
        </span>
      ) : completed && onClaim ? (
        <button className="btn btn-warm btn-lg" onClick={onClaim}>
          <Icon name="gift" size={16} /> Claim reward
        </button>
      ) : (
        <span className="small muted">Progress counts from any campaign or free treatment.</span>
      )}
    </div>
  );
}

function DailyPanel({ profile, onPlay }) {
  const [daily, setDaily] = useState(undefined);
  const [event, setEvent] = useState(undefined);
  const load = () => {
    Promise.resolve(progress.getDailyChallenge())
      .then((d) => setDaily(d || null))
      .catch(() => setDaily(null));
    Promise.resolve(progress.getWeeklyEvent())
      .then((d) => setEvent(d || null))
      .catch(() => setEvent(null));
  };
  useEffect(load, [profile]);
  const claim = async (fn, label) => {
    if (!fn) return;
    try {
      await fn();
      sfx(['coin', 'success_chime']);
      toast(`${label} reward claimed!`, 'good');
      await refreshProfile();
      load();
    } catch (e) {
      toast(e?.message || 'Could not claim that reward.', 'bad');
    }
  };
  const eventCustomer = event?.customerId ? CUSTOMERS.find((c) => c.id === event.customerId) : null;
  return (
    <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', alignItems: 'start' }}>
      {progress.claimAdReward && (
        <RewardedButton
          placement="rewardedDailyBonus"
          name="daily-bonus"
          label="Watch an ad for 40 bonus coins (once a day)"
          onReward={async () => {
            try {
              await progress.claimAdReward('dailyBonus');
              sfx(['coin', 'success_chime']);
              toast('+40 bonus coins!', 'good');
              await refreshProfile();
            } catch (e) {
              toast(e?.message || 'Could not add the bonus.', 'bad');
            }
          }}
        />
      )}
      {daily === undefined ? (
        <div className="panel pad muted">Loading today's challenge…</div>
      ) : daily ? (
        <GoalCard icon="calendar" title={daily.title || "Today's challenge"} desc={daily.desc} progress={daily.progress} target={daily.target} reward={daily.reward} claimed={daily.claimed} completed={daily.completed} endsAt={daily.endsAt} onClaim={progress.claimDaily ? () => claim(progress.claimDaily, 'Daily') : null} />
      ) : (
        <div className="panel pad muted">Today's challenge isn't available right now. Everything else still works.</div>
      )}
      {event === undefined ? null : event ? (
        <GoalCard
          icon="sparkle"
          title={event.title}
          desc={event.desc}
          progress={event.progress}
          target={event.target}
          reward={event.reward}
          claimed={event.claimed}
          completed={event.completed}
          endsAt={event.endsAt}
          onClaim={progress.claimEvent ? () => claim(progress.claimEvent, 'Event') : null}
          extra={
            <>
              {event.goal && <span className="small">Goal: {event.goal}</span>}
              {event.coinMultiplier > 1 && <span className="chip gold">Coins ×{event.coinMultiplier} this week</span>}
              {eventCustomer && (
                <div className="row">
                  <Avatar customer={eventCustomer} size={44} />
                  <span style={{ flex: 1 }}>
                    Special guest: <strong>{eventCustomer.name}</strong>
                  </span>
                  {event.customerUnlocked ? (
                    <button className="btn btn-primary" onClick={() => onPlay(eventCustomer)}>
                      Treat
                    </button>
                  ) : (
                    <span className="chip">Level {event.customerLevel}</span>
                  )}
                </div>
              )}
            </>
          }
        />
      ) : (
        <div className="panel pad muted">No special event this week. Check back soon.</div>
      )}
    </div>
  );
}

export default function CustomerSelection() {
  const mode = useGame((s) => s.mode);
  const profile = useGame((s) => s.profile);
  const charReady = useGame((s) => s.character.ready);
  const list = useMemo(() => {
    if (mode === 'free') return CUSTOMERS.filter((c) => isCustomerUnlocked(c, profile) && completedStars(profile, c.id) > 0);
    if (mode === 'campaign') return CUSTOMERS.filter((c) => !c.sandboxOnly && !c.eventOnly).sort((a, b) => (a.campaignOrder ?? 99) - (b.campaignOrder ?? 99));
    return CUSTOMERS;
  }, [mode, profile]);
  const [sel, setSel] = useState(null);
  useEffect(() => {
    setSel((s) => (s && list.some((c) => c.id === s.id) ? s : list.find((c) => isCustomerUnlocked(c, profile)) || list[0] || null));
  }, [list, profile]);

  const start = (c) => {
    if (!charReady) return;
    startTreatment(c, mode);
  };

  return (
    <div className="screen dim">
      <div className="screen-body">
        <TopBar title="Choose who to treat" onBack={() => go('menu')} />
        <AdSlot placement="picker" />
        <div className="tabs">
          {MODES.map((m) => (
            <button
              key={m.id}
              aria-pressed={mode === m.id}
              className={`btn ${mode === m.id ? 'btn-primary' : ''}`}
              onClick={() => {
                sfx(['ui_click']);
                gameStore.setState({ mode: m.id });
              }}
            >
              <Icon name={m.icon} size={16} /> {m.label}
            </button>
          ))}
        </div>
        {mode === 'daily' ? (
          <DailyPanel profile={profile} onPlay={(c) => startTreatment(c, 'campaign')} />
        ) : (
          <div className={`select-layout ${mode === "sandbox" ? "sandbox" : ""}`}>
            <div className="col" style={{ gap: 10 }}>
              {mode === 'free' && list.length === 0 && <div className="panel pad muted">Finish a campaign customer to replay them here.</div>}
              <div className="grid customer-grid">
                {list.map((c) => (
                  <CustomerCard key={c.id} c={c} profile={profile} selected={sel?.id === c.id} onSelect={setSel} />
                ))}
              </div>
            </div>
            {mode === 'sandbox' ? <SandboxBuilder base={sel || CUSTOMERS[0]} onStart={start} /> : <Detail c={sel} profile={profile} mode={mode} onStart={start} />}
          </div>
        )}
      </div>
    </div>
  );
}
