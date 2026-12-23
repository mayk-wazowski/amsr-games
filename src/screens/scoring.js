// Display score. Rewards themselves are decided by the progression service
// (and checked by the server when it runs); this only explains the result.
export function computeScore({ completed = 0, total = 1, mistakes = 0, timeMs = 0, difficulty = 1, sandbox = false }) {
  const t = Math.max(1, total);
  const completion = Math.min(1, completed / t);
  const accuracy = t / (t + mistakes);
  const parMs = (25 + t * 18 + difficulty * 10) * 1000;
  const timeFactor = sandbox ? 1 : Math.max(0, Math.min(1, 1.5 - timeMs / parMs));
  const parts = {
    completion: Math.round(completion * 60),
    accuracy: Math.round(accuracy * 25),
    time: Math.round(timeFactor * 15),
  };
  const score = Math.max(0, Math.min(100, parts.completion + parts.accuracy + parts.time));
  const stars = score >= 90 ? 3 : score >= 70 ? 2 : score >= 40 ? 1 : 0;
  return {
    score,
    stars,
    accuracy: Math.round(accuracy * 100) / 100,
    breakdown: [
      { label: 'Blemishes cleared', value: `${completed}/${t}`, points: parts.completion, max: 60 },
      { label: 'Accuracy', value: `${Math.round(accuracy * 100)}%`, points: parts.accuracy, max: 25 },
      { label: sandbox ? 'Time (Freeplay, untimed)' : 'Time', value: formatMs(timeMs), points: parts.time, max: 15 },
    ],
  };
}

export const formatMs = (ms) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export const medalFor = (stars) => (stars >= 3 ? 'gold' : stars === 2 ? 'silver' : stars === 1 ? 'bronze' : null);
