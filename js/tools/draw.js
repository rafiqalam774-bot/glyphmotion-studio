// Pen, Rectangle, Ellipse, Text and Hand tools.
import { newId, COLORS } from '../core/editor.js';
import { snapPoint } from '../core/snap.js';
import { createText } from '../core/text.js';

function styleNew(ed, p, { open = false } = {}) {
  const d = ed.defaults;
  if (open) { p.strokeColor = d.stroke || COLORS.ink; p.strokeWidth = d.strokeWidth || 2; p.fillColor = null; }
  else { p.fillColor = d.fill; p.strokeColor = d.stroke; p.strokeWidth = d.stroke ? d.strokeWidth : 0; }
  p.strokeCap = 'round'; p.strokeJoin = 'round';
}

// ---------------------------------------------------------------- Pen
export const PenTool = {
  name: 'pen', path: null,
  down(ed, e) {
    this.drag = null;
    const pt = snapPoint(ed, e.point, this.path ? [this.path] : []); ed.guides = [];
    const r = ed.handleSize();
    if (!this.path) {
      // continue an open path by clicking one of its end points
      const s = ed.sel[0];
      if (s && s.className === 'Path' && !s.closed && s.segments.length) {
        if (pt.getDistance(s.lastSegment.point) <= r) { this.path = s; this.drag = { seg: s.lastSegment, start: pt }; return; }
        if (pt.getDistance(s.firstSegment.point) <= r) { s.reverse(); this.path = s; this.drag = { seg: s.lastSegment, start: pt }; return; }
      }
      const p = new paper.Path(); p.data = { id: newId() }; p.name = 'Path'; styleNew(ed, p, { open: true });
      ed.root().addChild(p); p.add(pt); this.path = p; ed.select([p]);
      this.drag = { seg: p.lastSegment, start: pt }; return;
    }
    const p = this.path;
    if (p.segments.length > 2 && pt.getDistance(p.firstSegment.point) <= r * 1.2) {
      p.closed = true; this.drag = { seg: p.firstSegment, start: p.firstSegment.point, closing: true }; return;
    }
    if (pt.getDistance(p.lastSegment.point) <= r * 0.8) { this.finish(ed); return; }
    p.add(pt); this.drag = { seg: p.lastSegment, start: pt };
    ed.redraw();
  },
  move(ed, e) {
    const d = this.drag; if (!d) return;
    let v = e.point.subtract(d.start);
    if (e.shift) { const a = Math.round(v.angle / 45) * 45; v = new paper.Point({ angle: a, length: v.length }); }
    if (v.length * ed.zoom < 3) return;
    if (d.closing) { d.seg.handleIn = v.multiply(-1); if (!e.alt) d.seg.handleOut = v; }
    else { d.seg.handleOut = v; if (!e.alt) d.seg.handleIn = v.multiply(-1); }
    ed.redraw();
  },
  up(ed) {
    const d = this.drag; this.drag = null;
    if (d && d.closing) this.finish(ed, true);
    else ed.redraw();
  },
  hover(ed, e) { this.cursorPt = e.point; ed.canvas.style.cursor = 'crosshair'; ed.redraw(); },
  preview(ed, ui, z) {
    const p = this.path; if (!p || !p.isInserted()) return;
    const C = COLORS, r = ed.handleSize();
    const o = p.clone({ insert: false }); o.style = {}; o.strokeColor = C.sel; o.strokeWidth = 1.5 * z; o.parent = ui;
    if (this.cursorPt && !this.drag) {
      const l = p.lastSegment;
      const rb = new paper.Path([new paper.Segment(l.point, null, l.handleOut), new paper.Segment(this.cursorPt)]);
      rb.strokeColor = C.sel; rb.strokeWidth = z; rb.dashArray = [4 * z, 3 * z]; rb.parent = ui;
      if (p.segments.length > 2 && this.cursorPt.getDistance(p.firstSegment.point) <= r * 1.2) {
        const c = new paper.Path.Circle(p.firstSegment.point, r * 0.9); c.strokeColor = C.sel; c.strokeWidth = 1.5 * z; c.parent = ui;
      }
    }
    p.segments.forEach((s, i) => {
      for (const hk of ['handleIn', 'handleOut']) if (!s[hk].isZero() && (i >= p.segments.length - 2)) {
        const hp = s.point.add(s[hk]); const l = new paper.Path.Line(s.point, hp); l.strokeColor = C.sel; l.strokeWidth = z; l.parent = ui;
        const c = new paper.Path.Circle(hp, r * 0.35); c.fillColor = '#fff'; c.strokeColor = C.sel; c.strokeWidth = z; c.parent = ui;
      }
      const a = new paper.Path.Rectangle({ center: s.point, size: [r * 0.8, r * 0.8] }); a.fillColor = i === p.segments.length - 1 ? C.sel : '#fff'; a.strokeColor = C.sel; a.strokeWidth = 1.2 * z; a.parent = ui;
    });
  },
  finish(ed, closed) {
    const p = this.path; this.path = null; this.drag = null;
    if (!p) return;
    if (p.segments.length < 2) { p.remove(); ed.clearSel(); ed.redraw(); return; }
    if (p.closed) { p.fillColor = ed.defaults.fill || COLORS.ink; if (!ed.defaults.stroke) { p.strokeColor = null; p.strokeWidth = 0; } }
    ed.select([p]); ed.commit(closed || p.closed ? 'Pen shape' : 'Pen path'); ed.redraw();
  },
  cancel(ed) { this.drag = null; },
  leave(ed) { this.finish(ed); },
};

// ---------------------------------------------------------------- Rectangle & Ellipse
function shapeTool(kind) {
  return {
    name: kind,
    down(ed, e) { this.start = snapPoint(ed, e.point); ed.guides = []; this.item = null; },
    move(ed, e) {
      if (!this.start) return;
      let p = snapPoint(ed, e.point, this.item ? [this.item] : []);
      let d = p.subtract(this.start);
      if (e.shift) { const s = Math.max(Math.abs(d.x), Math.abs(d.y)); d = new paper.Point(Math.sign(d.x || 1) * s, Math.sign(d.y || 1) * s); }
      const a = e.alt ? this.start.subtract(d) : this.start, b = this.start.add(d);
      const r = new paper.Rectangle(a, b);
      if (r.width * ed.zoom < 2 && r.height * ed.zoom < 2) return;
      if (this.item) this.item.remove();
      this.item = kind === 'rect' ? new paper.Path.Rectangle({ rectangle: r, insert: false }) : new paper.Path.Ellipse({ rectangle: r, insert: false });
      this.item.data = { id: newId(), shape: kind === 'rect' ? 'Rectangle' : 'Ellipse' };
      styleNew(ed, this.item); ed.root().addChild(this.item);
      ed.sel = [this.item]; ed.redraw(); ed.emit('selection');
    },
    up(ed, e, app) {
      if (!this.start) return;
      if (!this.item) {               // tap: drop a default-sized shape
        const r = new paper.Rectangle({ center: this.start, size: [160, 160] });
        this.item = kind === 'rect' ? new paper.Path.Rectangle({ rectangle: r, insert: false }) : new paper.Path.Ellipse({ rectangle: r, insert: false });
        this.item.data = { id: newId(), shape: kind === 'rect' ? 'Rectangle' : 'Ellipse' }; styleNew(ed, this.item); ed.root().addChild(this.item);
      }
      const it = this.item; this.item = null; this.start = null; ed.guides = [];
      ed.select([it]); ed.commit(kind === 'rect' ? 'Rectangle' : 'Ellipse');
      if (!app.toolLock) app.setTool('select');
    },
    hover(ed) { ed.canvas.style.cursor = 'crosshair'; },
    cancel(ed) { if (this.item) this.item.remove(); this.item = null; this.start = null; },
  };
}
export const RectTool = shapeTool('rect');
export const EllipseTool = shapeTool('ellipse');

// ---------------------------------------------------------------- Text
export const TextTool = {
  name: 'text',
  down(ed, e) { this.at = e.point; },
  move() {},
  async up(ed, e, app) {
    const hit = ed.hitItem(e.point);
    if (hit && ed.kind(hit) === 'text') { ed.select([hit]); app.setTool('select'); app.editText(hit); return; }
    const t = await createText(ed, { ...app.textDefaults, text: 'Type' }, this.at);
    ed.root().addChild(t); ed.select([t]); ed.commit('Text');
    app.setTool('select'); app.editText(t, { selectAll: true });
  },
  hover(ed) { ed.canvas.style.cursor = 'text'; },
};

// ---------------------------------------------------------------- Hand
export const HandTool = {
  name: 'hand',
  down(ed, e) { this.last = { x: e.clientX, y: e.clientY }; ed.canvas.style.cursor = 'grabbing'; },
  move(ed, e) { if (!this.last) return; ed.pan(e.clientX - this.last.x, e.clientY - this.last.y); this.last = { x: e.clientX, y: e.clientY }; },
  up(ed) { this.last = null; ed.canvas.style.cursor = 'grab'; },
  hover(ed) { ed.canvas.style.cursor = 'grab'; },
};
