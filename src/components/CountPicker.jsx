import './countPicker.css';

export const sumCounts = (counts) => Object.values(counts).reduce((a, n) => a + n, 0);

/**
 * Freeplay's list: quick picks plus a − and + for every kind. Every game can use it; it brings its own styles.
 *   kinds:   [{ type, label, max, icon? }]   icon = image url
 *   counts:  { [type]: number }
 *   max:     most in total
 *   quick:   [{ label, n: () => number }]    a tap fills the list with random(n)
 *   random:  (n) => counts
 *   onClick: optional, called on every tap (for a click sound)
 */
export default function CountPicker({ kinds, counts, onChange, max, quick, random, onClick }) {
  const total = sumCounts(counts);
  const set = (next) => {
    onClick?.();
    onChange(next);
  };
  return (
    <div className="count-picker">
      <div className="quick-row">
        {quick.map((q) => (
          <button type="button" key={q.label} onClick={() => set(random(Math.min(max, q.n())))}>
            {q.label}
          </button>
        ))}
      </div>
      <div className="count-total">
        <span aria-live="polite">
          {total} of {max}
          {total >= max ? ' (full)' : ''}
        </span>
        <button type="button" disabled={!total} onClick={() => set({})}>
          Clear all
        </button>
      </div>
      <ul>
        {kinds.map(({ type, label, max: most = max, icon }) => {
          const n = counts[type] || 0;
          return (
            <li key={type} className={n ? 'on' : ''}>
              {icon ? <img src={icon} alt="" /> : <span className="count-icon" />}
              <span className="count-name">{label}</span>
              <button type="button" className="count-step" disabled={!n} onClick={() => set({ ...counts, [type]: n - 1 })} aria-label={`Fewer ${label.toLowerCase()}`}>
                −
              </button>
              <span className="count-n">{n}</span>
              <button type="button" className="count-step" disabled={n >= most || total >= max} onClick={() => set({ ...counts, [type]: n + 1 })} aria-label={`More ${label.toLowerCase()}`}>
                +
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
