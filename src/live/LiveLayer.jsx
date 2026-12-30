import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { layerRef, treatmentStore } from '../app/treatmentStore.js';
import { gameStore, toast } from '../app/gameStore.js';
import { cameraApi } from '../game/scene/cameraApi.js';
import { sfx } from '../app/modules.js';
import { Modal } from '../components/common.jsx';
import { cleanSession, listenToChat, savedSession, saveSession } from './chatFeed.js';
import { rushFor, COOLDOWN_CHOICES, accountOf, GIFT_LEVELS, Inbox, LiveQueue, byHand, cleanCooldown, fromChat, inWords, spotFor } from './liveQueue.js';
import { GOAL_KINDS, GOAL_PRIZES, Goal, countsAs } from './goal.js';
import { theTally } from './theTally.js';
import { startSpecial } from './specials.js';
import { LAST, LAST_PAID } from './ending.js';
import { theEnding } from './theEnding.js';
import { MEMBER_HIT, giftHit, readHit } from './boss.js';
import { BossFight } from './bossFight.js';
import { theBoss, theClips, theVote } from './theBoss.js';
import { VOTE_SPOTS, VOTE_TOOLS, some } from './vote.js';
import VoteCard from './VoteCard.jsx';
import { loadCharacters } from '../game/character/characters.js';
import { loadToolIcons } from '../app/toolIcons.js';
import BossBar, { BossWon } from './BossBar.jsx';
import SidePops, { sidePop } from './SidePops.jsx';
import { areaInView, placeTags, tagsOn } from './tags.js';
import { readJson, safeStorage, writeJson } from '../services/storage.js';
import { EXTRA_KINDS, Extras, NOSE_STYLES, cleanExtras } from './extras.js';
import { ON_STAGE, ON_TALL, stageZoom } from './onStage.js';
import { ChatWall, WALL_EVERY, sendWall } from './chatWall.js';
import { TESTS, TEST_STAYS, pretend } from './tests.js';
import { facts, offer, perform } from './streamer.js';
import { savedLook } from './looks.js';
import './colors.css';
import '@fontsource-variable/inter/index.css';
import './live.css';

const STEP = 450; // ms between two new spots
const SHOW = 2600; // ms a viewer's message stays up

// the comments and names on the left of the streaming page; kept while the player goes in and out of a round
const wall = new ChatWall();
const WALL_KEY = 'poreperfect.live.wall';
if (ON_STAGE) wall.unpack(readJson(WALL_KEY));
const keepWall = () => ON_STAGE && writeJson(WALL_KEY, wall.pack());
// who waits for a spot, kept the same way: a restarted round goes on with the same line
let line = null;
const theLine = () => (line ||= new LiveQueue(safeStorage));
let teamGoal = null;
const theGoal = () => (teamGoal ||= new Goal(safeStorage));

// the last stream said goodbye: nothing of it comes along into this one
if (ON_STAGE && theEnding().startsFresh()) {
  theLine().newStream();
  theGoal().startOver();
  theTally().startOver();
  theBoss().over();
  theVote().startOver();
  wall.clear();
  keepWall();
  theEnding().go(null);
  theClips().startOver();
}

const WON_STAYS = 9000; // ms the names of who beat the boss stay up
const HITS_SHOWN = 6; // names jumping off the boss at once
const HIT_GAP = 170; // ms between two of them
const NOSE_AGAIN = 60000; // ms a cleaned nose stays clean
const SHOW_GAP = 12000; // ms between two face washes or pimple parties, so each one is seen
const LAST_GAP = 1500; // the same while the stream is ending
const LAND_GAP = 900; // ms between two landing sounds: soft, and never a rattle over the popping

const COOLDOWN_KEY = 'poreperfect.live.cooldown';
const NOBODY = { id: 0, handle: 0, other: 0, none: 0 }; // YouTube channel IDs, YouTube @handles, other platforms' IDs, neither
const BY_NAME_KEY = 'poreperfect.live.byname';
const EXTRAS_KEY = 'poreperfect.live.extras';
const PAY_LINE_KEY = 'poreperfect.live.payline';
const COUNT_LINE_KEY = 'poreperfect.live.countline';
const COMMENTS_KEY = 'poreperfect.live.comments';
const COMMANDS_KEY = 'poreperfect.live.commands';
const CAMERA_KEY = 'poreperfect.live.camera';
const CLOSE_UPS_KEY = 'poreperfect.live.closeups';
const nextChoice = (n) => COOLDOWN_CHOICES.find((c) => c > n) || COOLDOWN_CHOICES[0];

// on the streaming page viewers see everything, so there the test buttons and the state of the chat link stay off
// the picture: they are on the streamer's own page (/control), and T shows them here
const GIFT_FROM = Object.fromEntries(GIFT_LEVELS.map((g) => [g.level, g.from]));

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
          <li>In Global settings and tools, under Mechanics, turn on “Enable remote API control” and “Send chat messages to API server”. To show the number of likes, also turn on “Include individual likes in the event feed” and “Send platform like totals”.</li>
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

function GoalForm({ goal, onSet, onClose }) {
  const [g, setG] = useState(goal);
  const pick = (key, list) => (
    <select value={g[key]} onChange={(e) => setG({ ...g, [key]: e.target.value })}>
      {Object.entries(list).map(([id, x]) => (
        <option key={id} value={id}>{x.label}</option>
      ))}
    </select>
  );
  return (
    <Modal title="Team goal" onClose={onClose}>
      <form
        className="live-link"
        onSubmit={(e) => {
          e.preventDefault();
          onSet({ ...g, on: true });
        }}
      >
        <label>
          How many gifts
          <input type="number" min="1" max={GOAL_KINDS[g.kind].most} required value={g.need} onChange={(e) => setG({ ...g, need: e.target.value })} />
        </label>
        <label>Then {pick('prize', GOAL_PRIZES)}</label>
        <button className="btn btn-primary btn-block">Show this goal</button>
        <button type="button" className="btn btn-block" onClick={() => onSet({ on: false })}>
          No goal on screen
        </button>
      </form>
    </Modal>
  );
}

/** The cases the game brings by itself: on or off for each kind, and the plugs of the packed nose. */
function ExtrasForm({ extras, onChange, onClose }) {
  return (
    <Modal title="New cases" onClose={onClose}>
      <div className="live-link">
        <p>The game adds these by itself while few viewers are waiting.</p>
        {EXTRA_KINDS.map((k) => (
          <label key={k.type} className="live-check">
            <input type="checkbox" checked={extras[k.type]} onChange={(e) => onChange({ [k.type]: e.target.checked })} /> {k.label}
          </label>
        ))}
        <label>
          On the packed nose
          <select value={extras.nose} onChange={(e) => onChange({ nose: e.target.value })}>
            {NOSE_STYLES.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}
          </select>
        </label>
        <button type="button" className="btn btn-primary btn-block" onClick={onClose}>Done</button>
      </div>
    </Modal>
  );
}

/** Everything the Live round adds to the screen: viewers' names, the waiting line and the test buttons. On the stream page
 *  the number waiting and the team goal go in places of their own (waitSlot, goalSlot), so they don't lie on the face. */
export default function LiveLayer({ running, tucked, waitSlot, goalSlot }) {
  const queue = useRef(null);
  queue.current ||= theLine();
  const [waiting, setWaiting] = useState(() => theLine().length); // spots waiting
  const [news, setNews] = useState([]);
  const [session, setSession] = useState(savedSession);
  const [chat, setChat] = useState('connecting');
  const [linking, setLinking] = useState(false);
  const [testing, setTesting] = useState(!session && !ON_STAGE);
  // how long one viewer waits between two commands, and whether a viewer without any account may join in
  const [cooldown, setCooldown] = useState(() => cleanCooldown(readJson(COOLDOWN_KEY)));
  const [byName, setByName] = useState(() => safeStorage.getItem(BY_NAME_KEY) === 'on');
  // the line about Super Chat can be off: on a channel that can't get any, it asks for something viewers can't send
  const [payLine, setPayLine] = useState(() => safeStorage.getItem(PAY_LINE_KEY) !== 'off');
  // how much came out in this stream so far, and the longest one
  const [countLine, setCountLine] = useState(() => safeStorage.getItem(COUNT_LINE_KEY) !== 'off');
  const [comments, setComments] = useState(() => safeStorage.getItem(COMMENTS_KEY) !== 'off'); // beside the game
  useEffect(() => wall.tell({ quiet: !comments }), [comments]);
  const [camera, setCamera] = useState(() => safeStorage.getItem(CAMERA_KEY) !== 'off'); // a frame beside the game for the streamer's camera
  useEffect(() => wall.tell({ camera }), [camera]);
  // what people type makes spots, or gifts and members only
  const [commands, setCommands] = useState(() => safeStorage.getItem(COMMANDS_KEY) !== 'off');
  // "Just watch" goes close to every pop, or keeps the whole face in view
  const [closeUps, setCloseUps] = useState(() => safeStorage.getItem(CLOSE_UPS_KEY) !== 'off');
  // hairs, big cysts and other plugs that the game brings by itself
  const own = useRef(null);
  own.current ||= new Extras();
  const [extras, setExtras] = useState(() => cleanExtras(readJson(EXTRAS_KEY)));
  const [extrasOpen, setExtrasOpen] = useState(false);
  own.current.choice = extras;
  queue.current.cooldown = cooldown;
  queue.current.byName = byName;
  useEffect(() => wall.setCooldown(cooldown), [cooldown]);
  const [goal, setGoal] = useState(() => ({ ...theGoal().status, text: theGoal().text }));
  const [goalOpen, setGoalOpen] = useState(false);
  const showGoal = useCallback(() => setGoal({ ...theGoal().status, text: theGoal().text }), []);
  const tags = useRef(null);
  const newsId = useRef(0);

  // a busy chat sends hundreds of events a second: the screen updates a few times a second at most
  const later = useRef({ timer: 0, news: [] });
  useEffect(() => () => clearTimeout(later.current.timer), []);

  // on the stream page everything over the game grows with the window (live.css)
  const [zoom, setZoom] = useState(() => stageZoom(window.innerWidth));
  useEffect(() => {
    if (!ON_STAGE) return undefined;
    const fit = () => setZoom(stageZoom(window.innerWidth));
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  useEffect(() => {
    if (!ON_STAGE) return;
    document.documentElement.classList.add('on-stage');
    document.documentElement.classList.toggle('on-tall', ON_TALL);
    document.documentElement.style.setProperty('--z', zoom);
  }, [zoom]);
  const zoomNow = useRef(zoom);
  zoomNow.current = zoom;

  // the message gets its own room above the head
  useEffect(() => {
    cameraApi.setHeadroom(Math.round(122 * zoomNow.current), Math.round(84 * zoomNow.current));
    return () => cameraApi.setHeadroom();
  }, []);
  // a resized window doesn't move the camera: the streamer may be in the middle of a pop
  useEffect(() => cameraApi.setHeadroom(Math.round(122 * zoom), Math.round(84 * zoom), false), [zoom]);
  const refresh = useCallback(() => {
    const l = later.current;
    l.timer ||= setTimeout(() => {
      l.timer = 0;
      const fresh = l.news;
      l.news = [];
      setWaiting(queue.current.length);
      if (!fresh.length) return;
      setNews((list) => {
        // one message shows at a time and few wait behind it, gifts first
        const [shown, ...rest] = [...list, ...fresh];
        return [shown, ...rest.filter((x) => x.big).slice(-3), ...rest.filter((x) => !x.big).slice(-2)].slice(0, 4);
      });
    }, 200);
  }, []);

  useEffect(() => {
    queue.current.commands = commands;
    if (!commands) {
      queue.current.clearFree(); // what was typed before leaves the line
      if (theVote().open) stopVote(); // gifts only: no votes either
    }
    wall.tell({ commands, payLine });
    refresh();
    // stopVote stands below and never changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [commands, payLine, refresh]);

  // the boss: its fight on the face, and whether its bar or its thank you is up (boss.js, bossFight.js)
  const fight = useRef(null);
  const hits = useRef(null); // where the names jump off it
  const hitAt = useRef(0);
  const [bossOn, setBossOn] = useState(() => theBoss().on);
  const [won, setWon] = useState(null);
  useEffect(() => wall.tell({ boss: bossOn }), [bossOn]);
  const giftHits = useRef(0);
  const hitShown = useCallback((name, part, gift) => {
    fight.current?.hit(gift ? Math.min(1, 0.25 + part * 3) : 0);
    const box = hits.current;
    const b = fight.current?.b;
    const c = layerRef.current?.controller;
    const now = performance.now();
    if (!box || !b || !c?.camera || box.childElementCount >= HITS_SHOWN + (gift ? 4 : 0) || (!gift && now - hitAt.current < HIT_GAP)) return;
    hitAt.current = now;
    const at = b.pos.clone().project(c.camera);
    const r = Math.min(box.clientWidth * 0.36, b.r / Math.max(1e-6, c.worldPerPx(b.pos)));
    const el = document.createElement('span');
    el.className = `boss-hit ${gift ? 'gift' : ''}`;
    el.textContent = gift ? `${name} -${Math.max(1, Math.round(part * 100))}%` : name;
    const side = Math.random() * Math.PI * 2;
    box.append(el);
    const half = el.offsetWidth * 0.56 + 8; // it swells a little as it comes; a long name stays inside the picture
    const keep = (x, most) => Math.max(half, Math.min(most - half, x));
    el.style.setProperty('--x', `${Math.round(keep(((at.x + 1) / 2) * box.clientWidth + Math.cos(side) * r * 0.8, box.clientWidth))}px`);
    el.style.setProperty('--y', `${Math.round(((1 - at.y) / 2) * box.clientHeight + (gift ? ((giftHits.current++ % 3) - 1) * 46 * zoomNow.current : Math.sin(side) * r * 0.6))}px`); // gifts take turns above each other
    setTimeout(() => el.remove(), 2000);
  }, []);
  const bossOver = useCallback(() => {
    fight.current?.stop();
    fight.current = null;
    theBoss().over();
    setBossOn(false);
  }, []);
  // chat votes (vote.js)
  const [voteOn, setVoteOn] = useState(() => !!theVote().open);
  const choices = useRef({ faces: [], tools: {} });
  useEffect(() => {
    loadCharacters().then((l) => (choices.current.faces = l), () => {});
    loadToolIcons().then((icons) => (choices.current.tools = icons || {}), () => {});
  }, []);
  const startVote = useCallback((kind) => {
    const v = theVote();
    if (theEnding().phase) return 'The stream is ending.';
    if (!v.settings.on) return 'Votes are switched off.';
    if (!queue.current.commands) return 'Gifts only is on, so viewers can’t vote.';
    if (v.open) return 'A vote is open already.';
    if (theBoss().on) return 'Pop the boss first.';
    const c = layerRef.current?.controller;
    let list = [];
    if (kind === 'face') {
      const here = gameStore.getState().character?.root?.userData?.characterId;
      // first names, as short as they fit under a picture
      list = choices.current.faces.filter((f) => f.id !== here && !f.isPlaceholder).map((f) => ({ id: f.id, label: f.name.length > 12 ? f.name.split(' ')[0] : f.name, pic: f.portrait }));
    } else if (kind === 'spot') {
      const there = new Set((c?.blemishes || []).filter((b) => !b.done).map((b) => b.typeId));
      list = VOTE_SPOTS.filter((s) => (s.id === 'giantPimple' || !there.has(s.id)) && !(c?.isBack && s.id.endsWith('Hair'))); // no brows on a back
    } else if (kind === 'tool') list = VOTE_TOOLS.map((t) => ({ ...t, pic: choices.current.tools[t.id] || null }));
    if (!v.start(kind, some(list, 3))) return 'There is nothing to choose from right now. Try again in a moment.';
    setVoteOn(true);
    return '';
  }, []);
  const stopVote = useCallback(() => {
    theVote().cancel();
    setVoteOn(false);
  }, []);
  // the card is higher than a message: from the next move of the camera on, the face makes room for it
  useEffect(() => {
    if (!voteOn) return undefined;
    cameraApi.setHeadroom(Math.round(205 * zoomNow.current), Math.round(84 * zoomNow.current), false);
    return () => cameraApi.setHeadroom(Math.round(122 * zoomNow.current), Math.round(84 * zoomNow.current), false);
  }, [voteOn]);

  const startBoss = useCallback(() => {
    if (theEnding().phase) return 'The stream is ending.';
    if (fight.current) return 'The last boss is still going. Try again in a moment.';
    if (theVote().open) return 'A vote is open. Start the boss when it is over.';
    if (!theBoss().start()) return 'A boss is there already.';
    setWon(null);
    setBossOn(true);
    return '';
  }, []);

  const lastHeard = useRef(0); // when something last came in from the real chat
  const told = useRef({ ...NOBODY }); // how the real comments say whose they are
  const take = useCallback((evt) => {
    if (fromChat(evt)) lastHeard.current = Date.now();
    if (evt.kind === 'comment' && evt.platform !== 'test') {
      const { id, handle } = accountOf(evt);
      told.current[id ? (evt.platform === 'youtube' ? 'id' : 'other') : handle ? 'handle' : 'none'] += 1;
    }
    const wasTesting = queue.current.testing;
    const said = queue.current.push(evt, evt.at);
    const boss = theBoss();
    if (wasTesting && !queue.current.testing) {
      boss.dropTests();
      theVote().dropTests();
    }
    if (evt.kind === 'comment') {
      const keys = queue.current.keysOf(evt);
      boss.saw(keys[0]);
      if (boss.on && queue.current.commands && !queue.current.closed && readHit(evt.text)) {
        const hit = boss.type(keys, evt.name, queue.current.cooldown.regular);
        if (hit.ignored !== 'cooldown' && ON_STAGE) wall.add(evt);
        if (!hit.ignored) hitShown(hit.name, hit.took, false);
        return;
      }
    }
    if (evt.kind === 'comment' && theVote().open && queue.current.commands) {
      if (theVote().take(queue.current.keysOf(evt), evt.text)) {
        if (ON_STAGE) wall.add({ ...evt, vote: true });
        return;
      }
    }
    // a gift hits the boss too, and still brings all it brings afterwards
    let hard = null;
    if (boss.on && !queue.current.over && (evt.kind === 'gift' || evt.kind === 'member')) {
      const part = evt.kind === 'member' ? MEMBER_HIT : giftHit(evt.worth ?? GIFT_FROM[evt.size] ?? 0);
      hard = boss.give(queue.current.keysOf(evt)[0] || `${evt.platform === 'test' ? 'test:' : ''}${evt.kind}:${evt.name}`, evt.name, part);
      hitShown(hard.name, part, true);
    }
    // the same viewer's next command came too soon: it does nothing, also not on the list of comments
    if (ON_STAGE && said?.ignored !== 'cooldown') wall.add(evt);
    if (!said || said.ignored) return;
    if (hard) said.said = `hits the boss for ${Math.max(1, Math.round(hard.took * 100))}%!`;
    const l = later.current;
    if (said.mini) sidePop({ name: said.name, text: said.said }); // small ones come in at the side, the message on top is for the big ones
    else l.news.push({ ...said, id: ++newsId.current });
    const counts = !said.full && countsAs(said.as);
    if (counts) {
      const reached = theGoal().add(counts, 1, evt.platform === 'test');
      showGoal();
      if (reached) prize.current?.(theGoal().state.prize);
    }
    if (l.news.length > 40) l.news.splice(Math.max(0, l.news.findIndex((x) => !x.big)), 1);
    refresh();
  }, [refresh, showGoal, hitShown]);
  // everything goes through here, a few at a time
  const inbox = useRef(null);
  inbox.current ||= new Inbox((evt) => inbox.current.take(evt));
  inbox.current.take = take;
  useEffect(() => () => inbox.current.finish(), []);
  const send = useCallback((evt) => inbox.current.add(evt), []);
  const feed = useRef(null); // the link to the real chat

  const testOver = useRef(0); // made-up names, likes and gifts don't stay beside the game
  const test = useCallback((id) => {
    pretend(id, { likes: wall.total.test || 0 }).forEach(send);
    clearTimeout(testOver.current);
    testOver.current = setTimeout(() => {
      wall.dropTests();
      theGoal().dropTest();
      showGoal();
    }, TEST_STAYS);
  }, [send, showGoal]);
  const changeCooldown = useCallback((c) => {
    const next = cleanCooldown(c, queue.current.cooldown);
    writeJson(COOLDOWN_KEY, next);
    setCooldown(next);
  }, []);
  const changeByName = useCallback((on) => {
    safeStorage.setItem(BY_NAME_KEY, on ? 'on' : 'off');
    setByName(!!on);
  }, []);
  const changePayLine = useCallback((on) => {
    safeStorage.setItem(PAY_LINE_KEY, on ? 'on' : 'off');
    setPayLine(!!on);
  }, []);
  const changeCountLine = useCallback((on) => {
    safeStorage.setItem(COUNT_LINE_KEY, on ? 'on' : 'off');
    setCountLine(!!on);
  }, []);
  const changeComments = useCallback((on) => {
    safeStorage.setItem(COMMENTS_KEY, on ? 'on' : 'off');
    setComments(!!on);
  }, []);
  const changeCommands = useCallback((on) => {
    safeStorage.setItem(COMMANDS_KEY, on ? 'on' : 'off');
    setCommands(!!on);
  }, []);
  const changeCamera = useCallback((on) => {
    safeStorage.setItem(CAMERA_KEY, on ? 'on' : 'off');
    setCamera(!!on);
  }, []);
  const closeUpsNow = useRef(closeUps);
  closeUpsNow.current = closeUps;
  const changeCloseUps = useCallback((on) => {
    safeStorage.setItem(CLOSE_UPS_KEY, on ? 'on' : 'off');
    setCloseUps(!!on);
  }, []);
  const changeExtras = useCallback((x) => {
    const was = own.current.choice;
    const next = cleanExtras({ ...was, ...x }, was);
    writeJson(EXTRAS_KEY, next);
    own.current.choice = next;
    setExtras(next);
    if (next.nose !== was.nose) nose.current?.(true); // the new plugs show at once
  }, []);
  const newStream = useCallback(() => {
    theEnding().go(null);
    inbox.current.clear();
    feed.current?.newStream();
    show.current?.show.stop();
    show.current = null;
    queue.current.newStream();
    theGoal().startOver();
    theTally().startOver();
    bossOver();
    setWon(null);
    theVote().startOver();
    setVoteOn(false);
    theClips().startOver();
    showGoal();
    wall.clear();
    keepWall();
    clearTimeout(later.current.timer);
    later.current = { timer: 0, news: [] };
    setNews([]);
    refresh();
    if (!ON_STAGE) toast('New stream: the line is empty and nobody has to wait.', 'info', 2600);
  }, [refresh, bossOver]);
  const link = useCallback((id) => {
    saveSession(id);
    lastHeard.current = 0;
    told.current = { ...NOBODY };
    setChat('connecting');
    setSession(id);
    setTry((n) => n + 1); // the same ID again links again too
  }, []);
  const [linkTry, setTry] = useState(0);

  useEffect(() => {
    if (!ON_STAGE) return undefined;
    const key = (e) => {
      if (e.metaKey || e.ctrlKey || e.repeat || /INPUT|TEXTAREA/.test(e.target?.tagName || '')) return;
      if (e.code === 'KeyT') setTesting((t) => !t);
      if (e.code === 'KeyC') theClips().mark('you'); // viewers see nothing of it
    };
    // the keys may reach the page around the game instead
    const pages = [window, window.parent !== window && window.parent].filter(Boolean);
    pages.forEach((w) => w.addEventListener('keydown', key));
    return () => pages.forEach((w) => w.removeEventListener('keydown', key));
  }, []);

  useEffect(() => {
    if (!ON_STAGE) return undefined;
    sendWall(wall.show());
    const id = setInterval(() => {
      const { phase } = theEnding();
      wall.tell({ full: queue.current.isFull(), ending: phase === 'wash' ? 'last' : phase, look: savedLook(), popped: safeStorage.getItem(COUNT_LINE_KEY) === 'off' ? null : theTally().state.out });
      wall.tellVote(theVote().shown);
      sendWall(wall.tick());
    }, WALL_EVERY);
    // the line too: on a long break nothing changes in it, and an old one isn't picked up again
    const keep = setInterval(() => {
      keepWall();
      queue.current.keep();
      theTally().save();
      if (theBoss().on) theBoss().save();
      if (theVote().open) theVote().save();
    }, 5000);
    return () => {
      clearInterval(id);
      clearInterval(keep);
    };
  }, []);

  // the real chat
  const lostAt = useRef(0); // the last moment a link that died without a word surely worked
  useEffect(() => {
    if (!session) return undefined;
    const stop = listenToChat(session, send, (state, since) => {
      if (since) lostAt.current = since;
      setChat(state);
    }, safeStorage);
    feed.current = stop;
    return () => {
      feed.current = null;
      stop.remember();
      stop();
    };
  }, [session, send, linkTry]);

  // the line and the spots on the face are saved together, so a reload loses neither
  useEffect(() => {
    const save = () => {
      feed.current?.remember();
      inbox.current.finish();
      queue.current.save();
      theBoss().save();
      theVote().save();
      keepWall();
    };
    window.addEventListener('pagehide', save);
    return () => window.removeEventListener('pagehide', save);
  }, []);

  // the face wash or pimple party going on: { show, c }
  const show = useRef(null);
  const nose = useRef(null); // fills the packed nose up again
  const announce = useCallback((name, said) => {
    setNews((l) => [{ id: ++newsId.current, name, said, big: true }, ...l.filter((x) => x.big).slice(0, 2)]);
  }, []);
  useEffect(() => {
    const t = theTally();
    t.onNews = countLine ? announce : null;
    return () => {
      t.onNews = null;
    };
  }, [announce, countLine]);
  // big and long ones are marked for Shorts by themselves
  useEffect(() => {
    theTally().onSpot = (e) => {
      const b = layerRef.current?.controller?.blemishes.find((x) => x.id === e.id);
      if (!b?.boss) theClips().spot({ type: e.blemishType, by: e.by, mm: e.mm, size: b?.size, test: queue.current.testing && /^Test\b/.test(e.by || '') });
    };
    return () => {
      theTally().onSpot = null;
    };
  }, []);
  // the stream is ending (ending.js)
  const [phase, setPhase] = useState(() => theEnding().phase);
  useEffect(() => {
    const enter = (to) => {
      const q = queue.current;
      setPhase(to);
      q.closed = !!to;
      if (to) stopVote();
      else theBoss().ending = false;
      q.over = to === 'bye';
      if (to === 'last') {
        q.squeeze(LAST_PAID);
        layerRef.current?.controller?.feast?.(LAST / 1000); // what viewers sent goes first now, fast
        nextShow.current = 0;
      } else if (to === 'wash') {
        q.sweep(); // time is up, or nothing is left: what never got its place is thanked for on the goodbye
        q.addSpecial('wash', 'Everyone');
      } else if (to === 'bye') {
        endShow(false);
        q.sweep();
        bossOver();
        setWon(null);
      }
      // a boss in the middle goes down fast, one that isn't there yet doesn't come any more
      if (to === 'last' && theBoss().on) {
        if (fight.current && fight.current.phase !== 'place') theBoss().finish();
        else bossOver();
      }
      const { between } = treatmentStore.getState();
      if (to === 'bye') treatmentStore.setState({ between: 'bye' });
      else if (between === 'bye' || (to && between === 'break')) treatmentStore.setState({ between: null });
      q.save();
      refresh();
    };
    if (theEnding().phase) enter(theEnding().phase); // the game started again in the middle of it
    return theEnding().onChange(enter);
    // endShow and nextShow stand below and never change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refresh]);
  // the team goal was reached
  const prize = useRef(null);
  prize.current = (id) => {
    if (theEnding().phase) return;
    announce('Goal reached:', GOAL_PRIZES[id].reached);
    sfx(['stage_complete', 'success_chime']);
    if (id === 'strip') nose.current?.();
    else queue.current.addSpecial(id, 'Everyone');
    refresh();
  };

  // a new spot swells up with a ring around it and the sound of it: a soft 'bwup', slow and deep for a giant one, a tap for a blackhead
  const landed = useRef(0);
  const land = useCallback((c, type) => {
    const b = c.blemishes[c.blemishes.length - 1];
    const giant = type === 'giantPimple';
    c.ripple?.(b.pos, b.normal, b.r * (giant ? 1.6 : 2.4));
    if (giant) c.fx?.sparkle?.(b.pos, b.normal, 14, b.r * 1.8, 0xffd98a);
    const now = performance.now();
    if (!giant && now - landed.current < (show.current ? 170 : LAND_GAP)) return; // a party rains down
    landed.current = now;
    sfx(giant ? ['spot_rise_giant', 'success_chime'] : type === 'blackhead' ? ['skin_tap'] : ['spot_rise', 'skin_tap'], { volume: giant ? 0.9 : type === 'blackhead' ? 0.5 : 0.7 });
  }, []);

  // one new spot at a time, whenever there is room
  useEffect(() => {
    if (!running) return undefined;
    let empty = 0;
    let still = 0; // how long nothing new could land
    // the packed nose is the best part of the picture: a while after it was cleaned, it fills up again
    let clean = 0;
    let anew = false; // other plugs were picked
    nose.current = (other) => {
      clean = NOSE_AGAIN;
      anew = !!other;
    };
    const noseAgain = (layer) => {
      clean = !anew && layer.controller.blemishes.some((b) => b.field && !b.done) ? 0 : clean + STEP;
      const plugs = own.current.nosePlugs();
      const ready = layer.preparePlugs(plugs); // a little in every frame, long before they are needed
      if (clean < NOSE_AGAIN || !ready) return;
      clean = 0;
      anew = false;
      layer.setPlugs(plugs);
      if (layer.addLiveSpot(spotFor({ type: 'packedNose' }))) own.current.noseDone();
    };
    // one of the game's own cases, when viewers leave room for it
    const extra = (layer, open) => {
      const type = own.current.step(STEP, { onFace: open.map((b) => b.typeId), waiting: queue.current.length, room: layer.roomForMore(), bare: layer.controller.isBack });
      if (!type) return false;
      const landed = layer.addLiveSpot(spotFor({ type }, (area) => areaInView(layer.controller, area)));
      own.current.done(type, landed);
      if (landed) land(layer.controller, type);
      return landed;
    };
    const id = setInterval(() => {
      const layer = layerRef.current;
      const c = layer?.controller;
      if (!c?.ready) return;
      c.closeUps = closeUpsNow.current;
      c.rush = theEnding().phase ? 1 : rushFor(queue.current.length); // many viewers waiting: the hands work faster
      const q = queue.current;
      // the face was made new: what viewers sent and nobody popped goes to the front of the line
      if (q.settle(c.blemishes)) refresh();
      try {
        if (!theEnding().phase) stepVote.current(layer, c);
      } catch (e) {
        console.error('[live] the vote stopped early', e); // it must never hold up the line
        stopVote();
      }
      if (show.current) return void theEnding().step(STEP, { left: 1, show: true }); // nothing new lands during a face wash or a party
      const boss = theBoss();
      if (boss.on || fight.current) {
        // the boss has the face to itself: what viewers send meanwhile waits in the line
        fight.current ||= new BossFight(c, boss, { giveBack: (spots) => { q.giveBack(spots); refresh(); } });
        return void theEnding().step(STEP, { left: 1, show: true });
      }
      if (!theEnding().phase && !theVote().open && !theVote().pending && boss.wait(STEP)) return void startBoss();
      const open = c.blemishes.filter((b) => !b.done);
      still += STEP;
      const end = theEnding();
      if (q.specialWaits() && performance.now() > nextShow.current && (end.phase || open.length > 5 || still > 5000 || q.items.every((i) => i.type === 'wash' || i.type === 'party'))) {
        const item = q.takeSpecial();
        const landed = (type, by) => {
          q.landed({ type, by, kind: item.kind, free: false, test: item.test, show: item.show }, c.blemishes[c.blemishes.length - 1]);
          land(c, type);
        };
        try {
          show.current = { c, show: startSpecial(item, c, landed) };
        } catch (e) {
          console.error('[live] a gift could not start', e); // the ones behind it still can
          q.specialDone();
          return;
        }
        q.giveBack(show.current.show.back || []);
        announce(item.by, end.phase === 'wash' ? 'gets one last face wash!' : item.type === 'wash' ? 'gets everyone a face wash!' : 'throws a pimple party!');
        refresh();
        return;
      }
      if (end.phase) {
        const next = end.step(STEP, { left: q.length + q.onFace, show: false });
        if (next) return void end.go(next);
        if (end.phase === 'wash') return;
      } else if (extra(layer, open)) return;
      if (!q.length) {
        if (end.phase) return; // nothing of our own any more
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
      if (!end.phase) noseAgain(layer);
      if (layer.roomForMore() <= 0) return;
      const { pending } = theVote();
      if (pending?.kind === 'spot' && pending.age > 90e3) return; // it waited long enough: the next free place is for it
      const item = q.next(open.filter((b) => b.typeId === 'giantPimple').length);
      if (!item) return;
      let fits = false;
      try {
        fits = layer.addLiveSpot(spotFor(item, (area) => areaInView(c, area)), item.by);
      } catch (e) {
        console.error('[live] a spot did not land', e); // it goes back in the line
      }
      if (fits) {
        still = 0;
        q.landed(item, c.blemishes[c.blemishes.length - 1]);
        land(c, item.type);
      }
      else q.putBack(item);
      refresh();
    }, STEP);
    return () => clearInterval(id);
  }, [running, refresh, land, announce, startBoss]);

  // votes: the time they are open, the result, and what won comes when there is a good moment. Gifts always go first
  const stepVote = useRef(null);
  stepVote.current = (layer, c) => {
    const v = theVote();
    const won = v.step(STEP);
    if (won) {
      setVoteOn(false);
      if (won.kind === 'face' && !won.none) announce(won.label, 'is next!');
      else if (won.kind === 'spot' && !won.none) announce(won.label, 'coming up!');
      else if (!won.none) announce('The chat', `wants the ${won.label.toLowerCase()}!`);
      if (!won.none) sfx(['success_chime']);
      refresh();
      return;
    }
    const busy = !!show.current || theBoss().on || !!fight.current || !!treatmentStore.getState().between;
    if (v.pending) {
      if (busy) return;
      const late = v.late(STEP);
      const { kind, id, age } = v.pending;
      if (kind === 'spot' && c.isBack && id.endsWith('Hair')) return void v.arrived(); // the back came meanwhile
      if (age < 2500 || (!late && ((kind === 'face' && c.inWork) || queue.current.items.some((i) => !i.free)))) return;
      if (kind === 'face') {
        perform({ do: 'face', id }); // (it says so when that face can't come: then there is none)
        v.arrived();
      } else {
        const landed = layer.roomForMore() > 0 && layer.addLiveSpot(spotFor({ type: id }, (area) => areaInView(c, area)), 'The chat');
        if (landed) land(c, id);
        const never = c.blemishes.some((b) => b.typeId === id && b.hairs && !b.done) || (c.isBack && id.endsWith('Hair'));
        if (landed || (late && (never || age > 120e3))) v.arrived();
      }
      return;
    }
    const kind = !busy && queue.current.commands && v.due();
    if (kind && startVote(kind)) v.sinceLast -= 60e3; // it didn't work now: again in a minute
  };

  // the boss, step by step. On another face, or after a restart, it rises again with the health it had
  const stepBoss = useRef(null);
  stepBoss.current = (dt, layer) => {
    const f = fight.current;
    try {
      if (layer?.controller !== f.c || !f.canGoOn()) {
        f.stop();
        fight.current = null;
        setBossOn(theBoss().on);
        return;
      }
      const now = f.step(dt, layer);
      if (now === 'burst') {
        const boss = theBoss();
        const thanks = boss.thanks();
        if (boss.ending || !f.b) theClips().mark('boss');
        else theClips().mark('boss', { what: thanks.all ? `Boss popped, ${thanks.all.toLocaleString('en-US')} helped` : 'Boss popped' });
        boss.over();
        setBossOn(false);
        setWon({ ...thanks, id: ++newsId.current });
        sfx(['stage_complete', 'success_chime']);
      } else if (now === 'over') {
        fight.current = null;
        nextShow.current = Math.max(nextShow.current, performance.now() + 2500);
        if (theEnding().phase) f.c.feast?.(LAST / 1000);
      } else if (now === 'noroom') bossOver();
    } catch (e) {
      console.error('[live] the boss stopped early', e); // it must never stop the stream
      bossOver();
    }
  };
  useEffect(() => {
    if (!won) return undefined;
    const id = setTimeout(() => setWon(null), WON_STAYS);
    return () => clearTimeout(id);
  }, [won]);
  useEffect(() => () => {
    fight.current?.stop();
    fight.current = null;
    theBoss().save();
  }, []);

  // a face wash or a pimple party, step by step; a restart or another face in the middle of it starts it over
  const nextShow = useRef(0);
  const endShow = useCallback((again) => {
    const s = show.current;
    if (!s) return;
    show.current = null;
    s.show.stop();
    queue.current.specialDone(again);
    const { phase: now } = theEnding();
    if (!again) nextShow.current = performance.now() + (now ? LAST_GAP : SHOW_GAP);
    if (!again && now === 'wash') theEnding().go('bye');
    refresh();
  }, [refresh]);
  useEffect(() => {
    if (!running) return undefined;
    let last = performance.now();
    const id = setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.12, (now - last) / 1000);
      last = now;
      const s = show.current;
      const layer = layerRef.current;
      if (fight.current) stepBoss.current(dt, layer);
      if (!s) return;
      let over = false;
      try {
        if (layer?.controller !== s.c || !s.show.canGoOn()) return void endShow(true);
        over = s.show.step(dt, layer);
      } catch (e) {
        console.error('[live] a gift stopped early', e); // never let one gift stop the stream
        over = true;
      }
      if (over) endShow(false);
    }, 50);
    return () => {
      clearInterval(id);
      show.current?.show.quiet?.(); // no foam sound on the pause screen
    };
  }, [running, endShow]);
  useEffect(() => () => endShow(true), [endShow]);

  // when the chat link was down: gifts sent then never came in, so the controls can say "look in YouTube Studio"
  const gaps = useRef([]);
  useEffect(() => {
    const now = Date.now();
    const last = gaps.current[0];
    if (chat === 'retry' && (!last || last.to)) gaps.current = [{ from: lostAt.current || now, to: null }, ...gaps.current].slice(0, 5);
    else if (chat === 'on' && last && !last.to) last.to = now;
    lostAt.current = 0;
  }, [chat]);

  // the streamer's own page: its buttons, and what it shows
  const know = useRef(null);
  know.current = () => ({
    waiting: queue.current.length,
    onFace: queue.current.onFace,
    linked: !!session,
    chat,
    heard: lastHeard.current ? Math.round((Date.now() - lastHeard.current) / 1000) : null,
    cooldown,
    byName,
    payLine,
    countLine,
    closeUps,
    showing: !!show.current || !!theEnding().phase || theBoss().on || !!fight.current || !!theVote().open || !!theVote().pending,
    boss: theBoss().status,
    vote: theVote().status,
    clips: theClips().status, // no other face comes by itself now
    ending: theEnding().phase,
    comments,
    commands,
    camera,
    tally: theTally().status,
    extras,
    told: told.current,
    gaps: session ? gaps.current : [],
    gifts: queue.current.giftLog(),
    goal: theGoal().status,
  });
  const changeGoal = useCallback((g) => {
    theGoal().set(g);
    showGoal();
  }, [showGoal]);
  useEffect(() => {
    const undo = [
      facts('live', () => know.current()),
      offer('test', ({ id }) => test(id)),
      // a real gift or member the chat didn't tell us about, for example while the link was down
      offer('add', (cmd) => {
        const evt = byHand(cmd);
        if (!evt) return 'Pick what to add.';
        send(evt);
        return '';
      }),
      offer('goal', ({ goal: g }) => {
        if (!g || typeof g !== 'object') return 'Pick a goal.';
        changeGoal(g);
        return '';
      }),
      offer('boss', ({ on, every }) => {
        if (every !== undefined) theBoss().setEvery(every);
        if (on === true) return startBoss();
        if (on === false) bossOver();
        return '';
      }),
      offer('vote', ({ start, stop, settings }) => {
        if (settings) {
          theVote().set(settings);
          setVoteOn(!!theVote().open);
        }
        if (stop) stopVote();
        return start ? startVote(start) : '';
      }),
      offer('clip', ({ remove, start }) => {
        if (remove !== undefined) theClips().remove(remove);
        else if (start !== undefined) theClips().startedAt(Number(start));
        else theClips().mark('you');
        return '';
      }),
      offer('cooldown', ({ cooldown: c }) => {
        if (!c || typeof c !== 'object') return 'Pick how long viewers wait.';
        changeCooldown(c);
        return '';
      }),
      offer('extras', ({ extras: x }) => {
        if (!x || typeof x !== 'object') return 'Pick what to change.';
        changeExtras(x);
        return '';
      }),
      offer('byName', ({ on }) => changeByName(!!on)),
      offer('payLine', ({ on }) => changePayLine(!!on)),
      offer('countLine', ({ on }) => changeCountLine(!!on)),
      offer('commands', ({ on }) => changeCommands(!!on)),
      offer('camera', ({ on }) => changeCamera(!!on)),
      offer('comments', ({ on }) => changeComments(!!on)),
      offer('ending', ({ to }) => {
        if (!['last', 'bye', null].includes(to)) return 'Pick how to end.';
        if (to === 'last') inbox.current.finish(); // what was typed before still counts
        theEnding().go(to);
        return '';
      }),
      offer('closeUps', ({ on }) => changeCloseUps(!!on)),
      offer('newStream', () => newStream()),
      offer('clearFree', () => {
        inbox.current.finish();
        queue.current.clearFree();
        refresh();
      }),
      // what the page around the game heard in the chat while the game was starting (ear.js)
      offer('heard', ({ messages }) => {
        if (Array.isArray(messages)) feed.current?.catchUp(messages);
        return '';
      }),
      offer('link', ({ session: id }) => link(cleanSession(id))),
    ];
    return () => undo.forEach((fn) => fn());
  }, [test, send, changeGoal, changeCooldown, changeByName, changePayLine, changeCountLine, changeCloseUps, changeCamera, changeComments, changeCommands, changeExtras, newStream, link, refresh, startBoss, bossOver, startVote, stopVote]);

  // messages, one after the other (faster when many are waiting)
  useEffect(() => {
    if (!news.length || !running || (won && !bossOn && phase !== 'bye')) return undefined; // the thank you after a boss hides them: they wait
    const id = setTimeout(() => setNews((l) => l.slice(1)), news.length > 2 ? SHOW / 2 : SHOW);
    return () => clearTimeout(id);
  }, [news, running, won, bossOn, phase]);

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
      placeTags(list, { left: 6, right: clientWidth - 6, top: 118 * zoomNow.current, bottom: clientHeight - 84 * zoomNow.current }, busy ? [{ id: busy.id, cx: busy.x, cy: busy.y, w: busy.r * 2, h: busy.r * 2 }] : []);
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

  // the last thing when the game stops: a new one may start before the line is saved by itself (keep this under endShow)
  useEffect(() => () => queue.current.save(), []);

  const [turn, setTurn] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTurn((t) => t + 1), 6000);
    return () => clearInterval(id);
  }, []);
  const shownNow = (list) => list.filter(Boolean)[turn % list.filter(Boolean).length];
  const { out, longest } = theTally().state;
  const lines = phase ? [<><b>Last ones!</b> The stream ends soon</>, <>Thank you for popping with us!</>] : [
    commands && !ON_TALL && <>Type <b className="word pimple">pimple</b> <b className="word blackhead">blackhead</b> or <b className="word giant">giant</b>{!ON_STAGE && ' in the chat!'}</>,
    countLine && out >= 20 && <><b>{out.toLocaleString('en-US')}</b> came out in this stream so far</>,
    commands && <>Add one every <b>{inWords(cooldown.regular)}</b>, or <b>{inWords(cooldown.giant)}</b> after a giant</>,
    payLine && <>The bigger the Super Chat, the <b>bigger the pimple</b>!</>,
    payLine && <>Super Chat from ${GIFT_FROM.wash} for a <b>face wash</b>, ${GIFT_FROM.party} for a <b>pimple party</b>!</>,
    countLine && longest?.mm >= 3 && <>The longest one: <b>{longest.mm} mm</b>{longest.by && <>, from <b>{longest.by}</b></>}</>,
    !ON_TALL && <>This game is <b>Pore Perfect</b></>,
    ON_TALL && goal.on && <>{goal.text}</>, // its bar at the bottom lies under YouTube's chat
    !commands && !payLine && <>Sit back and watch!</>, // never an empty message
  ].filter(Boolean); // the tall page shows the words and the name all the time

  const now = news[0];
  const waitingLine = waiting > 0 && (
    <p className="live-line">
      <b>+{waiting.toLocaleString()}</b> waiting
    </p>
  );
  const goalBar = goal.on && !phase && (
    <p className="live-goal" role="status">
      <span className="live-goal-fill" style={{ transform: `scaleX(${goal.have / goal.need})` }} />
      <span className="live-goal-text">{goal.text}</span>
    </p>
  );
  return (
    <>
      <div className="live-tags" ref={tags} aria-hidden="true" />
      <div className="boss-hits" ref={hits} aria-hidden="true" />
      {won && <div className="boss-flash" key={won.id} aria-hidden="true" />}
      <div className={`live-top ${bossOn || won || voteOn ? 'low' : ''}`}>
        {bossOn ? <BossBar news={now} commands={commands && !phase} payLine={payLine && !phase} turn={turn} /> : won && phase !== 'bye' ? <BossWon won={won} /> : voteOn && !phase ? <VoteCard news={now} /> : now ? (
          <p className={`live-news ${now.big ? 'big' : ''}`} key={now.id} role="status">
            <b>{now.name}</b> {now.said}
          </p>
        ) : (
          <p className="live-how">{shownNow(lines)}</p>
        )}
      </div>
      <SidePops />
      {waitSlot && createPortal(waitingLine, waitSlot)}
      {goalSlot && createPortal(goalBar, goalSlot)}
      {!tucked && (
        <div className="live-low">
          {!ON_STAGE && waitingLine}
          {!ON_STAGE && goalBar}
          {session && chat !== 'on' && !ON_STAGE && <p className="live-line">{CHAT_STATE[chat]}</p>}
          {(testing || !ON_STAGE) && (
            <button className="btn live-test-btn" onClick={() => setTesting((t) => !t)} aria-expanded={testing}>
              {testing ? 'Hide test' : 'Test'}
            </button>
          )}
          {testing && (
            <div className="live-tests" role="group" aria-label="Pretend to be a viewer">
              {TESTS.map((t) => (
                <button key={t.id} className="btn" onClick={() => test(t.id)}>
                  {t.label}
                </button>
              ))}
              <button className="btn" onClick={() => changeCooldown({ regular: nextChoice(cooldown.regular) })}>
                Wait: {cooldown.regular}s
              </button>
              <button className="btn" onClick={() => changeCooldown({ giant: nextChoice(cooldown.giant) })}>
                After a giant: {cooldown.giant}s
              </button>
              <button className="btn" onClick={newStream}>
                New stream
              </button>
              <button className="btn" onClick={() => (bossOn ? bossOver() : startBoss())}>
                {bossOn ? 'Boss away' : 'Boss'}
              </button>
              <button className="btn" onClick={() => setGoalOpen(true)}>
                Team goal
              </button>
              <button className="btn" onClick={() => setExtrasOpen(true)}>
                New cases
              </button>
              <button className="btn btn-primary" onClick={() => setLinking(true)}>
                {session ? CHAT_STATE[chat] : 'Link real chat'}
              </button>
            </div>
          )}
        </div>
      )}
      {extrasOpen && <ExtrasForm extras={extras} onChange={changeExtras} onClose={() => setExtrasOpen(false)} />}
      {goalOpen && (
        <GoalForm
          goal={goal}
          onClose={() => setGoalOpen(false)}
          onSet={(g) => {
            changeGoal(g);
            setGoalOpen(false);
          }}
        />
      )}
      {linking && (
        <LinkChat
          session={session}
          state={chat}
          onLink={(id) => {
            link(id);
            if (!id) setLinking(false);
          }}
          onClose={() => setLinking(false)}
        />
      )}
    </>
  );
}
