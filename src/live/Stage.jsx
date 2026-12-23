import './stage.css';

/**
 * The page to stream from a computer (/stream). The Live round sits in the middle in phone shape,
 * which is the part YouTube cuts out for people watching on phones. The sides are for computer viewers.
 */
export default function Stage() {
  return (
    <main className="stage">
      <aside className="stage-side" aria-label="Free space for the camera">
        <h1>
          Pore Perfect <span>Live</span>
        </h1>
      </aside>
      <iframe className="stage-game" title="Pore Perfect Live" src="/pore-perfect?screen=live&stage=1" allow="autoplay; fullscreen" />
      <aside className="stage-side stage-how">
        <h2>Pop with us!</h2>
        <p><b>Comment</b> “pimple” or “blackhead”</p>
        <p><b>Like</b> for a pimple</p>
        <p><b>Subscribe</b> and type “subbed” for a giant one</p>
      </aside>
    </main>
  );
}
