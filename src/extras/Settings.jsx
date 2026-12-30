import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { canVibrate, buzz, setPrefs, usePrefs } from './prefs.js';
import './extras.css';

function Switch({ label, sub, on, onChange }) {
  return (
    <button type="button" className="xt-row" role="switch" aria-checked={on} onClick={() => onChange(!on)}>
      <span>
        <strong>{label}</strong>
        {sub && <small>{sub}</small>}
      </span>
      <i className={on ? 'on' : ''} aria-hidden="true" />
    </button>
  );
}

/** The vibration switch, only where the phone can do it. */
export function VibrationRow() {
  const { vibration } = usePrefs();
  if (!canVibrate()) return null;
  return (
    <Switch
      label="Vibration" sub="A small tap on every pop" on={vibration}
      onChange={(v) => {
        setPrefs({ vibration: v });
        if (v) buzz(20);
      }}
    />
  );
}

/** Less gore, for all games at once. sub: what it changes in this one. */
export function LessGoreRow({ sub, onChange }) {
  const { lessGore } = usePrefs();
  return (
    <Switch
      label="Less gore" sub={sub} on={lessGore}
      onChange={(v) => {
        setPrefs({ lessGore: v });
        onChange?.(v);
      }}
    />
  );
}

function VolumeRow({ sound, sample, onSound }) {
  const [value, setValue] = useState(() => (sound.isMuted() ? 0 : sound.volume()));
  const id = useId();
  const before = useRef(sound.volume() || 0.85); // what comes back after a drag down to nothing
  const set = (v) => {
    setValue(v);
    sound.setVolume(v > 0 ? v : before.current);
    if (sound.isMuted() !== (v === 0)) sound.toggleMute();
    onSound?.();
  };
  return (
    <div className="xt-row xt-volume">
      <label htmlFor={id}><strong>Volume</strong></label>
      <input
        id={id} type="range" min="0" max="100" value={Math.round(value * 100)} style={{ '--at': `${Math.round(value * 100)}%` }}
        onChange={(e) => set(Number(e.target.value) / 100)} onPointerDown={() => { if (value > 0) before.current = value; }} onPointerUp={() => sample && sound.play(sample)}
      />
      <output htmlFor={id}>{Math.round(value * 100)}</output>
    </div>
  );
}

const Gear = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <path d="M4 7h9M19 7h1M4 17h1M11 17h9" />
    <circle cx="16" cy="7" r="2.6" />
    <circle cx="8" cy="17" r="2.6" />
  </svg>
);

/**
 * The settings button of Ear, Smile and Pop Perfect with its panel: volume, vibration, less gore.
 * sound: { volume(), setVolume(v), isMuted(), toggleMute(), play(id) }. sample: a sound to try the volume with.
 * gore: what Less gore changes in this game; without it the switch isn't there. onSound: the volume or mute changed.
 */
export default function SettingsButton({ className, sound, sample, gore, onSound }) {
  const [open, setOpen] = useState(false);
  const [again, setAgain] = useState(false); // the new colours need the game to load again
  const panel = useRef(null);
  const button = useRef(null);
  const title = useId();
  const close = () => {
    if (window.history.state?.xt) window.history.back(); // takes our step back, and the listener below closes the panel
    else if (again) window.location.reload();
    else setOpen(false);
  };
  const shut = useRef(close);
  const fresh = useRef(false);
  fresh.current = again;
  shut.current = close;
  useEffect(() => {
    if (!open) return undefined;
    const from = button.current;
    panel.current?.focus();
    const key = (e) => {
      e.stopPropagation(); // the game's own keys rest while this is open
      if (e.key === 'Escape') shut.current();
    };
    // the phone's Back button closes the panel, and only that: the round behind it stays
    const back = (e) => {
      e.stopImmediatePropagation();
      if (fresh.current) window.location.reload();
      else setOpen(false);
    };
    if (!window.history.state?.xt) window.history.pushState({ ...window.history.state, xt: true }, '');
    window.addEventListener('popstate', back, true);
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('popstate', back, true);
      window.removeEventListener('keydown', key, true);
      from?.focus();
    };
  }, [open]);
  return (
    <>
      <button type="button" ref={button} className={className} aria-label="Settings" aria-haspopup="dialog" onClick={() => setOpen(true)}><Gear /></button>
      {open && createPortal(
        <div className="xt-shade" onClick={(e) => e.target === e.currentTarget && close()}>
          <div className="xt-panel" role="dialog" aria-modal="true" aria-labelledby={title} tabIndex={-1} ref={panel}>
            <h2 id={title}>Settings</h2>
            <VolumeRow sound={sound} sample={sample} onSound={onSound} />
            <VibrationRow />
            {gore && <LessGoreRow sub={gore} onChange={() => setAgain((v) => !v)} />}
            <button type="button" className="xt-done" onClick={close}>{again ? 'Load the game again' : 'Done'}</button>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
