// A page's end of the relay in the Start Live server (server/live/relay.js): the stream page and the streamer's
// page find each other through it, also from two different browsers. It links again by itself for as long as the page is open.
const BASE = '/live-link/';
const AGAIN = 2500;

/**
 * as: 'stage' | 'control'. onEvent(data) gets what the relay sends; onState('on' | 'off' | 'none') how the link is
 * ('none': this server has no relay). Returns { say(body), stop() }; say resolves to the answer, or null when it didn't arrive.
 */
export function joinRelay({ as, onEvent, onState = () => {} }) {
  const id = `${as}-${Math.random().toString(36).slice(2, 12)}`;
  let source = null;
  let timer = 0;
  let stopped = false;
  let state = '';
  const now = (next) => {
    if (stopped || next === state) return;
    state = next;
    onState(next);
  };
  const again = () => {
    source?.close();
    source = null;
    clearTimeout(timer);
    if (!stopped) timer = setTimeout(open, AGAIN);
  };
  async function open() {
    let there = null; // null: no answer at all
    try {
      const res = await fetch(`${BASE}ping`, { cache: 'no-store' });
      there = (await res.json().catch(() => null))?.relay === true;
    } catch {
      /* the server is down */
    }
    if (stopped) return;
    if (!there) {
      now(there === null ? 'off' : 'none');
      again();
      return;
    }
    source = new EventSource(`${BASE}listen?as=${as}&id=${id}`);
    source.onopen = () => now('on');
    source.onmessage = (e) => {
      let data;
      try {
        data = JSON.parse(e.data);
      } catch {
        return;
      }
      onEvent(data);
    };
    source.onerror = () => {
      now('off');
      again();
    };
  }
  open();
  return {
    async say(body) {
      try {
        const res = await fetch(`${BASE}say`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ as, id, ...body }) });
        return res.ok ? await res.json() : null;
      } catch {
        return null;
      }
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
      source?.close();
    },
  };
}
