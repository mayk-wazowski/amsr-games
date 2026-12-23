import { useEffect, useState } from 'react';
import { loadCharacters, suggestedCharacter } from '../game/character/characters.js';
import { useGame, gameStore } from '../app/gameStore.js';
import { sfx } from '../app/modules.js';
import { OUTFIT_EVENTS, holidayFor, setOutfitChoice, useOutfitChoice } from '../game/character/outfits.js';
import RewardedButton from '../ads/RewardedButton.jsx';
import { h5Ready } from '../ads/config.js';
import { progress } from '../app/modules.js';
import { refreshProfile, toast } from '../app/gameStore.js';

/** The pick lasts for this customer's session; a new customer starts with their suggested face. */
export function chooseCharacter(id, customerId = null) {
  gameStore.setState({ characterId: id, characterFor: customerId });
}

/** Lets the player choose which face the customer has. Works with one face and grows as heads are added. */
export default function CharacterPicker({ defaultId = 'head', customerId = null, compact = false }) {
  const [list, setList] = useState(null);
  const [suggested, setSuggested] = useState(null);
  const current = useGame((s) => (s.characterFor === customerId || s.customer?.id === customerId ? s.characterId : null)) || suggested || defaultId;
  useEffect(() => {
    loadCharacters().then(setList, () => setList([]));
  }, []);
  useEffect(() => {
    suggestedCharacter(customerId).then(setSuggested, () => setSuggested(null));
  }, [customerId]);
  if (!list) return null;
  if (!list.length) return <span className="tiny muted">Using the placeholder face until a realistic head is added.</span>;
  return (
    <div className="col" style={{ gap: 8 }}>
      {!compact && (
        <span className="tiny muted" style={{ fontWeight: 800 }}>
          Customer look
        </span>
      )}
      <div className="row" style={{ gap: 8, overflowX: 'auto', paddingBottom: 4, touchAction: 'pan-x' }}>
        {list.map((c, i) => {
          const on = current === c.id || (!list.some((x) => x.id === current) && i === 0);
          return (
            <button
              key={c.id}
              className={`card clickable ${on ? 'selected' : ''}`}
              style={{ padding: 6, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, width: 84, flex: 'none' }}
              onClick={() => {
                sfx(['ui_click']);
                chooseCharacter(c.id, customerId);
              }}
              title={c.look ? `${c.name} · ${c.look}` : c.name}
            >
              {c.portrait ? (
                <img src={c.portrait} alt="" style={{ width: 64, height: 64, borderRadius: 12, objectFit: 'cover', background: 'rgba(255,255,255,0.05)' }} />
              ) : (
                <span style={{ width: 38, height: 38, borderRadius: 10, display: 'grid', placeItems: 'center', background: 'rgba(246,184,159,0.18)', color: 'var(--peach)', fontWeight: 800 }}>
                  {i + 1}
                </span>
              )}
              <span className="tiny" style={{ fontWeight: 600, textAlign: 'center', lineHeight: 1.25, maxHeight: 28, overflow: 'hidden' }}>
                {c.name}
              </span>
            </button>
          );
        })}
      </div>
      {list.length === 1 && <span className="tiny muted">More faces appear here as they are added to the game.</span>}
      <OutfitChips />
    </div>
  );
}

function OutfitChips() {
  const choice = useOutfitChoice();
  const profile = useGame((s) => s.profile);
  const today = holidayFor();
  const todayName = OUTFIT_EVENTS.find((e) => e.id === today)?.name;
  // With rewarded ads on, holiday outfits out of season can be tried for a day by watching an ad.
  // If no ad is available, the outfit is simply free, so nobody is ever stuck.
  const gate = h5Ready('rewardedOutfitTrial') && !!progress.claimAdReward && !((profile?.outfitTrialUntil || 0) > Date.now());
  const [asking, setAsking] = useState(null);
  const [freeNow, setFreeNow] = useState(false);
  useEffect(() => {
    if (!asking) return undefined;
    const t = setTimeout(() => setFreeNow(true), 8000);
    return () => clearTimeout(t);
  }, [asking]);
  const locked = (id) => gate && !freeNow && OUTFIT_EVENTS.some((e) => e.id === id) && id !== today;
  const opts = [
    { id: 'auto', label: todayName ? `Auto (${todayName})` : 'Auto' },
    { id: 'none', label: 'Everyday' },
    ...OUTFIT_EVENTS.map((e) => ({ id: e.id, label: e.name })),
  ];
  return (
    <div className="col" style={{ gap: 6 }}>
      <div className="row wrap" style={{ gap: 6 }}>
        <span className="tiny muted" style={{ fontWeight: 800, marginRight: 4 }}>
          Outfit
        </span>
        {opts.map((o) => (
          <button
            key={o.id}
            className={`chip outfit-chip ${choice === o.id ? 'mint' : ''}`}
            aria-pressed={choice === o.id}
            onClick={() => {
              sfx(['ui_click']);
              if (locked(o.id)) return setAsking(o.id);
              setOutfitChoice(o.id);
            }}
          >
            {locked(o.id) ? '🔒 ' : ''}
            {o.label}
          </button>
        ))}
      </div>
      {asking && locked(asking) && (
        <RewardedButton
          placement="rewardedOutfitTrial"
          name="outfit-trial"
          label="Watch an ad to try every holiday outfit for a day"
          className="btn btn-warm btn-block"
          onReward={async () => {
            try {
              await progress.claimAdReward('outfitTrial');
              await refreshProfile();
              setOutfitChoice(asking);
              setAsking(null);
              toast('Holiday outfits unlocked for 24 hours', 'good');
            } catch (e) {
              toast(e?.message || 'Could not unlock the outfits.', 'bad');
            }
          }}
        />
      )}
    </div>
  );
}
