// Listens to Social Stream Ninja (socialstream.ninja), a free app that reads the chat of
// TikTok, YouTube, Facebook and others, and turns its messages into Live events.
// In the app: Global settings > Mechanics, turn on "Enable remote API control of extension"
// and "Send chat messages to API server". Its messages come in on channel 4.

const KEY = 'poreperfect.live.session';
const BIG_GIFT = 1; // US dollars (the app counts 100 TikTok coins or 100 Facebook Stars as 1)

export const cleanSession = (text) => {
  const t = String(text || '').trim();
  const inLink = /[?&](?:session|s|id)=([\w-]+)/.exec(t); // a pasted link works too
  return (inLink ? inLink[1] : t).replace(/[^\w-]/g, '').slice(0, 80);
};
export function savedSession() {
  try {
    return localStorage.getItem(KEY) || '';
  } catch {
    return '';
  }
}
export function saveSession(id) {
  try {
    if (id) localStorage.setItem(KEY, id);
    else localStorage.removeItem(KEY);
  } catch {
    /* optional */
  }
}

const plain = (html) => String(html || '').replace(/<[^>]*>/g, ' ').replace(/&\w+;/g, ' ');

/** One message from the app as a Live event, or null when it means nothing to the game. */
export function readMessage(m) {
  if (!m || typeof m !== 'object' || !m.chatname) return null;
  const event = typeof m.event === 'string' ? m.event.toLowerCase() : m.event ? 'other' : '';
  const base = { name: plain(m.chatname), platform: String(m.type || ''), id: m.id ?? m.meta?.messageId ?? null };
  if (event === 'followed' || event === 'new_follower') return { ...base, kind: 'follow' };
  if (['subscribe', 'sponsorship', 'giftpurchase'].includes(event)) return { ...base, kind: 'member' };
  if (m.hasDonation || event === 'gift') {
    const usd = Number(m.donoValue);
    const dollars = Number.isFinite(usd) && m.donoValue !== '' && m.donoValue != null ? usd : guessDollars(m.hasDonation);
    return { ...base, kind: 'gift', size: dollars >= BIG_GIFT ? 'big' : 'small' };
  }
  if (!event && m.chatmessage) return { ...base, kind: 'comment', text: plain(m.chatmessage) };
  return null;
}

/** Only for messages that carry no dollar value. Unknown money counts as a small gift. */
function guessDollars(label) {
  const t = String(label || '');
  const n = parseFloat(t.replace(/[^\d.]/g, '')) || 0;
  if (/coin|star|jewel/i.test(t)) return n / 100;
  if (/₱|php/i.test(t)) return n / 60;
  return /^\s*(US)?\$|usd/i.test(t) ? n : 0;
}

/**
 * Stays connected until the returned function is called.
 * onState: 'connecting' | 'on' | 'retry'
 */
export function listenToChat(session, onEvent, onState) {
  let ws = null;
  let timer = 0;
  let tries = 0;
  let stopped = false;
  const gifts = new Map(); // a TikTok gift combo repeats its message with a growing count

  const take = (raw) => {
    let evt = null;
    try {
      evt = readMessage(JSON.parse(raw));
    } catch {
      return;
    }
    if (!evt) return;
    if (evt.id != null) {
      const key = `${evt.platform}:${evt.id}`;
      const had = gifts.get(key);
      if (had && !(had === 'small' && evt.size === 'big')) return;
      gifts.set(key, evt.size || 'seen');
      if (gifts.size > 800) gifts.delete(gifts.keys().next().value);
    }
    onEvent(evt);
  };
  const open = () => {
    onState(tries ? 'retry' : 'connecting');
    try {
      ws = new WebSocket(`wss://io.socialstream.ninja/join/${session}/4`);
    } catch {
      again();
      return;
    }
    ws.onopen = () => {
      tries = 0;
      onState('on');
    };
    ws.onmessage = (e) => take(e.data);
    ws.onclose = again;
  };
  const again = () => {
    if (stopped) return;
    tries += 1;
    onState('retry');
    clearTimeout(timer);
    timer = setTimeout(open, Math.min(20000, 1500 * tries));
  };
  open();
  return () => {
    stopped = true;
    clearTimeout(timer);
    if (ws) {
      ws.onclose = null;
      ws.close();
    }
  };
}
