import { useEffect, useState } from 'react';
import GameCanvas from '../game/scene/GameCanvas.jsx';
import { Modal, Toasts } from '../components/common.jsx';
import { useGame, refreshProfile, refreshSession, gameStore, go } from './gameStore.js';
import { audio, loopSfx, progress, CUSTOMERS } from './modules.js';
import { rememberFace, startFreeplay } from './freeplay.js';
import { firstStory, showFace, startDaily, startStory } from './stories.js';
import { dailyAsked } from '../extras/daily.js';
import { canStream, checkAdmin, homeScreen, screenAllowed, useAdmin } from '../services/admin.js';
import { applyAudioSettings } from './settings.js';
import { startLive } from '../live/startLive.js';
import StageLink from '../live/StageLink.jsx';
import { ON_STAGE } from '../live/onStage.js';
import { nextCampaignCustomer } from '../screens/customerLogic.js';
import LoadingScreen from '../screens/LoadingScreen.jsx';
import MainMenu from '../screens/MainMenu.jsx';
import CustomerSelection from '../screens/CustomerSelection.jsx';
import FreeplayScreen from '../screens/FreeplayScreen.jsx';
import TreatmentScreen from '../screens/TreatmentScreen.jsx';
import ResultsScreen from '../screens/ResultsScreen.jsx';
import ProfileScreen from '../screens/ProfileScreen.jsx';
import ClinicScreen from '../screens/ClinicScreen.jsx';
import ShopScreen from '../screens/ShopScreen.jsx';
import SettingsScreen from '../screens/SettingsScreen.jsx';
import '../styles/screens.css';
import '../styles/look.css';

// /pore-perfect?screen=profile opens a screen directly (the hub's Sign in link uses it)
const START_SCREEN = new URLSearchParams(window.location.search).get('screen');

const SCREENS = {
  menu: MainMenu,
  select: CustomerSelection,
  freeplay: FreeplayScreen,
  treatment: TreatmentScreen,
  results: ResultsScreen,
  profile: ProfileScreen,
  clinic: ClinicScreen,
  shop: ShopScreen,
  settings: SettingsScreen,
};

const MUSIC_FOR = { menu: 'music_spa', select: 'music_spa', freeplay: 'music_spa', profile: 'music_spa', settings: 'music_spa', clinic: 'music_results', shop: 'music_results', treatment: 'music_lofi', results: 'music_results' };
const AMBIENCE_FOR = { treatment: 'amb_treatment' };

/** Starts sound on the first tap or key press (browsers block audio before that) and follows the screen. */
function useAudioBoot(screen) {
  const [unlocked, setUnlocked] = useState(false);

  useEffect(() => {
    const unlock = () => {
      try {
        Promise.resolve(audio.unlock()).finally(() => {
          applyAudioSettings();
          setUnlocked(true);
        });
      } catch {
        /* optional */
      }
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    return () => {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    };
  }, []);

  // on the stream page the sound may start without a press (src/live/StageLink.jsx)
  useEffect(() => {
    if (!ON_STAGE || unlocked || !audio.subscribe) return undefined;
    const look = () => audio.isUnlocked && setUnlocked(true);
    look();
    return audio.subscribe(look);
  }, [unlocked]);

  useEffect(() => {
    if (!unlocked || screen === 'loading') return;
    try {
      const music = MUSIC_FOR[screen] || 'music_spa';
      const amb = AMBIENCE_FOR[screen] || 'amb_spa';
      if (typeof audio.playMusic === 'function') audio.playMusic(music);
      else loopSfx([music]);
      if (typeof audio.playAmbience === 'function') audio.playAmbience(amb);
      else loopSfx([amb]);
    } catch {
      /* optional */
    }
  }, [unlocked, screen]);
}

/** The phone's Back button goes to the first screen (Freeplay's setup, or the admin's menu), or pauses a round, before it leaves the game. */
function useBackButton(screen) {
  useEffect(() => {
    if (ON_STAGE) return; // the stream page has nowhere to go back to
    if (screen !== homeScreen() && screen !== 'loading' && !window.history.state?.pp) window.history.pushState({ pp: true }, '');
  }, [screen]);
  useEffect(() => {
    if (ON_STAGE) return undefined;
    const onBack = () => {
      const now = gameStore.getState().screen;
      if (now === homeScreen() || now === 'loading') window.history.back(); // the step we added is used up: leave as asked
      else if (now === 'treatment') {
        window.history.pushState({ pp: true }, '');
        window.dispatchEvent(new Event('pp:back'));
      } else go('menu');
    };
    window.addEventListener('popstate', onBack);
    return () => window.removeEventListener('popstate', onBack);
  }, []);
}

export default function App() {
  const screen = useGame((s) => s.screen);
  const graphicsLost = useGame((s) => s.graphicsLost);
  useBackButton(screen);
  const who = useAdmin();
  useEffect(() => {
    if (who.known && !screenAllowed(screen)) go('freeplay'); // signed out while in one of the admin's modes
  }, [who, screen]);
  const Screen = SCREENS[screen];
  useAudioBoot(screen);

  useEffect(() => {
    document.title = 'Pore Perfect · ASMR Games';
    applyAudioSettings();
    refreshSession();
    const story = !START_SCREEN && !ON_STAGE ? firstStory() : null;
    if (story) showFace(story);
    else rememberFace();
    // Straight into popping: opening the game brings the next customer (or the player's own Freeplay mix, when that came last), and the setup is behind Pause.
    // Another first screen (?screen=menu) waits until we know who is signed in. Live on this computer never waits for that.
    const goLive = START_SCREEN === 'live';
    const asked = goLive ? !canStream() : START_SCREEN && SCREENS[START_SCREEN] && !['treatment', 'results'].includes(START_SCREEN);
    // a stream never waits for the account server: it only picks the first face with it
    const ready = Promise.all([refreshProfile(), asked && checkAdmin()]);
    const soon = goLive && canStream() ? Promise.race([ready, new Promise((r) => setTimeout(() => r([null]), 2500))]) : ready;
    soon.then(([profile]) => {
      if (gameStore.getState().screen !== 'loading') return;
      if (goLive && canStream()) startLive(nextCampaignCustomer(CUSTOMERS, profile));
      else if (asked && !goLive && screenAllowed(START_SCREEN)) gameStore.setState({ screen: START_SCREEN });
      else if (story && dailyAsked()) startDaily();
      else if (story) startStory(story);
      else startFreeplay();
    });
    // keep the profile in sync if the progression service pushes changes
    if (progress.subscribe) {
      try {
        return progress.subscribe((p) => p && gameStore.setState({ profile: p }));
      } catch {
        /* optional */
      }
    }
  }, []);

  // stop page scroll / pinch-zoom of the page itself on touch devices
  useEffect(() => {
    const prevent = (e) => {
      if (e.touches && e.touches.length > 1) e.preventDefault();
    };
    document.addEventListener('touchmove', prevent, { passive: false });
    const gesture = (e) => e.preventDefault();
    document.addEventListener('gesturestart', gesture);
    return () => {
      document.removeEventListener('touchmove', prevent);
      document.removeEventListener('gesturestart', gesture);
    };
  }, []);

  return (
    <div className="app-root">
      <div className="canvas-layer">
        <GameCanvas />
      </div>
      <div className="ui-layer">
        {Screen && <Screen key={screen} />}
        <LoadingScreen />
        <Toasts />
        {ON_STAGE && <StageLink />}
        {graphicsLost && !ON_STAGE && (
          <Modal title="The picture stopped">
            <p style={{ lineHeight: 1.5, marginBottom: 14 }}>Your phone ran low on graphics memory. Your coins and level are safe.</p>
            <button className="btn btn-primary btn-lg btn-block" onClick={() => window.location.reload()}>
              Start again
            </button>
          </Modal>
        )}
      </div>
    </div>
  );
}
