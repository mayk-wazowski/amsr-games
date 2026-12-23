import { useCallback, useEffect, useRef, useState } from 'react';
import { layerRef } from '../app/treatmentStore.js';
import { sfx } from '../app/modules.js';
import { Modal } from '../components/common.jsx';
import { cleanSession, listenToChat, savedSession, saveSession } from './chatFeed.js';
import { LiveQueue, spotFor } from './liveQueue.js';
import './live.css';

const STEP = 450; // ms between two new spots
const SHOW = 2600; // ms a viewer's message stays up

const FAKE_NAMES = ['Mia', 'Jun', 'Carlo', 'Bea', 'Nico', 'Trish', 'Paolo', 'Kim', 'Ella', 'Migs', 'Aya', 'Ramon'];
const any = (list) => list[Math.floor(Math.random() * list.length)];
const fakeName = () => `${any(FAKE_NAMES)}${Math.floor(Math.random() * 90) + 10}`;
const TESTS = [
  { label: 'Comment "pimple"', make: () => [{ kind: 'comment', text: 'pimple' }] },
  { label: 'Comment "blackhead"', make: () => [{ kind: 'comment', text: 'blackhead' }] },
  { label: 'Follow', make: () => [{ kind: 'follow' }] },
  { label: 'Small gift', make: () => [{ kind: 'gift', size: 'small' }] },
  { label: 'Big gift', make: () => [{ kind: 'gift', size: 'big' }] },
  { label: 'Paid sub', make: () => [{ kind: 'member' }] },
  { label: 'Busy chat', wide: true, make: () => Array.from({ length: 14 }, (_, i) => (i % 5 === 4 ? { kind: 'gift', size: 'small' } : { kind: 'comment', text: any(['pimple', 'blackhead']) })) },
];

const CHAT_STATE = { connecting: 'Connecting to chat…', on: 'Chat linked', retry: 'No chat link yet, trying again…' };

function LinkChat({ session, state, onLink, onClose }) {
  const [text, setText] = useState(session);
  return (
    <Modal title="Link your chat" onClose={onClose}>
      <form
        className="live-link"
        onSubmit={(e) => {
          e.preventDefault();
          onLink(cleanSession(text));
        }}
      >
        <ol>
          <li>Install Social Stream Ninja on your computer (it’s free) and open your TikTok, YouTube and Facebook lives in it.</li>
          <li>In Global settings, under Mechanics, turn on “Enable remote API control” and “Send chat messages to API server”.</li>
          <li>Copy its session ID and paste it here. Keep the ID off your stream.</li>
        </ol>
        <label>
          Session ID
          <input type="password" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        {session && <p role="status">{CHAT_STATE[state]}</p>}
        <button className="btn btn-primary btn-block" disabled={!cleanSession(text)}>Link chat</button>
        {session && (
          <button type="button" className="btn btn-block" onClick={() => onLink('')}>
            Unlink
          </button>
        )}
      </form>
    </Modal>
  );
}

/** Everything the Live round adds to the screen: viewers' names, the waiting line and the test buttons. */
export default function LiveLayer({ running, tucked }) {
  const queue = useRef(null);
  if (!queue.current) queue.current = new LiveQueue();
  const [line, setLine] = useState({ n: 0, next: '' });
  const [news, setNews] = useState([]);
  const [session, setSession] = useState(savedSession);
  const [chat, setChat] = useState('connecting');
  const [linking, setLinking] = useState(false);
  const [testing, setTesting] = useState(!session);
  const tags = useRef(null);
  const newsId = useRef(0);

  const showLine = useCallback(() => {
    const q = queue.current;
    const first = q.items.find((i) => !i.comment) || q.items[0];
    setLine((l) => (l.n === q.length && l.next === (first?.by || '') ? l : { n: q.length, next: first?.by || '' }));
  }, []);

  const send = useCallback((evt) => {
    const said = queue.current.push(evt);
    if (!said) return;
    // the newest few wait their turn; a very busy chat skips the oldest small ones
    setNews((list) => {
      const next = [...list, { ...said, id: ++newsId.current }];
      while (next.length > 5) next.splice(Math.max(1, next.findIndex((x, i) => i > 0 && !x.big)), 1);
      return next;
    });
    showLine();
  }, [showLine]);

  // the real chat
  useEffect(() => (session ? listenToChat(session, send, setChat) : undefined), [session, send]);

  // one new spot at a time, whenever there is room
  useEffect(() => {
    if (!running) return undefined;
    let empty = 0;
    const id = setInterval(() => {
      const layer = layerRef.current;
      const c = layer?.controller;
      if (!c?.ready) return;
      const open = c.blemishes.filter((b) => !b.done);
      const q = queue.current;
      if (!q.length) {
        // nobody is sending: a few of our own, so the face is never empty for long
        empty = open.length ? 0 : empty + STEP;
        if (empty > 3000) {
          empty = 0;
          for (const type of ['juicyPimple', 'juicyPimple', 'juicyPimple', 'blackhead', 'blackhead']) layer.addLiveSpot(spotFor({ type }));
        }
        return;
      }
      empty = 0;
      if (layer.roomForMore() <= 0) return;
      const item = q.next(open.filter((b) => b.typeId === 'giantPimple').length);
      if (!item) return;
      if (layer.addLiveSpot(spotFor(item), item.by)) sfx([item.type === 'giantPimple' ? 'success_chime' : 'ui_click']);
      else q.putBack(item);
      showLine();
    }, STEP);
    return () => clearInterval(id);
  }, [running, showLine]);

  // messages, one after the other (faster when many are waiting)
  useEffect(() => {
    if (!news.length || !running) return undefined;
    const id = setTimeout(() => setNews((l) => l.slice(1)), news.length > 2 ? SHOW / 2 : SHOW);
    return () => clearTimeout(id);
  }, [news, running]);

  // names follow their spots
  useEffect(() => {
    const box = tags.current;
    const els = new Map();
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const seen = new Set();
      for (const t of layerRef.current?.controller?.nameTags?.() || []) {
        let el = els.get(t.id);
        if (!el) {
          el = document.createElement('span');
          el.className = `live-tag ${t.giant ? 'giant' : ''}`;
          el.textContent = t.by;
          box.append(el);
          els.set(t.id, el);
        }
        seen.add(t.id);
        el.style.transform = `translate(${t.x}px, ${t.y}px) translate(-50%, -100%)`;
        el.style.opacity = t.show ? 1 : 0;
      }
      for (const [id, el] of els) {
        if (seen.has(id)) continue;
        el.remove();
        els.delete(id);
      }
    };
    draw();
    return () => {
      cancelAnimationFrame(raf);
      els.forEach((el) => el.remove());
    };
  }, []);

  const now = news[0];
  return (
    <>
      <div className="live-tags" ref={tags} aria-hidden="true" />
      <div className="live-top">
        {now ? (
          <p className={`live-news ${now.big ? 'big' : ''}`} key={now.id} role="status">
            <b>{now.name}</b> {now.said}
          </p>
        ) : (
          <p className="live-how">
            Type <b>pimple</b> or <b>blackhead</b>. Follow for a <b>giant</b> one!
          </p>
        )}
      </div>
      {!tucked && (
        <div className="live-low">
          {line.n > 0 && (
            <p className="live-line">
              <b>{line.n}</b> waiting, next: {line.next}
            </p>
          )}
          {session && chat !== 'on' && <p className="live-line">{CHAT_STATE[chat]}</p>}
          <button className="btn live-test-btn" onClick={() => setTesting((t) => !t)} aria-expanded={testing}>
            {testing ? 'Hide test' : 'Test'}
          </button>
          {testing && (
            <div className="live-tests" role="group" aria-label="Pretend to be a viewer">
              {TESTS.map((t) => (
                <button key={t.label} className={`btn ${t.wide ? 'wide' : ''}`} onClick={() => t.make().forEach((e) => send({ ...e, name: fakeName(), platform: 'test' }))}>
                  {t.label}
                </button>
              ))}
              <button className="btn btn-primary wide" onClick={() => setLinking(true)}>
                {session ? CHAT_STATE[chat] : 'Link real chat'}
              </button>
            </div>
          )}
        </div>
      )}
      {linking && (
        <LinkChat
          session={session}
          state={chat}
          onLink={(id) => {
            saveSession(id);
            setChat('connecting');
            setSession(id);
            if (!id) setLinking(false);
          }}
          onClose={() => setLinking(false)}
        />
      )}
    </>
  );
}
