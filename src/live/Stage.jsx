import { useEffect, useRef, useState } from 'react';
import './stage.css';
import { CommentIcon, GiantIcon, GiftIcon, LikeIcon, LogoO, SubIcon } from './StageArt.jsx';
import { onWall } from './chatWall.js';

const EMPTY = { comments: [], subs: [], likers: [], likes: 0 };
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
        <Names list={subs} empty="Type “subbed” after you subscribe to see your name." />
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

/**
 * The page to stream from a computer (/stream). The Live round sits in the middle in phone shape,
 * which is the part YouTube cuts out for people watching on phones. The sides are for computer viewers,
 * and stay calm so the eyes go to the game: comments, subscribers and likes on the left, what to do on the right.
 * The space above "Pop with us" stays plain, for a camera put over the page in OBS.
 * The game holds the one link to the chat and passes on what to show here.
 */
export default function Stage() {
  const game = useRef(null);
  const [wall, setWall] = useState(EMPTY);
  useEffect(() => onWall(() => game.current, (w) => setWall({ ...EMPTY, ...w })), []);
  return (
    <main className="stage">
      <aside className="stage-side" aria-label="Live comments, new subscribers and likes">
        <h1>
          <span className="stage-logo" role="img" aria-label="Pore Perfect">
            P<LogoO />re Perfect
          </span>
          <span className="stage-live">Live</span>
        </h1>
        <Wall {...wall} />
      </aside>
      <iframe ref={game} className="stage-game" title="Pore Perfect Live" src="/pore-perfect?screen=live&stage=1" allow="autoplay; fullscreen" />
      <aside className="stage-side stage-how">
        <section className="stage-panel">
          <h2>Pop with us!</h2>
          <p><CommentIcon /><span><b>Comment</b> “pimple” or “blackhead”</span></p>
          <p><LikeIcon /><span><b>Like</b> for a pimple</span></p>
          <p><GiantIcon /><span><b>Subscribe</b> and type “subbed” for a giant one</span></p>
        </section>
      </aside>
    </main>
  );
}
