import { useEffect, useMemo, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { TopBar, CoinPill } from '../components/common.jsx';
import { useGame, go, toast, refreshProfile, gameStore } from '../app/gameStore.js';
import { progress, sfx } from '../app/modules.js';
import AdSlot from '../ads/AdSlot.jsx';
import { CLINIC_THEMES, DECORATIONS, DEFAULT_DECORATIONS } from '../game/scene/clinicThemes.js';

/** Clinic customization: preview a theme or decoration live in the 3D room, then buy and equip. */
export default function ClinicScreen() {
  const profile = useGame((s) => s.profile);
  const previewTheme = useGame((s) => s.previewTheme);
  const previewDecorations = useGame((s) => s.previewDecorations);
  const [items, setItems] = useState(null);
  const [busy, setBusy] = useState(null);
  const [tab, setTab] = useState('theme');

  const load = () =>
    Promise.resolve(progress.getShopItems()).then(
      (list) => setItems(list || []),
      () => setItems([])
    );
  useEffect(() => {
    load();
  }, [profile]);

  // Merge the 3D look (CORE) with prices and ownership (progression). Items without a shop entry are free.
  const merged = useMemo(() => {
    const byId = Object.fromEntries((items || []).map((i) => [i.id, i]));
    const owned = new Set(profile?.owned || []);
    const equipped = profile?.equipped || {};
    const make = (def, slot) => {
      const s = byId[def.id] || {};
      return {
        ...def,
        slot,
        name: s.name || def.name,
        desc: s.desc || def.desc,
        price: s.price ?? 0,
        unlockLevel: s.unlockLevel ?? 1,
        owned: s.owned ?? (owned.has(def.id) || !s.price),
        locked: s.locked ?? false,
        affordable: s.affordable ?? true,
        equipped: s.equipped ?? (slot === 'theme' ? equipped.theme === def.id : (equipped.decorations || DEFAULT_DECORATIONS).includes(def.id)),
      };
    };
    return { theme: CLINIC_THEMES.map((t) => make(t, 'theme')), decorations: DECORATIONS.map((d) => make(d, 'decorations')) };
  }, [items, profile]);

  const equippedDecos = profile?.equipped?.decorations || DEFAULT_DECORATIONS;
  const preview = (item) => {
    sfx(['ui_click']);
    if (item.slot === 'theme') gameStore.setState({ previewTheme: item.id });
    else {
      const base = previewDecorations || equippedDecos;
      gameStore.setState({ previewDecorations: base.includes(item.id) ? base.filter((d) => d !== item.id) : [...base, item.id] });
    }
  };

  const act = async (item) => {
    setBusy(item.id);
    try {
      if (!item.owned) {
        await progress.purchase(item.id);
        sfx(['purchase', 'coin']);
        toast(`Bought ${item.name}`, 'good');
        if (item.slot === 'theme') await progress.equip(item.id);
        else if (!equippedDecos.includes(item.id)) await progress.equip(item.id, 'on');
      } else if (item.slot === 'theme') {
        await progress.equip(item.id);
        toast(`${item.name} is now your clinic`, 'good');
      } else {
        await progress.equip(item.id, item.equipped ? 'off' : 'on');
      }
      await refreshProfile();
      gameStore.setState({ previewTheme: null, previewDecorations: null });
      load();
    } catch (e) {
      sfx(['ui_error']);
      toast(e?.message || 'That didn’t work.', 'bad', 3000);
    } finally {
      setBusy(null);
    }
  };

  const list = merged[tab];
  const isPreviewing = (item) => (item.slot === 'theme' ? previewTheme === item.id : previewDecorations?.includes(item.id) && !item.equipped);

  return (
    <div className="screen" style={{ background: 'linear-gradient(90deg, rgba(8,14,15,0.92) 0%, rgba(8,14,15,0.6) 40%, rgba(8,14,15,0) 65%)' }}>
      <div className="clinic-panel panel">
        <TopBar title="Clinic" onBack={() => go('menu')} showStats={false} right={<CoinPill value={profile?.coins ?? 0} />} />
        <p className="small muted" style={{ marginBottom: 12 }}>
          Tap an item to preview it in the room. Your changes save to your profile.
        </p>
        <div className="tabs">
          <button className={`btn ${tab === 'theme' ? 'btn-primary' : ''}`} onClick={() => setTab('theme')}>
            <Icon name="palette" size={16} /> Room themes
          </button>
          <button className={`btn ${tab === 'decorations' ? 'btn-primary' : ''}`} onClick={() => setTab('decorations')}>
            <Icon name="sparkle" size={16} /> Decorations
          </button>
        </div>
        <div className="col" style={{ gap: 10 }}>
          {list.map((item) => (
            <div key={item.id} className={`card clickable item-card ${isPreviewing(item) || item.equipped ? 'selected' : ''} ${item.locked ? 'locked' : ''}`} onClick={() => !item.locked && preview(item)}>
              <div className="row">
                {item.swatch && (
                  <div className="swatches">
                    {item.swatch.map((c) => (
                      <span key={c} style={{ background: c }} />
                    ))}
                  </div>
                )}
                <strong style={{ flex: 1 }}>{item.name}</strong>
                {item.equipped && <span className="chip mint">{item.slot === 'theme' ? 'In use' : 'Placed'}</span>}
              </div>
              <span className="small muted">{item.desc}</span>
              <div className="row">
                {item.locked ? (
                  <span className="chip">
                    <Icon name="lock" size={13} /> Level {item.unlockLevel}
                  </span>
                ) : item.owned ? (
                  <span className="chip">Owned</span>
                ) : (
                  <span className="price">● {item.price}</span>
                )}
                <span className="spacer" />
                {!item.locked && (
                  <button
                    className={`btn ${!item.owned ? 'btn-warm' : item.equipped && item.slot === 'theme' ? '' : 'btn-primary'}`}
                    disabled={busy === item.id || (item.equipped && item.slot === 'theme') || (!item.owned && !item.affordable)}
                    onClick={(e) => {
                      e.stopPropagation();
                      act(item);
                    }}
                  >
                    {!item.owned ? (item.affordable ? 'Buy' : 'Not enough coins') : item.slot === 'theme' ? (item.equipped ? 'In use' : 'Use') : item.equipped ? 'Remove' : 'Place'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
        <AdSlot placement="clinic" className="ad-spaced" />
      </div>
    </div>
  );
}
