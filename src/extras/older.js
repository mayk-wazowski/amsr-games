// Rounded boxes on a canvas for browsers that don't have them yet (Safari before 16). Loaded first.
for (const C of [globalThis.CanvasRenderingContext2D, globalThis.Path2D]) {
  if (C && !C.prototype.roundRect) {
    C.prototype.roundRect = function roundRect(x, y, w, h, r) {
      const q = Math.min(Number(Array.isArray(r) ? r[0] : r) || 0, w / 2, h / 2);
      this.moveTo(x + q, y);
      this.arcTo(x + w, y, x + w, y + h, q);
      this.arcTo(x + w, y + h, x, y + h, q);
      this.arcTo(x, y + h, x, y, q);
      this.arcTo(x, y, x + w, y, q);
      this.closePath();
    };
  }
}
