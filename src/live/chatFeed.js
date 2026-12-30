// Listens to Social Stream Ninja (socialstream.ninja), a free app that reads the chat of
// TikTok, YouTube, Facebook and others, and turns its messages into Live events.
// In the app: Global settings > Mechanics, turn on "Enable remote API control of extension"
// and "Send chat messages to API server". Its messages come in on channel 4.
// It reads YouTube in two ways. From the open chat page (the usual one) a message has no account ID, only the viewer's
// @handle as the name. In its YouTube API mode, where the streamer signs in with Google, the channel ID comes along as `userid`.
// Likes are only shown beside the game, never rewarded. They need "Include individual likes in the event feed"
// (TikTok) and "Send platform like totals" (YouTube, in its API mode only, as are new subscribers). TikTok says who liked; YouTube gives only the total;
// Facebook sends nothing about likes or follows.

import { giftLevel, outranks } from './liveQueue.js';

const KEY = 'poreperfect.live.session';
const PAID = new Set(['superchat', 'supersticker', 'jeweldonation', 'donation', 'gift', 'cheer', 'thankyou']); // money, even when the amount is missing
const MEMBER = new Set(['sponsorship', 'resub', 'giftpurchase', 'subscription_gift', 'new_subscriber']); // paid memberships

/** The secret stream key from YouTube Studio, pasted by mistake: it must not go anywhere. */
export const isStreamKey = (text) => /^\w{4}(-\w{4}){3,4}$/.test(String(text || '').trim());

export const cleanSession = (text) => {
  const t = String(text || '').trim();
  if (isStreamKey(t)) return '';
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
const MOST = 8000; // letters read of one text: nobody reads more, and it would hold up the stream
// YouTube's emoji come as pictures with the emoji itself in "alt"; a channel's own emoji has only a code there and is left out
const EMOJI = /^<img\b.*?\balt="([\p{Extended_Pictographic}\p{Emoji_Modifier}\p{RI}\u200d\ufe0f]{1,20})"/iu;
/** Text without tags. "don&#39;t" reads "don't". What comes out is only ever shown as text, never as HTML. */
const plain = (html) =>
  String(html || '')
    .slice(0, MOST)
    .replace(/<[^>]*>/g, (tag) => EMOJI.exec(tag)?.[1] || ' ')
    .replace(/<img\b[^>]*$/i, '') // a picture cut in half by MOST
    .replace(/&(?:#(\d{1,6})|#x([\da-f]{1,5})|(\w+));/gi, (_, dec, hex, name) => {
      const code = dec ? Number(dec) : hex ? parseInt(hex, 16) : 0;
      return code ? (code <= 0x10ffff ? String.fromCodePoint(code) : ' ') : SIGNS[String(name).toLowerCase()] || ' ';
    });

// Chat helpers that write on YouTube too. The app marks bots only on Twitch and Kick, and those the streamer adds to its own list.
const BOTS = new Set(['nightbot', 'streamelements', 'streamlabs', 'streamlabschatbot', 'cloudbot', 'moobot', 'fossabot', 'wizebot', 'botrix', 'botrixoficial', 'sery_bot', 'restreambot', 'restreamio', 'mixitupbot', 'streamerbot', 'phantombot', 'soundalerts', 'kofistreambot', 'tangiabot', 'own3d', 'socialstreamninja'].map((n) => n.replace(/_/g, '')));
export const isBot = (m) => !!m.bot || [m.chatname, m.username].some((n) => BOTS.has(plain(n).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')));

/** One message from the app as a Live event, or null when it means nothing to the game. */
export function readMessage(m) {
  if (!m || typeof m !== 'object' || m.bot) return null;
  const event = typeof m.event === 'string' ? m.event.toLowerCase() : m.event ? 'other' : '';
  // somebody who gives without a name still gets what they paid for
  if (!m.chatname && !m.hasDonation && !PAID.has(event) && !MEMBER.has(event)) return null;
  const base = { name: plain(m.chatname), platform: String(m.type || '').replace(/^youtube.*/, 'youtube'), who: String(m.userid || m.meta?.channelId || ''), user: String(m.username || ''), id: onceKey(m) };
  if (event === 'liked' || event === 'like') return { ...base, kind: 'like' };
  if (event === 'followed' || event === 'new_follower') return { ...base, kind: 'follow' };
  // on YouTube subscribing is free, so it counts as a follow; paid members come as "sponsorship"
  if (event === 'subscribe') return { ...base, kind: base.platform === 'youtube' ? 'follow' : 'member' };
  // five or more memberships given away at once is worth a show of its own
  if (event === 'giftpurchase' && giftedCount(m) >= 5) return { ...base, kind: 'gift', size: giftLevel(giftedCount(m)), worth: 5 * giftedCount(m) };
  // joining, renewing or giving memberships away is paid; getting one as a gift ("giftredemption") is not
  if (MEMBER.has(event)) return { ...base, kind: 'member' };
  if (m.hasDonation || PAID.has(event)) return { ...base, kind: 'gift', size: giftLevel(dollarsOf(m)), worth: dollarsOf(m), ...(paidText(m.hasDonation) && { paid: paidText(m.hasDonation) }) };
  // a member's milestone message is an ordinary comment with a badge on it
  if ((!event || event === 'membermilestone' || event === 'membershiprenewal') && m.chatmessage && !isBot(m)) return { ...base, kind: 'comment', text: plain(m.chatmessage) };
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
  return id == null ? null : `${id}:${m.chatname || ''}`;
}
/** Is that only the app's own counting? The platform's message ID and a gift streak stay the same for good. */
const isCount = (m) => m.meta?.messageId == null && !m.meta?.tiktokGiftStreakId;

/** The number of likes in a YouTube total, or null when this message isn't one. */
export function likeTotal(m) {
  if (m?.event !== 'likes_update' || !String(m.type).startsWith('youtube') || m.meta === null || m.meta === '') return null;
  const n = Number(m.meta);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

/** How many people are watching on one platform right now, or null when this message doesn't say. */
export function viewerCount(m) {
  if (m?.event !== 'viewer_update' || !m.type || m.meta === null || m.meta === '') return null;
  const n = Number(m.meta);
  return Number.isInteger(n) && n >= 0 && n < 1e8 ? n : null;
}

// Rough US dollars for one of each, only to choose what a gift does. Money we don't know counts as a small gift.
const WORTH = [
  [/us\s?\$|\busd/i, 1],
  [/coins?|stars?|jewels?|\bbits?\b/i, 1 / 100],
  [/₱|php/i, 1 / 60],
  [/€|eur/i, 1.1],
  [/£|gbp/i, 1.25],
  [/(?:^|[^a-z])(ca|cad|au?|aud|nz|nzd|s|sg|sgd)\s?\$|\b(cad|aud|nzd|sgd)\b/i, 0.7],
  [/hk\s?\$|\bhkd\b/i, 0.128],
  [/nt\s?\$|\btwd\b/i, 0.031],
  [/mx\s?\$|\bmxn\b/i, 0.055],
  [/ars?\s?\$/i, 0.0007],
  [/uy\s?\$/i, 0.025],
  [/cl\s?\$/i, 0.00105],
  [/co\s?\$/i, 0.00025],
  [/r\s?\$|\bbrl\b/i, 0.18],
  [/¥|jpy|円/i, 1 / 150],
  [/₩|krw/i, 1 / 1400],
  [/₹|inr/i, 1 / 85],
  [/₫|vnd/i, 1 / 25000],
  [/฿|thb/i, 1 / 34],
  [/\brp|idr/i, 1 / 16000],
  [/\brm|myr/i, 1 / 4.5],
  // YouTube shows a Super Chat in the viewer's own money, most of it with its three letters
  [/₪/, 0.27], [/₺/, 0.025], [/₽/, 0.0125], [/₴/, 0.024], [/₦/, 0.00065], [/zł/i, 0.27], [/kč/i, 0.047], [/\bft\b/i, 0.003], [/\bkr\b/i, 0.1],
  ...Object.entries({ CHF: 1.2, PLN: 0.27, SEK: 0.105, NOK: 0.1, DKK: 0.155, CZK: 0.047, HUF: 0.003, RON: 0.23, BGN: 0.6, TRY: 0.025, ILS: 0.27, AED: 0.27, SAR: 0.27, QAR: 0.27, KWD: 3.2, BHD: 2.6, OMR: 2.6, JOD: 1.4, EGP: 0.02, MAD: 0.11, ZAR: 0.056, NGN: 0.00065, KES: 0.0077, GHS: 0.09, UGX: 0.00028, TZS: 0.0004, PKR: 0.0036, BDT: 0.0082, LKR: 0.0033, NPR: 0.0072, UAH: 0.024, RUB: 0.0125, BYN: 0.33, KZT: 0.0019, GEL: 0.37, RSD: 0.0099, ISK: 0.008, BAM: 0.6, MKD: 0.019, ARS: 0.0007, CLP: 0.00105, COP: 0.00025, PEN: 0.28, UYU: 0.025, BOB: 0.14, PYG: 0.00014, CRC: 0.002, GTQ: 0.13, HNL: 0.038, NIO: 0.027, DOP: 0.016, CNY: 0.14, RMB: 0.14 }).map(([code, usd]) => [new RegExp(`\\b${code}(?![a-z])`, 'i'), usd]),
  [/\$/, 1],
];

/** The amount as the platform wrote it ("$5.00", "₱250", "50 coins"), to show beside the name, or '' when it isn't plainly an amount. */
export const paidText = (label) => {
  const t = plain(label).trim().replace(/\s+/g, ' ').replace(/([.,]00)(?=\D*$)/, '');
  return /^(?:[A-Z]{0,3}\p{Sc}|[A-Z]{2,3})? ?\d[\d.,]{0,11}(?: ?(?:\p{Sc}|[A-Z]{3}|coins?|stars?|bits?|jewels?))?$/iu.test(t) ? t : '';
};

/** How many memberships were given away. The app says so in giftCount; without it, the message does: "gifted 5 memberships". */
const giftedCount = (m) => Number(m.giftCount ?? m.meta?.giftCount ?? m.meta?.count ?? /\b(\d{1,3})\b/.exec(plain(`${m.chatmessage || ''} ${m.subtitle || ''}`))?.[1]) || 1;

/** The number in "₱1,250.00", "1.250,00 €", "¥1,000" or "50 coins". */
function amount(label) {
  const t = (/\d[\d.,\s\u00a0\u202f]*/.exec(label) || [''])[0].replace(/[\s\u00a0\u202f]/g, '').replace(/[.,]+$/, '');
  const cents = (/\b(?:KWD|BHD|OMR|JOD|TND)(?![a-z])/i.test(label) ? /[.,]\d{1,3}$/ : /[.,]\d{1,2}$/).exec(t); // the last mark with one or two digits after it starts the cents
  const whole = (cents ? t.slice(0, cents.index) : t).replace(/[.,]/g, '');
  return Number(cents ? `${whole || 0}.${cents[0].slice(1)}` : whole) || 0;
}

/** What a gift is worth in dollars. The app's own number wins, unless it says 0 where the message shows an amount. */
export function dollarsOf(m) {
  const own = m.donoValue === '' || m.donoValue == null ? 0 : Number(m.donoValue);
  if (Number.isFinite(own) && own > 0) return own;
  const t = plain(m.hasDonation === true ? '' : m.hasDonation);
  const rate = WORTH.find(([sign]) => sign.test(t));
  return rate ? amount(t) * rate[1] : 0;
}

const RECENT = 'poreperfect.live.recent';
const SAME_CHAT = 5 * 60e3; // ms: longer ago, and the app may have started counting its messages again
const SEEN = 3000; // messages remembered, so one that is sent again counts once; gifts on their own, so a flood of comments can't push them out
const OPENS = 15000; // ms a new link gets to open: a browser would wait for minutes on a line that went away
const QUIET = 120000; // after this long without a word the link is checked

/** Money or a member, told from the raw text alone: these are the last to go when too many messages come at once. */
export const looksPaid = (raw) => /"hasDonation"\s*:\s*(?:"[^"]|true)|"event"\s*:\s*"[^"]*(?:gift|sponsor|super|jewel|donation|cheer|resub|subscriber|thank)/i.test(raw);

/** One link to the app's chat messages. */
export const chatLink = (session) => new WebSocket(`wss://io.socialstream.ninja/join/${session}/4`);

/**
 * Stays connected until the returned function is called. Its newStream() starts the like totals over, and its
 * catchUp(messages) takes in what the page around the game heard while the game started (ear.js). What was heard before
 * counts once: remember() writes down the newest messages, and the next link to the same chat knows them.
 * onState: 'connecting' | 'on' | 'retry'. When a link was dead without a word, 'retry' comes with the time it last surely worked.
 */
export function listenToChat(session, onEvent, onState, store = null) {
  let ws = null; // the link we listen to
  let spare = null; // a second one, being opened to check on a silent link
  let timer = 0;
  let slow = 0;
  let tries = 0;
  let stopped = false;
  let heard = Date.now();
  let patience = QUIET;
  const gifts = new Map(); // the messages that came in already; a TikTok gift combo repeats its message with a growing count
  const said = new Map(); // the same for comments
  const came = new Map(); // and when: the app counts from 1 again when it is opened again, so that number is only good for a while

  const likes = new Map(); // the likes each YouTube live has now
  let bare = []; // the newest messages that have no id of their own, as they came: catchUp() knows them by their text
  try {
    const was = JSON.parse(store?.getItem(RECENT) || 'null');
    if (was?.session === session && Date.now() - was.at < SAME_CHAT) {
      for (const [key, size] of was.seen) {
        (size === 'seen' ? said : gifts).set(key, size);
        came.set(key, was.at);
      }
      bare = was.bare.filter((raw) => typeof raw === 'string');
    }
  } catch {
    /* start empty */
  }

  const take = (raw) => {
    let evt = null;
    let count = false;
    try {
      const m = JSON.parse(raw);
      if (onceKey(m) == null || m.event === 'new_follower' || m.event === 'likes_update') bare = [...bare, raw].slice(-50);
      // several new YouTube subscribers can come as one message
      if (m?.event === 'new_follower' && Array.isArray(m.meta?.subscribers) && m.meta.subscribers.length > 1) {
        for (const s of m.meta.subscribers) {
          const name = typeof s === 'string' ? s : s?.title || s?.name || s?.chatname;
          if (name) onEvent({ kind: 'follow', name: plain(name), who: s?.channelId, platform: 'youtube' });
        }
        return;
      }
      const watching = viewerCount(m);
      if (watching !== null) {
        onEvent({ kind: 'viewers', platform: String(m.type).replace(/^youtube.*/, 'youtube'), total: watching });
        return;
      }
      const total = likeTotal(m);
      if (total !== null) {
        likes.set(String(m.videoid || m.sourceName || ''), total);
        onEvent({ kind: 'likesCounted', platform: 'youtube', total: [...likes.values()].reduce((a, b) => a + b, 0) });
      }
      evt = readMessage(m);
      count = !!evt && isCount(m);
    } catch {
      return;
    }
    if (!evt) return;
    if (evt.id != null) {
      const key = `${evt.platform}:${evt.id}${evt.kind === 'comment' ? `:${evt.text.slice(0, 60)}` : ''}`;
      const old = count && Date.now() - came.get(key) >= SAME_CHAT;
      const known = evt.kind === 'comment' ? said : gifts;
      const had = old ? undefined : known.get(key);
      if (had && !(evt.kind === 'gift' && outranks(evt.size, had))) return;
      known.delete(key); // newest last
      known.set(key, evt.kind === 'comment' ? 'seen' : evt.size || 'paid');
      came.set(key, Date.now());
      if (known.size > SEEN) {
        const [first] = known.keys();
        known.delete(first);
        came.delete(first);
      }
    }
    onEvent(evt);
  };
  const connect = () => chatLink(session);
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
    link.onclose = () => again();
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
    slow = setTimeout(() => link === ws && link.readyState === 0 && again(), OPENS);
    link.onopen = () => {
      clearTimeout(slow);
      tries = 0;
      heard = Date.now();
      onState('on');
    };
  };
  const again = (since) => {
    if (stopped) return;
    clearTimeout(slow);
    drop(spare);
    spare = null;
    drop(ws); // one that hangs must not come back later beside the next one
    tries += 1;
    onState('retry', since);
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
      again(heard);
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
  // the internet is back: not one second longer than needed, a gift sent now would be lost
  const back = () => {
    if (stopped) return;
    if (ws?.readyState === 1) patience = 0; // it may only look alive: checked at the next turn
    else if (tries) {
      clearTimeout(timer);
      clearTimeout(slow);
      drop(ws);
      open();
    }
  };
  globalThis.addEventListener?.('online', back);
  open();
  const stop = () => {
    stopped = true;
    globalThis.removeEventListener?.('online', back);
    clearInterval(watch);
    clearTimeout(timer);
    clearTimeout(slow);
    drop(spare);
    drop(ws);
  };
  stop.catchUp = (messages) => {
    const known = new Set(bare);
    for (const m of messages) {
      if (typeof m !== 'string' || known.has(m)) continue;
      if (likes.size && m.includes('"likes_update"')) continue; // an older total than the one we have
      take(m);
    }
  };
  stop.remember = () => {
    try {
      store?.setItem(RECENT, JSON.stringify({ at: Date.now(), session, seen: [...said, ...gifts], bare }));
    } catch {
      /* optional */
    }
  };
  stop.newStream = () => likes.clear();
  return stop;
}
