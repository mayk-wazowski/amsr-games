import { useEffect, useMemo, useState } from 'react';
import { Logo } from './LoadingScreen.jsx';
import Icon from '../components/Icon.jsx';
import { CoinPill, LevelPill, Avatar } from '../components/common.jsx';

const HUB_HREF = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
import { useGame, go, gameStore, startTreatment } from '../app/gameStore.js';
import { CUSTOMERS, progress } from '../app/modules.js';
import { CASES_BY_DIFFICULTY } from '../game/data/customers.js';
import { startLive } from '../live/startLive.js';
import { nextCampaignCustomer } from './customerLogic.js';
import { SITE } from '../hub/site.js';

export default function MainMenu() {
  const profile = useGame((s) => s.profile);
  const session = useGame((s) => s.session);
  const isPlaceholder = useGame((s) => s.character.isPlaceholder);
  const charReady = useGame((s) => s.character.ready);
  const [daily, setDaily] = useState(null);

  useEffect(() => {
    let live = true;
    Promise.resolve(progress.getDailyChallenge())
      .then((d) => live && setDaily(d || null))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const next = useMemo(() => nextCampaignCustomer(CUSTOMERS, profile), [profile]);
  useEffect(() => {
    if (next) gameStore.setState({ menuCustomerId: next.id });
  }, [next]);
  const name = session?.username || profile?.username;

  const openSelect = (mode) => {
    gameStore.setState({ mode });
    go('select');
  };

  const caseCount = CASES_BY_DIFFICULTY[Math.max(1, Math.min(5, Math.round(next?.difficulty || 1)))];
  const play = () => {
    if (!next) return openSelect('campaign');
    gameStore.setState({ mode: 'campaign' });
    startTreatment(next, 'campaign');
  };

  return (
    <div className="screen see-through">
      <div className="menu-wrap menu-simple">
        <div className="col" style={{ gap: 12 }}>
          <Logo />
          <p className="menu-tagline">Pop, squeeze, peel and clean. Every face is a new mix of cases.</p>
          {profile && (
            <div className="row">
              <LevelPill profile={profile} />
              <CoinPill value={profile.coins} />
            </div>
          )}
        </div>

        <div className="play-block">
          <button className="btn btn-primary play-btn" onClick={play}>
            <Icon name="play" size={26} /> Play
          </button>
          {next && (
            <div className="play-next">
              <Avatar customer={next} size={34} />
              <span>
                <strong>{next.name}</strong>
                <span className="muted"> · {caseCount} cases{!charReady ? ' · loading…' : ''}</span>
              </span>
            </div>
          )}
          <div className="mode-row">
            <button className="btn btn-warm freeplay-btn" onClick={() => go('freeplay')}>
              <Icon name="sparkle" size={20} />
              Freeplay
            </button>
            <button className="btn more-modes" onClick={() => openSelect('campaign')}>
              Choose a face
            </button>
            {next && (
              <button className="btn live-btn" onClick={() => startLive(next)}>
                Live
              </button>
            )}
          </div>
          {daily && !daily.claimed && (
            <button className="daily-row" onClick={() => openSelect('daily')}>
              <Icon name={daily.completed ? 'gift' : 'calendar'} size={20} />
              <span className="col" style={{ gap: 0, flex: 1, minWidth: 0 }}>
                <strong>{daily.completed ? 'Daily reward ready' : `Daily: ${daily.title || "today's challenge"}`}</strong>
                <span className="muted small">
                  {daily.completed ? 'Tap to claim it' : `${Math.min(daily.progress || 0, daily.target || 1)} of ${daily.target || 1} done`}
                  {daily.reward?.coins ? ` · ${daily.reward.coins} coins` : ''}
                </span>
              </span>
            </button>
          )}
        </div>

        <div className="icon-row">
          <button className="icon-tile" onClick={() => go('shop')} aria-label="Shop">
            <Icon name="shop" size={22} />
            <span>Shop</span>
          </button>
          <button className="icon-tile" onClick={() => go('clinic')} aria-label="Clinic">
            <Icon name="palette" size={22} />
            <span>Clinic</span>
          </button>
          <button className="icon-tile" onClick={() => go('profile')} aria-label="Profile">
            <Icon name="trophy" size={22} />
            <span>{name || !SITE.accounts ? 'Profile' : 'Sign in'}</span>
          </button>
          <button className="icon-tile" onClick={() => go('settings')} aria-label="Settings">
            <Icon name="settings" size={22} />
            <span>Settings</span>
          </button>
        </div>

        <div className="menu-footer">
          {isPlaceholder && charReady && <span className="placeholder-tag">Placeholder head model</span>}
          <span>Fictional cosmetic game. Not medical advice.</span>
          <a className="btn btn-ghost" href={HUB_HREF}>
            All games
          </a>
        </div>
      </div>
    </div>
  );
}
