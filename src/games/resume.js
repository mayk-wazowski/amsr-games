// Remembers an unfinished visit in Ear and Smile Perfect, so that a phone taking the graphics away
// (or reloading the page) doesn't throw it out. It lives as long as the tab does, half an hour at most.
const FRESH = 30 * 60e3;

export function resumeBox(key, store = () => window.sessionStorage) {
  return {
    /** Keeps the visit. The before and after pictures are the big part: without room for them, the rest still counts. */
    save(visit) {
      const put = (v) => store().setItem(key, JSON.stringify({ ...v, at: Date.now() }));
      try {
        put(visit);
      } catch {
        try {
          put({ ...visit, results: visit.results?.map((r) => ({ ...r, photos: null })) });
        } catch {
          /* optional */
        }
      }
    },
    /** The visit to carry on with, or null. `ok` checks that it still makes sense in this version. */
    read(ok = () => true) {
      try {
        const v = JSON.parse(store().getItem(key));
        return v && Date.now() - v.at < FRESH && ok(v) ? v : null;
      } catch {
        return null;
      }
    },
    clear() {
      try {
        store().removeItem(key);
      } catch {
        /* optional */
      }
    },
  };
}
