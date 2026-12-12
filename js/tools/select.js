// Selection tool: select, marquee, move (Alt = duplicate), resize from 8 handles (Shift = proportional, Alt = from centre),
// rotate (Shift = 15° steps), smart-guide snapping, double-click to edit text / enter groups / edit paths.
import { snapRect, snapTargets } from '../core/snap.js';
import { cloneItem } from '../core/ops.js';
import { buildGlyphs } from '../core/text.js';
import { gradInfo, applyGradient } from '../core/effects.js';

const OPP = { nw: 'se', n: 's', ne: 'sw', e: 'w', se: 'nw', s: 'n', sw: 'ne', w: 'e' };
const CURSOR = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' };

export function handleAt(ed, pt) {
  const b = ed.selBounds(); if (!b || ed.toolName !== 'select') return null;
  const hp = ed.handlePoints(b); const r = ed.handleSize() * (ed.touch ? 1.2 : 0.9);
  if (pt.getDistance(hp.rot) <= r * 1.1) return 'rot';
  const tiny = b.width * ed.zoom < 24 || b.height * ed.zoom < 24;
  for (const k of ['nw', 'ne', 'se', 'sw', 'n', 'e', 's', 'w']) {
    if (tiny && k.length === 1) continue;
    if (Math.abs(pt.x - hp[k].x) <= r && Math.abs(pt.y - hp[k].y) <= r) return k;
  }
  return null;
}

export const SelectTool = {
  name: 'select',
  down(ed, e, app) {
    this.m = null; this.changed = false;
    const gi = ed.sel.length === 1 ? gradInfo(ed.sel[0]) : null;
    if (gi) {
      const r = ed.handleSize() * (ed.touch ? 1.3 : 1);
      const which = e.point.getDistance(gi.O) <= r ? 'O' : e.point.getDistance(gi.D) <= r ? 'D' : null;
      if (which) { this.m = { mode: 'grad', which, g: gi }; return; }
    }
    const h = handleAt(ed, e.point);
    if (h) {
      const B = ed.selBounds(); const hp = ed.handlePoints(B);
      if (h === 'rot') { this.m = { mode: 'rot', c: B.center, a0: e.point.subtract(B.center).angle, applied: 0 }; return; }
      this.m = { mode: 'size', h, B, A: hp[OPP[h]], H: hp[h], psx: 1, psy: 1, T: snapTargets(ed, ed.sel) };
      return;
    }
    const hit = ed.hitItem(e.point);
    if (hit) {
      if (e.shift) ed.select([hit], { add: true });
      else if (!ed.sel.includes(hit)) ed.select([hit]);
      if (!ed.sel.includes(hit)) return;            // shift-click deselected it
      if (e.alt) {                                   // Alt-drag duplicates
        const clones = ed.sel.map(i => { const c = cloneItem(ed, i); c.insertAbove(i); return c; });
        ed.select(clones); this.changed = true;
      }
      this.m = { mode: 'move', start: e.point, applied: new paper.Point(0, 0), B: ed.selBounds(), T: snapTargets(ed, ed.sel) };
      return;
    }
    const gh = app && app.guideAt ? app.guideAt(e.point) : null;
    if (gh) { this.m = { mode: 'guide', ...gh }; return; }
    if (e.pointerType === 'touch') {      // on touch, dragging empty canvas pans; a tap clears the selection
      this.m = { mode: 'pan', x: e.clientX, y: e.clientY, tap: true }; return;
    }
    if (ed.scope && !ed.scope.bounds.contains(e.point)) ed.exitScope();
    if (!e.shift) ed.clearSel();
    this.m = { mode: 'marq', start: e.point, add: e.shift, base: ed.sel.slice() };
  },
  move(ed, e) {
    const m = this.m; if (!m) return;
    if (m.mode === 'grad') {
      let p = e.point; const other = m.which === 'O' ? m.g.D : m.g.O;
      if (e.shift) { const v = p.subtract(other); p = other.add(new paper.Point({ angle: Math.round(v.angle / 45) * 45, length: v.length })); }
      m.g[m.which] = p; applyGradient(ed.sel[0], { radial: m.g.radial, stops: m.g.stops, O: m.g.O, D: m.g.D }); this.changed = true; ed.redraw(); return;
    }
    if (m.mode === 'guide') { const G = ed.doc.guides[m.axis]; G[m.i] = Math.round(m.axis === 'x' ? e.point.x : e.point.y); this.changed = true; this.overRuler = e.clientX < (m.axis === 'x' ? ed.canvas.getBoundingClientRect().left + 20 : -1) || e.clientY < (m.axis === 'y' ? ed.canvas.getBoundingClientRect().top + 20 : -1); ed.redraw(); return; }
    if (m.mode === 'pan') { ed.pan(e.clientX - m.x, e.clientY - m.y); m.x = e.clientX; m.y = e.clientY; m.tap = false; return; }
    if (m.mode === 'move') {
      let d = e.point.subtract(m.start);
      if (e.shift) { if (Math.abs(d.x) > Math.abs(d.y)) d.y = 0; else d.x = 0; }
      d = d.add(snapRect(ed, new paper.Rectangle(m.B.x + d.x, m.B.y + d.y, m.B.width, m.B.height), m.T));
      const step = d.subtract(m.applied);
      if (!step.isZero()) { ed.sel.forEach(i => i.translate(step)); m.applied = d; this.changed = true; }
    } else if (m.mode === 'size') {
      let P = e.point;
      const { B, h } = m; let A = m.A, H = m.H;
      if (e.alt) { A = B.center; }
      // snap the moving edge(s)
      const prop = new paper.Rectangle(A, P);
      const which = { x: h.includes('e') ? ['right'] : h.includes('w') ? ['left'] : [], y: h.includes('s') ? ['bottom'] : h.includes('n') ? ['top'] : [] };
      const sd = snapRect(ed, prop, m.T, which); P = P.add(sd);
      let sx = (h === 'n' || h === 's') ? 1 : (P.x - A.x) / ((H.x - A.x) || 1e-6);
      let sy = (h === 'e' || h === 'w') ? 1 : (P.y - A.y) / ((H.y - A.y) || 1e-6);
      if (e.shift || (ed.sel.length === 1 && ed.kind(ed.sel[0]) === 'text' && h.length === 2)) {
        if (h.length === 2) { const s = Math.max(Math.abs(sx), Math.abs(sy)); sx = Math.sign(sx || 1) * s; sy = Math.sign(sy || 1) * s; }
        else if (h === 'n' || h === 's') sx = Math.abs(sy); else sy = Math.abs(sx);
      }
      const minS = 0.002;
      if (Math.abs(sx) < minS) sx = minS * Math.sign(sx || 1);
      if (Math.abs(sy) < minS) sy = minS * Math.sign(sy || 1);
      const rx = sx / m.psx, ry = sy / m.psy;
      if (rx !== 1 || ry !== 1) { ed.sel.forEach(i => i.scale(rx, ry, A)); m.psx = sx; m.psy = sy; this.changed = true; }
    } else if (m.mode === 'rot') {
      let a = e.point.subtract(m.c).angle - m.a0;
      if (e.shift) a = Math.round(a / 15) * 15;
      const step = a - m.applied;
      if (step) { ed.sel.forEach(i => { i.rotate(step, m.c); i.data.rot = (((i.data.rot || 0) + step) % 360 + 540) % 360 - 180; }); m.applied = a; this.changed = true; }
      ed.rotLabel = { at: e.point, text: `${Math.round(a)}°` };
    } else if (m.mode === 'marq') {
      ed.marquee = new paper.Rectangle(m.start, e.point);
      const r = ed.marquee;
      const hits = ed.root().children.filter(i => i.visible && !i.locked && r.intersects(i.bounds));
      ed.sel = m.add ? [...new Set([...m.base, ...hits])] : hits;
      ed.emit('selection');
    }
    ed.redraw();
  },
  up(ed) {
    const m = this.m; this.m = null;
    if (m && m.mode === 'guide') { if (this.overRuler) { ed.doc.guides[m.axis].splice(m.i, 1); ed.commit('Remove guide'); } else if (this.changed) ed.commit('Move guide'); this.overRuler = false; ed.redraw(); return; }
    if (m && m.mode === 'pan') { if (m.tap) { if (!ed.exitScope()) ed.clearSel(); } return; }
    ed.guides = []; ed.marquee = null; ed.rotLabel = null;
    if (m && m.mode === 'size' && this.changed) ed.sel.forEach(foldTextScale);
    if (m && this.changed) ed.commit({ move: 'Move', size: 'Resize', rot: 'Rotate', grad: 'Gradient' }[m.mode] || 'Duplicate');
    ed.redraw(); ed.emit('selection');
  },
  hover(ed, e, app) {
    if (app && app.guideAt && !ed.hitItem(e.point) && app.guideAt(e.point)) { ed.canvas.style.cursor = app.guideAt(e.point).axis === 'x' ? 'ew-resize' : 'ns-resize'; return; }
    const gi = ed.sel.length === 1 ? gradInfo(ed.sel[0]) : null;
    if (gi && (e.point.getDistance(gi.O) <= ed.handleSize() || e.point.getDistance(gi.D) <= ed.handleSize())) { ed.canvas.style.cursor = 'move'; return; }
    const h = handleAt(ed, e.point);
    ed.canvas.style.cursor = h ? (h === 'rot' ? 'grab' : CURSOR[h]) : 'default';
    const it = h ? null : ed.hitItem(e.point);
    if (it !== ed.hover) { ed.hover = it; ed.redraw(); }
  },
  dbl(ed, e, app) {
    const deep = ed.hitItem(e.point, { deep: true }); const it = ed.hitItem(e.point);
    if (!it) { ed.exitScope(); return; }
    if (ed.kind(it) === 'text') { ed.select([it]); app.editText(it); return; }
    if (it.className === 'Group') {
      ed.enterScope(it);
      ed.select([ed.topLevel(deep) || deep]);
      return;
    }
    ed.select([it]); app.setTool('direct');
  },
  cancel(ed) { this.m = null; ed.marquee = null; ed.guides = []; },
};


// A proportional resize of live text becomes a real font-size change (so the Size field stays truthful).
function foldTextScale(it) {
  if (!(it.data && it.data.kind === 'text') || it.data.onPath) return;
  const sc = it.scaling; const k = Math.abs(sc.x);
  if (Math.abs(Math.abs(sc.x) - Math.abs(sc.y)) > 1e-3 || Math.abs(k - 1) < 1e-4) return;
  const flipX = sc.x < 0 ? -1 : 1, flipY = sc.y < 0 ? -1 : 1;
  const tl = it.bounds.topLeft;
  it.scaling = new paper.Point(flipX, flipY);
  it.data.size = Math.round(it.data.size * k * 100) / 100;
  buildGlyphs(it);
  it.translate(tl.subtract(it.bounds.topLeft));
}
