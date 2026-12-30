// Which voice set each face uses (CORE). AUDIO names voiced takes <id>_<voice>,
// e.g. react_wince_f1: f1 younger feminine, f2 older feminine, m1 younger
// masculine, m2 older masculine (src/game/audio/voices.js). Matched to the name
// each face shows (Maya, Aiko, Lena f1; Rose, Celeste f2; Dev, Theo, Kai, Jordan,
// Blaze m1; Marcus m2).
export const VOICES = {
  head: 'm1', // Kai
  customer_f01: 'f2', // Celeste
  customer_f03: 'f1', // Aiko
  customer_f05: 'f2', // Rose
  customer_f11: 'f1', // Maya
  customer_f12: 'f1', // Lena
  customer_m04: 'm1', // Jordan
  customer_m05: 'm2', // Marcus
  customer_m09: 'm1', // Theo
  customer_m10: 'm1', // Dev
  customer_m12: 'm1', // Blaze
  customer_back: 'f1',
};

export function voiceFor(id, entry) {
  if (entry?.voice) return entry.voice;
  if (VOICES[id]) return VOICES[id];
  if (/(^|_)f\d/i.test(id || '') || /woman|female/i.test(entry?.label || '')) return 'f1';
  return 'm1';
}
