// Tiny event bus for customer reactions: the HUD and TreatmentLayer call react(mood),
// CharacterRig animates the head (and blend shapes when the model has them).
const listeners = new Set();
export const reactions = {
  hold: false, // a strip lies on the face: no expression changes until it is off
  strain: 0, // 0..1, how much the treatment hurts right now: the face shows it (TreatmentController.feel)
  emit(mood, text) {
    listeners.forEach((l) => l(mood, text));
  },
  on(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};
