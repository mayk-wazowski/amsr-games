import { useEffect, useState } from 'react';
import { allFacts } from './streamer.js';
import { thanksTo } from './ending.js';

/** The end of a stream. It stays until the streamer stops sending, so it is calm and says everything at once. */
export default function Goodbye() {
  // a gift can still come in while this is on: its name joins the others
  const [f, setF] = useState(allFacts);
  useEffect(() => {
    const id = setInterval(() => setF(allFacts()), 1000);
    return () => clearInterval(id);
  }, []);
  const names = thanksTo(f.gifts);
  const { out = 0, longest } = f.tally || {};
  return (
    <div className="live-between live-bye" role="status">
      <strong>Thank you for popping with us!</strong>
      {f.countLine !== false && out >= 20 && (
        <p className="live-bye-count">
          <b>{out.toLocaleString('en-US')}</b> came out today
          {longest?.mm >= 3 && <small>The longest one: {longest.mm} mm{longest.by && `, from ${longest.by}`}</small>}
        </p>
      )}
      {names.length > 0 && (
        <p className="live-bye-gifts">
          Your gifts made this happen
          <b dir="auto">{names.join(', ')}</b>
        </p>
      )}
      <span>See you next time!</span>
    </div>
  );
}
