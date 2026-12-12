// Live text objects: a Group (applyMatrix=false) whose children are the fonts' real glyph outlines.
// Editing text properties rebuilds the glyphs; "Convert to outlines" turns it into plain editable vector letters.
import { getFont, loadFont, layoutText, nearestWeight } from './fonts.js';
import { newId, COLORS } from './editor.js';

// paper.js refuses names made only of digits, so digits get a readable label
export const glyphName = ch => /^\d+$/.test(ch) ? `Digit ${ch}` : (ch || 'Glyph');

export const TEXT_DEFAULTS = { text: 'Type', family: 'poppins', weight: 800, size: 160, tracking: 0, lineHeight: 1.1, align: 'left' };

function styleOf(group) {
  const c = group.children.find(k => !(k.data && (k.data.placeholder || k.data.guide)));
  if (!c) return group.data.style || { fill: COLORS.ink, stroke: null, strokeWidth: 0 };
  const css = col => col && !col.gradient ? col.toCSS(true) : (col && col.gradient ? col.gradient.stops[0].color.toCSS(true) : null);
  return { fill: css(c.fillColor), stroke: css(c.strokeColor), strokeWidth: c.strokeWidth || 0, dash: c.dashArray && c.dashArray.length ? c.dashArray.slice() : null };
}

export function buildGlyphs(group) {
  const t = group.data;
  const font = getFont(t.family, t.weight);
  if (!font) return false;
  const style = group.children.length ? styleOf(group) : (t.style || { fill: COLORS.ink });
  const c0 = group.children.find(c => !(c.data && (c.data.placeholder || c.data.guide)));
  const fillObj = c0 && c0.fillColor ? c0.fillColor.clone() : null, strokeObj = c0 && c0.strokeColor ? c0.strokeColor.clone() : null;
  const guide = group.children.find(c => c.data && c.data.guide) || null;
  group.removeChildren();
  if (guide) group.addChild(guide);
  const L = layoutText(font, t.text, t.size, t.tracking, t.lineHeight);
  // per-line alignment
  const lineW = {};
  L.glyphs.forEach(g => { lineW[g.line] = Math.max(lineW[g.line] || 0, g.x + g.adv); });
  // text on a path: start offset along the guide (align centre puts the middle of the text at the offset)
  const glen = guide ? guide.length : 0;
  const start = guide ? (t.pathOffset ?? (t.align === 'center' ? 0.5 : 0)) * glen - (t.align === 'center' ? L.width / 2 : t.align === 'right' ? L.width : 0) : 0;
  for (const g of L.glyphs) {
    if (!g.d || g.d.length < 4) continue;      // spaces and empty glyphs carry no outline
    if (guide && g.line > 0) continue;          // path text is a single line
    const cp = new paper.CompoundPath({ pathData: g.d, insert: false });
    if (guide) {
      const mid = start + g.x + g.adv / 2;
      const at = guide.closed ? ((mid % glen) + glen) % glen : mid;
      if (at < 0 || at > glen) continue;          // glyphs past the ends of an open path are hidden
      const pt = guide.getPointAt(at), tan = guide.getTangentAt(at);
      cp.translate(new paper.Point(-(g.x + g.adv / 2), t.pathFlip ? t.size * 0.72 : 0));
      if (t.pathFlip) cp.rotate(180, new paper.Point(0, 0));
      cp.rotate(tan.angle, new paper.Point(0, 0)); cp.translate(pt);
    } else {
      let dx = 0;
      if (t.align === 'center') dx = -lineW[g.line] / 2; else if (t.align === 'right') dx = -lineW[g.line];
      if (dx) cp.translate(new paper.Point(dx, 0));
    }
    cp.name = glyphName(g.ch); cp.data = { glyph: g.ch };
    cp.fillColor = fillObj ? fillObj.clone() : (style.fill || null); cp.strokeColor = strokeObj ? strokeObj.clone() : (style.stroke || null); cp.strokeWidth = style.strokeWidth || 0;
    if (style.dash) cp.dashArray = style.dash;
    cp.fillRule = 'nonzero';
    group.addChild(cp);
  }
  if (guide) t.guideSig = guide.pathData.length + ':' + Math.round(guide.length * 100);
  // keep a hit area for empty text so it stays selectable
  if (!group.children.filter(c => !(c.data && c.data.guide)).length) {
    const r = new paper.Path.Rectangle({ point: [0, -t.size * 0.8], size: [t.size * 0.5, t.size], insert: false });
    r.fillColor = 'rgba(0,0,0,0.001)'; r.data = { placeholder: true }; group.addChild(r);
  }
  t.style = styleOf(group);
  return true;
}

export async function createText(ed, props, point) {
  const t = { ...TEXT_DEFAULTS, ...props, kind: 'text' };
  t.weight = nearestWeight(t.family, t.weight);
  await loadFont(t.family, t.weight);
  const g = new paper.Group({ applyMatrix: false, insert: false });
  g.data = { ...t, id: newId() };
  g.data.style = props.style || { fill: ed.defaults.fill || COLORS.ink };
  buildGlyphs(g);
  g.translate(point);
  return g;
}

export async function updateText(ed, group, patch) {
  Object.assign(group.data, patch);
  if (patch.family || patch.weight) group.data.weight = nearestWeight(group.data.family, group.data.weight);
  await loadFont(group.data.family, group.data.weight);
  // keep the visual top-left anchored while the glyphs change
  const before = group.bounds.topLeft;
  buildGlyphs(group);
  if ((patch.size || patch.family || patch.weight) && !group.data.onPath) {
    const after = group.bounds.topLeft; group.translate(before.subtract(after));
  }
}

// Convert live text to a group of letter outlines (each letter an independent CompoundPath).
export function outlineText(ed, group) {
  const out = new paper.Group({ insert: false });
  out.name = (group.data.text || 'Text').replace(/\n/g, ' ').slice(0, 24) + ' outlines';
  out.data = { id: newId(), kind: 'outlines' };
  for (const c of group.children) {
    if (c.data && (c.data.placeholder || c.data.guide)) continue;
    const cp = c.clone({ insert: false });
    cp.transform(group.matrix);
    cp.data = { id: newId(), glyph: c.data.glyph }; cp.name = c.name;
    out.addChild(cp);
  }
  out.opacity = group.opacity; out.blendMode = group.blendMode;
  group.replaceWith(out);
  return out;
}

// Flatten any item into a single PathItem (used before boolean operations).
export function toPathItem(ed, item) {
  if (item.className === 'Path' || item.className === 'CompoundPath') return item;
  let base = null;
  const parts = [];
  const collect = it => {
    if (it.data && (it.data.placeholder || it.data.guide)) return;
    // clones carry their parent's local coordinates: bring them into project space
    if (it.className === 'Path' || it.className === 'CompoundPath') { const c = it.clone({ insert: false }); c.transform(it.parent.globalMatrix); parts.push(c); }
    else (it.children || []).forEach(collect);
  };
  item.children.forEach(collect);
  for (const p of parts) base = base ? base.unite(p, { insert: false }) : p;
  if (!base) return null;
  base.fillColor = parts[0].fillColor; base.strokeColor = parts[0].strokeColor; base.strokeWidth = parts[0].strokeWidth;
  return base;
}

// Put live text on a path: the path becomes the text's editable guide (edit it with Direct selection).
export function textOnPath(ed, text, path) {
  const src = path.className === 'CompoundPath' ? path.children[0] : path;
  const guide = src.clone({ insert: false });
  guide.transform(path.className === 'CompoundPath' ? path.matrix : new paper.Matrix());
  guide.transform(path.parent.globalMatrix);          // guide lives in project space; the text group keeps an identity matrix
  text.matrix = new paper.Matrix();
  guide.data = { guide: true, id: newId() }; guide.name = 'Text path';
  guide.fillColor = null; guide.strokeColor = 'rgba(0,0,0,0.001)'; guide.strokeWidth = 1; guide.dashArray = [];
  const old = text.children.find(c => c.data && c.data.guide); if (old) old.remove();
  text.insertChild(0, guide);
  text.data.onPath = true; if (text.data.pathOffset === undefined) text.data.pathOffset = text.data.align === 'center' ? 0.5 : 0;
  buildGlyphs(text); path.remove();
  return text;
}
// Rebuild any path text whose guide was edited (called before every history step).
export function refreshPathTexts(root) {
  const walk = it => {
    if (it.data && it.data.kind === 'text' && it.data.onPath) {
      const g = it.children.find(c => c.data && c.data.guide);
      if (g && !it.matrix.isIdentity()) {        // bake moves/rotations/scales into the guide so it stays editable
        const m = it.matrix.clone(), sc = m.scaling;
        g.transform(m); it.matrix = new paper.Matrix();
        if (Math.abs(Math.abs(sc.x) - Math.abs(sc.y)) < 1e-3) it.data.size = Math.round(it.data.size * Math.abs(sc.x) * 100) / 100;
        buildGlyphs(it); return;
      }
      if (g && it.data.guideSig !== g.pathData.length + ':' + Math.round(g.length * 100)) buildGlyphs(it);
      return;
    }
    (it.children || []).forEach(walk);
  };
  walk(root);
}
