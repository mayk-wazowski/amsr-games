import { createStore } from './createStore.js';

// Live treatment state shared by the HUD (DOM) and the 3D TreatmentLayer.
export const treatmentStore = createStore({
  stage: 'intro', // intro | examine | prep | treat | clean | finish | done
  activeTool: null,
  sessionKey: 0, // bump to restart the layer
  onEvent: null,
  watch: false, // "Just watch": the game plays itself
  between: null, // on the stream page: 'break', 'face' or 'bye' while the round waits (src/live/StageLink.jsx)
});
// The mounted 3D layer (nextCase, shiftClock, setAutoTool); null outside a round.
export const layerRef = { current: null };
export const useTreatment = treatmentStore.useStore;
