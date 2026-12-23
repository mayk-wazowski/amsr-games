import { createStore } from './createStore.js';

// Live treatment state shared by the HUD (DOM) and the 3D TreatmentLayer.
export const treatmentStore = createStore({
  stage: 'intro', // intro | examine | prep | treat | clean | finish | done
  activeTool: null,
  sessionKey: 0, // bump to restart the layer
  onEvent: null,
});
export const useTreatment = treatmentStore.useStore;
