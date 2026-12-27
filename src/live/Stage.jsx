import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import './stage.css';
import { ClockIcon, CommentIcon, GiantIcon, GiftIcon, LikeIcon, LogoO, SubIcon } from './StageArt.jsx';
import { COOLDOWN, inWords } from './liveQueue.js';
import { onWall } from './chatWall.js';
import { onBeat, sendOrder } from './onStage.js';
import { joinRelay } from './link.js';
import { Watchdog } from './watchdog.js';
import { Ear } from './ear.js';
import { savedSession } from './chatFeed.js';

const EMPTY = { comments: [], subs: [], likers: [], likes: 0, cooldown: COOLDOWN };
const KEEP = 'poreperfect.stage'; // the watchdog's memory, when the whole page opens again
const EAR_WAIT = 1500; // ms a restart waits at most for the page's own link to the chat
const ICONS = { like: LikeIcon, sub: SubIcon, gift: GiftIcon };

function Names({ list, empty }) {
  if (!list.length) return <p className="stage-empty">{empty}</p>;
  return (
    <ul>
      {list.map((t) => {
        const Icon = ICONS[t.what] || LikeIcon;
        return (
          <li key={t.id}>
            <Icon /> <span>{t.name}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** Live comments, new subscribers, and the likes. The text is already cleaned (chatWall.js). */
export function Wall({ comments, subs, likers, likes }) {
  return (
    <>
      <section className="stage-panel stage-comments">
        <h2>Live comments</h2>
        {comments.length ? (
          <ul>
            {[...comments].reverse().map((c) => (
              <li key={c.id}>
                <b>{c.name}</b> {c.text}
              </li>
            ))}
          </ul>
        ) : (
          <p className="stage-empty">Say hi! Your comment shows up here.</p>
        )}
      </section>
      {/* no total here: YouTube names only public subscribers, and never says how many there are */}
      <section className="stage-panel stage-names stage-subs">
        <h2>
          <SubIcon /> New subscribers
        </h2>
        <Names list={subs} empty="New subscribers show up here." />
      </section>
      <section className="stage-panel stage-names stage-likes">
        <h2>
          <LikeIcon /> {likes > 0 ? `${likes.toLocaleString('en-US')} ${likes === 1 ? 'like' : 'likes'}` : 'Likes'}
        </h2>
        <Names list={likers} empty={likes > 0 ? 'Thank you, everyone!' : 'Likes show up here.'} />
      </section>
    </>
  );
}

/** The phone page has room for less: the two newest comments, the newest subscriber and the likes. */
export function SmallWall({ comments, subs, likes }) {
  const sub = subs[0];
  return (
    <>
      <div className="tall-comments">
        {comments.length ? (
          <ul>
            {comments.slice(-2).map((c) => (
              <li key={c.id}>
                <b>{c.name}</b> {c.text}
              </li>
            ))}
          </ul>
        ) : (
          <p className="stage-empty">Say hi! Your comment shows up here.</p>
        )}
      </div>
      <div className="tall-names">
        <p key={sub?.id}>
          <SubIcon /> <span>{sub ? sub.name : 'New subs'}</span>
        </p>
        <p>
          <LikeIcon /> <span>{likes > 0 ? likes.toLocaleString('en-US') : 'Likes'}</span>
        </p>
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
        try {
          sessionStorage.setItem(KEEP, JSON.stringify({ ...dog.keep(), at, onBreak: wasOnBreak, heard: ear.kept }));
        } catch {
          /* optional */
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
      const go = document.hidden || starting ? null : dog.tick();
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

/**
 * The page to stream from a computer (/stream). The Live round sits in the middle in phone shape,
 * which is the part YouTube cuts out for people watching on phones. The sides are for computer viewers,
 * and stay calm so the eyes go to the game: comments, subscribers and likes on the left, what to do on the right.
 * The space above "Pop with us" stays plain, for a camera put over the page in OBS.
 * With `tall` (/stream/tall) the whole page is phone shape: the game, its name, and a strip under it.
 * The game holds the one link to the chat and passes on what to show here.
 */
export default function Stage({ tall = false }) {
  const game = useRef(null);
  const [wall, setWall] = useState(EMPTY);
  useEffect(() => onWall(() => game.current, (w) => setWall({ ...EMPTY, ...w })), []);
  const { attempt, covered } = useKeepGoing(game);
  const frame = (
    <iframe key={attempt} ref={game} className="stage-game" title="Pore Perfect Live" src={`/pore-perfect?screen=live&stage=${tall ? 'tall' : '1'}`} allow="autoplay; fullscreen" />
  );
  if (tall) {
    return (
      <main className="stage stage-tall">
        <div className="tall-box">
          {frame}
          <p className="tall-name"><Logo /></p>
          {covered && <Cover />}
          <section className="tall-low" aria-label="Live comments, newest subscriber and likes">
            <SmallWall {...wall} />
          </section>
        </div>
      </main>
    );
  }
  return (
    <main className="stage">
      <aside className="stage-side" aria-label="Live comments, new subscribers and likes">
        <h1>
          <Logo />
          <span className="stage-live">Live</span>
        </h1>
        <Wall {...wall} />
      </aside>
      {frame}
      {covered && <Cover />}
      <aside className="stage-side stage-how">
        <section className="stage-panel">
          <h2>Pop with us!</h2>
          <p><CommentIcon /><span><b>Type in the chat</b> “pimple” or “blackhead”</span></p>
          <p><GiantIcon /><span><b>Go big</b> Type “giant” for a giant one</span></p>
          <p><ClockIcon /><span><b>Take turns</b> One every {inWords(wall.cooldown.regular)}, or {inWords(wall.cooldown.giant)} after a giant</span></p>
        </section>
      </aside>
    </main>
  );
}
