// Effects (drop shadow, layer blur) and gradients.
// Effects live in item.data.fx = { shadow:{on,x,y,b,c,o}, blur:{on,r} }.
// On canvas they are rendered by wrapping paper's Item#draw; in SVG/PNG export they become real SVG filters.
// Gradients are native paper.js gradient colours applied to every leaf path, so they serialise, undo and export as SVG.

export const BLEND_MODES = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn',
  'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity'];
export const FX_DEFAULTS = { shadow: { on: true, x: 0, y: 12, b: 24, c: '#000000', o: 0.3 }, blur: { on: true, r: 6 } };

export function hasFx(item) {
  const fx = item._data && item._data.fx;
  return !!(fx && ((fx.shadow && fx.shadow.on) || (fx.blur && fx.blur.on && fx.blur.r > 0)));
}
function rgba(hex, a) {
  const c = new paper.Color(hex); c.alpha = a; return c.toCSS(false);
}

// --- canvas rendering of effects
export function installEffectsRenderer(ed) {
  const proto = paper.Item.prototype;
  if (proto.__gmsFx) return;
  const orig = proto.draw;
  proto.draw = function (ctx, param, psm) {
    if (!hasFx(this) || this.layer === ed.ui) return orig.call(this, ctx, param, psm);
    const fx = this._data.fx, m = this.globalMatrix;
    const s = ed.view.zoom * (ed.view.pixelRatio || 1) * Math.hypot(m.a, m.b);
    ctx.save();
    if (fx.shadow && fx.shadow.on) {
      ctx.shadowColor = rgba(fx.shadow.c || '#000', fx.shadow.o ?? 0.3);
      ctx.shadowBlur = Math.max(0, fx.shadow.b) * s; ctx.shadowOffsetX = fx.shadow.x * s; ctx.shadowOffsetY = fx.shadow.y * s;
    }
    if (fx.blur && fx.blur.on && fx.blur.r > 0 && 'filter' in ctx) ctx.filter = `blur(${fx.blur.r * s}px)`;
    try { orig.call(this, ctx, param, psm); } finally { ctx.restore(); }
  };
  proto.__gmsFx = true;
}

// --- SVG export: wrap items that carry effects in <g filter>, returns svg markup for a list of items
export function itemsToSVG(items, opts = {}) {
  const defs = [], parts = [];
  let n = 0;
  const marked = [];
  const mark = it => { if (hasFx(it)) { marked.push([it, it.name]); it.name = `gmsfx-${n++}`; } (it.children || []).forEach(mark); };
  // hide text-on-path guides while exporting
  const guides = [];
  const hideGuides = it => { if (it.data && it.data.guide) { guides.push([it, it.name]); it.name = `gmsguide-${guides.length}`; } (it.children || []).forEach(hideGuides); };
  items.forEach(mark); items.forEach(hideGuides);
  try {
    for (const it of items) {
      if (!it.visible) continue;
      const el = it.exportSVG({ asString: false, precision: 3, matchShapes: false });
      const holder = document.createElement('div'); holder.appendChild(el);
      holder.querySelectorAll('[id^="gmsguide-"]').forEach(n => n.remove());
      for (const [orig, name] of marked) {
        const node = holder.querySelector(`[id="${orig.name}"]`); if (!node) continue;
        const fx = orig.data.fx, fid = `fx${defs.length}`;
        let f = `<filter id="${fid}" x="-50%" y="-50%" width="200%" height="200%" color-interpolation-filters="sRGB">`;
        let src = 'SourceGraphic';
        if (fx.blur && fx.blur.on && fx.blur.r > 0) { f += `<feGaussianBlur in="SourceGraphic" stdDeviation="${fx.blur.r / 2}" result="b"/>`; src = 'b'; }
        if (fx.shadow && fx.shadow.on) {
          f += `<feGaussianBlur in="${src === 'b' ? 'b' : 'SourceAlpha'}" stdDeviation="${Math.max(0, fx.shadow.b) / 2}" result="sb"/>`
            + `<feOffset in="sb" dx="${fx.shadow.x}" dy="${fx.shadow.y}" result="so"/>`
            + `<feFlood flood-color="${fx.shadow.c || '#000'}" flood-opacity="${fx.shadow.o ?? 0.3}"/><feComposite in2="so" operator="in" result="sc"/>`
            + `<feMerge><feMergeNode in="sc"/><feMergeNode in="${src}"/></feMerge>`;
        }
        f += '</filter>';
        defs.push(f);
        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        g.setAttribute('filter', `url(#${fid})`);
        node.parentNode.insertBefore(g, node); g.appendChild(node);
        if (name) node.setAttribute('id', name.replace(/\s+/g, '-')); else node.removeAttribute('id');
      }
      parts.push(holder.innerHTML);
    }
  } finally {
    marked.forEach(([it, name]) => { it.name = name || null; });
    guides.forEach(([g, name]) => { g.name = name || null; });
  }
  return { defs: defs.join(''), body: parts.join('') };
}

// --- gradients
export function leaves(item) {
  const out = [];
  const walk = it => { if (it.data && (it.data.placeholder || it.data.guide)) return; if (it.className === 'Path' || it.className === 'CompoundPath') out.push(it); else (it.children || []).forEach(walk); };
  walk(item); return out;
}
export function gradInfo(item) {
  const l = leaves(item)[0]; if (!l || !l.fillColor || !l.fillColor.gradient) return null;
  const c = l.fillColor;
  return {
    radial: !!c.gradient.radial,
    stops: c.gradient.stops.map(s => ({ c: s.color.toCSS(false), o: s.offset ?? 0 })),
    O: l.localToGlobal(c.origin), D: l.localToGlobal(c.destination), leaf: l,
  };
}
export function applyGradient(item, { radial, stops, O, D }) {
  if (!O || !D) {
    const b = item.bounds;
    O = radial ? b.center : b.leftCenter; D = radial ? b.center.add(new paper.Point(Math.max(b.width, b.height) / 2, 0)) : b.rightCenter;
  }
  const st = stops.slice().sort((a, b) => a.o - b.o).map(s => [s.c, Math.max(0, Math.min(1, s.o))]);
  for (const l of leaves(item)) {
    l.fillColor = new paper.Color({ gradient: { stops: st, radial: !!radial }, origin: l.globalToLocal(O), destination: l.globalToLocal(D) });
  }
}
export function cssGradient(stops) {
  return `linear-gradient(90deg, ${stops.slice().sort((a, b) => a.o - b.o).map(s => `${s.c} ${Math.round(s.o * 100)}%`).join(', ')})`;
}
export function mixColor(a, b, t) {
  const A = new paper.Color(a), B = new paper.Color(b);
  return new paper.Color(A.red + (B.red - A.red) * t, A.green + (B.green - A.green) * t, A.blue + (B.blue - A.blue) * t, A.alpha + (B.alpha - A.alpha) * t).toCSS(false);
}
