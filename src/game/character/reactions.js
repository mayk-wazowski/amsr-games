// Tiny event bus for customer reactions: the HUD and TreatmentLayer call react(mood),
// CharacterRig animates the head (and blend shapes when the model has them).
const listeners = new Set();
export const reactions = {
  emit(mood, text) {
    listeners.forEach((l) => l(mood, text));
  },
  on(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};
