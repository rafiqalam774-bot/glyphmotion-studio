// Knife, Scissors, Shape Builder, Polygon, Star and Line tools.
import { newId, COLORS } from '../core/editor.js';
import { snapPoint } from '../core/snap.js';
import { knifeCut, regions, leafPaths, isPathItem, clipperReady } from '../core/vector.js';

// ---------------------------------------------------------------- Knife: drag through shapes to cut them apart
export const KnifeTool = {
  name: 'knife',
  down(ed, e) { this.path = new paper.Path({ segments: [e.point], insert: false }); },
  move(ed, e) { if (!this.path) return; this.path.add(e.point); ed.redraw(); },
  up(ed, e, app) {
    const p = this.path; this.path = null; ed.redraw();
    if (!p || p.segments.length < 2 || p.length * ed.zoom < 8) return;
    if (!clipperReady()) { app.toast('The cutting engine is still loading, try again in a moment'); return; }
    p.simplify(1.2);
    const n = knifeCut(ed, p);
    if (n) { ed.select([]); ed.commit('Knife'); app.toast(`Cut ${n} shape${n > 1 ? 's' : ''}`); }
    else app.toast('Drag the knife all the way across a filled shape');
  },
  preview(ed, ui, z) {
    if (!this.path) return;
    const o = this.path.clone({ insert: false }); o.strokeColor = COLORS.guide; o.strokeWidth = 1.5 * z; o.dashArray = [5 * z, 3 * z]; o.parent = ui;
  },
  hover(ed) { ed.canvas.style.cursor = 'crosshair'; },
  cancel() { this.path = null; },
};

// ---------------------------------------------------------------- Scissors: click an outline to split the path there
export const ScissorsTool = {
  name: 'scissors',
  down() {},
  up(ed, e, app) {
    const hit = this.find(ed, e.point);
    if (!hit) { app.toast('Click exactly on a path outline to cut it'); return; }
    const { path, loc } = hit;
    if (ed.insideLiveText(path)) { app.toast('Convert the text to outlines first'); return; }
    const parentCP = path.parent && path.parent.className === 'CompoundPath' ? path.parent : null;
    if (parentCP) { path.transform(parentCP.matrix); path.insertAbove(parentCP); if (!parentCP.children.length) parentCP.remove(); copy(parentCP, path); }
    const wasClosed = path.closed;
    const other = path.splitAt(path.getLocationOf(loc.point) || loc);
    if (!path.strokeColor || !path.strokeWidth) { path.strokeColor = COLORS.ink; path.strokeWidth = 2; }
    const out = [path];
    if (other) { other.data = { id: newId() }; other.name = (path.name || 'Path') + ' piece'; copy(path, other); out.push(other); }
    ed.select(out); ed.commit(wasClosed ? 'Open path' : 'Split path');
    app.toast(wasClosed ? 'Path opened at that point · click again to split it in two' : 'Path split in two');
  },
  find(ed, pt) {
    let best = null;
    const walk = it => {
      if (!it.visible || it.locked || (it.data && it.data.placeholder)) return;
      if (it.className === 'Path') {
        const loc = it.getNearestLocation(pt);
        if (loc) { const d = loc.point.getDistance(pt); if (d <= ed.tol() && (!best || d < best.d)) best = { path: it, loc, d }; }
      } else (it.children || []).forEach(walk);
    };
    ed.root().children.forEach(walk);
    return best;
  },
  hover(ed, e) {
    const h = this.find(ed, e.point);
    ed.canvas.style.cursor = h ? 'crosshair' : 'default';
    this.hoverPt = h ? h.loc.point : null; ed.redraw();
  },
  preview(ed, ui, z) {
    if (!this.hoverPt) return;
    const c = new paper.Path.Circle(this.hoverPt, ed.handleSize() * 0.6); c.fillColor = '#fff'; c.strokeColor = COLORS.guide; c.strokeWidth = 1.5 * z; c.parent = ui;
  },
};
function copy(from, to) { to.fillColor = from.fillColor; to.strokeColor = from.strokeColor; to.strokeWidth = from.strokeWidth; to.strokeCap = from.strokeCap; to.strokeJoin = from.strokeJoin; }

// ---------------------------------------------------------------- Shape Builder: drag across regions to merge, Alt to delete
export const BuilderTool = {
  name: 'builder', regs: [],
  enter(ed, app) {
    this.regs = []; this.src = [];
    const items = ed.sel.filter(i => i.visible && !i.locked);
    if (items.length < 2) { app.toast('Select two or more overlapping shapes first, then use Shape Builder'); return false; }
    if (!clipperReady()) { /* regions only need paper's booleans */ }
    const ordered = items.slice().sort((a, b) => a.isAbove(b) ? 1 : -1);
    this.src = ordered; this.regs = regions(ordered);
    app.toast(`${this.regs.length} regions · drag across to merge, Alt-drag (or Delete mode) to remove`);
    ed.redraw(); return true;
  },
  regionAt(pt) { for (let i = this.regs.length - 1; i >= 0; i--) if (this.regs[i].contains(pt)) return i; return -1; },
  down(ed, e, app) { if (!this.regs.length && !this.enter(ed, app)) return; this.hit = new Set(); this.del = e.alt || app.builderDelete; const i = this.regionAt(e.point); if (i >= 0) this.hit.add(i); ed.redraw(); },
  move(ed, e) { if (!this.hit) return; const i = this.regionAt(e.point); if (i >= 0) this.hit.add(i); ed.redraw(); },
  up(ed, e, app) {
    const hit = this.hit; this.hit = null; if (!hit || !hit.size) { ed.redraw(); return; }
    const parent = this.src[this.src.length - 1].parent;
    const keep = this.regs.filter((r, i) => !hit.has(i));
    const out = [];
    keep.forEach(r => { const p = r.clone({ insert: false }); p.data = { id: newId() }; p.name = 'Piece'; out.push(p); });
    if (!this.del) {
      const parts = [...hit].map(i => this.regs[i]);
      let m = parts[0].clone({ insert: false }); for (let k = 1; k < parts.length; k++) m = m.unite(parts[k], { insert: false });
      m.fillColor = parts[0].fillColor; m.strokeColor = parts[0].strokeColor; m.strokeWidth = parts[0].strokeWidth;
      m.data = { id: newId() }; m.name = 'Merged shape'; out.push(m);
    }
    const anchor = this.src[this.src.length - 1];
    out.forEach(p => p.insertAbove(anchor));
    this.src.forEach(s => s.remove());
    ed.select(out); ed.commit(this.del ? 'Shape builder: delete' : 'Shape builder: merge');
    this.src = out; this.regs = regions(out.slice());
    ed.redraw();
  },
  hover(ed, e) { this.hoverI = this.regionAt(e.point); ed.canvas.style.cursor = this.hoverI >= 0 ? 'cell' : 'default'; ed.redraw(); },
  preview(ed, ui, z) {
    this.regs.forEach((r, i) => {
      const o = r.clone({ insert: false }); o.fillColor = null; o.strokeColor = '#8d8e94'; o.strokeWidth = z; o.dashArray = [3 * z, 3 * z]; o.parent = ui;
      const on = (this.hit && this.hit.has(i)) || (!this.hit && i === this.hoverI);
      if (on) { const f = r.clone({ insert: false }); f.fillColor = this.del ? 'rgba(255,59,107,0.35)' : 'rgba(34,191,92,0.35)'; f.strokeColor = this.del ? COLORS.guide : COLORS.sel; f.strokeWidth = 1.5 * z; f.parent = ui; }
    });
  },
  leave() { this.regs = []; this.src = []; this.hit = null; },
  cancel() { this.hit = null; },
};

// ---------------------------------------------------------------- Polygon, Star, Line
function styleNew(ed, p, stroke) {
  if (stroke) { p.strokeColor = ed.defaults.stroke || COLORS.ink; p.strokeWidth = Math.max(2, ed.defaults.strokeWidth || 2); p.strokeCap = 'round'; p.fillColor = null; }
  else { p.fillColor = ed.defaults.fill; p.strokeColor = ed.defaults.stroke; p.strokeWidth = ed.defaults.stroke ? ed.defaults.strokeWidth : 0; }
}
function radialTool(kind) {
  return {
    name: kind,
    down(ed, e) { this.c = snapPoint(ed, e.point); ed.guides = []; this.item = null; },
    build(ed, app, r, ang) {
      const o = app.toolOpts;
      const p = kind === 'polygon'
        ? new paper.Path.RegularPolygon({ center: this.c, sides: o.sides, radius: r, insert: false })
        : new paper.Path.Star({ center: this.c, points: o.points, radius1: r, radius2: r * o.inner, insert: false });
      p.rotate(ang + 90, this.c);
      p.data = { id: newId(), shape: kind === 'polygon' ? `Polygon (${o.sides})` : `Star (${o.points})` };
      styleNew(ed, p); return p;
    },
    move(ed, e, app) {
      if (!this.c) return; const v = e.point.subtract(this.c); if (v.length * ed.zoom < 3) return;
      let ang = v.angle; if (e.shift) ang = Math.round(ang / 15) * 15;
      if (this.item) this.item.remove();
      this.item = this.build(ed, app, v.length, ang); ed.root().addChild(this.item); ed.sel = [this.item]; ed.redraw(); ed.emit('selection');
    },
    up(ed, e, app) {
      if (!this.c) return;
      if (!this.item) { this.item = this.build(ed, app, 90, -90); ed.root().addChild(this.item); }
      const it = this.item; this.item = null; this.c = null; ed.select([it]); ed.commit(kind === 'polygon' ? 'Polygon' : 'Star');
      if (!app.toolLock) app.setTool('select');
    },
    hover(ed) { ed.canvas.style.cursor = 'crosshair'; },
    cancel() { if (this.item) this.item.remove(); this.item = null; this.c = null; },
  };
}
export const PolygonTool = radialTool('polygon');
export const StarTool = radialTool('star');

export const LineTool = {
  name: 'line',
  down(ed, e) { this.a = snapPoint(ed, e.point); ed.guides = []; this.item = null; },
  move(ed, e) {
    if (!this.a) return; let b = e.point;
    if (e.shift) { const v = b.subtract(this.a); b = this.a.add(new paper.Point({ angle: Math.round(v.angle / 45) * 45, length: v.length })); }
    else b = snapPoint(ed, b, this.item ? [this.item] : []);
    if (this.item) this.item.remove();
    this.item = new paper.Path.Line({ from: this.a, to: b, insert: false }); styleNew(ed, this.item, true);
    this.item.data = { id: newId(), shape: 'Line' }; ed.root().addChild(this.item); ed.sel = [this.item]; ed.redraw(); ed.emit('selection');
  },
  up(ed, e, app) {
    const it = this.item; this.item = null; this.a = null; ed.guides = [];
    if (!it) return; ed.select([it]); ed.commit('Line'); if (!app.toolLock) app.setTool('select');
  },
  hover(ed) { ed.canvas.style.cursor = 'crosshair'; },
  cancel() { if (this.item) this.item.remove(); this.item = null; this.a = null; },
};
