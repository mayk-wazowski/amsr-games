import { useCallback, useEffect, useRef, useState } from 'react';
import { layerRef } from '../app/treatmentStore.js';
import { toast } from '../app/gameStore.js';
import { cameraApi } from '../game/scene/cameraApi.js';
import { sfx } from '../app/modules.js';
import { Modal } from '../components/common.jsx';
import { cleanSession, listenToChat, savedSession, saveSession } from './chatFeed.js';
import { BONUS_TURN, Inbox, LiveQueue, WAITS, spotFor } from './liveQueue.js';
import { areaInView, placeTags, tagsOn } from './tags.js';
import { safeStorage } from '../services/storage.js';
import { ON_STAGE } from './onStage.js';
import { ChatWall, WALL_EVERY, sendWall } from './chatWall.js';
import './live.css';

const STEP = 450; // ms between two new spots
const SHOW = 2600; // ms a viewer's message stays up

// the comments and names on the left of the streaming page; kept while the player goes in and out of a round
const wall = new ChatWall();
// who waits for a spot, kept the same way: a restarted round goes on with the same line
let line = null;
const theLine = () => (line ||= new LiveQueue(safeStorage));

const NOSE_AGAIN = 60000; // ms a cleaned nose stays clean
const LAND_GAP = 900; // ms between two landing sounds: soft, and never a rattle over the popping

const FAKE_NAMES = ['Mia', 'Jun', 'Carlo', 'Bea', 'Nico', 'Trish', 'Paolo', 'Kim', 'Ella', 'Migs', 'Aya', 'Ramon'];
const any = (list) => list[Math.floor(Math.random() * list.length)];
const fakeName = () => `${any(FAKE_NAMES)}${Math.floor(Math.random() * 900) + 100}`;
const HELLOS = ['hello from Cebu!', 'that one was so satisfying', 'do the nose next', 'first time here, hi!', 'the sound is so good', 'who else is watching at 2 am', 'pop the big one please', 'so relaxing'];
const TESTS = [
  { label: 'Say hello', make: () => [{ kind: 'comment', text: any(HELLOS) }] },
  { label: 'Like', make: () => [{ kind: 'like' }] },
  // YouTube gives only a number, no names
  { label: '+25 likes', make: () => [{ kind: 'likesCounted', total: (wall.total.test || 0) + 25 }] },
  { label: 'Subscribe', make: () => [{ kind: 'follow' }] },
  { label: 'Say “subbed”', make: () => [{ kind: 'comment', text: 'subbed' }] },
  { label: 'Say “pimple”', make: () => [{ kind: 'comment', text: 'pimple' }] },
  { label: 'Say “blackhead”', make: () => [{ kind: 'comment', text: 'blackhead' }] },
  { label: 'Small gift', make: () => [{ kind: 'gift', size: 'small' }] },
  { label: 'Big gift', make: () => [{ kind: 'gift', size: 'big' }] },
  { label: 'Paid sub', make: () => [{ kind: 'member' }] },
  // 250 comments, 120 likes, 80 subscribes and 50 gifts, all at once
  { label: '500 viewers', make: () => Array.from({ length: 500 }, (_, i) => {
    const k = i % 50;
    if (k < 25) return { kind: 'comment', text: any(['pimple', 'blackhead']), name: `Fan${i}` };
    if (k < 37) return { kind: 'like', name: `Fan${i}` };
    if (k < 45) return { kind: 'follow', name: `Fan${i}` };
    return { kind: 'gift', size: k === 49 ? 'big' : 'small', name: `Fan${i}` };
  }) },
];

// What the line at the top tells viewers, for each app that is live.
// YouTube tells us about subscribers late or not at all, and Facebook never about likes and follows, so there they type it.
// Facebook shows posts that ask for likes to fewer people, so the screen doesn't mention "liked" and "followed" (they work).
const HOW_TO = {
  youtube: <>Like for a <b>pimple</b>. Subscribe and type <b>subbed</b> for a <b>giant</b> one!</>,
  tiktok: <>TikTok: like for a <b>pimple</b>. Follow for a <b>giant</b> one!</>,
};

// on the streaming page viewers see everything, so the test buttons hide once chat is linked (T shows them)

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
          <li>In Global settings and tools, under Mechanics, turn on “Enable remote API control” and “Send chat messages to API server”. For likes, also turn on “Include individual likes in the event feed” and “Send platform like totals”.</li>
          <li>Copy its session ID and paste it here. Keep the ID off your stream.</li>
        </ol>
        <label>
          Session ID
          <input type="password" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        {session && <p role="status">{CHAT_STATE[state]}{ON_STAGE && state === 'on' ? '. Press T to hide or show the test buttons.' : ''}</p>}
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
  queue.current ||= theLine();
  const [waiting, setWaiting] = useState(() => theLine().length); // spots waiting
  const [news, setNews] = useState([]);
  const [session, setSession] = useState(savedSession);
  const [chat, setChat] = useState('connecting');
  const [linking, setLinking] = useState(false);
  const [testing, setTesting] = useState(!session);
  const [wait, setWait] = useState(() => {
    const saved = Number(safeStorage.getItem('poreperfect.live.wait'));
    return WAITS.includes(saved) ? saved : 30;
  });
  queue.current.wait = wait * 1000;
  const tags = useRef(null);
  const newsId = useRef(0);

  // a busy chat sends hundreds of events a second: the screen updates a few times a second at most
  const later = useRef({ timer: 0, news: [] });
  useEffect(() => () => clearTimeout(later.current.timer), []);

  // the message gets its own room above the head
  useEffect(() => {
    cameraApi.setHeadroom(122);
    return () => cameraApi.setHeadroom();
  }, []);
  const refresh = useCallback(() => {
    const l = later.current;
    l.timer ||= setTimeout(() => {
      l.timer = 0;
      const fresh = l.news;
      l.news = [];
      setWaiting(queue.current.length);
      if (!fresh.length) return;
      setNews((list) => {
        // one message shows at a time and few wait behind it, gifts and subscribes first
        const [shown, ...rest] = [...list, ...fresh];
        return [shown, ...rest.filter((x) => x.big).slice(-3), ...rest.filter((x) => !x.big).slice(-2)].slice(0, 4);
      });
    }, 200);
  }, []);

  const [apps, setApps] = useState(['youtube']); // which on-screen lines to show
  const take = useCallback((evt) => {
    if (HOW_TO[evt.platform]) setApps((l) => (l.includes(evt.platform) ? l : [...l, evt.platform]));
    if (ON_STAGE) wall.add(evt);
    if (evt.kind === 'likesCounted') {
      if (evt.platform !== 'test') queue.current.likesCounted.add(evt.platform);
      return;
    }
    const said = queue.current.push(evt, evt.at);
    if (!said) return;
    if (said.repeat && evt.platform !== 'test') return; // quietly
    if (said.repeat) said.said = 'did that already: nothing new';
    const l = later.current;
    l.news.push({ ...said, id: ++newsId.current });
    if (l.news.length > 40) l.news.splice(Math.max(0, l.news.findIndex((x) => !x.big)), 1);
    refresh();
  }, [refresh]);
  // everything goes through here, a few at a time
  const inbox = useRef(null);
  inbox.current ||= new Inbox((evt) => inbox.current.take(evt));
  inbox.current.take = take;
  useEffect(() => () => inbox.current.finish(), []);
  const send = useCallback((evt) => inbox.current.add(evt), []);
  const feed = useRef(null); // the link to the real chat

  // test: the same viewer likes and follows twice, and only the first of each counts
  const sameViewer = () => {
    const name = fakeName();
    for (const kind of ['like', 'like', 'follow', 'follow']) send({ kind, name, platform: 'test' });
  };
  // test: one viewer who stays for five turns
  const fiveTurns = () => {
    const name = fakeName();
    const end = Date.now();
    for (let i = 4; i >= 0; i--) send({ kind: 'comment', text: 'pimple', name, platform: 'test', at: end - i * queue.current.wait });
  };
  const nextWait = () => {
    const w = WAITS[(WAITS.indexOf(wait) + 1) % WAITS.length];
    safeStorage.setItem('poreperfect.live.wait', String(w));
    setWait(w);
  };
  const newStream = () => {
    inbox.current.clear();
    feed.current?.newStream();
    queue.current.newStream();
    wall.clear();
    clearTimeout(later.current.timer);
    later.current = { timer: 0, news: [] };
    setNews([]);
    refresh();
    toast('New stream: everyone can like and follow again.', 'info', 2600);
  };

  useEffect(() => {
    if (!ON_STAGE) return undefined;
    const key = (e) => {
      if (e.code === 'KeyT' && !e.metaKey && !e.ctrlKey && !/INPUT|TEXTAREA/.test(e.target?.tagName || '')) setTesting((t) => !t);
    };
    // the keys may reach the page around the game instead
    const pages = [window, window.parent !== window && window.parent].filter(Boolean);
    pages.forEach((w) => w.addEventListener('keydown', key));
    return () => pages.forEach((w) => w.removeEventListener('keydown', key));
  }, []);

  useEffect(() => {
    if (!ON_STAGE) return undefined;
    sendWall(wall.show());
    const id = setInterval(() => sendWall(wall.tick()), WALL_EVERY);
    return () => clearInterval(id);
  }, []);

  // the real chat
  useEffect(() => {
    if (!session) return undefined;
    const stop = listenToChat(session, send, setChat);
    feed.current = stop;
    return () => {
      feed.current = null;
      stop();
    };
  }, [session, send]);

  // a new spot swells up with a ring around it, and a soft tap (a chime for a giant one)
  const landed = useRef(0);
  const land = useCallback((c, type) => {
    const b = c.blemishes[c.blemishes.length - 1];
    const giant = type === 'giantPimple';
    c.ripple?.(b.pos, b.normal, b.r * (giant ? 1.6 : 2.4));
    if (giant) c.fx?.sparkle?.(b.pos, b.normal, 14, b.r * 1.8, 0xffd98a);
    const now = performance.now();
    if (!giant && now - landed.current < LAND_GAP) return;
    landed.current = now;
    sfx([giant ? 'success_chime' : 'skin_tap'], { volume: giant ? 0.6 : 0.5 });
  }, []);

  // one new spot at a time, whenever there is room
  useEffect(() => {
    if (!running) return undefined;
    let empty = 0;
    // the packed nose is the best part of the picture: a while after it was cleaned, it fills up again
    let clean = 0;
    const noseAgain = (layer) => {
      clean = layer.controller.blemishes.some((b) => b.field && !b.done) ? 0 : clean + STEP;
      if (clean < NOSE_AGAIN) return;
      clean = 0;
      layer.addLiveSpot(spotFor({ type: 'packedNose' }));
    };
    const id = setInterval(() => {
      const layer = layerRef.current;
      const c = layer?.controller;
      if (!c?.ready) return;
      const open = c.blemishes.filter((b) => !b.done);
      const q = queue.current;
      if (!q.length) {
        noseAgain(layer);
        // nobody is sending: a few of our own, so the face is never empty for long
        empty = open.length ? 0 : empty + STEP;
        if (empty > 3000) {
          empty = 0;
          for (const type of ['juicyPimple', 'juicyPimple', 'juicyPimple', 'blackhead', 'blackhead']) layer.addLiveSpot(spotFor({ type }));
        }
        return;
      }
      empty = 0;
      noseAgain(layer);
      if (layer.roomForMore() <= 0) return;
      const item = q.next(open.filter((b) => b.typeId === 'giantPimple').length);
      if (!item) return;
      if (layer.addLiveSpot(spotFor(item, (area) => areaInView(c, area)), item.by)) land(c, item.type);
      else q.putBack(item);
      refresh();
    }, STEP);
    return () => clearInterval(id);
  }, [running, refresh, land]);

  // messages, one after the other (faster when many are waiting)
  useEffect(() => {
    if (!news.length || !running) return undefined;
    const id = setTimeout(() => setNews((l) => l.slice(1)), news.length > 2 ? SHOW / 2 : SHOW);
    return () => clearTimeout(id);
  }, [news, running]);

  // names follow their spots: one when it lands, and once more when it is popped
  useEffect(() => {
    const box = tags.current;
    const els = new Map(); // blemish id -> its label
    let raf = 0;
    let last = 0;
    const make = (t) => {
      const el = document.createElement('span');
      const text = document.createElement('span');
      el.className = `live-tag ${t.giant ? 'giant' : ''}`;
      text.textContent = t.by;
      el.append(text);
      box.append(el);
      return { el, text, ox: null, oy: 0, slot: -1, popped: false, w: el.offsetWidth, h: el.offsetHeight };
    };
    const remove = (id, tag) => {
      els.delete(id);
      tag.el.classList.add('gone');
      setTimeout(() => tag.el.remove(), 300);
    };
    const draw = (now = 0) => {
      raf = requestAnimationFrame(draw);
      if (now - last < 30) return; // 30 times a second is plenty for a label
      last = now;
      const c = layerRef.current?.controller;
      const list = tagsOn(c);
      if (!list.length && !els.size) return;
      for (const t of list) {
        let tag = els.get(t.id);
        if (!tag) els.set(t.id, (tag = make(t)));
        if (t.popped && !tag.popped) {
          tag.popped = true;
          tag.text.textContent = `Popped for ${t.by}!`;
          tag.el.classList.add('popped');
          tag.w = tag.el.offsetWidth;
          tag.h = tag.el.offsetHeight;
        }
        t.w = tag.w;
        t.h = tag.h;
        t.slot = tag.slot;
      }
      const { clientWidth, clientHeight } = c?.el || box;
      // off the message at the top, the buttons below, and the spot in work
      const busy = c?.hover && !c.hover.done ? list.find((t) => t.id === c.hover.id) : null;
      placeTags(list, { left: 6, right: clientWidth - 6, top: 118, bottom: clientHeight - 84 }, busy ? [{ id: busy.id, cx: busy.x, cy: busy.y, w: busy.r * 2, h: busy.r * 2 }] : []);
      const seen = new Set();
      for (const t of list) {
        const tag = els.get(t.id);
        seen.add(t.id);
        tag.slot = t.slot;
        if (t.slot < 0) {
          tag.el.style.opacity = 0;
          tag.ox = null;
          continue;
        }
        // the place next to the spot changes gently; the spot itself is followed at once
        const ox = t.cx - t.x;
        const oy = t.cy - t.y;
        tag.oy = tag.ox === null ? oy : tag.oy + (oy - tag.oy) * 0.3;
        tag.ox = tag.ox === null ? ox : tag.ox + (ox - tag.ox) * 0.3;
        tag.el.style.opacity = 1;
        tag.el.style.transform = `translate(${(t.x + tag.ox - t.w / 2).toFixed(1)}px, ${(t.y + tag.oy - t.h / 2).toFixed(1)}px)`;
      }
      for (const [id, tag] of els) if (!seen.has(id)) remove(id, tag);
    };
    draw();
    return () => {
      cancelAnimationFrame(raf);
      box.replaceChildren();
    };
  }, []);

  const [turn, setTurn] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTurn((t) => t + 1), 6000);
    return () => clearInterval(id);
  }, []);
  const lines = [
    ...apps.map((a) => HOW_TO[a]),
    <>Comment <b>pimple</b> or <b>blackhead</b> to add one!</>,
    <>Stay with us: your {BONUS_TURN}th pimple is a <b>giant</b>!</>,
    <>This game is <b>Pore Perfect</b></>,
  ];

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
          <p className="live-how">{lines[turn % lines.length]}</p>
        )}
      </div>
      {!tucked && (
        <div className="live-low">
          {waiting > 0 && (
            <p className="live-line">
              <b>+{waiting.toLocaleString()}</b> waiting
            </p>
          )}
          {session && chat !== 'on' && <p className="live-line">{CHAT_STATE[chat]}</p>}
          {(testing || !ON_STAGE || chat !== 'on') && (
            <button className="btn live-test-btn" onClick={() => setTesting((t) => !t)} aria-expanded={testing}>
              {testing ? 'Hide test' : 'Test'}
            </button>
          )}
          {testing && (
            <div className="live-tests" role="group" aria-label="Pretend to be a viewer">
              {TESTS.map((t) => (
                <button key={t.label} className="btn" onClick={() => t.make().forEach((e) => send({ name: fakeName(), ...e, platform: 'test' }))}>
                  {t.label}
                </button>
              ))}
              <button className="btn" onClick={sameViewer}>
                Like twice
              </button>
              <button className="btn" onClick={fiveTurns}>
                5 comments
              </button>
              <button className="btn" onClick={nextWait}>
                Wait: {wait}s
              </button>
              <button className="btn" onClick={newStream}>
                New stream
              </button>
              <button className="btn btn-primary" onClick={() => setLinking(true)}>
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
