import { audio } from './AudioManager.js';
import { useAudioSettings } from './useAudioSettings.js';
import './SoundSettings.css';

const ROWS = [
  ['master', 'Master', 'ui_click'],
  ['asmr', 'ASMR treatment', 'pop'],
  ['tools', 'Tools', 'tool_putdown'],
  ['cleaning', 'Cleaning', 'brush_stroke'],
  ['water', 'Water and towel', 'drip'],
  ['reactions', 'Customer reactions', 'react_content'],
  ['ambience', 'Spa ambience', 'drip'],
  ['music', 'Music', 'ui_confirm'],
  ['ui', 'Interface', 'ui_click'],
];

/**
 * Sound settings panel: master + 8 category sliders, mute all, music on/off.
 * Settings save automatically (localStorage). Props: compact (bool) hides the per-category sliders.
 */
export default function SoundSettings({ compact = false, className = '' }) {
  const { settings, setVolume, setMuted, setMusicEnabled, reset } = useAudioSettings();
  const rows = compact ? ROWS.filter(([k]) => ['master', 'music'].includes(k)) : ROWS;

  const preview = (cat, id) => {
    if (cat === 'master') return audio.play('ui_click', { force: true });
    if (cat === 'music' || cat === 'ambience') return; // already audible if playing
    audio.play(id, { force: true });
  };

  return (
    <section className={`pp-sound ${className}`} aria-label="Sound settings">
      <div className="pp-sound__toggles">
        <button
          type="button"
          className={`pp-sound__toggle ${settings.muted ? 'is-off' : ''}`}
          aria-pressed={settings.muted}
          onClick={() => {
            const next = !settings.muted;
            setMuted(next);
            if (!next) audio.play('ui_toggle_on', { force: true });
          }}
        >
          {settings.muted ? 'Sound off' : 'Sound on'}
        </button>
        <button
          type="button"
          className={`pp-sound__toggle ${settings.musicEnabled ? '' : 'is-off'}`}
          aria-pressed={!settings.musicEnabled}
          onClick={() => {
            const next = !settings.musicEnabled;
            setMusicEnabled(next);
            audio.play(next ? 'ui_toggle_on' : 'ui_toggle_off', { force: true });
          }}
        >
          {settings.musicEnabled ? 'Music on' : 'Music off'}
        </button>
        <button
          type="button"
          className={`pp-sound__toggle ${settings.mix === 'soft' ? '' : 'is-off'}`}
          aria-pressed={settings.mix === 'soft'}
          title="Quieter, warmer sound with gentler peaks"
          onClick={() => {
            const next = settings.mix === 'soft' ? 'normal' : 'soft';
            audio.setMix(next);
            audio.play('pop', { force: true });
          }}
        >
          {settings.mix === 'soft' ? 'Soft mix on' : 'Soft mix off'}
        </button>
      </div>

      <div className="pp-sound__rows">
        {rows.map(([key, label, sample]) => {
          const value = key === 'master' ? settings.master : settings.volumes[key];
          const id = `pp-vol-${key}`;
          return (
            <div className="pp-sound__row" key={key}>
              <label htmlFor={id}>{label}</label>
              <input
                id={id}
                type="range"
                min={0}
                max={100}
                step={1}
                value={Math.round(value * 100)}
                style={{ '--fill': `${Math.round(value * 100)}%` }}
                disabled={settings.muted || (key === 'music' && !settings.musicEnabled)}
                onChange={(e) => setVolume(key, Number(e.target.value) / 100)}
                onPointerUp={() => preview(key, sample)}
                onKeyUp={(e) => (e.key.startsWith('Arrow') ? preview(key, sample) : null)}
              />
              <output htmlFor={id}>{Math.round(value * 100)}</output>
            </div>
          );
        })}
      </div>

      {!compact && (
        <button type="button" className="pp-sound__reset" onClick={reset}>
          Reset sound settings
        </button>
      )}
    </section>
  );
}
