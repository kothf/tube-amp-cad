/* Touch on the schematic (phones and tablets). The sheet is drawn for a mouse; this turns fingers into
   what the mouse does:
   - one finger on empty sheet drags the view (pan); on a part, a wire or the selection in the Select
     tool, it drags that as the mouse would (move a part, a box of parts);
   - two fingers pinch to zoom about their middle and move the view together;
   - a tap is a click: it selects a part (the inspector shows it), puts a wire's corner in the Wire tool,
     and shows a wire's voltage and current in the status bar, the way the mouse pointer resting
     on it does;
   - a double tap is a double click (edit a part's value), a long press (half a second, still) the
     right button: the part's or the sheet's menu.
   host: { canvas, down(e), move(e), up(e), dbl(e), hit(clientX, clientY) → true over something a drag
   should take, pan(dx, dy), zoomAt(sx, sy, factor), stagePos(clientX, clientY) → {sx, sy}, gesture() } */
(function (root) {
  "use strict";
  const MOVE_PX = 10, LONG_MS = 500, DOUBLE_MS = 350;
  function CadTouch(host) {
    const cv = host.canvas;
    cv.style.touchAction = "none";   // the browser neither scrolls nor zooms the page under the sheet
    let one = null, two = null, lastTap = null, longTimer = 0;
    // a mouse event as the handlers read it
    const fake = (t, button = 0, extra) => Object.assign({ clientX: t.clientX, clientY: t.clientY, button, buttons: button === 0 ? 1 : 2, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, detail: 1, target: cv, preventDefault() {}, stopPropagation() {} }, extra);
    const mid = (a, b) => ({ clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2 });
    const dist = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    const clearLong = () => { clearTimeout(longTimer); longTimer = 0; };
    // a forwarded drag still open: finish it where the finger was last
    const endDrag = () => { if (one && one.mode === "drag") host.up(fake(one.last)); };

    cv.addEventListener("touchstart", e => {
      e.preventDefault();
      // no mouse events follow a touch that is taken: close the menus a click on the sheet would close
      if (root.UiKit) root.UiKit.closeContextMenu();
      if (document.querySelector(".menu > .btn[aria-expanded='true']")) document.body.click();
      const ts = e.touches;
      if (ts.length >= 2) {
        clearLong(); endDrag(); one = null;
        const a = ts[0], b = ts[1];
        two = { d: dist(a, b), m: mid(a, b) };
        return;
      }
      if (ts.length !== 1) return;
      const t = ts[0];
      host.move(fake(t, 0, { buttons: 0 }));   // the readout of what is under the finger, as the pointer's
      one = { start: { clientX: t.clientX, clientY: t.clientY }, last: { clientX: t.clientX, clientY: t.clientY }, mode: "wait", over: host.hit(t.clientX, t.clientY), at: performance.now() };
      longTimer = setTimeout(() => {
        longTimer = 0;
        if (one && one.mode === "wait") { one.mode = "done"; host.down(fake(one.start, 2)); host.up(fake(one.start, 2)); }
      }, LONG_MS);
    }, { passive: false });

    cv.addEventListener("touchmove", e => {
      e.preventDefault();
      const ts = e.touches;
      if (two && ts.length >= 2) {
        const a = ts[0], b = ts[1], d = dist(a, b), m = mid(a, b);
        host.gesture();
        host.pan(m.clientX - two.m.clientX, m.clientY - two.m.clientY);
        if (two.d > 0 && d > 0) { const p = host.stagePos(m.clientX, m.clientY); host.zoomAt(p.sx, p.sy, d / two.d); }
        two = { d, m };
        return;
      }
      if (!one || ts.length !== 1) return;
      const t = ts[0], cur = { clientX: t.clientX, clientY: t.clientY };
      if (one.mode === "wait") {
        if (Math.hypot(cur.clientX - one.start.clientX, cur.clientY - one.start.clientY) < MOVE_PX) return;
        clearLong();
        // on something the Select tool can take: the mouse's own drag; else the view moves
        one.mode = one.over ? "drag" : "pan";
        if (one.mode === "drag") host.down(fake(one.start));
      }
      if (one.mode === "drag") host.move(fake(cur));
      else if (one.mode === "pan") { host.gesture(); host.pan(cur.clientX - one.last.clientX, cur.clientY - one.last.clientY); }
      one.last = cur;
    }, { passive: false });

    const end = e => {
      e.preventDefault();
      clearLong();
      if (two) { if (e.touches.length < 2) two = null; one = null; return; }
      if (!one) return;
      const o = one; one = null;
      if (o.mode === "drag") { host.up(fake(o.last)); return; }
      if (o.mode !== "wait" || e.type === "touchcancel") return;
      // a tap: a click, or with the one before it close by, a double click
      const now = performance.now();
      host.down(fake(o.start)); host.up(fake(o.start));
      if (lastTap && now - lastTap.at < DOUBLE_MS && Math.hypot(o.start.clientX - lastTap.clientX, o.start.clientY - lastTap.clientY) < 24) { host.dbl(fake(o.start, 0, { detail: 2 })); lastTap = null; }
      else lastTap = { at: now, clientX: o.start.clientX, clientY: o.start.clientY };
    };
    cv.addEventListener("touchend", end, { passive: false });
    cv.addEventListener("touchcancel", end, { passive: false });
    return { active: () => !!(one || two) };
  }
  root.CadTouch = CadTouch;
})(typeof window !== "undefined" ? window : globalThis);
