import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { PerformanceMonitor } from '@react-three/drei';
import * as THREE from 'three';
import Lighting from './Lighting.jsx';
import ClinicEnvironment from './ClinicEnvironment.jsx';
import RoomEnvironment, { useEnvironmentManifest } from './RoomEnvironment.jsx';
import { assetUrl } from '../../app/assetUrl.js';
import SoftRoom from './SoftRoom.jsx';
import CameraController from './CameraController.jsx';
import { closeCamera, snapshot } from './snapshot.js';
import { themeById, DEFAULT_DECORATIONS, DEFAULT_THEME } from './clinicThemes.js';
import CharacterModel from '../character/CharacterModel.jsx';
import TouchLens from './TouchLens.jsx';
import ToolWarmup from './ToolWarmup.jsx';
import CharacterRig from '../character/CharacterRig.jsx';
import { useGame, gameStore, setCharacter } from '../../app/gameStore.js';
import { useSettings, QUALITY, QUALITY_STEPS, guessQuality } from '../../app/settings.js';
import { PHONE } from '../../app/device.js';
import { useAdmin } from '../../services/admin.js';

const ON_STAGE = new URLSearchParams(window.location.search).has('stage');

const VISITOR_THEME = 'theme_midnight';
const ROUND_SCREENS = new Set(['loading', 'treatment', 'results', 'freeplay', 'settings']);

/** The quality actually in use (Auto resolves to low / medium / high). */
export const effectiveGraphics = { current: 'medium' };
import { useTreatment, layerRef } from '../../app/treatmentStore.js';
import { TreatmentLayer } from '../../app/modules.js';

/** On a phone the shadows are drawn anew every third picture: a face hardly moves, and they are a good part of the work. */
function CalmShadows() {
  const gl = useThree((s) => s.gl);
  const ready = useGame((s) => s.toolsReady);
  const n = useRef(0);
  useEffect(() => {
    gl.shadowMap.autoUpdate = !(PHONE && ready);
    gl.shadowMap.needsUpdate = true;
  }, [gl, ready]);
  useFrame(() => {
    if (!gl.shadowMap.autoUpdate && ++n.current % 3 === 0) gl.shadowMap.needsUpdate = true;
  });
  return null;
}

function SnapshotBridge() {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    snapshot._register(({ width = 720, quality = 0.86, close = null } = {}) => {
      // hide on-screen helpers (target rings, the tool in hand, sparkles) so the photo shows only the face
      const hidden = [];
      scene.traverse((o) => {
        if (o.visible && (o.renderOrder >= 1000 || /Tool$|^TreatmentFx$/.test(o.name) || o.userData.hideInSnapshot)) {
          o.visible = false;
          hidden.push(o);
        }
      });
      gl.render(scene, close ? closeCamera(camera, close) : camera);
      hidden.forEach((o) => (o.visible = true));
      const src = gl.domElement;
      // a close-up is square: the middle of the picture
      const w = close ? Math.min(src.width, src.height) : src.width;
      const h = close ? w : src.height;
      const scale = Math.min(1, width / w);
      const cv = document.createElement('canvas');
      cv.width = Math.round(w * scale);
      cv.height = Math.round(h * scale);
      cv.getContext('2d').drawImage(src, (src.width - w) / 2, (src.height - h) / 2, w, h, 0, 0, cv.width, cv.height);
      return cv.toDataURL('image/jpeg', quality);
    });
    return () => snapshot._register(null);
  }, [gl, scene, camera]);
  return null;
}

function Scene({ graphics }) {
  const reduceMotion = useSettings((s) => s.reduceMotion);
  const q = QUALITY[graphics] || QUALITY.medium;
  const screen = useGame((s) => s.screen);
  const customer = useGame((s) => s.customer);
  const profile = useGame((s) => s.profile);
  const previewTheme = useGame((s) => s.previewTheme || s.stageRoom);
  const previewDecorations = useGame((s) => s.previewDecorations);
  const root = useGame((s) => s.character.root);
  const characterId = useGame((s) => s.characterId);
  const menuCustomerId = useGame((s) => s.menuCustomerId);
  const characterFor = useGame((s) => s.characterFor);
  // whose face to show. The Freeplay setup and Settings keep the one that is there, so nothing reloads behind them
  const face = useRef({ pick: null, id: null });
  if (screen === 'treatment' || screen === 'results') face.current = { pick: characterId, id: customer?.id };
  else if (screen === 'loading') face.current = { pick: characterFor === menuCustomerId ? characterId : null, id: menuCustomerId };
  else if ((screen !== 'freeplay' && screen !== 'settings') || !face.current.id) face.current = { pick: null, id: menuCustomerId };
  const { stage, activeTool, sessionKey, onEvent, watch } = useTreatment();
  const autoTool = useSettings((s) => s.autoTool);
  const rootRef = useRef(null);
  const envManifest = useEnvironmentManifest();

  // visitors have no shop to pick a room in: theirs is the evening one, so a face never stands before green
  const { admin } = useAdmin();
  const theme = themeById(previewTheme || (!admin && VISITOR_THEME) || profile?.equipped?.theme || DEFAULT_THEME);
  // on a phone the room is only the blurred background of a round (the admin's other screens show it whole)
  const light = PHONE && ROUND_SCREENS.has(screen);
  const env = envManifest?.environmentMap;
  const decorations = previewDecorations || profile?.equipped?.decorations || DEFAULT_DECORATIONS;

  const onReady = useCallback((r) => {
    if (!r) {
      // a round never starts on the face that just left. (Live keeps going while a face changes.)
      if (!ON_STAGE && !gameStore.getState().customer?.live) setCharacter({ root: null, ready: false });
      return;
    }
    rootRef.current = r;
    setCharacter({ root: r, ready: true, isPlaceholder: !!r.userData.isPlaceholder, error: null });
  }, []);
  const onStatus = useCallback((status) => setCharacter({ status }), []);
  const onError = useCallback((e) => setCharacter({ error: String(e?.message || e) }), []);

  const toolsReady = useGame((s) => s.toolsReady);

  // the round starts once the face and the tools are ready (the loading card shows until then)
  const inTreatment = screen === 'treatment' && root && toolsReady && customer && stage !== 'intro';

  return (
    <>
      <Lighting theme={theme} quality={q} envFile={env?.url ? assetUrl((PHONE && env.urlLite) || env.url) : null} />
      <SoftRoom on={screen === 'treatment' || screen === 'results'}>
        {envManifest?.room?.url ? (
          <RoomEnvironment manifest={envManifest} theme={theme} decorations={decorations} quality={graphics} light={light} />
        ) : (
          envManifest === null && <ClinicEnvironment theme={theme} decorations={decorations} quality={graphics} />
        )}
      </SoftRoom>
      <CharacterRig targetRef={rootRef} reduceMotion={reduceMotion} still={screen === 'treatment'}>
        <CharacterModel pick={face.current.pick} customerId={face.current.id}
          model={customer?.modelKey || 'head'} quality={graphics} shadows={q.shadows} onReady={onReady} onStatus={onStatus} onError={onError} />
        {inTreatment && (
          <TreatmentLayer
            key={`${customer.id}-${sessionKey}`}
            target={root}
            customer={customer}
            activeTool={activeTool}
            stage={stage}
            sandbox={customer?.sandbox || false}
            quality={graphics}
            toolLevels={profile?.toolUpgrades}
            free
            autoTool={autoTool}
            watch={watch}
            ref={layerRef}
            onEvent={onEvent}
          />
        )}
      </CharacterRig>
      <ToolWarmup ready={!!root} soft={screen === 'treatment' || screen === 'results'} quality={graphics} />
      <CameraController />
      <SnapshotBridge />
      <CalmShadows />
      <TouchLens />
    </>
  );
}

export default function GameCanvas() {
  const setting = useSettings((s) => s.graphics);
  // Auto starts from a guess for this device and steps down or up with the frame rate
  const [autoLevel, setAutoLevel] = useState(() => (guessQuality() === 'high' ? 'medium' : guessQuality()));
  const graphics = setting === 'auto' || !QUALITY[setting] ? autoLevel : setting;
  const q = QUALITY[graphics] || QUALITY.medium;
  const [dprScale, setDprScale] = useState(1);
  const dpr = [q.dpr[0], Math.max(q.dpr[0], q.dpr[1] * dprScale)];
  const step = (d) => setAutoLevel((l) => QUALITY_STEPS[Math.max(0, Math.min(QUALITY_STEPS.length - 1, QUALITY_STEPS.indexOf(l) + d))]);
  // After it had to get simpler three times it stays there: each change is a small hiccup of its own.
  // A stream page stops at Medium, because the streaming app needs the graphics chip too.
  const declines = useRef(0);
  const top = ON_STAGE ? 'medium' : 'high';
  useEffect(() => {
    effectiveGraphics.current = graphics;
  }, [graphics]);

  return (
    <Canvas
      className="game-canvas"
      shadows={{ type: THREE.PCFShadowMap }}
      dpr={dpr}
      camera={{ fov: 30, near: 0.01, far: 30, position: [0, 0.03, 0.6] }}
      gl={{ antialias: true, powerPreference: 'high-performance', alpha: false }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.NeutralToneMapping; // keeps skin peachy where a film curve turns it grey
        gl.toneMappingExposure = 1.05;
        gl.outputColorSpace = THREE.SRGBColorSpace;
        // a phone short of memory can drop the 3D picture: say so instead of showing a black screen
        gl.domElement.addEventListener('webglcontextlost', () => gl.domElement.isConnected && gameStore.setState({ graphicsLost: true }));
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <PerformanceMonitor
        bounds={(refresh) => (refresh > 90 ? [50, 90] : [45, 58])}
        onDecline={() => {
          // Loading is slow on any computer and says nothing about playing: three of these would keep the picture blurry for the whole stream
          if (!gameStore.getState().toolsReady) return;
          declines.current += 1;
          if (setting === 'auto' && dprScale <= 0.8 && autoLevel !== 'low') { step(-1); setDprScale(1); } else setDprScale((s) => Math.max(0.6, s - 0.15));
        }}
        onIncline={() => {
          if (declines.current >= 3) return;
          if (dprScale < 1) setDprScale((s) => Math.min(1, s + 0.1));
          else if (setting === 'auto' && autoLevel !== top) step(1);
        }}
      />
      <Suspense fallback={null}>
        <Scene graphics={graphics} />
      </Suspense>
    </Canvas>
  );
}
