import AdSlot from './AdSlot.jsx';
import { slotReady } from './config.js';
import { GAMES } from '../hub/games.js';
import { useAdmin } from '../services/admin.js';
import './ads.css';

/** The end of a results screen: a gap so nobody taps an ad by mistake, a banner, other games to try, a banner. */
export default function ResultsAds({ game }) {
  useAdmin();
  if (!slotReady('results') && !slotReady('resultsBottom')) return null;
  return (
    <div className="ad-results">
      <AdSlot placement="results" />
      <nav className="ad-more" aria-label="More games">
        <strong>More games</strong>
        {GAMES.filter((g) => g.status === 'live' && g.id !== game).map((g) => (
          <a key={g.id} href={g.path} style={{ background: g.color }}>
            {g.title}
          </a>
        ))}
      </nav>
      <AdSlot placement="resultsBottom" />
    </div>
  );
}
