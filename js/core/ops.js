// Document operations. Each mutating op commits one history step.
import { outlineText, toPathItem } from './text.js';
import { newId } from './editor.js';
import { regions, offsetItem, outlineStroke as strokeToShape, roundCorners, leafPaths, clipperReady } from './vector.js';
import { textOnPath as putOnPath } from './text.js';

const order = (ed, items) => items.slice().sort((a, b) => a.isAbove(b) ? 1 : -1);   // bottom -> top

export const BOOLEAN = { unite: 'Unite', subtract: 'Subtract', intersect: 'Intersect', exclude: 'Exclude' };

export function canBoolean(ed) { return ed.sel.length >= 2 && ed.sel.every(i => i.className !== 'Raster'); }

export function boolean(ed, op) {
  if (!canBoolean(ed)) return { error: 'Select two or more shapes' };
  const items = order(ed, ed.sel);
  const paths = items.map(i => toPathItem(ed, i)).filter(Boolean);
  if (paths.length < 2) return { error: 'Nothing to combine' };
  const bottom = items[0];
  let res = paths[0] === bottom ? bottom.clone({ insert: false }) : paths[0];
  for (let k = 1; k < paths.length; k++) {
    const p = paths[k];
    if (op === 'subtract') res = res.subtract(p, { insert: false });          // bottom shape minus everything in front
    else if (op === 'intersect') res = res.intersect(p, { insert: false });
    else if (op === 'exclude') res = res.exclude(p, { insert: false });
    else res = res.unite(p, { insert: false });
  }
  if (!res || res.isEmpty()) {
    return { error: op === 'intersect' ? 'The shapes do not overlap' : 'Result is empty' };
  }
  const st = paths[0];
  res.fillColor = st.fillColor; res.strokeColor = st.strokeColor; res.strokeWidth = st.strokeWidth;
  if (res.className === 'CompoundPath' && res.children.length === 1) { const only = res.children[0]; only.style = res.style; res = only; }
  res.data = { id: newId() }; res.name = BOOLEAN[op];
  res.opacity = bottom.opacity;
  res.insertAbove(items[items.length - 1]);
  // bring into parent's coordinate space (booleans were computed in project space)
  if (res.parent && res.parent.globalMatrix && !res.parent.globalMatrix.isIdentity()) res.transform(res.parent.globalMatrix.inverted());
  items.forEach(i => i.remove());
  ed.select([res]); ed.commit(BOOLEAN[op]);
  return { ok: true };
}

export function align(ed, how) {
  const items = ed.sel; if (!items.length) return;
  const ref = items.length === 1 ? new paper.Rectangle(0, 0, ed.doc.w, ed.doc.h) : ed.selBounds();
  for (const it of items) {
    const b = it.bounds; let d = new paper.Point(0, 0);
    if (how === 'left') d.x = ref.left - b.left; if (how === 'hcenter') d.x = ref.center.x - b.center.x; if (how === 'right') d.x = ref.right - b.right;
    if (how === 'top') d.y = ref.top - b.top; if (how === 'vcenter') d.y = ref.center.y - b.center.y; if (how === 'bottom') d.y = ref.bottom - b.bottom;
    it.translate(d);
  }
  ed.commit('Align');
}

export function distribute(ed, axis) {
  const items = ed.sel.slice(); if (items.length < 3) return;
  const k = axis === 'h' ? 'x' : 'y', lo = axis === 'h' ? 'left' : 'top', size = axis === 'h' ? 'width' : 'height';
  items.sort((a, b) => a.bounds[lo] - b.bounds[lo]);
  const first = items[0].bounds, last = items[items.length - 1].bounds;
  const total = items.reduce((s, i) => s + i.bounds[size], 0);
  const gap = ((last[lo] + last[size]) - first[lo] - total) / (items.length - 1);
  let cur = first[lo] + first[size] + gap;
  for (let i = 1; i < items.length - 1; i++) {
    const b = items[i].bounds; const d = new paper.Point(0, 0); d[k] = cur - b[lo]; items[i].translate(d); cur += b[size] + gap;
  }
  ed.commit('Distribute');
}

export function group(ed) {
  const items = order(ed, ed.sel); if (items.length < 2) return;
  const top = items[items.length - 1];
  const g = new paper.Group({ insert: false }); g.data = { id: newId() }; g.name = 'Group';
  g.insertAbove(top); g.addChildren(items);
  ed.select([g]); ed.commit('Group');
}

export function ungroup(ed) {
  const out = [];
  for (const g of ed.sel) {
    if (ed.kind(g) === 'text') { const o = outlineText(ed, g); const kids = o.removeChildren(); kids.forEach(k => k.insertBelow(o)); o.remove(); out.push(...kids); continue; }
    if (g.className !== 'Group') { out.push(g); continue; }
    const kids = g.children.slice();
    kids.forEach(k => { if (!g.applyMatrix) k.transform(g.matrix); k.insertBelow(g); ed.ensure(k); });
    g.remove(); out.push(...kids);
  }
  ed.select(out); ed.commit('Ungroup');
}

export function outline(ed) {
  const res = []; let n = 0;
  for (const it of ed.sel) { if (ed.kind(it) === 'text') { res.push(outlineText(ed, it)); n++; } else res.push(it); }
  if (!n) return false;
  ed.select(res); ed.commit('Convert to outlines'); return true;
}

export function arrange(ed, how) {
  const items = order(ed, ed.sel); if (!items.length) return;
  if (how === 'front') items.forEach(i => i.bringToFront());
  if (how === 'back') items.slice().reverse().forEach(i => i.sendToBack());
  if (how === 'forward') items.slice().reverse().forEach(i => { const n = i.nextSibling; if (n && !ed.sel.includes(n)) i.insertAbove(n); });
  if (how === 'backward') items.forEach(i => { const p = i.previousSibling; if (p && !ed.sel.includes(p)) i.insertBelow(p); });
  ed.redraw(); ed.commit('Arrange');
}

export function flip(ed, axis) {
  const b = ed.selBounds(); if (!b) return;
  ed.sel.forEach(i => i.scale(axis === 'h' ? -1 : 1, axis === 'v' ? -1 : 1, b.center));
  ed.commit(axis === 'h' ? 'Flip horizontal' : 'Flip vertical');
}

export function cloneItem(ed, it) {
  const c = it.clone(); c.data = JSON.parse(JSON.stringify(it.data || {})); c.data.id = newId();
  if (c.children) { const walk = x => { (x.children || []).forEach(k => { k.data = { ...(k.data || {}), id: newId() }; walk(k); }); }; walk(c); }
  return c;
}

export function duplicate(ed, offset = 24) {
  if (!ed.sel.length) return;
  const out = order(ed, ed.sel).map(i => { const c = cloneItem(ed, i); c.translate(new paper.Point(offset, offset)); return c; });
  ed.select(out); ed.commit('Duplicate');
}

export function remove(ed) {
  if (!ed.sel.length) return false;
  ed.sel.forEach(i => i.remove()); ed.select([]); ed.commit('Delete');
  if (ed.scope && !ed.scope.children.length) { const s = ed.scope; ed.scope = null; s.remove(); ed.emit('scope'); }
  return true;
}

export function nudge(ed, dx, dy) { if (!ed.sel.length) return; ed.sel.forEach(i => i.translate(new paper.Point(dx, dy))); ed.redraw(); ed.emit('selection'); ed._nudgeCommit && clearTimeout(ed._nudgeCommit); ed._nudgeCommit = setTimeout(() => ed.commit('Move'), 350); }

export function toggle(ed, item, prop) {
  if (prop === 'visible') item.visible = !item.visible; else item.locked = !item.locked;
  if ((prop === 'visible' && !item.visible) || (prop === 'locked' && item.locked)) ed.sel = ed.sel.filter(s => s !== item);
  ed.commit(prop === 'visible' ? 'Visibility' : 'Lock'); ed.emit('selection');
}

// ---- anchor (direct selection) operations
export function anchorOp(ed, op) {
  const segs = [...ed.anchorSel]; if (!segs.length && op !== 'close') return false;
  if (op === 'smooth') segs.forEach(s => s.smooth({ type: 'catmull-rom' }));
  if (op === 'corner') segs.forEach(s => { s.handleIn = null; s.handleOut = null; });
  if (op === 'delete') {
    segs.forEach(s => { const p = s.path; if (!p) return; if (p.segments.length <= 2) p.remove(); else s.remove(); });
    ed.anchorSel.clear(); ed.sel = ed.sel.filter(i => i.isInserted());
  }
  if (op === 'close') { ed.sel.forEach(i => ed.pathsOf(i).forEach(p => { if (!p.closed) p.closed = true; })); }
  ed.redraw(); ed.emit('selection'); ed.commit({ smooth: 'Smooth points', corner: 'Corner points', delete: 'Delete points', close: 'Close path' }[op]);
  return true;
}

// ---- advanced path operations

export function divide(ed) {
  const items = order(ed, ed.sel); if (items.length < 2) return { error: 'Select two or more shapes to divide' };
  const regs = regions(items); if (!regs.length) return { error: 'Nothing to divide' };
  const top = items[items.length - 1];
  const g = new paper.Group({ insert: false }); g.name = 'Divided'; g.data = { id: newId() };
  regs.forEach((r, k) => { r.data = { id: newId() }; r.name = `Piece ${k + 1}`; g.addChild(r); });
  g.insertAbove(top); items.forEach(i => i.remove());
  ed.select([g]); ed.commit('Divide'); return { ok: true, n: regs.length };
}

export function offsetPath(ed, d, join = 'round') {
  if (!clipperReady()) return { error: 'The path engine is still loading' };
  const out = [];
  for (const it of ed.sel) {
    const src = toPathItem(ed, it); if (!src) continue;
    const res = offsetItem(src, d, join);
    if (!res.children.length) continue;
    res.fillColor = src.fillColor || (src.strokeColor ? src.strokeColor : '#0b0b0d'); res.strokeColor = null;
    res.data = { id: newId() }; res.name = `Offset ${d > 0 ? '+' : ''}${d}`;
    if (d > 0) res.insertBelow(it); else res.insertAbove(it);
    out.push(res);
  }
  if (!out.length) return { error: 'Select a filled shape to offset' };
  ed.select(out); ed.commit('Offset path'); return { ok: true };
}

export function outlineStroke(ed) {
  if (!clipperReady()) return { error: 'The path engine is still loading' };
  let n = 0; const out = [];
  for (const it of ed.sel) {
    const ls = leafPaths(it).filter(p => p.strokeColor && p.strokeWidth > 0);
    if (!ls.length) { out.push(it); continue; }
    for (const p of ls) {
      const shape = strokeToShape(p); if (!shape) continue;
      shape.data = { id: newId() }; shape.name = 'Outlined stroke';
      if (p.fillColor) { const f = p.clone(); f.strokeColor = null; f.strokeWidth = 0; f.data = { id: newId() }; f.name = 'Fill'; const g = new paper.Group({ insert: false }); g.name = 'Outlined'; g.data = { id: newId() }; g.insertAbove(p); g.addChildren([f, shape]); p.remove(); out.push(g); }
      else { shape.insertAbove(p); p.remove(); out.push(shape); }
      n++;
    }
  }
  if (!n) return { error: 'Select something with a stroke to outline it' };
  ed.select(out.filter(i => i.isInserted())); ed.commit('Outline stroke'); return { ok: true };
}

export function cornerRadius(ed, r) {
  const segs = [...ed.anchorSel];
  const n = roundCorners(ed.sel, r, segs.length ? segs : null);
  ed.anchorSel.clear();
  if (!n) return { error: 'No sharp corners to round' };
  ed.commit('Corner radius'); return { ok: true, n };
}

export function textOnPath(ed) {
  const t = ed.sel.find(i => i.data && i.data.kind === 'text');
  const p = ed.sel.find(i => i !== t && (i.className === 'Path' || i.className === 'CompoundPath'));
  if (!t || !p || ed.sel.length !== 2) return { error: 'Select one live text and one path, then choose Text on path' };
  putOnPath(ed, t, p); ed.select([t]); ed.commit('Text on path'); return { ok: true };
}
