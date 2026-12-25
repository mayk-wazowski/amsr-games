import { useCallback, useEffect, useRef, useState } from 'react';
import './control.css';
import { joinRelay } from './link.js';
import { checklist, frozen, headline, lastTrouble, mainStage, sessionLooksRight } from './checks.js';
import { TESTS } from './tests.js';
import { SITE } from '../hub/site.js';

const WAITS = [15, 30, 60];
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
      onClick={() => {
        setAsking(!asking);
        if (asking) onYes();
      }}
    >
      {asking ? ask : children}
    </button>
  );
}

const Switch = ({ on, label, onChange, disabled }) => (
  <button type="button" className="ctl-switch" role="switch" aria-checked={!!on} disabled={disabled} onClick={() => onChange(!on)}>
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
  const stage = mainStage(stages);
  const s = stage?.status || null;
  const ready = s?.state === 'ok' && !frozen(stage, now);
  const head = headline({ relay, stages, now, linkedAt });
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

      <section className="ctl-card">
        <div className="ctl-row">
          <button type="button" className="ctl-btn big" disabled={!ready} onClick={() => press({ do: 'pause', on: s?.between !== 'break' })}>
            {s?.between === 'break' ? 'Go on' : 'Take a break'}
          </button>
          <button type="button" className="ctl-btn big quiet" disabled={!ready || !!s?.between} onClick={() => press({ do: 'next' })}>Next case</button>
        </div>
        <p className="ctl-line">
          <b>{ready ? (s.waiting ?? 0).toLocaleString('en-US') : '–'}</b> {s?.waiting === 1 ? 'spot' : 'spots'} waiting in line
        </p>
        <Sure ask="Yes, clear them" disabled={!ready || !s?.waiting} onYes={() => press({ do: 'clearFree' })}>Clear likes and comments</Sure>
        <p className="ctl-small">Gifts and subscribes always stay in line.</p>
      </section>

      <p className="ctl-said" role="status">{said}</p>

      <ChatLink s={s} ready={ready} press={press} />

      <section className="ctl-card">
        <h2>Pretend viewers</h2>
        <p className="ctl-small">These show on the stream too. The first real viewer sweeps them away.</p>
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
          Face
          <select disabled={!ready || !s?.faces?.length} value={s?.face || ''} onChange={(e) => press({ do: 'face', id: e.target.value })}>
            {!s?.face && <option value="">–</option>}
            {(s?.faces || []).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </label>
        <label className="ctl-field">
          One viewer can comment for a pimple every
          <select disabled={!ready} value={s?.wait || 30} onChange={(e) => press({ do: 'wait', seconds: Number(e.target.value) })}>
            {WAITS.map((w) => <option key={w} value={w}>{w} seconds</option>)}
          </select>
        </label>
      </section>

      <section className="ctl-card">
        <h2>Start fresh</h2>
        <Sure ask="Yes, a new stream" disabled={!ready} onYes={() => press({ do: 'newStream' })}>New stream</Sure>
        <p className="ctl-small">Empties the line and the names. Everyone can like and subscribe again.</p>
        <Sure ask="Yes, restart" disabled={!stage} onYes={() => press({ do: 'restart' })}>Restart the game</Sure>
        <p className="ctl-small">For when something looks wrong. The line is kept.</p>
      </section>
    </main>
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
