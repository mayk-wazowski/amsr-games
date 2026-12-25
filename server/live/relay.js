// The link between the stream page (/stream) and the streamer's own page (/control), which can be in two
// different browsers, or in OBS. It runs inside the little server that Start Live starts (see vite.config.js).
//
//   GET  /live-link/ping                          is there a relay here?
//   GET  /live-link/listen?as=stage|control&id=   stays open and sends events
//   POST /live-link/say                           { as: 'stage', id, status } or { as: 'control', cmd }
//
// Only pages opened from this computer itself can use it. Nothing is written down: a command (it may hold the
// chat's session ID) goes straight through, and only each stream page's last status is kept while it is open.

const PATH = '/live-link/';
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/i;
const ID = /^[\w-]{4,40}$/;
const BIGGEST = 20000; // bytes in one message
const MOST = 12; // open links of one kind

/** Another website open in the same browser must not reach this, nor another device on the network. */
export function fromHere(headers) {
  if (!LOCAL.test(headers.host || '')) return false;
  const origin = headers.origin;
  if (origin !== undefined && origin !== `http://${headers.host}`) return false;
  const site = headers['sec-fetch-site'];
  return site === undefined || site === 'same-origin' || site === 'none';
}

export function createRelay({ every = 15000 } = {}) {
  const stages = new Map(); // id -> { res, status, since }
  const controls = new Map(); // id -> { res }

  const send = (res, data) => {
    try {
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    } catch {
      /* it is closing */
    }
  };
  const list = () => ({ stages: [...stages].map(([id, s]) => ({ id, since: s.since, seen: s.seen, status: s.status })) });
  const tellControls = () => {
    const now = list();
    for (const c of controls.values()) send(c.res, now);
  };
  // a link that died without a word is noticed by writing to it
  const alive = setInterval(() => {
    for (const x of [...stages.values(), ...controls.values()]) x.res.write(': still here\n\n');
  }, every);
  alive.unref?.();

  const json = (res, code, body) => {
    res.statusCode = code;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(body));
  };

  function listen(req, res, url) {
    const as = url.searchParams.get('as');
    const id = url.searchParams.get('id') || '';
    const group = as === 'stage' ? stages : as === 'control' ? controls : null;
    if (!group || !ID.test(id)) return json(res, 400, { error: 'bad link' });
    if (!group.has(id) && group.size >= MOST) return json(res, 429, { error: 'too many' });
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Accel-Buffering', 'no');
    res.write('retry: 2000\n\n');
    const old = group.get(id);
    const mine = { res, status: old?.status || null, since: old?.since || Date.now(), seen: Date.now() };
    group.set(id, mine);
    if (old) old.res.end(); // the same page linked again
    const gone = () => {
      if (group.get(id) !== mine) return;
      group.delete(id);
      if (group === stages) tellControls();
    };
    res.on('close', gone);
    res.on('error', gone);
    if (group === controls) send(res, list());
    else tellControls();
    return undefined;
  }

  function say(req, res) {
    if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return json(res, 415, { error: 'json only' });
    let raw = '';
    let over = false;
    req.setEncoding('utf8');
    req.on('data', (part) => {
      if (over) return;
      raw += part;
      if (raw.length > BIGGEST) {
        over = true;
        raw = '';
        json(res, 413, { error: 'too long' });
      }
    });
    req.on('end', () => {
      if (over) return;
      let m;
      try {
        m = JSON.parse(raw);
      } catch {
        m = null;
      }
      if (m?.as === 'stage' && stages.has(m.id) && m.status && typeof m.status === 'object') {
        Object.assign(stages.get(m.id), { status: m.status, seen: Date.now() });
        tellControls();
        json(res, 200, { ok: true });
      } else if (m?.as === 'stage') json(res, 409, { error: 'not linked' });
      else if (m?.as === 'control' && typeof m.cmd?.do === 'string') {
        for (const s of stages.values()) send(s.res, { cmd: m.cmd });
        json(res, 200, { heard: stages.size });
      } else json(res, 400, { error: 'bad message' });
    });
    return undefined;
  }

  /** Answers its own addresses and leaves everything else to `next`. */
  const handler = (req, res, next) => {
    if (!req.url?.startsWith(PATH)) return next();
    if (!fromHere(req.headers)) return json(res, 403, { error: 'only from this computer' });
    const url = new URL(req.url, 'http://localhost');
    const what = `${req.method} ${url.pathname.slice(PATH.length)}`;
    if (what === 'GET ping') return json(res, 200, { relay: true });
    if (what === 'GET listen') return listen(req, res, url);
    if (what === 'POST say') return say(req, res);
    return json(res, 404, { error: 'not here' });
  };
  handler.close = () => {
    clearInterval(alive);
    for (const x of [...stages.values(), ...controls.values()]) x.res.end();
  };
  return handler;
}

/** For vite.config.js: the relay beside the game, in Start Live and while developing. */
export const liveRelay = () => ({
  name: 'live-relay',
  configureServer: (server) => void server.middlewares.use(createRelay()),
  configurePreviewServer: (server) => void server.middlewares.use(createRelay()),
});
