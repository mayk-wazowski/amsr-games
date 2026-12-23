// Treatment scoring. Forgiving on purpose: mistakes cost a little, finishing
// matters most, and sandbox play ignores the clock.

/**
 * @param {object} s
 * @param {number} s.completed  targets finished
 * @param {number} s.total      targets in the treatment
 * @param {number} s.mistakes   mistakes made (slips, too much pressure, scrubbing a sore spot...)
 * @param {number} s.quality    average extraction quality 0..1 (smoothness of each pull)
 * @param {number} s.timeMs     time spent in the treat stage
 * @param {number} s.parTimeSec comfortable time for this customer
 * @param {boolean} s.sandbox
 */
export function scoreTreatment({ completed = 0, total = 0, mistakes = 0, quality = 1, timeMs = 0, parTimeSec = 90, sandbox = false } = {}) {
  const completion = total > 0 ? Math.min(1, completed / total) : 1;
  const accuracy = clamp(0.35 + 0.65 * quality - mistakes * 0.06, 0.3, 1);
  const t = timeMs / 1000;
  const par = Math.max(20, parTimeSec || 90);
  const timeScore = sandbox ? 1 : clamp(1 - Math.max(0, t - par) / (par * 1.5), 0.25, 1);
  const raw = completion * 55 + accuracy * 27 + timeScore * 18 - Math.min(10, mistakes * 1.5);
  const score = Math.round(clamp(raw, 0, 100));
  const stars = completion < 0.5 ? (completion > 0 ? 1 : 0) : score >= 88 ? 3 : score >= 68 ? 2 : 1;
  return {
    score,
    stars,
    breakdown: {
      completion: round2(completion),
      accuracy: round2(accuracy),
      time: round2(timeScore),
      mistakes,
    },
  };
}

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}
function round2(v) {
  return Math.round(v * 100) / 100;
}
