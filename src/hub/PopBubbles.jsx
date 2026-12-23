import { useRef, useState } from 'react';

const COUNT = 18;
const base = import.meta.env.BASE_URL || '/';
const fresh = () => Array(COUNT).fill(false);

/** The games keep one mute switch; the bubbles follow it. */
function muted() {
  try {
    return !!JSON.parse(localStorage.getItem('porePerfect.audio.v1'))?.muted;
  } catch {
    return false;
  }
}

/** A sheet of bubbles to pop on the home page. The five small sounds load on the first tap. */
export default function PopBubbles() {
  const [popped, setPopped] = useState(fresh);
  const sound = useRef(null);
  const left = popped.filter((p) => !p).length;

  const play = async () => {
    if (muted()) return;
    try {
      if (!sound.current) {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        ctx.resume();
        const load = (n) => fetch(`${base}assets/audio/asmr/pop_0${n}.mp3`).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b));
        sound.current = { ctx, clips: Promise.all([1, 2, 3, 4, 5].map(load)) };
      }
      const { ctx, clips } = sound.current;
      const list = await clips;
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      src.buffer = list[Math.floor(Math.random() * list.length)];
      src.playbackRate.value = 0.9 + Math.random() * 0.3;
      gain.gain.value = 0.7;
      src.connect(gain).connect(ctx.destination);
      src.start();
    } catch {
      /* sound is optional */
    }
  };

  const pop = (i) => {
    if (popped[i]) return;
    play();
    navigator.vibrate?.(8);
    setPopped((p) => p.map((v, j) => v || j === i));
  };

  return (
    <section className="hub-pop" aria-labelledby="pop-title">
      <h2 id="pop-title">{left ? 'Pop a few first' : 'All popped!'}</h2>
      <div className="pop-sheet">
        {popped.map((p, i) => (
          <button key={i} type="button" className={p ? 'popped' : ''} disabled={p} onClick={() => pop(i)} aria-label={`Bubble ${i + 1}${p ? ', popped' : ''}`} />
        ))}
      </div>
      <button type="button" className="pop-again" style={{ visibility: left === COUNT ? 'hidden' : 'visible' }} onClick={() => setPopped(fresh())}>
        New sheet
      </button>
    </section>
  );
}
