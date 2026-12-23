/**
 * Reaction voice sets and the suggested set for each customer.
 *   f1 = younger feminine, f2 = older feminine, m1 = younger masculine, m2 = older masculine.
 * Play with audio.react(mood, voice), e.g. audio.react('ouch', voiceFor(customer)).
 * Moods: relief, content, approve, happy, wince, breath, ouch (sensitive spot: eyes, lips), annoyed (repeated pokes).
 */
export const VOICE_SETS = {
  f1: 'Younger feminine (higher, light, breathy)',
  f2: 'Older feminine (warmer, a little lower)',
  m1: 'Younger masculine',
  m2: 'Older masculine (deeper, slightly gravelly)',
};

// Chosen from each customer's age and the pronouns in customers.js.
// Jordan and Blaze have no pronouns in the data yet: set theirs to match how the game presents them.
export const SUGGESTED_VOICES = {
  maya: 'f1',
  dev: 'm1',
  'grandma-rose': 'f2',
  jordan: null,
  aiko: 'f1',
  marcus: 'm2',
  lena: 'f1',
  theo: 'm1',
  sofia: 'f2',
  kai: 'm1',
  blaze: null,
  celeste: 'f2',
};

/** Voice set for a customer: its own `voice` field first, then the suggestion, then f1. */
export function voiceFor(customer) {
  if (!customer) return 'f1';
  return customer.voice || SUGGESTED_VOICES[customer.id] || 'f1';
}
