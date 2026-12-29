import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import './look.css';
import './stage.css';
import { BlackheadIcon, ClockIcon, CommentIcon, GiantIcon, GiftIcon, LikeIcon, LogoO, PimpleIcon, SubIcon } from './StageArt.jsx';
import { COOLDOWN, inWords, readCommand } from './liveQueue.js';
import { onWall } from './chatWall.js';
import { onBeat, sendOrder } from './onStage.js';
import { joinRelay } from './link.js';
import { Watchdog } from './watchdog.js';
import { Ear } from './ear.js';
import { savedSession } from './chatFeed.js';

const EMPTY = { comments: [], subs: [], likers: [], gifts: [], likes: 0, cooldown: COOLDOWN, full: false, ending: null, quiet: false };
const KEEP = 'poreperfect.stage'; // the watchdog's memory, when the whole page opens again
const EAR_WAIT = 1500; // ms a restart waits at most for the page's own link to the chat
const WORDS = [['pimple', PimpleIcon], ['blackhead', BlackheadIcon], ['giant', GiantIcon]]; // what viewers can type
const FEW = 60; // letters: while there is no more to read, the invitation stays under the comments
const letters = (list) => list.reduce((n, c) => n + [...c.name, ...c.text].length, 0);
const names = (list) => list.map((x) => x.name).join(', ');
const time = (seconds) => inWords(seconds).replace(' ', '\u00a0'); // never "60" on one line and "seconds" on the next
const number = (n) => (n < 1e6 ? n.toLocaleString('en-US') : `${(Math.floor(n / 1e5) / 10).toLocaleString('en-US')}M`);


/** One comment. A command on its own looks like the word on the sign, so a busy chat reads at a glance. */
function Comment({ name, text }) {
  const word = readCommand(text);
  return (
    <>
      <b dir="auto">{name}</b> {word ? <i className={`word ${word}`}>{word}</i> : <span dir="auto">{text}</span>}
    </>
  );
}

/** What to type, as the bubble it makes in the chat. */
const Words = () =>
  WORDS.map(([word, Icon]) => (
    <li key={word}>
      <Icon />
      <b className={`word ${word}`}>{word}</b>
    </li>
  ));

/** A small card: what it is, the newest one large, and the ones before it. */
const Card = ({ className, icon, title, big, more }) => (
  <section className={`stage-panel stage-card ${className}`}>
    <h2>{icon} {title}</h2>
    <strong key={big} dir="auto" className={[...big].length > 7 ? 'long' : undefined}>{big}</strong>
    {more && <p className="stage-more" dir="auto">{more}</p>}
  </section>
);

/** Live comments, new subscribers, the likes, and who sent a gift. The text is already cleaned (chatWall.js). */
export function Wall({ comments, subs, likers, gifts = [], likes, quiet }) {
  return (
    <>
      {!quiet && <section className="stage-panel stage-comments">
        {comments.length > 0 && (
          <ul>
            {[...comments].reverse().map((c) => (
              <li key={c.id}><Comment {...c} /></li>
            ))}
          </ul>
        )}
        {!comments.length ? (
          <div className="stage-hello">
            <CommentIcon />
            <h2>Say hi!</h2>
            <p>Your comment shows up here.</p>
          </div>
        ) : letters(comments) <= FEW && <p className="stage-invite"><CommentIcon /> Your comment shows up here.</p>}
      </section>}
      {gifts.length > 0 && (
        <p className="stage-gifts" key={gifts[0].id}>
          <GiftIcon /> <span>Thank you, <b>{names(gifts)}</b></span>
        </p>
      )}
      {/* no total of subscribers: YouTube names only public ones, and never says how many there are */}
      {(subs.length > 0 || likes > 0) && (
        <div className="stage-pair">
          {subs.length > 0 && <Card className="stage-subs" icon={<SubIcon />} title={subs.length === 1 ? 'New sub' : 'New subs'} big={subs[0].name} more={names(subs.slice(1))} />}
          {likes > 0 && <Card className="stage-likes" icon={<LikeIcon />} title={likes === 1 ? 'Like' : 'Likes'} big={number(likes)} more={names(likers)} />}
        </div>
      )}
    </>
  );
}

/** The phone page has room for less: what to type, the two newest comments, the newest subscriber and the likes. */
export function SmallWall({ comments, subs, likes, full, ending, quiet }) {
  const sub = subs[0];
  return (
    <>
      <div className="tall-type">
        {ending ? <strong className="tall-end">{ending === 'bye' ? 'Bye! Thank you for watching' : 'Last ones! The stream ends soon'}</strong> : (
          <>
            <strong>{full ? 'The line is full now' : 'Type in the chat'}</strong>
            <ul><Words /></ul>
          </>
        )}
      </div>
      <div className="tall-now">
        {!quiet && <div className="stage-panel tall-comments">
          {comments.length ? (
            <ul>
              {comments.slice(-2).map((c) => (
                <li key={c.id}><Comment {...c} /></li>
              ))}
            </ul>
          ) : (
            <p><b>Say hi!</b> Your comment shows up here.</p>
          )}
        </div>}
        {(sub || likes > 0) && (
          <div className="stage-panel tall-names">
            {sub && <p key={sub.id}><SubIcon /> <span dir="auto">{sub.name}</span></p>}
            {likes > 0 && <p><LikeIcon /> <span>{number(likes)}</span></p>}
          </div>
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

/** What the stream page looks like, with `game` (the frame it runs in) in the middle. */
export function StageView({ tall, wall, game, covered }) {
  if (tall) {
    return (
      <main className="stage stage-tall">
        <div className="tall-box">
          {game}
          <p className="tall-name"><Logo /></p>
          {covered && <Cover />}
          <section className="tall-low" aria-label="What to type, live comments, newest subscriber and likes">
            <SmallWall {...wall} />
          </section>
        </div>
      </main>
    );
  }
  return (
    <main className="stage">
      <aside className="stage-side" aria-label="Live comments, new subscribers and likes">
        <div className="stage-col">
          <h1>
            <Logo />
            <span className="stage-live">Live</span>
          </h1>
          <Wall {...wall} />
        </div>
      </aside>
      {game}
      {covered && <Cover />}
      <aside className="stage-side">
        <div className="stage-col stage-how">
          <section className="stage-panel">
            {wall.ending ? (
              <>
                <h2>{wall.ending === 'bye' ? 'Bye for now!' : 'Last ones!'}</h2>
                <p>{wall.ending === 'bye' ? 'Thank you for watching.' : 'The stream ends soon, so the line is closed. Thank you for popping with us!'}</p>
              </>
            ) : (
              <>
                <h2>Type in the chat</h2>
                <p>Add one with your name on it.</p>
                <ul className="stage-words"><Words /></ul>
                <p className="stage-turns"><ClockIcon /><span>{wall.full ? 'The line is full right now. Places open up all the time.' : <>One every {time(wall.cooldown.regular)}, or {time(wall.cooldown.giant)} after a giant</>}</span></p>
              </>
            )}
          </section>
        </div>
      </aside>
    </main>
  );
}

/**
 * The page to stream from a computer (/stream). The Live round sits in the middle in phone shape,
 * which is the part YouTube cuts out for people watching on phones. The sides are for computer viewers,
 * and stay calm so the eyes go to the game: comments, subscribers and likes on the left, what to type on the right.
 * The space above "Type in the chat" stays plain, for a camera put over the page in OBS.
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
  return <StageView tall={tall} wall={wall} game={frame} covered={covered} />;
}
