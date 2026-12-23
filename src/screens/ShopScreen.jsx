import { Fragment, useEffect, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { TopBar } from '../components/common.jsx';
import { useGame, go, toast, refreshProfile } from '../app/gameStore.js';
import { TOOLS, progress, sfx } from '../app/modules.js';
import AdSlot from '../ads/AdSlot.jsx';
import RewardedButton from '../ads/RewardedButton.jsx';
import { useToolIcons } from '../app/toolIcons.js';

const STAGE_LABEL = { prep: 'Preparation', treat: 'Treatment', clean: 'Cleaning', finish: 'Finishing' };

export default function ShopScreen() {
  const profile = useGame((s) => s.profile);
  const icons = useToolIcons();
  const [tools, setTools] = useState(null);
  const [busy, setBusy] = useState(null);

  const load = () => {
    if (!progress.getTools) return setTools([]);
    Promise.resolve(progress.getTools()).then(
      (t) => setTools(t || []),
      () => setTools([])
    );
  };
  useEffect(load, [profile]);

  const upgrade = async (id) => {
    setBusy(id);
    try {
      await progress.upgradeTool(id);
      sfx(['purchase', 'level_up', 'coin']);
      toast('Tool upgraded', 'good');
      await refreshProfile();
      load();
    } catch (e) {
      sfx(['ui_error']);
      toast(e?.message || 'Could not upgrade that tool.', 'bad', 3000);
    } finally {
      setBusy(null);
    }
  };

  const info = (id) => (tools || []).find((t) => t.id === id) || null;
  // the free upgrade from a rewarded ad goes to the least upgraded tool the player has
  const freeTarget = TOOLS.filter((t) => t.upgrades && (profile?.level || 1) >= (t.unlockLevel || 1))
    .map((t) => ({ t, lvl: profile?.toolUpgrades?.[t.id] || 0 }))
    .filter((x) => x.lvl < 3)
    .sort((a, b) => a.lvl - b.lvl)[0]?.t;

  return (
    <div className="screen dim">
      <div className="screen-body">
        <TopBar title="Shop" onBack={() => go('menu')} />
        <AdSlot placement="shop" className="ad-spaced" />
        <div className="row wrap" style={{ marginBottom: 16 }}>
          <span className="small muted" style={{ flex: 1 }}>
            Upgraded tools work faster and are more forgiving. Coins come from treatments, daily challenges and achievements.
          </span>
          {freeTarget && progress.claimAdReward && (
            <RewardedButton
              placement="rewardedToolUpgrade"
              name="free-tool-upgrade"
              label={`Watch an ad: free ${freeTarget.name} upgrade`}
              onReward={async () => {
                try {
                  await progress.claimAdReward('toolUpgrade', freeTarget.id);
                  sfx(['purchase', 'level_up']);
                  toast(`${freeTarget.name} upgraded for free`, 'good');
                  await refreshProfile();
                  load();
                } catch (e) {
                  toast(e?.message || 'Could not add the upgrade.', 'bad');
                }
              }}
            />
          )}
          <button className="btn" onClick={() => go('clinic')}>
            <Icon name="palette" size={16} /> Clinic decor
          </button>
        </div>
        <div className="grid">
          {TOOLS.map((t, i) => {
            const v = info(t.id);
            const unlocked = v ? v.unlocked : (profile?.level || 1) >= (t.unlockLevel || 1);
            const lvl = v?.upgradeLevel ?? 1;
            const max = v?.maxUpgrade ?? 1;
            const next = v?.nextUpgrade;
            const canUpgrade = v?.upgradable && next && unlocked;
            return (
              <Fragment key={t.id}>
              {i === Math.ceil(TOOLS.length / 2) && <AdSlot placement="shopMiddle" className="ad-spaced ad-row" />}
              <div className={`card item-card ${unlocked ? '' : 'locked'}`}>
                <div className="row">
                  <span
                    style={{ width: 56, height: 56, borderRadius: 16, display: 'grid', placeItems: 'center', background: 'rgba(255,255,255,0.06)', fontSize: 28, flex: 'none' }}
                  >
                    {icons[t.id] ? <img src={icons[t.id]} alt="" style={{ width: 44, height: 44, objectFit: 'contain' }} /> : t.icon}
                  </span>
                  <div className="col" style={{ gap: 3, flex: 1 }}>
                    <strong>{t.name}</strong>
                    <span className="tiny muted">{STAGE_LABEL[t.stage] || 'Treatment'} tool</span>
                  </div>
                  {unlocked ? <span className="chip mint">{v?.modifiers?.label || (lvl ? `Level ${lvl}` : 'Standard')}</span> : <span className="chip"><Icon name="lock" size={12} /> Level {v?.unlockLevel ?? t.unlockLevel}</span>}
                </div>
                <span className="small muted" style={{ lineHeight: 1.45 }}>
                  {t.hint || t.desc}
                </span>
                {v?.upgradable && (
                  <div className="col" style={{ gap: 6 }}>
                    <div className="row tiny muted" style={{ justifyContent: 'space-between' }}>
                      <span>Upgrade level</span>
                      <span>
                        {lvl} / {max}
                      </span>
                    </div>
                    <div className="progress">
                      <span style={{ width: `${(lvl / Math.max(1, max)) * 100}%` }} />
                    </div>
                    {v.modifiers && (
                      <span className="tiny muted">
                        {Math.round(((v.modifiers.speed ?? 1) - 1) * 100) > 0
                          ? `${Math.round(((v.modifiers.speed ?? 1) - 1) * 100)}% faster · ${Math.round((v.modifiers.forgiveness ?? 0) * 100)}% more forgiving`
                          : 'Standard speed and forgiveness'}
                      </span>
                    )}
                  </div>
                )}
                {canUpgrade ? (
                  <button className="btn btn-warm" disabled={busy === t.id || (profile?.coins ?? 0) < next.cost} onClick={() => upgrade(t.id)}>
                    {(profile?.coins ?? 0) < next.cost
                      ? `Need ${next.cost - (profile?.coins ?? 0)} more coins`
                      : `Upgrade to ${next.label || `level ${next.level}`} · ${next.cost} coins`}
                  </button>
                ) : v?.upgradable && unlocked ? (
                  <span className="chip gold" style={{ justifyContent: 'center', padding: 10 }}>
                    Fully upgraded
                  </span>
                ) : null}
              </div>
              </Fragment>
            );
          })}
        </div>
        <AdSlot placement="shopBottom" className="ad-spaced" />
      </div>
    </div>
  );
}
