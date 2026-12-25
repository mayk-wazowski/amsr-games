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

const SIGNS = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
/** Text without tags. "don&#39;t" reads "don't". What comes out is only ever shown as text, never as HTML. */
const plain = (html) =>
  String(html || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:#(\d{1,6})|#x([\da-f]{1,5})|(\w+));/gi, (_, dec, hex, name) => {
      const code = dec ? Number(dec) : hex ? parseInt(hex, 16) : 0;
      return code ? (code <= 0x10ffff ? String.fromCodePoint(code) : ' ') : SIGNS[String(name).toLowerCase()] || ' ';
    });

/** One message from the app as a Live event, or null when it means nothing to the game. */
export function readMessage(m) {
  if (!m || typeof m !== 'object' || !m.chatname || m.bot) return null;
  const event = typeof m.event === 'string' ? m.event.toLowerCase() : m.event ? 'other' : '';
  const base = { name: plain(m.chatname), platform: String(m.type || '').replace(/^youtube.*/, 'youtube'), who: String(m.userid || m.meta?.channelId || ''), id: onceKey(m) };
  if (event === 'liked' || event === 'like') return { ...base, kind: 'like' };
  if (event === 'followed' || event === 'new_follower') return { ...base, kind: 'follow' };
  // on YouTube subscribing is free, so it counts as a follow; paid members come as "sponsorship"
  if (event === 'subscribe') return base.platform === 'youtube' ? { ...base, kind: 'follow' } : { ...base, kind: 'member', sub: true };
  // joining, renewing or giving memberships away is paid; getting one as a gift ("giftredemption") is not
  if (['sponsorship', 'resub', 'giftpurchase', 'subscription_gift', 'new_subscriber'].includes(event)) return { ...base, kind: 'member', sub: base.platform !== 'youtube' || undefined };
  if (m.hasDonation || event === 'gift') {
    const usd = Number(m.donoValue);
    const dollars = Number.isFinite(usd) && m.donoValue !== '' && m.donoValue != null ? usd : guessDollars(m.hasDonation);
    return { ...base, kind: 'gift', size: dollars >= BIG_GIFT ? 'big' : 'small' };
  }
  // a member's milestone message is an ordinary comment with a badge on it
  if ((!event || event === 'membermilestone') && m.chatmessage) return { ...base, kind: 'comment', text: plain(m.chatmessage) };
  return null;
}

/**
 * What makes a message the same one sent again. The app counts its messages from 1 each time it starts,
 * so the number alone would make a new viewer look like an old message after a restart: the name goes with it.
 * A TikTok gift sent many times in a row is one gift that keeps growing, with a new number each time.
 */
function onceKey(m) {
  const streak = m.meta?.tiktokGiftStreakId;
  if (streak) return `streak:${streak}`;
  const id = m.meta?.messageId ?? m.id;
  return id == null ? null : `${id}:${m.chatname}`;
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
  if (/coin|star|jewel|bits?\b/i.test(t)) return n / 100;
  if (/₱|php/i.test(t)) return n / 60;
  if (/^\s*(CA|A|AU|NZ|S|SG)\$|€|£/i.test(t)) return n * 0.8;
  return /^\s*(US)?\$|usd/i.test(t) ? n : 0;
}

const QUIET = 120000; // after this long without a word the link is checked

/**
 * Stays connected until the returned function is called. Its newStream() starts the like totals over.
 * onState: 'connecting' | 'on' | 'retry'
 */
export function listenToChat(session, onEvent, onState) {
  let ws = null; // the link we listen to
  let spare = null; // a second one, being opened to check on a silent link
  let timer = 0;
  let tries = 0;
  let stopped = false;
  let heard = Date.now();
  let patience = QUIET;
  const gifts = new Map(); // a TikTok gift combo repeats its message with a growing count

  const totals = new Map(); // the most likes seen on each YouTube live
  const shown = new Map(); // the likes each one has now

  const take = (raw) => {
    let evt = null;
    try {
      const m = JSON.parse(raw);
      // several new YouTube subscribers can come as one message
      if (m?.event === 'new_follower' && Array.isArray(m.meta?.subscribers) && m.meta.subscribers.length > 1) {
        for (const s of m.meta.subscribers) {
          const name = typeof s === 'string' ? s : s?.title || s?.name || s?.chatname;
          if (name) onEvent({ kind: 'follow', name: plain(name), who: s?.channelId, platform: 'youtube' });
        }
        return;
      }
      const fresh = newLikes(m, totals);
      if (totals.size && m?.event === 'likes_update') {
        const video = String(m.videoid || m.sourceName || '');
        if (totals.has(video) && Number.isInteger(Number(m.meta)) && Number(m.meta) >= 0) shown.set(video, Number(m.meta));
        onEvent({ kind: 'likesCounted', platform: 'youtube', total: [...shown.values()].reduce((a, b) => a + b, 0) });
      }
      // `counted`: these come from a total that already counts each account once
      if (fresh) onEvent({ kind: 'like', name: 'A YouTube viewer', platform: 'youtube', counted: true, count: fresh });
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
  const connect = () => new WebSocket(`wss://io.socialstream.ninja/join/${session}/4`);
  const drop = (link) => {
    if (!link) return;
    link.onopen = link.onmessage = link.onclose = null;
    link.close();
  };
  const listen = (link) => {
    ws = link;
    heard = Date.now();
    link.onmessage = (e) => {
      heard = Date.now();
      patience = QUIET;
      take(e.data);
    };
    link.onclose = again;
  };
  const open = () => {
    onState(tries ? 'retry' : 'connecting');
    let link;
    try {
      link = connect();
    } catch {
      again();
      return;
    }
    listen(link);
    link.onopen = () => {
      tries = 0;
      heard = Date.now();
      onState('on');
    };
  };
  const again = () => {
    if (stopped) return;
    drop(spare);
    spare = null;
    tries += 1;
    onState('retry');
    clearTimeout(timer);
    timer = setTimeout(open, Math.min(20000, 1500 * tries));
  };
  // A link can stall and still look open, and a calm chat looks just the same. So when nothing came for a
  // while, a second link is opened beside it and takes over once it works: a healthy link loses no message.
  // The calmer the chat, the longer until the next check.
  const watch = setInterval(() => {
    if (stopped || !ws || ws.readyState !== 1 || Date.now() - heard < patience) return;
    if (spare) {
      // the second one didn't open in time: the connection itself is down
      const old = ws;
      drop(old);
      again();
      return;
    }
    try {
      spare = connect();
    } catch {
      return;
    }
    const link = spare;
    link.onopen = () => {
      const old = ws;
      spare = null;
      listen(link);
      drop(old);
      patience = Math.min(600000, patience * 2);
    };
    link.onclose = () => {
      if (spare === link) spare = null;
    };
  }, 15000);
  open();
  const stop = () => {
    stopped = true;
    clearInterval(watch);
    clearTimeout(timer);
    drop(spare);
    drop(ws);
  };
  stop.newStream = () => {
    totals.clear();
    shown.clear();
  };
  return stop;
}
