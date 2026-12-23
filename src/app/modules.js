// Joins the parts other teams build (treatment, audio, data, progression).
// import.meta.glob means a missing file never breaks the build: CORE falls
// back to a small built-in version until the real module exists.
import * as fallbackData from './fallbacks/data.js';
import * as fallbackProgress from './fallbacks/progress.js';
import * as fallbackAuth from './fallbacks/auth.js';
import { fallbackAudio } from './fallbacks/audio.js';
import FallbackTreatmentLayer from '../game/scene/FallbackTreatmentLayer.jsx';

const pick = (globResult) => {
  const mods = Object.values(globResult);
  return mods.length ? mods[0] : null;
};

const treatmentMod = pick(import.meta.glob('../game/treatment/TreatmentLayer.jsx', { eager: true }));
const audioMod = pick(import.meta.glob('../game/audio/AudioManager.js', { eager: true }));
const soundsMod = pick(import.meta.glob('../game/audio/sounds.js', { eager: true }));
const soundPanelMod = pick(import.meta.glob('../game/audio/SoundSettings.jsx', { eager: true }));
const toolsMod = pick(import.meta.glob('../game/data/tools.js', { eager: true }));
const customersMod = pick(import.meta.glob('../game/data/customers.js', { eager: true }));
const blemishMod = pick(import.meta.glob('../game/data/blemishTypes.js', { eager: true }));
const progressMod = pick(import.meta.glob('../services/progress.js', { eager: true }));
const authMod = pick(import.meta.glob('../services/auth.js', { eager: true }));

export const TreatmentLayer = treatmentMod?.default || treatmentMod?.TreatmentLayer || FallbackTreatmentLayer;
export const usingFallbackTreatment = TreatmentLayer === FallbackTreatmentLayer;

export const audio = audioMod?.audio || audioMod?.default || fallbackAudio;
export const usingFallbackAudio = audio === fallbackAudio;
export const SOUNDS = soundsMod?.SOUNDS || soundsMod?.default || {};
/** AUDIO's own settings panel (it saves its own settings). null when audio isn't built in. */
export const SoundSettingsPanel = soundPanelMod?.default || null;

/** Plays a sound id if it exists; tries alternates in order. Never throws. */
export function sfx(ids, opts) {
  const list = Array.isArray(ids) ? ids : [ids];
  for (const id of list) {
    if (!id) continue;
    const known = !Object.keys(SOUNDS).length || id in SOUNDS || (Array.isArray(SOUNDS) && SOUNDS.some((s) => s.id === id));
    if (!known) continue;
    try {
      audio.play(id, { variation: true, ...opts });
    } catch (e) {
      /* audio is optional */
    }
    return;
  }
}

export const TOOLS = toolsMod?.TOOLS || toolsMod?.default || fallbackData.TOOLS;
export const CUSTOMERS = customersMod?.CUSTOMERS || customersMod?.default || fallbackData.CUSTOMERS;
export const BLEMISH_TYPES = blemishMod?.BLEMISH_TYPES || blemishMod?.default || fallbackData.BLEMISH_TYPES;

// Progression: use the real module's functions, fill gaps with the local fallback.
const P = progressMod || {};
export const progress = {
  loadProfile: P.loadProfile || fallbackProgress.loadProfile,
  saveTreatmentResult: P.saveTreatmentResult || fallbackProgress.saveTreatmentResult,
  getShopItems: P.getShopItems || fallbackProgress.getShopItems,
  purchase: P.purchase || fallbackProgress.purchase,
  equip: P.equip || fallbackProgress.equip,
  getDailyChallenge: P.getDailyChallenge || fallbackProgress.getDailyChallenge,
  getAchievements: P.getAchievements || fallbackProgress.getAchievements,
  getHistory: P.getHistory || fallbackProgress.getHistory,
  getLeaderboard: P.getLeaderboard || null,
  saveSettings: P.saveSettings || fallbackProgress.saveSettings,
  resetProgress: P.resetProgress || fallbackProgress.resetProgress,
  subscribe: P.subscribe || P.onProfileChange || null,
  startTreatment: P.startTreatment || (async () => ({ treatmentId: null, local: true })),
  getWeeklyEvent: P.getWeeklyEvent || (async () => null),
  claimDaily: P.claimDaily || null,
  claimEvent: P.claimEvent || null,
  upgradeTool: P.upgradeTool || null,
  getTools: P.getTools || null,
  syncNow: P.syncNow || null,
};
export const usingFallbackProgress = !progressMod;

const A = authMod || {};
export const auth = {
  register: A.register || fallbackAuth.register,
  login: A.login || fallbackAuth.login,
  logout: A.logout || fallbackAuth.logout,
  getSession: A.getSession || A.currentUser || fallbackAuth.getSession,
  recover: A.recover || A.recoverWithCode || null,
  serverStatus: A.serverStatus || A.checkServer || fallbackAuth.serverStatus,
  checkSignUp: A.checkSignUp || null,
  checkUsername: A.checkUsername || null,
  onAuthChange: A.onAuthChange || null,
  changePassword: A.changePassword || null,
  regenerateRecoveryCodes: A.regenerateRecoveryCodes || null,
  remainingRecoveryCodes: A.remainingRecoveryCodes || null,
  deleteAccount: A.deleteAccount || null,
};
export const usingFallbackAuth = !authMod;

export const moduleReport = () => ({
  treatment: !usingFallbackTreatment,
  audio: !usingFallbackAudio,
  tools: !!toolsMod,
  customers: !!customersMod,
  progress: !usingFallbackProgress,
  auth: !usingFallbackAuth,
});

const hasSound = (id) =>
  !!id && (Array.isArray(SOUNDS) ? SOUNDS.some((s) => s.id === id) : !Object.keys(SOUNDS).length || id in SOUNDS);

/** Starts the first known looping sound id from the list. Returns the id used. */
export function loopSfx(ids, opts) {
  for (const id of ids) {
    if (!hasSound(id)) continue;
    try {
      audio.loop(id, opts);
    } catch {
      /* optional */
    }
    return id;
  }
  return null;
}

export function stopLoopSfx(id) {
  if (!id) return;
  try {
    audio.stopLoop(id);
  } catch {
    /* optional */
  }
}
