import { useState } from 'react';
import Icon from '../components/Icon.jsx';
import { TopBar, Toggle, Slider, Segmented, Modal } from '../components/common.jsx';
import { go, toast, refreshProfile } from '../app/gameStore.js';
import { useSettings, updateSettings, resetSettings, AUDIO_CATEGORIES } from '../app/settings.js';
import { progress, SoundSettingsPanel, moduleReport } from '../app/modules.js';
import { LessGoreRow, VibrationRow } from '../extras/Settings.jsx';
import { CREDITS } from '../app/credits.js';
import { toggleFullscreen } from './TreatmentScreen.jsx';
import { resetGuide } from './RoundGuide.jsx';

function Row({ label, sub, children, wide }) {
  return (
    <div className={`settings-row ${wide ? 'wide' : ''}`}>
      <div className="lbl">
        {label}
        {sub && <small>{sub}</small>}
      </div>
      <div className="ctl">{children}</div>
    </div>
  );
}

export default function SettingsScreen() {
  const s = useSettings();
  const [confirmReset, setConfirmReset] = useState(false);
  const report = moduleReport();

  return (
    <div className="screen dim">
      <div className="screen-body" style={{ maxWidth: 760 }}>
        <TopBar title="Settings" onBack={() => go('menu')} showStats={false} />

        <div className="panel pad settings-section">
          <h3 style={{ marginTop: 0 }}>Graphics</h3>
          <Row wide label="Quality" sub="Auto picks the best quality that stays smooth on this device. Changes apply at once.">
            <Segmented
              value={s.graphics}
              onChange={(v) => updateSettings({ graphics: v })}
              options={[
                { value: 'auto', label: 'Auto' },
                { value: 'low', label: 'Low' },
                { value: 'medium', label: 'Medium' },
                { value: 'high', label: 'High' },
              ]}
            />
          </Row>
          <Row label="Reduce motion" sub="Stops idle camera sway and softens animations.">
            <Toggle on={s.reduceMotion} onChange={(v) => updateSettings({ reduceMotion: v })} label="Reduce motion" />
          </Row>
          <Row label="Fullscreen">
            <button className="btn" onClick={toggleFullscreen}>
              <Icon name="fullscreen" size={16} /> Toggle
            </button>
          </Row>

          <h3>Sound</h3>
          {SoundSettingsPanel ? (
            <div style={{ padding: '8px 0' }}>
              <SoundSettingsPanel />
            </div>
          ) : (
            <>
              <Row label="Mute all">
                <Toggle on={s.muted} onChange={(v) => updateSettings({ muted: v })} label="Mute all" />
              </Row>
              <Row label="Music">
                <Toggle on={s.musicOn} onChange={(v) => updateSettings({ musicOn: v })} label="Music" />
              </Row>
              <Row label="Master volume">
                <Slider value={s.master} onChange={(v) => updateSettings({ master: v })} label="Master volume" />
              </Row>
              {AUDIO_CATEGORIES.map((c) => (
                <Row key={c.id} label={c.label}>
                  <Slider value={s.volumes[c.id]} onChange={(v) => updateSettings({ volumes: { ...s.volumes, [c.id]: v } })} label={c.label} />
                </Row>
              ))}
            </>
          )}

          <h3>Treatment screen</h3>
          <Row label="Minimal interface" sub="A slim progress bar instead of the full step list. Good for recording.">
            <Toggle on={s.hud === 'minimal'} onChange={(v) => updateSettings({ hud: v ? 'minimal' : 'full' })} label="Minimal interface" />
          </Row>
          <Row label="Show hints">
            <Toggle on={s.showHints} onChange={(v) => updateSettings({ showHints: v })} label="Show hints" />
          </Row>
          <Row label="Auto tool" sub="Press any case and the right tool is picked for you.">
            <Toggle on={s.autoTool} onChange={(v) => updateSettings({ autoTool: v })} label="Auto tool" />
          </Row>
          <div className="col" style={{ gap: 8, padding: '8px 0' }}>
            <LessGoreRow sub="No blood after a pop. Counts for all games" onChange={(v) => updateSettings({ blood: !v })} />
            <VibrationRow />
          </div>
          <Row label="Close-up bubble" sub="On touch screens, shows what is under your finger while you press.">
            <Toggle on={s.touchLens} onChange={(v) => updateSettings({ touchLens: v })} label="Close-up bubble" />
          </Row>
          <Row label="How to play" sub="Shows a short how-to in your next round.">
            <button
              className="btn"
              onClick={() => {
                resetGuide();
                toast('The guide will show in your next round.', 'good');
              }}
            >
              Show it
            </button>
          </Row>
          <Row label="Camera speed">
            <Slider value={s.cameraSpeed} min={0.4} max={2} step={0.05} onChange={(v) => updateSettings({ cameraSpeed: v })} label="Camera speed" />
          </Row>
          <p className="tiny muted" style={{ marginTop: 10 }}>
            Keys during a treatment: H hides the interface, F fullscreen, R resets the camera, N goes to the next case, 1 to 9 pick tools, Esc pauses.
          </p>

          <h3>Data</h3>
          <Row label="Reset settings">
            <button
              className="btn"
              onClick={() => {
                resetSettings();
                toast('Settings reset', 'good');
              }}
            >
              Reset
            </button>
          </Row>
          <Row label="Reset progress" sub="Clears coins, levels and unlocks for the guest save on this device.">
            <button className="btn btn-danger" onClick={() => setConfirmReset(true)}>
              Reset…
            </button>
          </Row>

          <h3>Credits</h3>
          <div className="col small" style={{ gap: 10, lineHeight: 1.5, paddingTop: 6 }}>
            {CREDITS.map((c) => (
              <p key={c.what}>
                <strong>{c.what}:</strong> <span className="muted">{c.text}</span>
              </p>
            ))}
            <p className="muted">
              Everything else (code, sounds, music, tools and room) was made for Pore Perfect. This is a fictional cosmetic game, not medical advice.
            </p>
            <p className="tiny muted">
              Build parts:{' '}
              {Object.entries(report)
                .map(([k, v]) => `${k} ${v ? '✓' : 'built-in'}`)
                .join(' · ')}
            </p>
          </div>
        </div>
      </div>
      {confirmReset && (
        <Modal title="Reset progress?" onClose={() => setConfirmReset(false)}>
          <div className="col" style={{ gap: 12 }}>
            <p className="small" style={{ lineHeight: 1.5 }}>
              This clears coins, XP, unlocks and clinic items for the save you're playing now. It can't be undone.
            </p>
            <button
              className="btn btn-danger"
              onClick={async () => {
                try {
                  await progress.resetProgress();
                  await refreshProfile();
                  toast('Progress reset', 'good');
                } catch (e) {
                  toast(e?.message || 'Could not reset.', 'bad');
                }
                setConfirmReset(false);
              }}
            >
              Reset progress
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
