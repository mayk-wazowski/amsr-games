// Phone Chrome drops the click of a quick tap made right after a dragging finger lifts, so
// picking a tool straight after a scrub did nothing. When a finger taps a button and no
// click follows, this presses the button itself.
export function fixDroppedTaps() {
  let start = null; // the button under the finger, and where the finger landed
  let pressed = null; // the button pressed here, in case its own click still comes late
  let timer = 0;

  const buttonOf = (e) => e.target?.closest?.('button') || null;
  const down = (e) => {
    const btn = e.pointerType === 'touch' ? buttonOf(e) : null;
    start = btn && { btn, id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const cancel = () => {
    start = null;
  };
  const up = (e) => {
    const s = start;
    start = null;
    if (!s || s.id !== e.pointerId || buttonOf(e) !== s.btn) return;
    if (Math.hypot(e.clientX - s.x, e.clientY - s.y) > 14) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = 0;
      if (!s.btn.isConnected) return;
      pressed = { btn: s.btn, at: performance.now() };
      s.btn.click();
    }, 90);
  };
  const click = (e) => {
    if (!e.isTrusted) return;
    if (pressed && buttonOf(e) === pressed.btn && performance.now() - pressed.at < 400) {
      pressed = null;
      e.stopPropagation();
      e.preventDefault();
      return;
    }
    clearTimeout(timer);
  };

  const all = [['pointerdown', down], ['pointercancel', cancel], ['pointerup', up], ['click', click]];
  all.forEach(([type, fn]) => window.addEventListener(type, fn, true));
  return () => {
    clearTimeout(timer);
    all.forEach(([type, fn]) => window.removeEventListener(type, fn, true));
  };
}
