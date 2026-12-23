import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { useGame, levelProgress, go, back } from '../app/gameStore.js';
import { sfx } from '../app/modules.js';
import { assetUrl } from '../app/assetUrl.js';

export function Toasts() {
  const toasts = useGame((s) => s.toasts);
  return (
    <div className="toast-stack">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

export function CoinPill({ value }) {
  return (
    <span className="stat-pill" title="Coins">
      <span className="ico coin">●</span>
      <AnimatedNumber value={value ?? 0} />
    </span>
  );
}

export function LevelPill({ profile }) {
  const { level, frac } = levelProgress(profile);
  return (
    <span className="stat-pill" title={`Level ${level}`}>
      <span className="ico lvl">{level}</span>
      <span className="lvl-word">Level</span>
      <span style={{ width: 56 }} className="progress">
        <span style={{ width: `${Math.round(frac * 100)}%` }} />
      </span>
    </span>
  );
}

export function TopBar({ title, onBack, right, showStats = true }) {
  const profile = useGame((s) => s.profile);
  return (
    <div className="screen-header">
      {onBack !== false && (
        <button className="btn btn-icon" onClick={onBack || back} aria-label="Back">
          <Icon name="back" />
        </button>
      )}
      <h2>{title}</h2>
      {right}
      {showStats && profile && (
        <div className="row">
          <LevelPill profile={profile} />
          <CoinPill value={profile.coins} />
        </div>
      )}
    </div>
  );
}

export function AnimatedNumber({ value, duration = 700, prefix = '', suffix = '' }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    const b = value;
    let raf;
    const tick = (t) => {
      const k = Math.min(1, (t - start) / duration);
      const e = 1 - Math.pow(1 - k, 3);
      setShown(Math.round(a + (b - a) * e));
      if (k < 1) raf = requestAnimationFrame(tick);
      else from.current = b;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return (
    <span>
      {prefix}
      {shown.toLocaleString()}
      {suffix}
    </span>
  );
}

export function Stars({ count = 0, max = 3, size = 22, animate = false }) {
  return (
    <span className="row" style={{ gap: 4 }}>
      {Array.from({ length: max }).map((_, i) => (
        <span
          key={i}
          style={{
            color: i < count ? 'var(--gold)' : 'rgba(255,255,255,0.18)',
            filter: i < count ? 'drop-shadow(0 0 8px rgba(244,207,108,0.6))' : 'none',
            animation: animate && i < count ? `starPop 0.5s ${0.35 + i * 0.28}s both cubic-bezier(.2,1.6,.4,1)` : 'none',
            display: 'inline-flex',
          }}
        >
          <Icon name="star" size={size} />
        </span>
      ))}
    </span>
  );
}

export function Difficulty({ value = 1 }) {
  return (
    <span className="row" style={{ gap: 3 }} title={`Difficulty ${value} of 5`}>
      {Array.from({ length: 5 }).map((_, i) => (
        <span
          key={i}
          style={{ width: 8, height: 8, borderRadius: 3, background: i < value ? 'var(--peach)' : 'rgba(255,255,255,0.15)' }}
        />
      ))}
    </span>
  );
}

export function Toggle({ on, onChange, label }) {
  return (
    <button
      className={`toggle ${on ? 'on' : ''}`}
      role="switch"
      aria-checked={!!on}
      aria-label={label}
      onClick={() => {
        sfx([on ? 'ui_toggle_off' : 'ui_toggle_on', 'ui_click']);
        onChange(!on);
      }}
    />
  );
}

export function Slider({ value, onChange, min = 0, max = 1, step = 0.01, label }) {
  const fill = `${((value - min) / (max - min)) * 100}%`;
  return (
    <input
      type="range"
      aria-label={label}
      min={min}
      max={max}
      step={step}
      value={value}
      style={{ '--fill': fill }}
      onChange={(e) => onChange(parseFloat(e.target.value))}
    />
  );
}

export function Segmented({ value, options, onChange }) {
  return (
    <div className="segmented">
      {options.map((o) => (
        <button
          key={o.value}
          className={value === o.value ? 'on' : ''}
          aria-pressed={value === o.value}
          onClick={() => {
            sfx(['ui_click']);
            onChange(o.value);
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Modal({ children, onClose, title }) {
  const box = useRef(null);
  // keyboard: focus moves into the dialog, and back to where it was afterwards
  useEffect(() => {
    const before = document.activeElement;
    box.current?.focus();
    return () => before?.focus?.();
  }, []);
  const onKeyDown = (e) => {
    if (e.key === 'Escape' && onClose) {
      e.stopPropagation();
      onClose();
    } else if (e.key === 'Tab') {
      const all = [...box.current.querySelectorAll('button, input, select, a[href]')].filter((x) => !x.disabled);
      const first = all[0];
      const last = all[all.length - 1];
      if (!first) return;
      if (e.shiftKey && (document.activeElement === first || document.activeElement === box.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };
  return (
    <div className="modal-backdrop" onKeyDown={onKeyDown} onPointerDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="modal panel" ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}>
        {title && (
          <div className="row" style={{ marginBottom: 14 }}>
            <h3 style={{ flex: 1 }}>{title}</h3>
            {onClose && (
              <button className="btn btn-icon btn-ghost" onClick={onClose} aria-label="Close">
                <Icon name="close" />
              </button>
            )}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

/** Customer avatar: portrait image if provided, otherwise a soft gradient monogram. */
export function Avatar({ customer, size = 56 }) {
  const [broken, setBroken] = useState(false);
  const url = customer?.portrait;
  const initials = (customer?.name || '?')
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('');
  const hue = [...(customer?.id || 'x')].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  if (url && !broken) {
    const src = assetUrl(url);
    return (
      <img
        src={src}
        alt={customer.name}
        onError={() => setBroken(true)}
        style={{ width: size, height: size, borderRadius: size * 0.3, objectFit: 'cover', flex: 'none', border: '1px solid var(--panel-border)' }}
      />
    );
  }
  return (
    <span
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.3,
        flex: 'none',
        display: 'grid',
        placeItems: 'center',
        fontWeight: 800,
        fontSize: size * 0.36,
        color: '#20120c',
        background: `linear-gradient(145deg, hsl(${hue} 70% 86%), hsl(${(hue + 40) % 360} 55% 68%))`,
        boxShadow: 'inset 0 -6px 14px rgba(0,0,0,0.12)',
      }}
    >
      {initials}
    </span>
  );
}

export function NavButton({ icon, label, onClick, sub, accent }) {
  return (
    <button className={`menu-tile ${accent ? 'accent' : ''}`} onClick={onClick}>
      <span className="menu-tile-ico">
        <Icon name={icon} size={22} />
      </span>
      <span className="col" style={{ gap: 2, alignItems: 'flex-start' }}>
        <span className="menu-tile-label">{label}</span>
        {sub && <span className="menu-tile-sub">{sub}</span>}
      </span>
    </button>
  );
}

export { go };
