import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import './colors.css';
import './stage.css';
import '@fontsource-variable/inter/index.css';
import { BlackheadIcon, GiantIcon, LogoO, PimpleIcon } from './StageArt.jsx';
import { EyeGlyph, HeartGlyph, UserGlyph } from './Glyphs.jsx';
import { Alert, Sides, number } from './Widgets.jsx';
import { COOLDOWN } from './liveQueue.js';
import { onWall } from './chatWall.js';
import { BOSS_WORD } from './boss.js';
import { onBeat, sendOrder } from './onStage.js';
import { joinRelay } from './link.js';
import { Watchdog } from './watchdog.js';
import { Ear } from './ear.js';
import { looksPaid, savedSession } from './chatFeed.js';
import { savedLook, wearLook } from './looks.js';

const EMPTY = { comments: [], subs: [], likers: [], gifts: [], likes: 0, viewers: null, popped: null, events: [], top: null, camera: false, commands: true, payLine: true, cooldown: COOLDOWN, full: false, ending: null, quiet: false, boss: false, vote: null };
const KEEP = 'poreperfect.stage'; // the watchdog's memory, when the whole page opens again
const EAR_WAIT = 1500; // ms a restart waits at most for the page's own link to the chat
const WORDS = [['pimple', PimpleIcon], ['blackhead', BlackheadIcon], ['giant', GiantIcon]]; // what viewers can type


/** What to type, as the bubble it makes in the chat. */
const Words = () =>
  WORDS.map(([word, Icon]) => (
    <li key={word}>
      <Icon />
      <b className={`word ${word}`}>{word}</b>
    </li>
  ));

/**
 * The phone page: a strip on top with the name, the newest subscriber, the likes and what to type. YouTube shows the
 * chat itself over the lower part of a tall live, so there are no comments here, and nothing to read down there.
 */
export function SmallWall({ subs, likes, viewers = null, full, ending, commands = true, payLine = true, boss = false, vote = null }) {
  const sub = subs[0];
  return (
    <>
      <div className="tall-head">
        <Logo />
        {viewers !== null && <p><EyeGlyph /> <span>{number(viewers)}</span></p>}
        {sub && <p key={sub.id} className="tall-who"><UserGlyph /> <span dir="auto">{sub.name}</span></p>}
        {likes > 0 && <p><HeartGlyph /> <span>{number(likes)}</span></p>}
      </div>
      <div className="tall-type">
        {boss && !ending ? <strong className="tall-end">{commands ? <>Type <b className="word giant">{BOSS_WORD}</b> to hit the boss</> : payLine ? 'Super Chats hit the boss' : 'Boss pimple!'}</strong> : vote && !ending && commands ? <strong className="tall-end">Vote: type <b className="word giant">1</b> <b className="word giant">2</b> or <b className="word giant">3</b></strong> : ending ? <strong className="tall-end">{ending === 'bye' ? 'Bye! Thank you for watching' : 'Last ones! We stop soon'}</strong> : !commands ? (
          <strong className="tall-end">{payLine ? 'Super Chat: bigger gift, bigger pimple' : 'Sit back and watch'}</strong>
        ) : (
          <>
            <strong>{full ? 'Line is full' : 'Type'}</strong>
            <ul><Words /></ul>
          </>
        )}
      </div>
    </>
  );
}

const Logo = () => (
  <span className="stage-logo" role="img" aria-label="Pore Perfect">
    P<LogoO />re Perfect
  </span>
);

const remembered = () => {
  try {
    const before = JSON.parse(sessionStorage.getItem(KEEP) || 'null');
    sessionStorage.removeItem(KEEP);
    return before && Date.now() - before.at < 5 * 60e3 ? before : null;
  } catch {
    return null;
  }
};
const before = remembered(); // once for each time the page opens
const serverIsUp = () => fetch('/', { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout?.(3000) }).then((r) => r.ok, () => false);

/** The game writes down its line, as it does when a page closes. */
const saveNow = (frame) => {
  try {
    frame.contentWindow.dispatchEvent(new Event('pagehide'));
  } catch {
    /* it is gone already */
  }
};

/**
 * Watches the game, starts it again when it stops or loses its picture, and links the page to the streamer's own
 * page (/control). Returns { attempt, covered }: a new number opens the game again, and `covered` hides the opening from viewers.
 */
function useKeepGoing(game) {
  const [attempt, setAttempt] = useState(0);
  const [covered, setCovered] = useState(false);
  useEffect(() => {
    // the chat goes to this page while the game can't listen: from now until the game's own link works
    let ear = new Ear(savedSession(), before?.heard);
    let hears = false; // the game is listening itself
    let complete = false; // nothing can have been missed in the last restart
    const listen = () => (ear ||= new Ear(savedSession()));
    const dog = new Watchdog(before);
    let wasOnBreak = !!before?.onBreak;
    let at = before?.at || null; // when it was last started again
    let starting = false;
    let gone = false;
    const cover = () => setCovered(dog.state === 'down');
    cover();
    const restart = async (whole) => {
      if (starting) return;
      starting = true;
      const up = await serverIsUp();
      if (gone) return;
      if (!up) {
        starting = false;
        dog.later(); // opening it now would only show an error page
        return;
      }
      // first the page's own ear, then the game goes: so there is no moment without one
      listen();
      await Promise.race([ear.opened, new Promise((r) => setTimeout(r, EAR_WAIT))]);
      if (gone) return;
      starting = false;
      at = Date.now();
      complete = hears && dog.why !== 'stopped' && ear.linked && !whole;
      saveNow(game.current); // the line, and which messages are in it already
      if (whole) {
        for (const heard of [ear.kept, ear.kept.filter(looksPaid), []]) {
          try {
            sessionStorage.setItem(KEEP, JSON.stringify({ ...dog.keep(), at, onBreak: wasOnBreak, heard }));
            break;
          } catch {
            /* too much for the browser: once more with less */
          }
        }
        window.location.reload();
        return;
      }
      hears = false;
      dog.begin();
      flushSync(() => setAttempt((n) => n + 1));
      cover();
      report();
    };
    const report = () => {
      const { faces, ...b } = dog.last || {};
      relay.say({ status: { ...b, faces, state: dog.state, restarts: dog.count, why: dog.why, at, complete, tall: window.location.pathname.includes('/tall') } });
    };
    let asked = false;
    let looked = '';
    let lastNote = 0;
    const relay = joinRelay({
      as: 'stage',
      onState: (s) => s === 'on' && report(),
      onEvent: ({ cmd }) => {
        if (cmd?.do === 'restart') {
          dog.count += 1;
          dog.why = 'asked';
          restart(false);
        } else if (cmd) {
          if (cmd.do === 'link' || cmd.do === 'newStream') {
            ear?.stop(); // another chat, or a fresh start: what was kept is not for it
            ear = null;
          }
          asked = true; // the next sign of life goes to the streamer's page at once
          sendOrder(() => game.current, cmd);
        }
      },
    });
    let wasUp = false;
    const deaf = onBeat(() => game.current, (b) => {
      dog.beat(b);
      if (b.died) hears = false;
      else if ('chat' in b) hears = b.chat === 'on';
      if (b.died) listen(); // from now on nobody else does
      else if (ear && b.linked === false) {
        ear.stop();
        ear = null;
      } else if (ear && !starting && b.chat === 'on') {
        if (ear.kept.length) sendOrder(() => game.current, { do: 'heard', messages: ear.kept });
        ear.stop();
        ear = null;
      }
      if (b.up && !wasUp && wasOnBreak) sendOrder(() => game.current, { do: 'pause', on: true }); // still on the break
      else if (b.up) wasOnBreak = b.between === 'break';
      wasUp = !!b.up;
      const looks = `${b.up}${b.between}${b.sound}${b.chat}${b.heard != null}${b.gifts?.[0]?.id}`;
      if (asked || looks !== looked || (b.note?.id || 0) !== lastNote) {
        asked = false;
        looked = looks;
        lastNote = b.note?.id || 0;
        report();
      }
    });
    let n = 0;
    const id = setInterval(() => {
      // while nobody can see it, the browser draws nothing: that is no reason to start it again
      const was = dog.trouble;
      const go = document.hidden || starting ? null : dog.tick();
      if (!was && dog.trouble && dog.why === 'stopped') { // it can't hear the chat any more: this page does until it runs again
        hears = false;
        listen();
      }
      cover();
      if (go) {
        wasUp = false;
        restart(go.whole);
      }
      n += 1;
      if (n % 2 === 0) report();
    }, 1000);
    return () => {
      gone = true;
      clearInterval(id);
      deaf();
      ear?.stop();
      relay.stop();
    };
  }, [game]);
  return { attempt, covered };
}

/** Over the game while it starts again. It says nothing about errors: viewers see this. */
const Cover = () => (
  <div className="stage-cover">
    <Logo />
    <p>Back in a moment!</p>
  </div>
);

/** What the stream page looks like, with `game` (the frame it runs in) in the middle. */
export function StageView({ tall, wall, game, covered }) {
  if (tall) {
    return (
      <main className="stage stage-tall">
        <div className="tall-box">
          <section className="tall-top" aria-label="What to type, newest subscriber and likes">
            <SmallWall {...wall} />
          </section>
          {game}
          {covered && <Cover />}
        </div>
      </main>
    );
  }
  return (
    <main className="stage">
      <Sides wall={wall} logo={<Logo />}>
        {game}
        {covered ? <Cover /> : <Alert events={wall.events} />}
      </Sides>
    </main>
  );
}

/**
 * The page to stream from a computer (/stream). The Live round sits in the middle in phone shape,
 * which is the part YouTube cuts out for people watching on phones. The sides are for computer viewers,
 * and stay calm so the eyes go to the game (Widgets.jsx).
 * With `tall` (/stream/tall) the whole page is phone shape: a strip on top, and the game under it.
 * The game holds the one link to the chat and passes on what to show here.
 */
export default function Stage({ tall = false }) {
  const game = useRef(null);
  const [wall, setWall] = useState(EMPTY);
  useEffect(() => onWall(() => game.current, (w) => setWall({ ...EMPTY, ...w })), []);
  useEffect(() => void wearLook(wall.look || savedLook()), [wall.look]);
  const { attempt, covered } = useKeepGoing(game);
  const frame = (
    <iframe key={attempt} ref={game} className="stage-game" title="Pore Perfect Live" src={`/pore-perfect?screen=live&stage=${tall ? 'tall' : '1'}`} allow="autoplay; fullscreen" />
  );
  return <StageView tall={tall} wall={wall} game={frame} covered={covered} />;
}
