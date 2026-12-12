// Pointer, touch-gesture, wheel and keyboard input for the canvas.
// One finger / mouse = the active tool. Two fingers = pan + pinch zoom (never edits; a started edit is reverted).
// Space-drag or middle mouse = pan. Ctrl/⌘+wheel or trackpad pinch = zoom, wheel = pan.

export function attachInput(ed, app) {
  const cv = ed.canvas;
  const pts = new Map();
  let active = null;            // {id, tool, startedAt, moved}
  let gesture = null;           // {d0, z0, c0}
  let spacePan = false, panDrag = null;
  let lastTap = { t: 0, x: 0, y: 0 };

  const ev = (e, extra = {}) => ({ point: ed.toProject(e.clientX, e.clientY), clientX: e.clientX, clientY: e.clientY,
    shift: e.shiftKey, alt: e.altKey, mod: e.ctrlKey || e.metaKey, pointerType: e.pointerType, ...extra });

  let tap = null;              // multi-finger tap: 2 fingers = undo, 3 fingers = redo
  cv.addEventListener('pointerdown', e => {
    if (e.button === 2) return;
    if (e.pointerType === 'touch') {
      if (!pts.size) tap = { t: performance.now(), max: 1, moved: false, start: new Map() };
      if (tap) { tap.start.set(e.pointerId, { x: e.clientX, y: e.clientY }); tap.max = Math.max(tap.max, pts.size + 1); }
    }
    app.closeFloating();
    cv.setPointerCapture(e.pointerId);
    const wasTouch = ed.touch; ed.touch = e.pointerType !== 'mouse';
    if (wasTouch !== ed.touch) { ed.redraw(); app.onInputKind && app.onInputKind(); }
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pts.size === 2) {                      // second finger: switch to navigation
      if (active) { const t = app.tool(); if (active.moved && t.cancel) { t.cancel(ed); ed.history.revert(); } else if (t.cancel) t.cancel(ed); active = null; }
      const [a, b] = [...pts.values()];
      gesture = { d0: dist(a, b), z0: ed.zoom, c0: mid(a, b), last: mid(a, b) };
      return;
    }
    if (pts.size > 2) return;
    if (e.button === 1 || spacePan) { panDrag = { x: e.clientX, y: e.clientY }; cv.style.cursor = 'grabbing'; return; }
    // double tap / double click detection (works for touch too)
    const now = performance.now();
    // a double-click needs the previous interaction to have been a click (released without dragging)
    const dbl = now - lastTap.t < 380 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < (ed.touch ? 24 : 6);
    if (dbl) lastTap = { t: 0, x: 0, y: 0 };
    const t = app.tool();
    active = { id: e.pointerId, moved: false, sx: e.clientX, sy: e.clientY, dbl };
    t.down && t.down(ed, ev(e), app);
  });

  cv.addEventListener('pointermove', e => {
    if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (tap && tap.start.has(e.pointerId)) { const s0 = tap.start.get(e.pointerId); if (Math.hypot(e.clientX - s0.x, e.clientY - s0.y) > 12) tap.moved = true; }
    if (gesture && pts.size >= 2) {
      const [a, b] = [...pts.values()];
      const c = mid(a, b), d = dist(a, b);
      ed.pan(c.x - gesture.last.x, c.y - gesture.last.y); gesture.last = c;
      const z = gesture.z0 * d / Math.max(gesture.d0, 1);
      ed.setZoom(z, ed.toProject(c.x, c.y));
      return;
    }
    if (panDrag) { ed.pan(e.clientX - panDrag.x, e.clientY - panDrag.y); panDrag = { x: e.clientX, y: e.clientY }; return; }
    const t = app.tool();
    if (active && active.id === e.pointerId) {
      if (!active.moved && Math.hypot(e.clientX - active.sx, e.clientY - active.sy) < (ed.touch ? 4 : 1)) return;
      active.moved = true;
      const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      const last = list.length ? list[list.length - 1] : e;
      t.move && t.move(ed, ev(last, { shift: e.shiftKey, alt: e.altKey }), app);
    } else if (!pts.size && e.pointerType === 'mouse') {
      t.hover && t.hover(ed, ev(e), app);
    }
  });

  const end = e => {
    pts.delete(e.pointerId);
    if (tap && !pts.size) {
      const quick = performance.now() - tap.t < 320 && !tap.moved;
      if (quick && tap.max === 2) { gesture = null; app.run('undo'); tap = null; return; }
      if (quick && tap.max === 3) { gesture = null; app.run('redo'); tap = null; return; }
      tap = null;
    }
    if (gesture) { if (pts.size < 2) gesture = null; return; }
    if (panDrag) { panDrag = null; cv.style.cursor = spacePan ? 'grab' : ''; return; }
    if (active && active.id === e.pointerId) {
      const t = app.tool();
      if (e.type === 'pointercancel') { active = null; t.cancel && t.cancel(ed); ed.history.revert(); return; }
      const wasDbl = active.dbl && !active.moved;
      lastTap = !active.moved && !active.dbl ? { t: performance.now(), x: e.clientX, y: e.clientY } : { t: 0, x: 0, y: 0 };
      active = null;
      t.up && t.up(ed, ev(e), app);
      if (wasDbl && t.dbl) t.dbl(ed, ev(e), app);      // fires on the 2nd release, like a native dblclick
    }
  };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
  cv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !pts.size && ed.hover) { ed.hover = null; ed.redraw(); } });
  cv.addEventListener('contextmenu', e => { e.preventDefault(); app.contextMenu(e); });

  // wheel: pan, ctrl/⌘ or trackpad pinch = zoom
  cv.addEventListener('wheel', e => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      const f = Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0025));
      ed.setZoom(ed.zoom * f, ed.toProject(e.clientX, e.clientY));
    } else {
      const k = e.deltaMode === 1 ? 16 : 1;
      ed.pan(-e.deltaX * k, -e.deltaY * k);
    }
  }, { passive: false });

  // stop browser gestures/scroll on the editor
  ['gesturestart', 'gesturechange'].forEach(n => document.addEventListener(n, e => e.preventDefault(), { passive: false }));
  document.addEventListener('touchmove', e => { if (e.target.closest('#stage')) e.preventDefault(); }, { passive: false });

  // keyboard
  window.addEventListener('keydown', e => {
    const tag = (e.target.tagName || '').toLowerCase();
    const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable;
    if (typing) { if (e.key === 'Escape') e.target.blur(); return; }
    if (e.code === 'Space' && !spacePan) { spacePan = true; cv.style.cursor = 'grab'; e.preventDefault(); return; }
    if (app.key(e)) e.preventDefault();
  });
  window.addEventListener('keyup', e => { if (e.code === 'Space') { spacePan = false; cv.style.cursor = ''; } });
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
