import { Slider } from './common.jsx';
import Icon from './Icon.jsx';
import { sfx } from '../app/modules.js';
import { PLUG_SLIDERS, plugWord, sameAsUsual } from '../game/data/plugs.js';
import { resetPlugs, setPlugs, usePlugs } from '../app/plugs.js';
import './plugSliders.css';

/** Freeplay: what is in the packed nose. Kept on this device. */
export default function PlugSliders() {
  const plugs = usePlugs();
  return (
    <section className="plug-sliders" aria-label="Nose plugs">
      <header>
        <strong>Nose plugs</strong>
        <button
          type="button"
          disabled={sameAsUsual(plugs)}
          onClick={() => {
            sfx(['ui_click']);
            resetPlugs();
          }}
        >
          <Icon name="reset" size={15} /> Reset
        </button>
      </header>
      {PLUG_SLIDERS.map((s) => (
        <label key={s.id} className={`plug-row plug-${s.id}`}>
          <span className="plug-label">{s.label}</span>
          <Slider value={plugs[s.id]} step={0.05} label={`${s.label}: ${plugWord(s, plugs[s.id])}`} onChange={(v) => setPlugs({ [s.id]: v })} />
          <span className="plug-word">{plugWord(s, plugs[s.id])}</span>
        </label>
      ))}
    </section>
  );
}
