// A phone on a weak connection drops a download now and then. The game's own files are asked for again before
// anything on screen gives up on them. Only plain downloads from /assets/; everything else goes through untouched.
const WAITS = [500, 1500, 3500];

/** fetch, with more tries for the game's own files. wait(ms): for tests. */
export function steady(fetch, wait = (ms) => new Promise((r) => setTimeout(r, ms))) {
  return async (input, init) => {
    const url = String(input?.url ?? input);
    const method = init?.method || input?.method || 'GET';
    if (method !== 'GET' || !/(^|\/)assets\//.test(url.split(/[?#]/)[0]) || /^(blob|data):/.test(url)) return fetch(input, init);
    for (let i = 0; ; i++) {
      const last = i >= WAITS.length;
      try {
        const r = await fetch(input?.clone ? input.clone() : input, init);
        if (r.ok && r.body) {
          const body = await r.arrayBuffer(); // a line that drops half way throws here, and the file is asked for again
          return new Response(body, { status: r.status, statusText: r.statusText, headers: r.headers });
        }
        if (last || r.status < 500) return r;
      } catch (e) {
        if (last || e?.name === 'AbortError' || (init?.signal ?? input?.signal)?.aborted) throw e;
      }
      await wait(WAITS[i]);
    }
  };
}

export function steadyFiles() {
  if (typeof window.fetch === 'function') window.fetch = steady(window.fetch.bind(window));
}
