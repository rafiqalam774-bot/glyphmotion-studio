// Smart guides: snap a moving/resizing rectangle to edges and centres of siblings and the artboard.
export function snapTargets(ed, exclude) {
  const xs = [], ys = [];
  const add = r => { xs.push(r.left, r.center.x, r.right); ys.push(r.top, r.center.y, r.bottom); };
  add(new paper.Rectangle(0, 0, ed.doc.w, ed.doc.h));
  const G = ed.doc.guides; if (G) { xs.push(...G.x); ys.push(...G.y); }
  for (const it of ed.root().children) {
    if (!it.visible || exclude.includes(it)) continue;
    add(it.bounds);
  }
  return { xs, ys };
}

// rect: proposed rect; which: {x:[keys], y:[keys]} which edges may snap
export function snapRect(ed, rect, targets, which = { x: ['left', 'cx', 'right'], y: ['top', 'cy', 'bottom'] }) {
  if (ed.noSnap) { ed.guides = []; return new paper.Point(0, 0); }
  const th = ed.px(ed.touch ? 9 : 6);
  const val = { left: rect.left, cx: rect.center.x, right: rect.right, top: rect.top, cy: rect.center.y, bottom: rect.bottom };
  let best = { x: null, y: null };
  for (const k of which.x) for (const t of targets.xs) { const d = t - val[k]; if (Math.abs(d) <= th && (!best.x || Math.abs(d) < Math.abs(best.x.d))) best.x = { d, t }; }
  for (const k of which.y) for (const t of targets.ys) { const d = t - val[k]; if (Math.abs(d) <= th && (!best.y || Math.abs(d) < Math.abs(best.y.d))) best.y = { d, t }; }
  const dx = best.x ? best.x.d : 0, dy = best.y ? best.y.d : 0;
  const r = new paper.Rectangle(rect.x + dx, rect.y + dy, rect.width, rect.height); const pad = ed.px(14);
  const g = [];
  if (best.x) { const top = Math.min(r.top, 0) - pad, bot = Math.max(r.bottom, ed.doc.h) + pad; g.push([new paper.Point(best.x.t, top), new paper.Point(best.x.t, bot)]); }
  if (best.y) { const l = Math.min(r.left, 0) - pad, rr = Math.max(r.right, ed.doc.w) + pad; g.push([new paper.Point(l, best.y.t), new paper.Point(rr, best.y.t)]); }
  ed.guides = g;
  return new paper.Point(dx, dy);
}

export function snapPoint(ed, pt, exclude = []) {
  const t = snapTargets(ed, exclude);
  const d = snapRect(ed, new paper.Rectangle(pt, pt), t, { x: ['left'], y: ['top'] });
  return pt.add(d);
}
