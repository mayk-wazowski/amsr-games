import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import './colors.css';
import './stage.css';
import { BlackheadIcon, ClockIcon, CommentIcon, FoamIcon, GiantIcon, GiftIcon, LikeIcon, LogoO, PartyIcon, PimpleIcon, SubIcon, ViewIcon } from './StageArt.jsx';
import { COOLDOWN, GIFT_LEVELS, inWords, readCommand } from './liveQueue.js';
import { onWall } from './chatWall.js';
import { onBeat, sendOrder } from './onStage.js';
import { joinRelay } from './link.js';
import { Watchdog } from './watchdog.js';
import { Ear } from './ear.js';
import { savedSession } from './chatFeed.js';
import { savedLook, wearLook } from './looks.js';

const EMPTY = { comments: [], subs: [], likers: [], gifts: [], likes: 0, viewers: null, commands: true, payLine: true, cooldown: COOLDOWN, full: false, ending: null, quiet: false };
const KEEP = 'poreperfect.stage'; // the watchdog's memory, when the whole page opens again
const EAR_WAIT = 1500; // ms a restart waits at most for the page's own link to the chat
const WORDS = [['pimple', PimpleIcon], ['blackhead', BlackheadIcon], ['giant', GiantIcon]]; // what viewers can type
const NAMES = 3; // in a list of names
const FEW = 60; // letters: while there is no more to read, the invitation stays under the comments
const letters = (list) => list.reduce((n, c) => n + [...c.name, ...c.text].length, 0);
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

const [, BIG, WASH, PARTY] = GIFT_LEVELS;
/** With the chat commands off: what gifts do, or just a welcome while the channel can't get Super Chats. */
const GiftSign = ({ payLine = true }) => (payLine ? (
  <>
    <h2>Send a Super Chat</h2>
    <p>The bigger it is, the bigger the pimple.</p>
    <ul className="stage-deals">
      <li><b>${BIG.from}</b> <GiantIcon /> <span>a giant one</span></li>
      <li><b>${WASH.from}</b> <FoamIcon /> <span>a face wash</span></li>
      <li><b>${PARTY.from}</b> <PartyIcon /> <span>a pimple party</span></li>
    </ul>
  </>
) : (
  <>
    <h2>Sit back and watch</h2>
    <p>Say hi in the chat!</p>
  </>
));

/** A number that keeps changing: how many are watching, how many liked. */
const Count = ({ icon, n, what }) => (
  <p className="stage-count">{icon} <b>{number(n)}</b> <span>{what}</span></p>
);

/** The newest names of one kind, the last one largest. */
const Names = ({ className, icon, title, list }) => (
  <section className={`stage-panel stage-names ${className}`}>
    <h2>{icon} {title}</h2>
    <ol>
      {list.slice(0, NAMES).map((x) => <li key={x.id} dir="auto">{x.name}</li>)}
    </ol>
  </section>
);

/**
 * How many watch and liked, the live comments, the newest subscribers and who sent a gift. The text is already cleaned
 * (chatWall.js). A number nobody sends is not there: none of them is ever made up. YouTube doesn't name who liked.
 */
export function Wall({ comments, subs, gifts = [], likes, viewers = null, quiet }) {
  return (
    <>
      {(viewers !== null || likes > 0) && (
        <div className="stage-counts">
          {viewers !== null && <Count icon={<ViewIcon />} n={viewers} what="watching" />}
          {likes > 0 && <Count icon={<LikeIcon />} n={likes} what={likes === 1 ? 'like' : 'likes'} />}
        </div>
      )}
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
      {/* no total of subscribers: YouTube names only public ones, and never says how many there are */}
      {(subs.length > 0 || gifts.length > 0) && (
        <div className="stage-pair">
          {subs.length > 0 && <Names className="stage-subs" icon={<SubIcon />} title={subs.length === 1 ? 'New sub' : 'New subs'} list={subs} />}
          {gifts.length > 0 && <Names className="stage-gifts" icon={<GiftIcon />} title={gifts.length === 1 ? 'Gift from' : 'Gifts from'} list={gifts} />}
        </div>
      )}
    </>
  );
}

/**
 * The phone page: a strip on top with the name, the newest subscriber, the likes and what to type. YouTube shows the
 * chat itself over the lower part of a tall live, so there are no comments here, and nothing to read down there.
 */
export function SmallWall({ subs, likes, viewers = null, full, ending, commands = true, payLine = true }) {
  const sub = subs[0];
  return (
    <>
      <div className="tall-head">
        <Logo />
        {viewers !== null && <p><ViewIcon /> <span>{number(viewers)}</span></p>}
        {sub && <p key={sub.id}><SubIcon /> <span dir="auto">{sub.name}</span></p>}
        {likes > 0 && <p><LikeIcon /> <span>{number(likes)}</span></p>}
      </div>
      <div className="tall-type">
        {ending ? <strong className="tall-end">{ending === 'bye' ? 'Bye! Thank you for watching' : 'Last ones! We stop soon'}</strong> : !commands ? (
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
      <aside className="stage-side" aria-label="Viewers, likes, live comments, new subscribers and gifts">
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
            ) : wall.commands === false ? (
              <GiftSign payLine={wall.payLine} />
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
 * and stay calm so the eyes go to the game: viewers, likes, comments, subscribers and gifts on the left, what to type on the right.
 * The space above "Type in the chat" stays plain, for a camera put over the page in OBS.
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
