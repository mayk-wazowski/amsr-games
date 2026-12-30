// What the streamer's page says: one headline that names the most important thing, and the short list to look at
// before going live. Plain rules, in everyday words. `relay` is the link's state (see link.js), `stages` the open
// stream pages with their last status (see Stage.jsx and StageLink.jsx).
import { isStreamKey } from './chatFeed.js';

const WHY = {
  graphics: 'It lost its picture',
  stopped: 'It stopped',
  start: 'It didn’t open',
  stuck: 'It got stuck',
  slow: 'It took too long to open',
  face: 'The face didn’t load',
  asked: 'You restarted it',
};
const QUIET = 10 * 60; // seconds without a word from the chat before it is worth a look

/** "12 seconds", "3 minutes" */
export function ago(seconds) {
  if (seconds < 60) return seconds < 5 ? 'just now' : `${seconds} seconds ago`;
  const m = Math.round(seconds / 60);
  if (m < 60) return m === 1 ? '1 minute ago' : `${m} minutes ago`;
  const h = Math.round(m / 60);
  return h === 1 ? '1 hour ago' : `${h} hours ago`;
}

const FROZEN = 10; // seconds without a sign from an open stream page (it tells how it is every 2)
const LINKING = 5; // seconds after linking in which the stream page may still be on its way

/** Open, but it stopped talking: the whole page hangs, so it can't start itself again. */
export const frozen = (stage, now) => !!stage?.status && now - stage.seen > FROZEN * 1000;

/** The stream page to show: the one that runs, or the newest. One that hangs still says it runs, so with `now` it comes last. */
export const mainStage = (stages, now = 0) => stages.find((s) => s.status?.state === 'ok' && !(now && frozen(s, now))) || stages[stages.length - 1] || null;

/** Does this look like a session ID, or a link that holds one? */
export function sessionLooksRight(text) {
  const t = String(text || '').trim();
  if (/[?&](?:session|s|id)=[\w-]{4,}/.test(t)) return true;
  return !isStreamKey(t) && /^[\w-]{5,80}$/.test(t);
}

/** A button that switches something, or asks "are you sure?": a double click counts as one press. */
export const once = (press) => (e) => {
  if (!(e?.detail > 1)) press(e);
};

/** Real comments come in, and not one of them says whose account it is. */
const noAccounts = (s) => s.told?.none > 0 && !s.told.id && !s.told.handle && !s.told.other;

/** How the game tells viewers apart right now, in one line: { tone, text }. */
export function whoIsWho(s) {
  const t = s?.told;
  if (!t || !(t.id || t.handle || t.other || t.none)) return { tone: 'wait', text: 'Not known yet. It shows here after the first comment.' };
  if (t.id && t.handle) return { tone: 'bad', text: 'YouTube comes in two ways at once, with channel IDs and with @handles. Keep only one of the two open in Social Stream Ninja, or a comment can count twice.' };
  if (t.id) return { tone: 'ok', text: 'By YouTube channel ID, the surest way.' };
  if (t.handle) return { tone: 'ok', text: 'By YouTube @handle. That works: each handle belongs to one channel.' };
  if (t.other) return { tone: 'ok', text: 'By account ID.' };
  return s.byName ? { tone: 'wait', text: 'By name only. Others can copy a name.' } : { tone: 'bad', text: 'Not at all: comments come without an account.' };
}

/** { tone: 'ok' | 'wait' | 'bad', title, help, open?: true }. `linkedAt`: when this page found Start Live. */
export function headline({ relay, stages, now = 0, linkedAt = -Infinity }) {
  if (relay === 'none') return { tone: 'bad', title: 'This page works with Start Live', help: 'Double-click Start Live in the game’s folder, then open this page at localhost:4173/control.' };
  if (relay === 'off') return { tone: 'bad', title: 'Start Live isn’t answering', help: 'Keep the stream page as it is, it goes on by itself. Look at the Start Live window: if it closed, double-click Start Live again.' };
  if (relay !== 'on') return { tone: 'wait', title: 'One moment…', help: '' };
  const stage = mainStage(stages, now);
  if (!stage && now - linkedAt < LINKING * 1000) return { tone: 'wait', title: 'One moment…', help: '' };
  if (!stage) return { tone: 'bad', title: 'The stream page isn’t open', help: 'Viewers who were waiting keep their place for 15 minutes.', open: true };
  if (frozen(stage, now)) return { tone: 'bad', title: 'The stream page hangs', help: 'If the picture stands still too, close that window and open it again here. The waiting line is saved.', open: true };
  const s = stage.status;
  if (!s) return { tone: 'wait', title: 'The stream page is opening', help: '' };
  if (s.state === 'down') return { tone: 'bad', title: 'The game is starting again', help: `${WHY[s.why] || 'It stopped'}. Viewers see “Back in a moment”, and the waiting line is safe.` };
  if (s.ending === 'bye') return { tone: 'ok', title: 'The goodbye is on. You can stop the stream now', help: 'The steps are below. Nothing gets lost when you close everything.' };
  if (s.state !== 'ok') return { tone: 'wait', title: 'The game is getting ready', help: 'The first start can take a minute.' };
  if (stages.length > 1) return { tone: 'bad', title: 'The stream page is open twice', help: 'Close one of them, or viewers’ pimples go to both.' };
  if (s.fps === 0) return { tone: 'bad', title: 'The picture stands still', help: 'Is the stream window minimized or on another desktop? Bring it back to the front once.' };
  if (s.linked && s.chat === 'connecting') return { tone: 'wait', title: 'Linking the chat…', help: 'If this stays, check your internet.' };
  if (s.linked && s.chat !== 'on') return { tone: 'bad', title: 'The chat link dropped', help: 'It tries again by itself. If this stays, check your internet and that Social Stream Ninja is open.' };
  if (s.ending) return { tone: 'wait', title: 'Your stream is ending', help: 'The line is closed. The last ones are popped, then viewers see the goodbye.' };
  if (s.sound === 'waiting') return { tone: 'bad', title: 'The sound hasn’t started', help: 'Click once on the game in the stream window.' };
  if (s.between === 'break') return { tone: 'wait', title: 'You’re on a break', help: 'Viewers see “Back in a moment”. Their pimples wait in line.' };
  if (!s.linked) return { tone: 'wait', title: 'The game runs, the chat isn’t linked yet', help: 'Link it below, or try things out with pretend viewers first.' };
  if (s.heard == null) return { tone: 'wait', title: 'Now test your chat', help: 'Type hello in your own chat. If nothing comes in, your chat isn’t open in Social Stream Ninja, a setting there is off, or the session ID is wrong.' };
  if (noAccounts(s) && !s.byName) return { tone: 'bad', title: 'Commands can’t work: comments come without an account', help: 'They have no channel ID and no @handle, so the game can’t tell viewers apart. Update Social Stream Ninja, or use its YouTube API mode. In a hurry, turn on “Let viewers in by name” below.' };
  if (s.sound === 'off' || s.volume === 0) return { tone: 'wait', title: 'The sound is off', help: 'Everything else is running. Turn it on below, under Settings.' };
  // the link itself stays open when Social Stream Ninja or its chat window is closed
  if (s.heard > QUIET) return { tone: 'wait', title: `Nothing from the chat for ${Math.round(s.heard / 60)} minutes`, help: 'Maybe nobody is typing. To be sure, type hello in your own chat. If it doesn’t come in, open Social Stream Ninja and your chat in it again.' };
  return { tone: 'ok', title: 'Everything is running', help: '' };
}

/** The list for before going live: { id, label, state: 'ok' | 'wait' | 'bad', text } */
export function checklist({ relay, stages, now = 0 }) {
  const stage = relay === 'on' ? mainStage(stages, now) : null;
  const s = stage?.status;
  const hangs = frozen(stage, now);
  const up = s?.state === 'ok' && !hangs;
  const row = (id, label, state, text) => ({ id, label, state, text });
  const out = [];
  if (!stage) out.push(row('page', 'Stream page', 'bad', 'Not open'));
  else if (stages.length > 1) out.push(row('page', 'Stream page', 'bad', `Open ${stages.length} times`));
  else out.push(row('page', 'Stream page', 'ok', s?.tall ? 'Open, tall' : 'Open, wide'));

  if (hangs) out.push(row('game', 'Game', 'bad', 'No sign of life'));
  else if (!s) out.push(row('game', 'Game', 'wait', '–'));
  else if (!up) out.push(row('game', 'Game', s.state === 'down' ? 'bad' : 'wait', s.state === 'down' ? 'Starting again' : 'Getting ready'));
  else if (s.fps == null) out.push(row('game', 'Game', 'ok', 'Running'));
  else if (s.fps === 0) out.push(row('game', 'Game', 'bad', 'Standing still'));
  else out.push(row('game', 'Game', s.fps < 24 ? 'wait' : 'ok', s.fps < 24 ? `Slow, ${s.fps} pictures a second` : 'Smooth'));

  if (!up) out.push(row('sound', 'Sound', 'wait', '–'));
  else if (s.sound === 'waiting') out.push(row('sound', 'Sound', 'bad', 'Click once on the game'));
  else if (s.sound === 'off' || !s.volume) out.push(row('sound', 'Sound', 'wait', 'Off'));
  else out.push(row('sound', 'Sound', 'ok', `On, ${s.volume}%`));

  if (!up) out.push(row('chat', 'Chat', 'wait', '–'));
  else if (!s.linked) out.push(row('chat', 'Chat', 'wait', 'Not linked'));
  else if (s.chat !== 'on') out.push(s.chat === 'connecting' ? row('chat', 'Chat', 'wait', 'Linking…') : row('chat', 'Chat', 'bad', 'Trying again…'));
  else if (s.heard == null) out.push(row('chat', 'Chat', 'wait', 'Linked, nothing came in yet'));
  else out.push(row('chat', 'Chat', s.heard > QUIET ? 'wait' : 'ok', `Last heard ${ago(s.heard)}`));
  return out;
}

/** One line about the last restart, or ''. */
export function lastTrouble(stage, now = Date.now()) {
  const s = stage?.status;
  if (!s?.at || s.why === 'asked' || !s.restarts) return '';
  return `${WHY[s.why] || 'It stopped'} and started again by itself, ${ago(Math.max(0, Math.round((now - s.at) / 1000)))}.`;
}

/** "3:10 AM", in the streamer's own time. */
export const clock = (at) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/**
 * When gifts can have been missed: while the chat link was down, and in the seconds the game started again.
 * Newest first, three at most, nothing older than `since` (what the streamer already looked at).
 */
export function missedTimes(stage, since = 0, now = Date.now()) {
  const s = stage?.status;
  if (!s?.linked) return [];
  // the link comes back 1.5 seconds after a drop at the earliest: a gift sent in that moment is missed too
  const down = (g) => {
    if (!g.to) return `The chat link is down since ${clock(g.from)}.`;
    if (clock(g.from) !== clock(g.to)) return `The chat link was down from ${clock(g.from)} to ${clock(g.to)}.`;
    return `The chat link was down for ${Math.max(2, Math.round((g.to - g.from) / 1000))} seconds at ${clock(g.from)}.`;
  };
  const out = (s.gaps || []).filter((g) => g?.from && !(g.to && g.to - g.from < 1000)).map((g) => ({ at: g.to || now, open: !g.to, text: down(g) }));
  // a restart in which the stream page itself listened to the chat missed nothing (ear.js)
  if (s.at && s.restarts && !s.complete) out.push({ at: s.at, open: false, text: `The game started again at ${clock(s.at)}.` });
  return out.filter((x) => x.open || x.at > since).sort((a, b) => b.at - a.at).slice(0, 3);
}
