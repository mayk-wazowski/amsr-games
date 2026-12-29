const q = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
/** True inside the streaming page (/stream), where viewers see everything. */
export const ON_STAGE = q.has('stage');
/** The tall page for phones (/stream/tall): the page around the game shows its name, so the customer's name leaves. */
export const ON_TALL = q.get('stage') === 'tall';
/**
 * On a phone YouTube lays its own chat and buttons over a tall live: about the lower third, and the right edge down there.
 * So the face is drawn this much of the picture higher up, and what viewers have to read stands above it.
 */
export const LIFT = ON_TALL ? 0.12 : 0;
/** What fullscreen makes bigger: on the stream page the whole page, not the game alone, so viewers keep what is beside it. */
export const wholePage = () => (ON_STAGE ? window.parent.document : document);

const DRAWN_FOR = 432; // px: the game's width in the window Start Live opens, which its buttons and messages are drawn for
/** How much larger they have to be in a bigger window (a 1080 x 1920 one in OBS, say), so they stay readable on a phone. */
export const stageZoom = (width) => (ON_STAGE ? Math.max(1, Math.round((width / DRAWN_FOR) * 100) / 100) : 1);

// Between the game (an iframe on the stream page) and the page around it: signs of life one way, the streamer's
// buttons the other way. Only the two of them listen to each other, and only on the same address.
const BEAT = 'pore-perfect-beat';
const DO = 'pore-perfect-do';
const post = (to, data) => to?.postMessage(data, window.location.origin);
const hear = (type, from, take) => {
  const on = (e) => {
    if (e.origin === window.location.origin && e.data?.type === type && e.source && e.source === from()) take(e.data);
  };
  window.addEventListener('message', on);
  return () => window.removeEventListener('message', on);
};

export const sendBeat = (beat) => window.parent !== window && post(window.parent, { type: BEAT, beat });
export const onOrder = (take) => hear(DO, () => window.parent, (d) => take(d.cmd));
export const onBeat = (frame, take) => hear(BEAT, () => frame()?.contentWindow, (d) => take(d.beat));
export const sendOrder = (frame, cmd) => post(frame()?.contentWindow, { type: DO, cmd });
