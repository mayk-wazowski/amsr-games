// In-memory sliding-window rate limiter. Fine for one server process; with several
// processes put a shared store (for example Redis) behind the same interface.
export class RateLimiter {
  constructor({ windowMs, max }, clock = () => Date.now()) {
    this.windowMs = windowMs;
    this.max = max;
    this.clock = clock;
    this.hits = new Map();
  }

  _recent(key) {
    const now = this.clock();
    const list = (this.hits.get(key) || []).filter((t) => now - t < this.windowMs);
    if (list.length) this.hits.set(key, list);
    else this.hits.delete(key);
    return list;
  }

  /** Is the key already over its limit? (does not count a hit) */
  check(key) {
    const list = this._recent(key);
    if (list.length < this.max) return { allowed: true, retryAfterMs: 0 };
    return { allowed: false, retryAfterMs: Math.max(1000, this.windowMs - (this.clock() - list[0])) };
  }

  /** Counts a hit and says whether it was allowed. */
  hit(key) {
    const c = this.check(key);
    if (!c.allowed) return c;
    const list = this.hits.get(key) || [];
    list.push(this.clock());
    this.hits.set(key, list);
    return c;
  }

  reset(key) {
    this.hits.delete(key);
  }

  sweep() {
    for (const key of this.hits.keys()) this._recent(key);
  }
}
