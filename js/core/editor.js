// Editor core: paper.js scene, document, selection, scope (group isolation), history and overlay drawing.
import { History } from './history.js';
import { gradInfo } from './effects.js';

export const COLORS = { ink: '#0b0b0d', green: '#22bf5c', sel: '#22bf5c', guide: '#ff3b6b', anchor: '#ffffff' };
let uid = 0;
export const moveRect = (r, d) => new paper.Rectangle(r.x + d.x, r.y + d.y, r.width, r.height);
export const newId = () => 'i' + Date.now().toString(36) + (uid++).toString(36);

class Emitter {
  constructor() { this.h = {}; }
  on(ev, fn) { (this.h[ev] ||= []).push(fn); return () => this.h[ev] = this.h[ev].filter(f => f !== fn); }
  emit(ev, a) { (this.h[ev] || []).forEach(f => { try { f(a); } catch (e) { console.error(e); } }); }
}

export class Editor extends Emitter {
  constructor(canvas) {
    super();
    paper.setup(canvas);
    this.canvas = canvas;
    this.view = paper.view;
    this.project = paper.project;
    this.board = this.project.activeLayer; this.board.name = '__board';
    this.content = new paper.Layer({ name: 'content' });
    this.ui = new paper.Layer({ name: '__ui' });
    this.content.activate();
    this.doc = { name: 'Untitled', w: 1200, h: 800, bg: null, grid: true };
    this.sel = []; this.scope = null; this.anchorSel = new Set();
    this.guides = []; this.marquee = null; this.hover = null; this.toolName = 'select';
    this.defaults = { fill: COLORS.ink, stroke: null, strokeWidth: 2 };
    this.history = new History(this);
    this.touch = false;
    this.drawBoard();
  }

  // ---------- view helpers
  get zoom() { return this.view.zoom; }
  px(n) { return n / this.view.zoom; }            // screen px -> project units
  tol() { return this.px(this.touch ? 14 : 6); }
  toProject(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    return this.view.viewToProject(new paper.Point(clientX - r.left, clientY - r.top));
  }
  toClient(pt) {
    const r = this.canvas.getBoundingClientRect(); const v = this.view.projectToView(pt);
    return { x: v.x + r.left, y: v.y + r.top };
  }
  setZoom(z, center) {
    z = Math.min(64, Math.max(0.05, z));
    const v = this.view; center = center || v.center;
    const before = v.projectToView(center);
    v.zoom = z;
    const after = v.projectToView(center);
    v.center = v.center.add(after.subtract(before).divide(z));
    this.afterView();
  }
  pan(dx, dy) { this.view.center = this.view.center.subtract(new paper.Point(dx, dy).divide(this.view.zoom)); this.afterView(); }
  fit(rect) {
    const v = this.view; rect = rect || new paper.Rectangle(0, 0, this.doc.w, this.doc.h);
    const vs = v.viewSize; const I = this.insets ? this.insets() : { t: 64, r: 48, b: 48, l: 48 };
    const aw = Math.max(40, vs.width - I.l - I.r), ah = Math.max(40, vs.height - I.t - I.b);
    const z = Math.min(aw / rect.width, ah / rect.height);
    v.zoom = Math.max(0.05, Math.min(z, 8));
    // centre the rect inside the free area (between floating toolbar / sheet)
    const cxv = I.l + aw / 2, cyv = I.t + ah / 2;
    v.center = rect.center.add(new paper.Point(vs.width / 2 - cxv, vs.height / 2 - cyv).divide(v.zoom));
    this.afterView();
  }
  afterView() { this.drawBoard(); this.redraw(); this.emit('view'); }

  // ---------- document board
  drawBoard() {
    this.board.removeChildren();
    const r = new paper.Rectangle(0, 0, this.doc.w, this.doc.h);
    const sh = new paper.Path.Rectangle(new paper.Rectangle(r.x, r.y + this.px(2), r.width, r.height));
    sh.fillColor = 'rgba(0,0,0,0.06)'; sh.parent = this.board;
    const b = new paper.Path.Rectangle(r); b.fillColor = this.doc.bg || '#ffffff';
    b.strokeColor = 'rgba(11,11,13,0.10)'; b.strokeWidth = this.px(1); b.parent = this.board;
    if (!this.doc.bg) {   // transparent background: faint checker only at the edges hint
      b.fillColor = '#ffffff';
    }
    this.board.locked = true;
  }

  // ---------- items
  root() { return this.scope || this.content; }
  topLevel(item) {   // ancestor that is a direct child of the current scope
    const root = this.root();
    while (item && item.parent !== root) { item = item.parent; if (!item || item === this.content || item.className === 'Layer') return null; }
    return item;
  }
  hitItem(pt, { deep = false } = {}) {
    const res = this.content.hitTest(pt, { fill: true, stroke: true, tolerance: this.tol(),
      match: h => { let it = h.item; while (it && it !== this.content) { if (!it.visible || it.locked) return false; it = it.parent; } return true; } });
    if (!res) return null;
    if (deep) return res.item;
    return this.topLevel(res.item);
  }
  ensure(item) { if (!item.data) item.data = {}; if (!item.data.id) item.data.id = newId(); return item; }
  byId(id) {
    let found = null;
    const walk = it => { if (found) return; if (it.data && it.data.id === id) { found = it; return; } (it.children || []).forEach(walk); };
    walk(this.content); return found;
  }
  kind(item) {
    if (!item) return null;
    if (item.data && item.data.kind === 'text') return 'text';
    if (item.className === 'Group') return 'group';
    if (item.className === 'Path' || item.className === 'CompoundPath') return 'path';
    return 'other';
  }
  label(item) {
    if (item.name) return item.name;
    const k = this.kind(item);
    if (k === 'text') return item.data.text.replace(/\n/g, ' ').slice(0, 24) || 'Text';
    if (k === 'group') return 'Group';
    if (item.data && item.data.shape) return item.data.shape;
    return item.className === 'CompoundPath' ? 'Compound path' : 'Path';
  }
  insideLiveText(item) { if (item.data && item.data.guide) return null; let p = item.parent; while (p && p !== this.content) { if (p.data && p.data.kind === 'text') return p; p = p.parent; } return null; }

  // ---------- selection
  select(items, { add = false } = {}) {
    items = (items || []).filter(Boolean);
    if (add) { items.forEach(i => { const k = this.sel.indexOf(i); k >= 0 ? this.sel.splice(k, 1) : this.sel.push(i); }); }
    else this.sel = items.slice();
    this.anchorSel.clear();
    this.redraw(); this.emit('selection');
  }
  clearSel() { if (this.sel.length || this.anchorSel.size) { this.sel = []; this.anchorSel.clear(); this.redraw(); this.emit('selection'); } }
  selBounds() {
    if (!this.sel.length) return null;
    return this.sel.reduce((r, it) => r ? r.unite(it.bounds) : it.bounds.clone(), null);
  }
  enterScope(group, child) { this.scope = group; this.select(child ? [child] : []); this.emit('scope'); }
  exitScope() { if (!this.scope) return false; const g = this.scope; this.scope = null; this.select([g]); this.emit('scope'); return true; }

  // ---------- history
  commit(label) { if (this.beforeCommit) this.beforeCommit(); this.history.push(label); this.redraw(); this.emit('change', label); }

  // ---------- overlay
  redraw() {
    const ui = this.ui; ui.removeChildren(); ui.activate();
    const z = this.px(1), C = COLORS;
    const line = (a, b, col, w = 1, dash) => { const l = new paper.Path.Line(a, b); l.strokeColor = col; l.strokeWidth = w * z; if (dash) l.dashArray = dash.map(d => d * z); return l; };
    // scope frame
    if (this.scope) { const r = new paper.Path.Rectangle(this.scope.bounds.expand(8 * z)); r.strokeColor = C.sel; r.strokeWidth = z; r.dashArray = [4 * z, 3 * z]; }
    // hover outline
    if (this.hover && !this.sel.includes(this.hover) && this.hover.isInserted()) {
      const h = this.outlineOf(this.hover); h.strokeColor = C.sel; h.strokeWidth = 1.5 * z; h.fillColor = null;
    }
    const direct = this.toolName === 'direct';
    if (this.sel.length) {
      if (direct) this.sel.forEach(it => this.drawAnchors(it));
      else {
        this.sel.forEach(it => { if (this.sel.length > 1) { const o = new paper.Path.Rectangle(it.bounds); o.strokeColor = C.sel; o.strokeWidth = z; o.opacity = 0.6; } });
        const b = this.selBounds();
        if (b) this.drawHandles(b);
        for (const it of this.sel) {
          const gd = it.data && it.data.onPath && it.children.find(c => c.data && c.data.guide);
          if (gd) { const o = gd.clone({ insert: false }); o.transform(it.matrix); o.style = {}; o.strokeColor = '#8d8e94'; o.strokeWidth = z; o.dashArray = [4 * z, 3 * z]; o.parent = this.ui; }
        }
        const g = this.sel.length === 1 && this.toolName === 'select' ? gradInfo(this.sel[0]) : null;
        if (g) this.drawGradHandles(g);
      }
    }
    if (this.marquee) { const m = new paper.Path.Rectangle(this.marquee); m.strokeColor = C.sel; m.strokeWidth = z; m.fillColor = 'rgba(34,191,92,0.07)'; }
    const G = this.doc.guides;
    if (G && (G.x.length || G.y.length)) {
      const vb = this.view.bounds;
      G.x.forEach(x => line(new paper.Point(x, vb.top), new paper.Point(x, vb.bottom), '#2f9bff', 1));
      G.y.forEach(y => line(new paper.Point(vb.left, y), new paper.Point(vb.right, y), '#2f9bff', 1));
    }
    this.guides.forEach(g => line(g[0], g[1], C.guide, 1));
    if (this.penPreview) this.penPreview(ui, z);
    this.content.activate();
    this.emit('overlay');
  }
  outlineOf(item) {
    if (item.className === 'Path' || item.className === 'CompoundPath') { const c = item.clone({ insert: false, deep: true }); c.style = {}; c.parent = this.ui; c.matrix = item.globalMatrix; return c; }
    return new paper.Path.Rectangle(item.bounds);
  }
  handleSize() { return this.px(this.touch ? 14 : 8); }
  handlePoints(b) {
    const s = this.handleSize();
    return {
      nw: b.topLeft, n: b.topCenter, ne: b.topRight, e: b.rightCenter, se: b.bottomRight, s: b.bottomCenter, sw: b.bottomLeft, w: b.leftCenter,
      rot: b.topCenter.subtract(new paper.Point(0, s * 2.6 + this.px(6))),
    };
  }
  drawHandles(b) {
    const z = this.px(1), s = this.handleSize(), C = COLORS;
    const r = new paper.Path.Rectangle(b); r.strokeColor = C.sel; r.strokeWidth = 1.5 * z;
    const hp = this.handlePoints(b);
    const stem = new paper.Path.Line(b.topCenter, hp.rot); stem.strokeColor = C.sel; stem.strokeWidth = z;
    const rot = new paper.Path.Circle(hp.rot, s * 0.62); rot.fillColor = '#fff'; rot.strokeColor = C.sel; rot.strokeWidth = 1.5 * z;
    const tiny = b.width * this.zoom < 24 || b.height * this.zoom < 24;
    for (const k of ['nw', 'ne', 'se', 'sw', 'n', 'e', 's', 'w']) {
      if (tiny && k.length === 1) continue;
      const h = new paper.Path.Rectangle({ center: hp[k], size: [s, s], radius: z * 1.5 });
      h.fillColor = '#fff'; h.strokeColor = C.sel; h.strokeWidth = 1.5 * z;
    }
  }
  drawGradHandles(g) {
    const z = this.px(1), r = this.handleSize() * 0.75;
    const back = new paper.Path.Line(g.O, g.D); back.strokeColor = 'rgba(255,255,255,0.9)'; back.strokeWidth = 4 * z;
    const ln = new paper.Path.Line(g.O, g.D); ln.strokeColor = '#0b0b0d'; ln.strokeWidth = 1.5 * z;
    for (const s of g.stops) {
      const p = g.O.add(g.D.subtract(g.O).multiply(s.o));
      const d = new paper.Path.Rectangle({ center: p, size: [r * 1.2, r * 1.2], radius: z * 2 }); d.fillColor = s.c; d.strokeColor = '#fff'; d.strokeWidth = 2 * z;
      d.rotate(45);
    }
    for (const [p, big] of [[g.O, true], [g.D, false]]) {
      const c = new paper.Path.Circle(p, big ? r : r * 0.8); c.fillColor = '#fff'; c.strokeColor = '#0b0b0d'; c.strokeWidth = 1.5 * z;
    }
  }
  pathsOf(item) {   // editable paths inside an item
    if (item.className === 'Path') return [item];
    if (item.className === 'CompoundPath') return item.children.slice();
    if (item.children) return item.children.flatMap(c => this.pathsOf(c));
    return [];
  }
  drawAnchors(item) {
    const z = this.px(1), s = this.handleSize() * 0.85, C = COLORS;
    const o = this.outlineOf(item); o.strokeColor = C.sel; o.strokeWidth = 1.2 * z; o.fillColor = null;
    if (this.insideLiveText(item) || (this.kind(item) === 'text' && !(item.data && item.data.guide))) return;
    for (const p of this.pathsOf(item)) {
      for (const seg of p.segments) {
        const on = this.anchorSel.has(seg);
        const pt = seg.point;
        if (on || this.anchorSel.size === 0 && false) {}
        if (on) {
          for (const hk of ['handleIn', 'handleOut']) {
            if (seg[hk].isZero()) continue;
            const hp = pt.add(seg[hk]);
            const l = new paper.Path.Line(pt, hp); l.strokeColor = C.sel; l.strokeWidth = z;
            const c = new paper.Path.Circle(hp, s * 0.42); c.fillColor = '#fff'; c.strokeColor = C.sel; c.strokeWidth = 1.2 * z;
          }
        }
        const a = new paper.Path.Rectangle({ center: pt, size: [s, s] });
        a.fillColor = on ? C.sel : '#fff'; a.strokeColor = C.sel; a.strokeWidth = 1.2 * z;
      }
    }
  }
}
