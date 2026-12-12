// Direct selection: pick paths inside anything, select/drag anchors (Shift adds), drag Bézier handles
// (mirrored for smooth points, Alt breaks the pair), drag a segment, marquee anchors,
// double-click an anchor to toggle smooth/corner, double-click a curve to add an anchor.

function editable(ed, item) {
  if (!item) return null;
  if (item.data && item.data.guide) return { item };
  const live = ed.insideLiveText(item) || (ed.kind(item) === 'text' ? item : null);
  return live ? { live } : { item };
}

export function anchorHit(ed, pt) {
  const r = ed.handleSize() * (ed.touch ? 1.0 : 0.8);
  // handles of selected anchors first
  for (const seg of ed.anchorSel) {
    for (const hk of ['handleIn', 'handleOut']) {
      if (seg[hk].isZero()) continue;
      if (pt.getDistance(seg.point.add(seg[hk])) <= r) return { seg, handle: hk };
    }
  }
  for (const it of ed.sel) {
    if (ed.insideLiveText(it) || (ed.kind(it) === 'text' && !it.data.guide)) continue;
    for (const p of ed.pathsOf(it)) for (const seg of p.segments) if (pt.getDistance(seg.point) <= r) return { seg };
  }
  return null;
}

function curveHit(ed, pt) {
  for (const it of ed.sel) {
    if (ed.insideLiveText(it) || (ed.kind(it) === 'text' && !it.data.guide)) continue;
    for (const p of ed.pathsOf(it)) {
      const loc = p.getNearestLocation(pt);
      if (loc && loc.point.getDistance(pt) <= ed.tol()) return { path: p, loc };
    }
  }
  return null;
}

export const DirectTool = {
  name: 'direct',
  down(ed, e, app) {
    this.m = null; this.changed = false;
    const a = anchorHit(ed, e.point);
    if (a && a.handle) { this.m = { mode: 'handle', seg: a.seg, hk: a.handle, alt: e.alt }; return; }
    if (a) {
      if (e.shift) { ed.anchorSel.has(a.seg) ? ed.anchorSel.delete(a.seg) : ed.anchorSel.add(a.seg); }
      else if (!ed.anchorSel.has(a.seg)) { ed.anchorSel.clear(); ed.anchorSel.add(a.seg); }
      this.m = { mode: 'anchors', last: e.point }; ed.redraw(); ed.emit('selection'); return;
    }
    const c = curveHit(ed, e.point);
    if (c) {
      const crv = c.loc.curve; if (!e.shift) ed.anchorSel.clear();
      ed.anchorSel.add(crv.segment1); ed.anchorSel.add(crv.segment2);
      this.m = { mode: 'anchors', last: e.point }; ed.redraw(); ed.emit('selection'); return;
    }
    const deep = ed.hitItem(e.point, { deep: true });
    if (deep) {
      const ok = editable(ed, deep);
      if (ok.live) { ed.select([ed.topLevel(ok.live) || ok.live]); app.toast('Live text: use "Convert to outlines" to edit its anchors', { action: 'Convert', run: () => app.run('outline') }); return; }
      if (e.shift) ed.select([deep], { add: true }); else if (!ed.sel.includes(deep)) ed.select([deep]);
      this.m = { mode: 'item', last: e.point }; return;
    }
    if (!e.shift) { ed.anchorSel.clear(); if (!ed.sel.length) ed.clearSel(); }
    this.m = { mode: 'marq', start: e.point, base: new Set(ed.anchorSel), hadSel: ed.sel.length > 0 };
  },
  move(ed, e) {
    const m = this.m; if (!m) return;
    if (m.mode === 'handle') {
      const v = e.point.subtract(m.seg.point);
      m.seg[m.hk] = v;
      const other = m.hk === 'handleIn' ? 'handleOut' : 'handleIn';
      if (!m.alt && !e.alt && !m.seg[other].isZero()) {           // keep smooth points smooth
        const len = m.seg[other].length; m.seg[other] = v.normalize(-len);
      }
      this.changed = true;
    } else if (m.mode === 'anchors') {
      const d = e.point.subtract(m.last); m.last = e.point;
      ed.anchorSel.forEach(s => { s.point = s.point.add(d); }); this.changed = true;
    } else if (m.mode === 'item') {
      const d = e.point.subtract(m.last); m.last = e.point; ed.sel.forEach(i => i.translate(d)); this.changed = true;
    } else if (m.mode === 'marq') {
      ed.marquee = new paper.Rectangle(m.start, e.point);
      ed.anchorSel = new Set(m.base);
      if (m.hadSel) for (const it of ed.sel) for (const p of ed.pathsOf(it)) for (const s of p.segments) if (ed.marquee.contains(s.point)) ed.anchorSel.add(s);
    }
    ed.redraw(); ed.emit('selection');
  },
  up(ed) {
    const m = this.m; this.m = null; ed.marquee = null;
    if (m && m.mode === 'marq' && !ed.anchorSel.size && m.start && !m.hadSel) ed.clearSel();
    if (m && this.changed) ed.commit({ handle: 'Edit curve', anchors: 'Move points', item: 'Move' }[m.mode]);
    ed.redraw(); ed.emit('selection');
  },
  hover(ed, e) {
    const a = anchorHit(ed, e.point);
    ed.canvas.style.cursor = a ? 'pointer' : (curveHit(ed, e.point) ? 'copy' : 'default');
    const it = a ? null : ed.hitItem(e.point, { deep: true });
    if (it !== ed.hover) { ed.hover = it; ed.redraw(); }
  },
  dbl(ed, e) {
    const a = anchorHit(ed, e.point);
    if (a && !a.handle) {
      const s = a.seg;
      if (s.handleIn.isZero() && s.handleOut.isZero()) s.smooth({ type: 'catmull-rom' }); else { s.handleIn = null; s.handleOut = null; }
      ed.anchorSel = new Set([s]); ed.commit('Toggle smooth'); return;
    }
    const c = curveHit(ed, e.point);
    if (c) { const loc = c.path.getNearestLocation(e.point); const seg = c.path.divideAt(loc) ? c.path.segments[loc.index + 1] : null;
      if (seg) { ed.anchorSel = new Set([seg]); } ed.commit('Add point'); }
  },
  cancel(ed) { this.m = null; ed.marquee = null; },
};
