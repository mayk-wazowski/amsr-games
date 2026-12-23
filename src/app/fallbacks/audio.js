// Silent stand-in until the AUDIO thread's AudioManager exists.
export const fallbackAudio = {
  unlock() {},
  play() {},
  loop() {},
  stopLoop() {},
  stopAll() {},
  setVolume() {},
  mute() {},
};
