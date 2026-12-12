// Advanced vector geometry: corner rounding, offset path, outline stroke (Clipper), island splitting,
// knife cuts, divide / shape-builder regions.
import { newId } from './editor.js';
import { toPathItem } from './text.js';

const SC = 100;                       // Clipper works in integers: 1 unit = 1/100 px
const MIN_AREA = 0.5;

export const isPathItem = it => it && (it.className === 'Path' || it.className === 'CompoundPath');
export const subPaths = it => it.className === 'CompoundPath' ? it.children.slice() : [it];
export function leafPaths(item) {
  const out = [];
  const walk = it => { if (it.data && (it.data.placeholder || it.data.guide)) return; if (isPathItem(it)) out.push(it); else (it.children || []).forEach(walk); };
  walk(item); return out;
}
function copyStyle(from, to) {
  to.fillColor = from.fillColor ? from.fillColor.clone() : null; to.strokeColor = from.strokeColor ? from.strokeColor.clone() : null;
  to.strokeWidth = from.strokeWidth; to.strokeJoin = from.strokeJoin; to.strokeCap = from.strokeCap;
  if (from.dashArray && from.dashArray.length) to.dashArray = from.dashArray.slice();
  to.opacity = from.opacity;
  return to;
}

// ------------------------------------------------------------------ corner radius
// Rounds sharp corners with a true circular-arc Bézier approximation; r is the distance from the corner to the arc ends.
export function roundSegment(seg, r) {
  const path = seg.path; if (!path) return false;
  const closed = path.closed, segs = path.segments;
  if (!closed && (seg.isFirst() || seg.isLast())) return false;
  if (!seg.handleIn.isZero() || !seg.handleOut.isZero()) return false;           // already smooth
  const cin = seg.previous.curve, cout = seg.curve;
  if (!cin || !cout) return false;
  const r1 = Math.min(r, cin.length * 0.5, cout.length * 0.5);
  if (r1 < 0.01) return false;
  const tA = cin.getTangentAt(cin.length - r1), tB = cout.getTangentAt(r1);
  const phi = Math.acos(Math.max(-1, Math.min(1, tA.dot(tB))));                 // turning angle
  if (phi < 1e-3) return false;
  cout.divideAtTime(cout.getTimeAt(r1));
  cin.divideAtTime(cin.getTimeAt(cin.length - r1));
  const a = seg.previous, b = seg.next;
  const h = (4 / 3) * Math.tan(phi / 4) * r1 / Math.tan(phi / 2);
  seg.remove();
  a.handleOut = tA.multiply(h); b.handleIn = tB.multiply(-h);
  return true;
}
export function roundCorners(items, r, onlySegs) {
  let n = 0;
  if (onlySegs && onlySegs.length) { for (const s of onlySegs) if (roundSegment(s, r)) n++; return n; }
  for (const it of items) for (const l of leafPaths(it)) for (const p of subPaths(l)) {
    for (const s of p.segments.slice()) if (s.path && roundSegment(s, r)) n++;
  }
  return n;
}

// ------------------------------------------------------------------ Clipper helpers
function toClip(item, tol = 0.25) {
  const out = [];
  for (const p of subPaths(item)) {
    const f = p.clone({ insert: false }); f.flatten(tol);
    const pts = f.segments.map(s => ({ X: Math.round(s.point.x * SC), Y: Math.round(s.point.y * SC) }));
    if (pts.length >= 2) out.push(pts);
  }
  return out;
}
// Rebuild clean Bézier geometry from a polygon: sharp corners stay sharp, smooth runs are curve-fitted.
function fitPolygon(P, tol = 0.3, cornerDeg = 28) {
  const n = P.length; if (n < 3) return null;
  const pt = i => P[(i + n) % n];
  const isCorner = i => { const a = pt(i).subtract(pt(i - 1)), b = pt(i + 1).subtract(pt(i)); if (a.length < 1e-6 || b.length < 1e-6) return false; return Math.abs(a.getDirectedAngle(b)) > cornerDeg; };
  const corners = []; for (let i = 0; i < n; i++) if (isCorner(i)) corners.push(i);
  const out = new paper.Path({ insert: false, closed: true });
  if (!corners.length) { const p = new paper.Path({ segments: P, closed: true, insert: false }); p.simplify(tol); return p; }
  for (let k = 0; k < corners.length; k++) {
    const a = corners[k], b = corners[(k + 1) % corners.length];
    const run = []; let i = a; do { run.push(pt(i)); i = (i + 1) % n; } while (i !== (b + 1) % n && run.length <= n);
    let segs;
    if (run.length <= 3) segs = run.map(q => new paper.Segment(q));
    else { const r = new paper.Path({ segments: run, insert: false }); r.simplify(tol); segs = r.segments.map(s => s.clone()); }
    // corners keep zero handles on the outside; drop the duplicate joint
    if (out.segments.length) { const last = out.lastSegment; last.handleOut = segs[0].handleOut; segs = segs.slice(1); }
    segs.forEach(sg => out.add(sg));
  }
  if (out.segments.length > 1 && out.firstSegment.point.getDistance(out.lastSegment.point) < 1e-6) { out.firstSegment.handleIn = out.lastSegment.handleIn; out.lastSegment.remove(); }
  return out;
}
function fromClip(paths) {
  const cp = new paper.CompoundPath({ insert: false });
  paths = ClipperLib.Clipper.CleanPolygons(paths, 0.25 * SC);     // drop sub-pixel noise so real corners are detected
  for (const pts of paths) {
    if (pts.length < 3) continue;
    const p = fitPolygon(pts.map(q => new paper.Point(q.X / SC, q.Y / SC)));
    if (p) cp.addChild(p);
  }
  cp.fillRule = 'nonzero';
  return cp;
}
const JT = j => j === 'round' ? ClipperLib.JoinType.jtRound : j === 'bevel' ? ClipperLib.JoinType.jtSquare : ClipperLib.JoinType.jtMiter;
const ET = c => c === 'round' ? ClipperLib.EndType.etOpenRound : c === 'square' ? ClipperLib.EndType.etOpenSquare : ClipperLib.EndType.etOpenButt;

export function clipperReady() { return typeof window.ClipperLib !== 'undefined'; }

// Offset (inset/outset) a filled shape by d units.
export function offsetItem(item, d, join = 'round') {
  const src = toClip(item);
  const norm = ClipperLib.Clipper.SimplifyPolygons(src, ClipperLib.PolyFillType.pftNonZero);
  const co = new ClipperLib.ClipperOffset(4, 0.25 * SC * 0.1);
  co.AddPaths(norm, JT(join), ClipperLib.EndType.etClosedPolygon);
  const sol = new ClipperLib.Paths(); co.Execute(sol, d * SC);
  return fromClip(sol);
}

// Turn a stroke into a filled outline shape (keeps the fill as a separate shape underneath).
export function outlineStroke(path) {
  const w = path.strokeWidth || 0; if (!path.strokeColor || w <= 0) return null;
  const co = new ClipperLib.ClipperOffset(4, 0.25 * SC * 0.1);
  for (const p of subPaths(path)) {
    const pts = toClip(p)[0]; if (!pts) continue;
    co.AddPath(pts, JT(path.strokeJoin), p.closed ? ClipperLib.EndType.etClosedLine : ET(path.strokeCap));
  }
  const sol = new ClipperLib.Paths(); co.Execute(sol, (w / 2) * SC);
  const shape = fromClip(sol); shape.fillColor = path.strokeColor.clone(); shape.strokeColor = null; shape.strokeWidth = 0;
  return shape;
}

// ------------------------------------------------------------------ islands / regions
// Split a (compound) result into independent shapes, each keeping its own holes.
export function splitIslands(item) {
  if (!item) return [];
  if (item.className === 'Path') return Math.abs(item.area) > MIN_AREA ? [item] : [];
  const kids = item.children.filter(c => Math.abs(c.area) > MIN_AREA);
  if (kids.length <= 1) { const one = kids[0]; if (!one) return []; const p = one.clone({ insert: false }); return [copyStyle(item, p)]; }
  const depth = kids.map(c => { const pt = c.interiorPoint; return kids.filter(o => o !== c && o.contains(pt) && Math.abs(o.area) > Math.abs(c.area)).length; });
  const out = [];
  kids.forEach((c, i) => {
    if (depth[i] % 2) return;                     // holes are attached to their outer shape
    const holes = kids.filter((h, j) => depth[j] === depth[i] + 1 && c.contains(h.interiorPoint));
    if (!holes.length) { out.push(copyStyle(item, c.clone({ insert: false }))); return; }
    const cp = new paper.CompoundPath({ children: [c.clone({ insert: false }), ...holes.map(h => h.clone({ insert: false }))], insert: false });
    cp.fillRule = 'evenodd'; out.push(copyStyle(item, cp));
  });
  return out;
}

// All non-overlapping regions formed by the given shapes; each region takes the style of the topmost shape covering it.
export function regions(items) {
  let regs = [];
  let union = null;
  for (const it of items) {
    const S = toPathItem(null, it); if (!S) continue;
    const st = leafPaths(it)[0] || S;
    const next = [];
    for (const R of regs) {
      const inter = R.item.intersect(S, { insert: false }); const diff = R.item.subtract(S, { insert: false });
      if (inter && Math.abs(inter.area) > MIN_AREA) next.push({ item: inter, style: st });
      if (diff && Math.abs(diff.area) > MIN_AREA) next.push({ item: diff, style: R.style });
    }
    const rest = union ? S.subtract(union, { insert: false }) : S.clone({ insert: false });
    if (rest && Math.abs(rest.area) > MIN_AREA) next.push({ item: rest, style: st });
    union = union ? union.unite(S, { insert: false }) : S.clone({ insert: false });
    regs = next;
  }
  const out = [];
  for (const r of regs) for (const piece of splitIslands(r.item)) { copyStyle(r.style, piece); piece.opacity = 1; out.push(piece); }
  return out;
}

// Knife: cut every closed shape the stroke crosses into separate pieces.
export function knifeCut(ed, stroke) {
  const pts = toClip(stroke, 0.5)[0]; if (!pts || pts.length < 2) return 0;
  const co = new ClipperLib.ClipperOffset(2, 25);
  co.AddPath(pts, ClipperLib.JoinType.jtRound, ClipperLib.EndType.etOpenButt);
  const sol = new ClipperLib.Paths(); co.Execute(sol, 0.35 * SC);
  const blade = fromClip(sol);
  let cuts = 0;
  const targets = ed.root().children.filter(i => i.visible && !i.locked && i.bounds.intersects(stroke.bounds));
  for (const top of targets) {
    for (const leaf of (top.data && top.data.kind === 'text') ? [top] : leafPaths(top)) {
      if (!leaf.bounds.intersects(stroke.bounds)) continue;
      const shape = toPathItem(null, leaf); if (!shape) continue;
      const closed = subPaths(shape).every(p => p.closed); if (!closed) continue;
      if (!shape.intersects(stroke) && !shape.getIntersections(stroke).length) continue;
      const res = shape.subtract(blade, { insert: false });
      const pieces = splitIslands(res); if (pieces.length < 2) continue;
      const parent = leaf.parent;
      pieces.forEach((p, k) => { copyStyle(leaf.className === 'Group' ? shape : leaf, p); p.data = { id: newId() }; p.name = (leaf.name || 'Shape') + ` ${k + 1}`;
        if (parent.globalMatrix && !parent.globalMatrix.isIdentity() && leaf.className !== 'Group') p.transform(parent.globalMatrix.inverted());
        p.insertAbove(leaf); });
      leaf.remove(); cuts++;
    }
  }
  return cuts;
}
