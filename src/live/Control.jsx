import { useCallback, useEffect, useRef, useState } from 'react';
import { LOOKS, savedLook, wearLook } from './looks.js';
import './colors.css';
import '@fontsource-variable/inter/index.css';
import './control.css';
import { joinRelay } from './link.js';
import { checklist, clock, frozen, headline, lastTrouble, mainStage, missedTimes, once, sessionLooksRight, whoIsWho } from './checks.js';
import { COOLDOWN, COOLDOWN_CHOICES, GIFT_LEVELS, inWords } from './liveQueue.js';
import { EXTRAS, EXTRA_KINDS, NOSE_STYLES } from './extras.js';
import { NEW_FACE_CHOICES, NEW_FACE_EVERY } from './newFaces.js';
import { GOAL_KINDS, GOAL_PRIZES } from './goal.js';
import { TESTS } from './tests.js';
import { BOSS_CHOICES } from './boss.js';
import { VOTE_EVERY, VOTE_KINDS } from './vote.js';
import { asTime, clipLine, clipsText, keepClips, startFrom } from './clips.js';
import { SITE } from '../hub/site.js';

const MARK = { ok: '✓', wait: '…', bad: '!' };

/** The link to the stream page: what it says, and a way to press its buttons. */
function useStream() {
  const [relay, setRelay] = useState('');
  const [stages, setStages] = useState([]);
  const [linkedAt, setLinkedAt] = useState(0);
  const [said, setSaid] = useState(''); // the answer to the last press, when there is something to say
  const link = useRef(null);
  const notes = useRef(new Map());
  useEffect(() => {
    link.current = joinRelay({
      as: 'control',
      onState: (s) => {
        setRelay(s);
        if (s === 'on') setLinkedAt(Date.now());
        if (s !== 'on') setStages([]);
      },
      onEvent: (d) => {
        if (!Array.isArray(d.stages)) return;
        setStages(d.stages);
        for (const { id, status } of d.stages) {
          const note = status?.note;
          if (note?.id && notes.current.has(id) && notes.current.get(id) !== note.id) setSaid(note.text);
          notes.current.set(id, note?.id || 0);
        }
      },
    });
    return () => link.current.stop();
  }, []);
  useEffect(() => {
    if (!said) return undefined;
    const id = setTimeout(() => setSaid(''), 6000);
    return () => clearTimeout(id);
  }, [said]);
  const press = useCallback(async (cmd) => {
    setSaid('');
    const answer = await link.current.say({ cmd });
    if (!answer) setSaid('That didn’t reach the game. Try it once more.');
    else if (!answer.heard) setSaid('The stream page isn’t open.');
  }, []);
  // a page that hangs sends nothing, so the time has to be looked at here
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return { relay, stages, linkedAt, now: Math.max(now, linkedAt), said, press };
}

/** A button that asks once more before it does something that can't be taken back. */
function Sure({ children, ask, onYes, disabled }) {
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!asking) return undefined;
    const id = setTimeout(() => setAsking(false), 5000);
    return () => clearTimeout(id);
  }, [asking]);
  return (
    <button
      type="button"
      className={`ctl-btn ${asking ? 'sure' : 'quiet'}`}
      disabled={disabled}
      onClick={once(() => {
        setAsking(!asking);
        if (asking) onYes();
      })}
    >
      {asking ? ask : children}
    </button>
  );
}

const Switch = ({ on, label, onChange, disabled }) => (
  <button type="button" className="ctl-switch" role="switch" aria-checked={!!on} disabled={disabled} onClick={once(() => onChange(!on))}>
    <span>{label}</span>
    <i aria-hidden="true" />
  </button>
);

function ChatLink({ s, ready, press }) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const linked = !!s?.linked;
  const show = open || !linked;
  return (
    <section className="ctl-card">
      <h2>Chat</h2>
      {linked && !open && (
        <div className="ctl-row">
          <p>Linked to Social Stream Ninja.</p>
          <button type="button" className="ctl-btn quiet" onClick={() => setOpen(true)}>Change</button>
        </div>
      )}
      {show && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!sessionLooksRight(text)) {
              setError('That isn’t a session ID. In Social Stream Ninja, copy the ID or a link that has “session=” in it.');
              return;
            }
            setError('');
            setText('');
            setOpen(false);
            press({ do: 'link', session: text.trim() });
          }}
        >
          <label htmlFor="ctl-session">Session ID from Social Stream Ninja</label>
          <div className="ctl-row">
            <input id="ctl-session" type="password" autoComplete="off" spellCheck="false" value={text} onChange={(e) => setText(e.target.value)} />
            <button className="ctl-btn" disabled={!ready || !text.trim()}>Link</button>
          </div>
          {error && <p className="ctl-error" role="alert">{error}</p>}
          <details>
            <summary>Where do I find it?</summary>
            <ol>
              <li>Open Social Stream Ninja, and in it your YouTube, TikTok or Facebook live.</li>
              <li>In its global settings, under Mechanics, turn on “Enable remote API control”, “Send chat messages to API server”, “Include individual likes in the event feed” and “Send platform like totals”.</li>
              <li>Copy its session ID and paste it here. Never show it on your stream.</li>
            </ol>
            <p>For YouTube, opening the chat page in it is enough: viewers are told apart by their @handle. Keep that window open, don’t minimize it, and check that it shows “Live chat” or “All chat”, not “Top chat”. Likes and new subscribers don’t come in this way. Its YouTube API mode brings those, and real channel IDs. For that you sign in there with the Google account of your channel and allow it to read your YouTube. Use one of the two, not both.</p>
          </details>
          {linked && (
            <div className="ctl-row">
              <button type="button" className="ctl-btn quiet" onClick={() => setOpen(false)}>Keep the old one</button>
              <Sure ask="Yes, unlink" onYes={() => { setOpen(false); press({ do: 'link', session: '' }); }}>Unlink</Sure>
            </div>
          )}
        </form>
      )}
    </section>
  );
}

// what can be added by hand: the gift levels with their amounts, and a paid member
const ADD = [
  ...GIFT_LEVELS.map((g, i) => ({ id: g.level, cmd: { kind: 'gift', size: g.level }, label: `${i ? `Gift from $${g.from}` : `Gift under $${GIFT_LEVELS[1].from}`}: ${g.label.toLowerCase()}` })),
  { id: 'member', cmd: { kind: 'member' }, label: 'Paid member' },
];
const LEVEL = Object.fromEntries(GIFT_LEVELS.map((g) => [g.level, g.label]));
const SEEN_KEY = 'poreperfect.control.looked';
const looked = () => {
  try {
    return Number(localStorage.getItem(SEEN_KEY)) || 0;
  } catch {
    return 0;
  }
};

/** Gifts: one the game missed goes in by hand, and the newest ones with whether they are done. */
function Gifts({ stage, s, ready, press }) {
  const [what, setWhat] = useState('small');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [since, setSince] = useState(looked);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const missed = missedTimes(stage, since);
  const gifts = (s?.gifts || []).slice(0, 8);
  return (
    <section className="ctl-card">
      <h2>Gifts</h2>
      {missed.length > 0 && (
        <div className="ctl-missed" role="status">
          {missed.map((m) => <p key={m.text}>{m.text}</p>)}
          <p>Look in YouTube Studio for gifts sent then, and add them here.</p>
          {!missed.some((m) => m.open) && (
            <button
              type="button"
              className="ctl-btn quiet"
              onClick={() => {
                const now = Date.now();
                setSince(now);
                try {
                  localStorage.setItem(SEEN_KEY, String(now));
                } catch {
                  /* it is asked again after a reload */
                }
              }}
            >
              I looked
            </button>
          )}
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (busy) return; // a double click must not make two gifts
          setBusy(true);
          timer.current = setTimeout(() => setBusy(false), 1500);
          press({ do: 'add', ...ADD.find((a) => a.id === what).cmd, name: name.trim() });
          setName('');
        }}
      >
        <h3>Add a missed one by hand</h3>
        <select aria-label="What was sent" value={what} onChange={(e) => setWhat(e.target.value)}>
          {ADD.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
        </select>
        <div className="ctl-row">
          <input type="text" aria-label="Viewer’s name" placeholder="Viewer’s name" maxLength={60} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
          <button className="ctl-btn" disabled={!ready || busy}>{busy ? 'Added' : 'Add'}</button>
        </div>
        <p className="ctl-small">It counts as a real one and shows on the stream.</p>
      </form>
      <h3>Newest gifts</h3>
      {gifts.length ? (
        <ul className="ctl-gifts">
          {gifts.map((g) => (
            <li key={g.id}>
              <span className={`ctl-dot ${g.state}`} aria-hidden="true" />
              <span><b>{g.name}</b> {(LEVEL[g.level] || 'Member').toLowerCase()}{g.test ? ', pretend' : ''}</span>
              <span className="ctl-when">{g.state === 'done' ? 'On the face' : 'Waiting'}, {clock(g.at)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="ctl-small">None yet.</p>
      )}
    </section>
  );
}

/** The bar viewers fill together. Changes go to the stream only with the button, so a half-typed number never shows. */
function TeamGoal({ goal, ready, press }) {
  const [draft, setDraft] = useState(null);
  const g = { kind: 'gifts', need: 10, prize: 'strip', ...goal, ...draft };
  const need = Math.round(Number(g.need));
  const fits = need >= 1 && need <= GOAL_KINDS[g.kind].most;
  const change = (patch) => setDraft({ ...draft, ...patch });
  return (
    <section className="ctl-card">
      <h2>Team goal</h2>
      <Switch label="Show the goal bar" on={ready && !!goal?.on} disabled={!ready} onChange={(on) => press({ do: 'goal', goal: { on } })} />
      {goal?.on && <p className="ctl-line"><b>{goal.have.toLocaleString('en-US')}</b> of {goal.need.toLocaleString('en-US')} {GOAL_KINDS[goal.kind].many}</p>}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!fits) return;
          press({ do: 'goal', goal: { on: true, kind: g.kind, need, prize: g.prize } });
          setDraft(null);
        }}
      >
        <div className="ctl-row">
          <input type="number" inputMode="numeric" aria-label="How many" min="1" max={GOAL_KINDS[g.kind].most} value={g.need} onChange={(e) => change({ need: e.target.value })} />
          <span>{GOAL_KINDS[g.kind].many}</span>
        </div>
        <label className="ctl-field">
          Then
          <select value={g.prize} onChange={(e) => change({ prize: e.target.value })}>
            {Object.entries(GOAL_PRIZES).map(([id, p]) => <option key={id} value={id}>{p.label}</option>)}
          </select>
        </label>
        <button className="ctl-btn" disabled={!ready || !fits || !draft}>Set this goal</button>
        <p className="ctl-small">{fits ? 'A new goal starts from 0.' : `Pick a number from 1 to ${GOAL_KINDS[g.kind].most.toLocaleString('en-US')}.`}</p>
      </form>
    </section>
  );
}

/** Ending the stream: closes the line, pops what is left and shows a goodbye (ending.js). */
function EndStream({ s, ready, press }) {
  const end = (to) => press({ do: 'ending', to });
  const phase = ready ? s?.ending : null;
  const left = (s?.waiting || 0) + (s?.onFace || 0);
  return (
    <section className="ctl-card">
      <h2>End the stream</h2>
      {!phase && (
        <>
          <Sure ask="Yes, end the stream" disabled={!ready} onYes={() => end('last')}>End the stream</Sure>
          <p className="ctl-small">Do this first when you want to stop. New commands stop, the last ones are popped, and viewers see a goodbye. It takes about 3 minutes at most, and you can turn back.</p>
        </>
      )}
      {phase && phase !== 'bye' && (
        <>
          <p className="ctl-line">{phase === 'wash' ? 'One last face wash' : <><b>{left.toLocaleString('en-US')}</b> {left === 1 ? 'spot' : 'spots'} left to pop</>}</p>
          <div className="ctl-row">
            <button type="button" className="ctl-btn big" onClick={once(() => end(null))}>Keep streaming</button>
            <Sure ask="Yes, say goodbye now" onYes={() => end('bye')}>Skip to the goodbye</Sure>
          </div>
        </>
      )}
      {phase === 'bye' && (
        <>
          <ol className="ctl-steps">
            <li>Leave the goodbye on for a minute. Viewers see your stream a little late.</li>
            <li>In OBS, press Stop Streaming. If YouTube Studio still shows you as live, press End stream there.</li>
            <li>Your moments for Shorts stay on this page. Copy or save the list when you like.</li>
            <li>Close OBS, the two game windows and the Start Live window.</li>
          </ol>
          <p className="ctl-small">Your next stream starts with an empty line.</p>
          <Sure ask="Yes, back to the game" onYes={() => end(null)}>Go back to the live</Sure>
        </>
      )}
    </section>
  );
}

/** The boss (boss.js): one enormous pimple the whole chat wears down. */
function BossCard({ boss, busy, ready, press }) {
  const on = ready && !!boss?.on;
  return (
    <section className="ctl-card">
      <h2>Boss pimple</h2>
      {on ? (
        <>
          <p className="ctl-line"><b>{Math.max(1, Math.ceil(boss.left * 100))}%</b> left{boss.helped > 0 && `, ${boss.helped.toLocaleString('en-US')} ${boss.helped === 1 ? 'viewer is' : 'viewers are'} on it`}</p>
          <Sure ask="Yes, send it away" onYes={() => press({ do: 'boss', on: false })}>Send it away</Sure>
        </>
      ) : <button type="button" className="ctl-btn big" disabled={!ready || busy} onClick={once(() => press({ do: 'boss', on: true }))}>Start a boss</button>}
      <p className="ctl-small">One enormous pimple. Viewers type pop to hit it, gifts hit harder, and so does your squeezing. What viewers send meanwhile waits in line. You can finish it alone in about two minutes.</p>
      <label className="ctl-field">
        A boss by itself
        <select disabled={!ready} value={boss?.every ?? 0} onChange={(e) => press({ do: 'boss', every: Number(e.target.value) })}>
          {BOSS_CHOICES.map((n) => <option key={n} value={n}>{n ? `Every ${n} minutes` : 'Never'}</option>)}
        </select>
      </label>
    </section>
  );
}

const VOTE_SAID = { face: 'The chat picked', spot: 'The chat picked', tool: 'The chat would like to see the' };

/** Chat votes (vote.js): start one, or let them come by themselves. */
function VoteBox({ s, ready, press }) {
  const v = s?.vote;
  const set = v?.settings;
  const gifts = s?.commands === false;
  const can = ready && !!set?.on && !gifts;
  const change = (settings) => press({ do: 'vote', settings });
  return (
    <section className="ctl-card">
      <h2>Chat votes</h2>
      <Switch label="Viewers can vote" on={ready && !!set?.on} disabled={!ready} onChange={(on) => change({ on })} />
      {gifts && <p className="ctl-small">Off while gifts only is on.</p>}
      {can && v.open ? (
        <>
          <p className="ctl-line">{v.open.title} <b>{v.open.total.toLocaleString('en-US')}</b> {v.open.total === 1 ? 'vote' : 'votes'}</p>
          <ul className="ctl-gifts">
            {v.open.options.map((o) => <li key={o.id}><b>{o.n}</b><span>{o.label}</span><span className="ctl-when">{o.votes.toLocaleString('en-US')}</span></li>)}
          </ul>
          <button type="button" className="ctl-btn quiet" onClick={once(() => press({ do: 'vote', stop: true }))}>Stop this vote</button>
        </>
      ) : (
        <div className="ctl-row">
          {VOTE_KINDS.map((k) => <button key={k.id} type="button" className="ctl-btn" disabled={!can || !!s?.boss?.on || !!s?.ending} onClick={once(() => press({ do: 'vote', start: k.id }))}>{k.label}</button>)}
        </div>
      )}
      {v?.pending && <p className="ctl-small">{v.pending} comes at the next good moment. Gifts go first.</p>}
      {v?.last && !v.open && <p className="ctl-small">{VOTE_SAID[v.last.kind]} <b>{v.last.kind === 'tool' ? v.last.label.toLowerCase() : v.last.label}</b>, {v.last.mine.toLocaleString('en-US')} of {v.last.votes.toLocaleString('en-US')} votes.{v.last.kind === 'tool' && ' Take it if you like, the game doesn’t change your tool.'}</p>}
      <label className="ctl-field">
        Votes by themselves
        <select disabled={!can} value={set?.every ?? 0} onChange={(e) => change({ every: Number(e.target.value) })}>
          {VOTE_EVERY.map((n) => <option key={n} value={n}>{n ? `Every ${n} minutes` : 'Never'}</option>)}
        </select>
      </label>
      {set?.every > 0 && VOTE_KINDS.map((k) => <Switch key={k.id} label={k.label} on={!!set[k.id]} disabled={!can} onChange={(on) => change({ [k.id]: on })} />)}
      <p className="ctl-small">Viewers type 1, 2 or 3. Each one has one vote, and nobody gets anything for it.</p>
    </section>
  );
}

const CLIPS_KEY = 'poreperfect.control.clips';
const keptClips = () => {
  try {
    return JSON.parse(localStorage.getItem(CLIPS_KEY) || 'null');
  } catch {
    return null;
  }
};
const save = (text) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = 'Moments for Shorts.txt';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
};

/** Moments to cut Shorts from. This page keeps the list too, so it is still here when the game is closed. */
function ClipCard({ s, ready, now, press }) {
  const [kept, setKept] = useState(keptClips);
  const [older, setOlder] = useState(false); // the last stream's list
  const [said, setSaid] = useState('');
  const [marked, setMarked] = useState(0);
  const fresh = s?.clips;
  const looks = fresh && `${fresh.stream}${fresh.start}${fresh.list.length}${fresh.list.at(-1)?.id}`;
  useEffect(() => {
    if (!fresh) return;
    setKept((was) => {
      const next = keepClips(was, fresh);
      try {
        localStorage.setItem(CLIPS_KEY, JSON.stringify(next));
      } catch {
        /* the game has it */
      }
      return next;
    });
    // `looks` changes when the list does
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [looks]);
  useEffect(() => {
    if (!said) return undefined;
    const id = setTimeout(() => setSaid(''), 4000);
    return () => clearTimeout(id);
  }, [said]);
  const mark = useCallback(() => {
    if (!ready) return;
    press({ do: 'clip' });
    setMarked(Date.now());
  }, [ready, press]);
  useEffect(() => {
    const key = (e) => {
      if (e.code !== 'KeyC' || e.metaKey || e.ctrlKey || e.altKey || e.repeat || /INPUT|TEXTAREA|SELECT/.test(e.target?.tagName || '')) return;
      mark();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [mark]);
  const shown = (older && kept?.before) || fresh || kept?.now || null;
  const list = [...(shown?.list || [])].sort((a, b) => b.at - a.at);
  const text = () => clipsText(shown);
  const live = shown && shown === fresh && ready;
  return (
    <section className="ctl-card">
      <h2>Moments for Shorts</h2>
      <button type="button" className="ctl-btn big" disabled={!ready} onClick={once(mark)}>{now - marked < 1500 ? 'Marked!' : 'Mark this moment (C)'}</button>
      <p className="ctl-small">Press it when something good happened. Bosses, huge pimples, big cysts and very long ones are marked by themselves. Viewers don’t see it.</p>
      {shown && (
        <div className="ctl-row">
          <p>{live ? <>Stream time <b>{asTime((now - shown.start) / 1000)}</b></> : <>Started {clock(shown.start)}</>}</p>
          {live && <button type="button" className="ctl-btn quiet" onClick={once(() => press({ do: 'clip', start: Date.now() }))}>I went live just now</button>}
        </div>
      )}
      {live && !shown.sure && <p className="ctl-small">Press it when YouTube shows you as live, so the times fit your recording. Or type when it began:</p>}
      {live && (
        <label className="ctl-field">
          My stream started at
          <input
            type="time"
            step="1"
            defaultValue={new Date(shown.start).toTimeString().slice(0, 8)}
            key={shown.start}
            onBlur={(e) => {
              const at = startFrom(e.target.value);
              if (at === startFrom(new Date(shown.start).toTimeString().slice(0, 8))) return; // nothing was changed
              if (Number.isFinite(at) && Math.abs(at - shown.start) >= 1000) press({ do: 'clip', start: at });
            }}
          />
        </label>
      )}
      {list.length > 0 ? (
        <>
          <ul className="ctl-gifts ctl-clips">
            {list.map((c) => {
              const l = clipLine(c, shown.start);
              return (
                <li key={c.id}>
                  <b>{l.from}</b>
                  <span>{l.label}{l.by && <>, {l.by}</>}</span>
                  {live && <button type="button" className="ctl-x" aria-label={`Remove ${l.label} at ${l.from}`} onClick={once(() => press({ do: 'clip', remove: c.id }))}>×</button>}
                </li>
              );
            })}
          </ul>
          <div className="ctl-row">
            <button
              type="button"
              className="ctl-btn"
              onClick={() => (navigator.clipboard?.writeText(text()) || Promise.reject()).then(() => setSaid('Copied.'), () => setSaid('Copying didn’t work. Save it as a file instead.'))}
            >
              Copy the list
            </button>
            <button type="button" className="ctl-btn quiet" onClick={() => save(text())}>Save as a file</button>
          </div>
        </>
      ) : <p className="ctl-small">{older ? 'Nothing was marked.' : 'Nothing marked yet.'}</p>}
      {said && <p className="ctl-small" role="status">{said}</p>}
      {kept?.before && fresh && <button type="button" className="ctl-btn quiet" onClick={() => setOlder(!older)}>{older ? 'Back to this stream' : 'Show the last stream’s list'}</button>}
    </section>
  );
}

const openStage = (path) => window.open(path, '_blank', path.endsWith('/tall') ? 'popup,width=432,height=768' : 'popup,width=1280,height=720');

/**
 * The streamer's own page (/control): what is going on, and every button for a stream. It stays off the stream.
 * It talks to the stream page through Start Live, so the two can be in different browsers.
 */
export default function Control() {
  const { relay, stages, linkedAt, now, said, press } = useStream();
  useEffect(() => {
    // Start Live opens this page in a window of its own: narrow, at the right edge, off the stream page
    if (!new URLSearchParams(window.location.search).has('window')) return;
    try {
      window.resizeTo(460, Math.min(860, window.screen.availHeight));
      window.moveTo(window.screen.availWidth - 460, 0);
    } catch {
      /* the browser doesn't let it: it can be moved by hand */
    }
  }, []);
  useEffect(() => {
    document.title = `Stream controls · ${SITE.name}`;
    document.body.classList.add('ctl-body');
    return () => document.body.classList.remove('ctl-body');
  }, []);
  const stage = mainStage(stages, now);
  const s = stage?.status || null;
  const ready = s?.state === 'ok' && !frozen(stage, now);
  useEffect(() => void wearLook(s?.look || savedLook()), [s?.look]);
  const head = headline({ relay, stages, now, linkedAt });
  const cooldown = s?.cooldown || COOLDOWN;
  const who = whoIsWho(s);
  const trouble = lastTrouble(stage);
  const gifts = TESTS.filter((t) => t.group === 'gifts');
  const chat = TESTS.filter((t) => t.group === 'chat');
  const more = TESTS.filter((t) => t.group === 'more');
  const testButtons = (list) => list.map((t) => (
    <button key={t.id} type="button" className="ctl-btn quiet" disabled={!ready} onClick={() => press({ do: 'test', id: t.id })}>{t.label}</button>
  ));
  return (
    <main className="ctl">
      <section className={`ctl-head ${head.tone}`} role="status">
        <span className="ctl-mark" aria-hidden="true">{MARK[head.tone]}</span>
        <div>
          <h1>{head.title}</h1>
          {head.help && <p>{head.help}</p>}
          {head.open && (
            <div className="ctl-row">
              <button type="button" className="ctl-btn" onClick={() => openStage('/stream')}>Open it</button>
              <button type="button" className="ctl-btn quiet" onClick={() => openStage('/stream/tall')}>Open the tall one</button>
            </div>
          )}
        </div>
      </section>

      <ul className="ctl-checks" aria-label="Before you go live">
        {checklist({ relay, stages, now }).map((c) => (
          <li key={c.id} className={c.state}>
            <span className="ctl-mark" aria-hidden="true">{MARK[c.state]}</span>
            <b>{c.label}</b>
            <span>{c.text}</span>
          </li>
        ))}
      </ul>
      {trouble && <p className="ctl-note">{trouble}</p>}

      <p className="ctl-said" role="status">{said}</p>

      <div className="ctl-col">
        <section className="ctl-card">
          <div className="ctl-row">
            <button type="button" className="ctl-btn big" disabled={!ready || !!s?.ending} onClick={once(() => press({ do: 'pause', on: s?.between !== 'break' }))}>
              {s?.between === 'break' ? 'Go on' : 'Take a break'}
            </button>
            <button type="button" className="ctl-btn big quiet" disabled={!ready || !!s?.between || !!s?.ending} onClick={() => press({ do: 'next' })}>Next case</button>
          </div>
          <p className="ctl-line">
            <b>{ready ? (s.waiting ?? 0).toLocaleString('en-US') : '–'}</b> {s?.waiting === 1 ? 'spot' : 'spots'} waiting in line
          </p>
          <Sure ask="Yes, clear them" disabled={!ready || !s?.waiting} onYes={() => press({ do: 'clearFree' })}>Clear the commands</Sure>
          <p className="ctl-small">Gifts and members always stay in line.</p>
        </section>

        <BossCard boss={s?.boss} busy={!!s?.ending} ready={ready} press={press} />
        <VoteBox s={s} ready={ready} press={press} />
        <ClipCard s={s} ready={ready} now={now} press={press} />
        <EndStream s={s} ready={ready} press={press} />

        <Gifts stage={stage} s={s} ready={ready} press={press} />
        <TeamGoal goal={s?.goal} ready={ready} press={press} />
      </div>

      <div className="ctl-col">
        <ChatLink s={s} ready={ready} press={press} />

        <section className="ctl-card">
          <h2>Pretend viewers</h2>
          <p className="ctl-small">Only for trying things out. They show on the stream page as “Test” names, so don’t press these in a public stream: YouTube doesn’t allow made-up viewers. They leave the lists after a minute, or when the first real viewer comes.</p>
          <h3>Gifts</h3>
          <div className="ctl-grid">{testButtons(gifts)}</div>
          <h3>Chat</h3>
          <div className="ctl-grid">{testButtons(chat)}</div>
          <details>
            <summary>More tests</summary>
            <div className="ctl-grid">{testButtons(more)}</div>
          </details>
        </section>

        <section className="ctl-card">
          <h2>Settings</h2>
          <Switch label="Sound" on={ready && s.sound !== 'off'} disabled={!ready} onChange={(on) => press({ do: 'sound', on })} />
          <Volume value={s?.volume ?? 85} disabled={!ready} onPick={(value) => press({ do: 'volume', value })} />
          <Switch label="Music" on={ready && s.music} disabled={!ready} onChange={(on) => press({ do: 'music', on })} />
          <Switch label="Blood after some pops" on={ready && s.blood} disabled={!ready} onChange={(on) => press({ do: 'blood', on })} />
          <label className="ctl-field">
            Character
            <select disabled={!ready || !s?.faces?.length} value={s?.face || ''} onChange={(e) => press({ do: 'face', id: e.target.value })}>
              {!s?.face && <option value="">–</option>}
              {(s?.faces || []).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </label>
          <label className="ctl-field">
            Another face by itself
            <select disabled={!ready} value={s?.newFace ?? NEW_FACE_EVERY} onChange={(e) => press({ do: 'newFace', every: Number(e.target.value) })}>
              {NEW_FACE_CHOICES.map((n) => <option key={n} value={n}>{n ? `Every ${n} minutes` : 'Never'}</option>)}
            </select>
          </label>
          <p className="ctl-small">It comes between two pops. The spots viewers sent come along.</p>
        </section>

        <section className="ctl-card">
          <h2>New cases</h2>
          <p className="ctl-small">The game adds these by itself, one at a time, while few viewers are waiting. What viewers type and send stays the same.</p>
          {EXTRA_KINDS.map((k) => (
            <Switch key={k.type} label={k.label} on={ready && (s.extras || EXTRAS)[k.type]} disabled={!ready} onChange={(on) => press({ do: 'extras', extras: { [k.type]: on } })} />
          ))}
          <label className="ctl-field">
            On the packed nose
            <select disabled={!ready} value={(s?.extras || EXTRAS).nose} onChange={(e) => press({ do: 'extras', extras: { nose: e.target.value } })}>
              {NOSE_STYLES.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}
            </select>
          </label>
        </section>

        <section className="ctl-card">
          <h2>On the stream</h2>
          <label className="ctl-field">
            Colors
            <select disabled={!ready} value={s?.look || savedLook()} onChange={(e) => press({ do: 'look', id: e.target.value })}>
              {LOOKS.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </label>
          <Switch label="Frame for my camera" on={ready && !!s.camera} disabled={!ready} onChange={(on) => press({ do: 'camera', on })} />
          <Switch label="Show the comments" on={ready && s.comments !== false} disabled={!ready} onChange={(on) => press({ do: 'comments', on })} />
          <p className="ctl-small">Turn it off when people spam or write bad things. Commands and gifts still work.</p>
          <Switch label="Show the Super Chat line" on={ready && s.payLine !== false} disabled={!ready} onChange={(on) => press({ do: 'payLine', on })} />
          <p className="ctl-small">“Super Chat from ${GIFT_LEVELS[2].from} for a face wash…” Turn it off while your channel can’t get Super Chats yet.</p>
          <Switch label="Show the count and the longest one" on={ready && s.countLine !== false} disabled={!ready} onChange={(on) => press({ do: 'countLine', on })} />
          <Switch label="Go close to every pop" on={ready && s.closeUps !== false} disabled={!ready} onChange={(on) => press({ do: 'closeUps', on })} />
          <p className="ctl-small">Off: the whole face stays in view while the game pops by itself.</p>
          {s?.tally && (
            <p className="ctl-line">
              <b>{s.tally.out.toLocaleString('en-US')}</b> out so far{s.tally.longest && <>, the longest <b>{s.tally.longest.mm} mm</b>{s.tally.longest.by && ` (${s.tally.longest.by})`}</>}
            </p>
          )}
        </section>

        <section className="ctl-card">
          <h2>Chat commands</h2>
          <Switch label="Viewers can type for a pimple" on={ready && s.commands !== false} disabled={!ready} onChange={(on) => press({ do: 'commands', on })} />
          <p className="ctl-small">{s?.commands === false ? 'Gifts only: what people type does nothing, and the stream page says what gifts do. The game keeps adding cases of its own.' : 'Turn it off for gifts only. Viewers type pimple, blackhead or giant. After one that counts, the same viewer waits:'}</p>
          <Cooldown label="After a pimple or blackhead" value={cooldown.regular} disabled={!ready} onPick={(regular) => press({ do: 'cooldown', cooldown: { regular } })} />
          <Cooldown label="After a giant" value={cooldown.giant} disabled={!ready} onPick={(giant) => press({ do: 'cooldown', cooldown: { giant } })} />
          <h3>How viewers are told apart</h3>
          <p className={who.tone === 'bad' ? 'ctl-error' : 'ctl-small'}>{who.text}</p>
          <Switch label="Let viewers in by name" on={ready && s.byName} disabled={!ready} onChange={(on) => press({ do: 'byName', on })} />
          <p className="ctl-small">Only for comments that have no channel ID and no @handle. Keep it off unless the top of this page says so, because others can copy a name.</p>
        </section>

        <section className="ctl-card">
          <h2>Start fresh</h2>
          <Sure ask="Yes, a new stream" disabled={!ready} onYes={() => press({ do: 'newStream' })}>New stream</Sure>
          <p className="ctl-small">Empties the line, gifts too, and starts the names, the waits, the goal and the count over.</p>
          <Sure ask="Yes, restart" disabled={!stage} onYes={() => press({ do: 'restart' })}>Restart the game</Sure>
          <p className="ctl-small">For when something looks wrong. The line is kept.</p>
        </section>
      </div>
    </main>
  );
}

function Cooldown({ label, value, disabled, onPick }) {
  const list = COOLDOWN_CHOICES.includes(value) ? COOLDOWN_CHOICES : [...COOLDOWN_CHOICES, value].sort((a, b) => a - b);
  return (
    <label className="ctl-field">
      {label}
      <select disabled={disabled} value={value} onChange={(e) => onPick(Number(e.target.value))}>
        {list.map((n) => <option key={n} value={n}>{inWords(n)}</option>)}
      </select>
    </label>
  );
}

function Volume({ value, disabled, onPick }) {
  const [mine, setMine] = useState(null); // while it is being moved
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <label className="ctl-field">
      Volume
      <input
        type="range"
        min="0"
        max="100"
        step="5"
        disabled={disabled}
        value={mine ?? value}
        onChange={(e) => {
          const v = Number(e.target.value);
          setMine(v);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => {
            onPick(v);
            timer.current = setTimeout(() => setMine(null), 2500);
          }, 150);
        }}
      />
    </label>
  );
}
