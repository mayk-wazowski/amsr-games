import { useEffect, useRef, useState } from 'react';
import { CAN_SHARE, saveCard } from './picture.js';

/** The button that saves or shares the before and after. card(): what saveCard takes, asked for when it is pressed. */
export default function SavePicture({ card, className = '', onClick }) {
  const [say, setSay] = useState(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const go = async () => {
    onClick?.();
    setSay('Making the picture…');
    const how = await saveCard(card()).catch(() => 'failed');
    if (!live.current) return;
    setSay({ saved: 'Picture saved', failed: 'That didn’t work. Try again' }[how] || null);
    setTimeout(() => live.current && setSay(null), 2600);
  };
  return (
    <button type="button" className={className} onClick={go} disabled={say === 'Making the picture…'} aria-live="polite">
      {say || (CAN_SHARE ? 'Share the before and after' : 'Save the before and after')}
    </button>
  );
}
