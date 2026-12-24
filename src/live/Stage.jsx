import './stage.css';
import { CommentIcon, Counter, Customer, GiantIcon, LikeIcon, LogoO } from './StageArt.jsx';

/**
 * The page to stream from a computer (/stream). The Live round sits in the middle in phone shape,
 * which is the part YouTube cuts out for people watching on phones. The sides are for computer viewers.
 * A camera can go over the drawing on the left: the name above it and the counter below stay free.
 */
export default function Stage() {
  return (
    <main className="stage">
      <aside className="stage-side" aria-label="Pore Perfect Live, with space for the camera">
        <h1>
          <span className="stage-logo" role="img" aria-label="Pore Perfect">
            P<LogoO />re Perfect
          </span>
          <br />
          <span className="stage-live">Live</span>
        </h1>
        <Customer />
        <Counter side="left" />
      </aside>
      <iframe className="stage-game" title="Pore Perfect Live" src="/pore-perfect?screen=live&stage=1" allow="autoplay; fullscreen" />
      <aside className="stage-side stage-how">
        <h2>Pop with us!</h2>
        <p className="sky"><CommentIcon /><span><b>Comment</b> “pimple” or “blackhead”</span></p>
        <p className="peach"><LikeIcon /><span><b>Like</b> for a pimple</span></p>
        <p className="gold"><GiantIcon /><span><b>Subscribe</b> and type “subbed” for a giant one</span></p>
        <Counter side="right" />
      </aside>
    </main>
  );
}
