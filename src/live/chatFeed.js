// Listens to Social Stream Ninja (socialstream.ninja), a free app that reads the chat of
// TikTok, YouTube, Facebook and others, and turns its messages into Live events.
// In the app: Global settings > Mechanics, turn on "Enable remote API control of extension"
// and "Send chat messages to API server". Its messages come in on channel 4.
// Likes also need "Include individual likes in the event feed" (TikTok) and
// "Send platform like totals" (YouTube). TikTok says who liked; YouTube gives only the total,
// where each account can count once; Facebook sends nothing about likes or follows.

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
  const base = { name: plain(m.chatname), platform: String(m.type || '').replace(/^youtube.*/, 'youtube'), who: String(m.userid || m.meta?.channelId || m.chatname), id: m.id ?? m.meta?.messageId ?? null };
  if (event === 'liked' || event === 'like') return { ...base, kind: 'like' };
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

/** How many likes a YouTube total grew by. The first total is where we start; taking a like back and giving it again adds nothing. */
export function newLikes(m, totals) {
  if (m?.event !== 'likes_update' || !String(m.type).startsWith('youtube')) return 0;
  const n = Number(m.meta);
  if (!Number.isInteger(n) || n < 0) return 0;
  const key = String(m.videoid || m.sourceName || '');
  const top = totals.get(key);
  if (top === undefined || n > top) totals.set(key, n);
  return top === undefined ? 0 : Math.max(0, n - top);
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
  let heard = Date.now();
  let quiet = false; // reconnecting a link that went silent, without telling the screen
  const gifts = new Map(); // a TikTok gift combo repeats its message with a growing count

  const totals = new Map(); // the most likes seen on each YouTube live

  const take = (raw) => {
    let evt = null;
    try {
      const m = JSON.parse(raw);
      // several new YouTube subscribers can come as one message
      if (m?.event === 'new_follower' && Array.isArray(m.meta?.subscribers) && m.meta.subscribers.length > 1) {
        for (const s of m.meta.subscribers.slice(0, 20)) {
          const name = typeof s === 'string' ? s : s?.title || s?.name || s?.chatname;
          if (name) onEvent({ kind: 'follow', name: plain(name), who: s?.channelId, platform: 'youtube' });
        }
        return;
      }
      const had = totals.size;
      const fresh = newLikes(m, totals);
      if (totals.size > had) onEvent({ kind: 'likesCounted', platform: 'youtube' });
      // `counted`: these come from a total that already counts each account once
      for (let i = 0; i < Math.min(fresh, 50); i++) onEvent({ kind: 'like', name: 'A YouTube viewer', platform: 'youtube', counted: true });
      evt = readMessage(m);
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
    if (!quiet) onState(tries ? 'retry' : 'connecting');
    try {
      ws = new WebSocket(`wss://io.socialstream.ninja/join/${session}/4`);
    } catch {
      again();
      return;
    }
    ws.onopen = () => {
      tries = 0;
      quiet = false;
      heard = Date.now();
      onState('on');
    };
    ws.onmessage = (e) => {
      heard = Date.now();
      take(e.data);
    };
    ws.onclose = again;
  };
  const again = () => {
    if (stopped) return;
    tries += 1;
    if (!quiet || tries > 1) {
      quiet = false;
      onState('retry');
    }
    clearTimeout(timer);
    timer = setTimeout(open, Math.min(20000, 1500 * tries));
  };
  // A link can stall and still look open. After 2 minutes with nothing from it, open it again quietly.
  const watch = setInterval(() => {
    if (stopped || !ws || ws.readyState !== 1 || Date.now() - heard < 120000) return;
    quiet = true;
    ws.close();
  }, 15000);
  open();
  return () => {
    stopped = true;
    clearInterval(watch);
    clearTimeout(timer);
    if (ws) {
      ws.onclose = null;
      ws.close();
    }
  };
}
