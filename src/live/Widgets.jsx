// The sides of the wide stream page (/stream): small widgets on one grid, like the ones over any live. Two ways to arrange
// them for now: `cards` (every widget its own card) and `panels` (one quiet panel on each side, with the chat full height).
// Only what the platforms really say is shown, and a widget with nothing in it isn't there.
import { useEffect, useState } from 'react';
import './widgets.css';
import { BlackheadIcon, FoamIcon, GiantIcon, PartyIcon, PimpleIcon } from './StageArt.jsx';
import { BubbleGlyph, CameraGlyph, CrownGlyph, EyeGlyph, GiftGlyph, HeartGlyph, MemberGlyph, PopGlyph, UserGlyph } from './Glyphs.jsx';
import { GIFT_LEVELS, readCommand } from './liveQueue.js';

export const number = (n) => (n < 1e5 ? n.toLocaleString('en-US') : n < 1e6 ? `${Math.floor(n / 1e3)}K` : `${(Math.floor(n / 1e5) / 10).toLocaleString('en-US')}M`);
const ago = (at, now) => {
  const m = Math.floor((now - at) / 60e3);
  return m < 1 ? 'now' : m < 60 ? `${m}m` : `${Math.floor(m / 60)}h`;
};
const DID = { sub: 'subscribed', member: 'became a member', gift: 'sent a gift' };
const GLYPH = { sub: UserGlyph, member: MemberGlyph, gift: GiftGlyph };
const did = (e) => (e.kind === 'gift' && e.paid ? `sent ${e.paid}` : DID[e.kind]);

const Stat = ({ Icon, label, n }) => (
  <section className="w-stat">
    <h2><Icon /> {label}</h2>
    <b>{number(n)}</b>
  </section>
);
/** The numbers there are: how many watch, how many liked, how much came out. */
const Stats = ({ viewers, likes, popped }) => {
  const list = [viewers !== null && ['Watching', EyeGlyph, viewers], likes > 0 && ['Likes', HeartGlyph, likes], popped > 0 && ['Popped', PopGlyph, popped]].filter(Boolean);
  return list.length > 0 && <div className="w-stats">{list.map(([label, Icon, n]) => <Stat key={label} {...{ label, Icon, n }} />)}</div>;
};

/** The newest subscriber, the newest gift and the biggest one. */
const latest = ({ events, top }) => {
  const sub = events.find((e) => e.kind !== 'gift');
  const gift = events.find((e) => e.kind === 'gift');
  return [
    sub && { id: `s${sub.id}`, label: sub.kind === 'member' ? 'New member' : 'New sub', Icon: GLYPH[sub.kind], name: sub.name },
    gift && { id: `g${gift.id}`, label: 'Latest gift', Icon: GiftGlyph, name: gift.name, paid: gift.paid },
    top && { id: `t${top.name}${top.paid}`, label: 'Top gift', Icon: CrownGlyph, name: top.name, paid: top.paid },
  ].filter(Boolean);
};
const Latest = ({ wall }) => {
  const list = latest(wall);
  return list.length > 0 && (
    <div className="w-latest">
      {list.map(({ id, label, Icon, name, paid }) => (
        <section key={label}>
          <h2><Icon /> {label}</h2>
          <p key={id}><b dir="auto">{name}</b>{paid && <i>{paid}</i>}</p>
        </section>
      ))}
    </div>
  );
};

const Event = ({ e, now }) => {
  const Icon = GLYPH[e.kind];
  return (
    <li className={`w-event ${e.kind}`}>
      <Icon />
      <p><b dir="auto">{e.name}</b> <span>{did(e)}</span></p>
      <time>{ago(e.at, now)}</time>
    </li>
  );
};
const Comment = ({ c }) => {
  const word = readCommand(c.text);
  return (
    <li className="w-comment">
      <b dir="auto">{c.name}</b> {word ? <i className={`w-word ${word}`}>{word}</i> : <span dir="auto">{c.text}</span>}
    </li>
  );
};

/** The newest line is the lowest one. A line without room wraps out of sight as a whole, so none is ever cut in half. */
const Chat = ({ comments, events = [], now }) => {
  const lines = [...comments.map((c) => ({ id: c.id, c })), ...events.map((e) => ({ id: e.id, e }))].sort((a, b) => b.id - a.id);
  return (
    <section className="w-chat">
      <h2><BubbleGlyph /> Live chat</h2>
      {lines.length ? <ul>{lines.map(({ id, c, e }) => (e ? <Event key={id} e={e} now={now} /> : <Comment key={id} c={c} />))}</ul> : <p className="w-hello">Say hi! Your comment shows up here.</p>}
    </section>
  );
};

const [, BIG, WASH, PARTY] = GIFT_LEVELS;
const DEALS = [[BIG.from, 'giant one', GiantIcon], [WASH.from, 'face wash', FoamIcon], [PARTY.from, 'party', PartyIcon]];
const WORDS = [['pimple', PimpleIcon], ['blackhead', BlackheadIcon], ['giant', GiantIcon]]; // what viewers can type
/** What viewers can do: type a word, or send a gift while typing is off. */
const Join = ({ wall }) => {
  const { ending, commands, payLine, full, cooldown } = wall;
  const [title, text, buttons] = ending === 'bye' ? ['Bye for now!', 'Thank you for watching.']
    : ending ? ['Last ones!', 'The stream ends soon, so the line is closed.']
      : commands === false ? (payLine ? ['Send a Super Chat', 'The bigger it is, the bigger the pimple.', DEALS.map(([from, what, Icon]) => <li key={what} className="deal"><Icon /><span><b>${from}</b> {what}</span></li>)] : ['Sit back and watch', 'Say hi in the chat!'])
        : ['Type in the chat', full ? 'The line is full right now. Places open up all the time.' : `One every ${cooldown.regular} seconds, ${cooldown.giant} after a giant.`, WORDS.map(([word, Icon]) => <li key={word} className={word}><Icon />{word}</li>)];
  return (
    <section className={`w-join ${wall.events.length ? '' : 'alone'}`}>
      <h2>{title}</h2>
      <p>{text}</p>
      {buttons && <ul>{buttons}</ul>}
    </section>
  );
};

/** Where the camera goes, put over the page in OBS. Only there while it is switched on in /control. */
const Camera = () => <div className="w-camera"><CameraGlyph /></div>;

const Head = ({ logo }) => <h1 className="w-head">{logo}<span className="w-live">Live</span></h1>;

const ALERT = 5000; // ms
/** A new subscriber slides in over the game for a moment. A gift has its own message in the game already. */
export function Alert({ events, start = null }) {
  const [seen] = useState({ id: start ?? events[0]?.id ?? 0 });
  const [now, setNow] = useState(null);
  const next = events.find((e) => e.kind !== 'gift' && e.id > seen.id && Date.now() - e.at < 20e3); // not the ones from before a reload
  useEffect(() => {
    if (!next || now) return;
    seen.id = next.id;
    setNow(next);
  }, [next, now, seen]);
  useEffect(() => {
    if (!now) return undefined;
    const t = setTimeout(() => setNow(null), ALERT);
    return () => clearTimeout(t);
  }, [now]);
  return now && <AlertCard e={now} />;
}
export const AlertCard = ({ e }) => {
  const Icon = GLYPH[e.kind];
  return (
    <div className="w-alert" key={e.id} role="status">
      <Icon />
      <p><span>{e.kind === 'member' ? 'New member' : 'New subscriber'}</span><b dir="auto">{e.name}</b></p>
    </div>
  );
};

/** Both sides, with the game between them. */
export function Sides({ wall, logo, layout = 'cards', children }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 20e3);
    return () => clearInterval(t);
  }, []);
  const chat = !wall.quiet;
  if (layout === 'panels') {
    return (
      <>
        <aside className="stage-side"><div className="w-col panels">
          {wall.camera && <Camera />}
          <Latest wall={wall} />
          <Join wall={wall} />
        </div></aside>
        {children}
        <aside className="stage-side"><div className="w-col panels right">
          <Head logo={logo} />
          <Stats {...wall} />
          {chat ? <Chat comments={wall.comments} events={wall.events} now={now} /> : wall.events.length > 0 && <Events events={wall.events} now={now} />}
        </div></aside>
      </>
    );
  }
  return (
    <>
      <aside className="stage-side"><div className="w-col cards">
        <Head logo={logo} />
        <Stats {...wall} />
        <Latest wall={wall} />
        {wall.events.length > 0 && <Events events={wall.events} now={now} />}
        <Join wall={wall} />
      </div></aside>
      {children}
      <aside className="stage-side"><div className="w-col cards">
        {wall.camera && <Camera />}
        {chat && <Chat comments={wall.comments} />}
      </div></aside>
    </>
  );
}
const Events = ({ events, now }) => (
  <section className="w-events">
    <h2>Recent events</h2>
    <ul>{events.map((e) => <Event key={e.id} e={e} now={now} />)}</ul>
  </section>
);
