// Editable example projects built live from real font outlines + boolean operations.
import { loadFont, layoutText } from '../core/fonts.js';
import { newId, COLORS } from '../core/editor.js';
import { createText, glyphName } from '../core/text.js';

const INK = COLORS.ink;
const named = (item, name, extra = {}) => { item.name = name; item.data = { id: newId(), ...extra }; return item; };

async function word(text, family, weight, size) {
  const f = await loadFont(family, weight);
  const L = layoutText(f, text, size, 0);
  const g = named(new paper.Group({ insert: false }), `${text} outlines`, { kind: 'outlines' });
  for (const gl of L.glyphs) {
    if (!gl.d || gl.d.length < 4) continue;
    const cp = new paper.CompoundPath({ pathData: gl.d, insert: false });
    cp.fillColor = INK; named(cp, glyphName(gl.ch), { glyph: gl.ch });
    g.addChild(cp);
  }
  return g;
}
const letters = (g, ch) => g.children.filter(c => c.data.glyph === ch);
const subpaths = cp => cp.className === 'CompoundPath' ? cp.children.slice() : [cp];
function centerIn(item, ed, dy = 0) { item.position = new paper.Point(ed.doc.w / 2, ed.doc.h / 2 + dy); }
async function caption(ed, text, y) {
  const t = await createText(ed, { text, family: 'inter', weight: 500, size: 30, tracking: 0, align: 'center', style: { fill: '#8d8e94' } }, new paper.Point(ed.doc.w / 2, y));
  t.name = 'Caption'; return t;
}
function ring(c, r, t) {
  const o = new paper.Path.Circle({ center: c, radius: r, insert: false });
  const i = new paper.Path.Circle({ center: c, radius: Math.max(1, r - t), insert: false });
  return o.subtract(i, { insert: false });
}

// RAIN: the dot of the lowercase i becomes a cloud with two drops falling beside the stem
async function rain(ed) {
  const g = await word('rain', 'poppins', 800, 330);
  const i = letters(g, 'i')[0];
  const parts = subpaths(i).sort((a, b) => a.bounds.top - b.bounds.top);
  const dot = parts[0], stem = parts[parts.length - 1];
  const d = dot.bounds, s = stem.bounds, w = d.width;
  const stemPath = stem.clone({ insert: false }); stemPath.fillColor = INK; named(stemPath, 'i stem');
  i.replaceWith(stemPath);
  const cx = d.center.x, base = d.bottom;
  const c1 = new paper.Path.Circle({ center: [cx - w * 0.62, base - w * 0.42], radius: w * 0.42, insert: false });
  const c2 = new paper.Path.Circle({ center: [cx + w * 0.02, base - w * 0.72], radius: w * 0.62, insert: false });
  const c3 = new paper.Path.Circle({ center: [cx + w * 0.66, base - w * 0.46], radius: w * 0.46, insert: false });
  const b = new paper.Path.Rectangle({ rectangle: new paper.Rectangle(cx - w * 0.62, base - w * 0.5, w * 1.28, w * 0.5), radius: w * 0.25, insert: false });
  let cloud = c1.unite(c2, { insert: false }).unite(c3, { insert: false }).unite(b, { insert: false });
  cloud.fillColor = INK; named(cloud, 'Cloud (was the i dot)');
  const lift = w * 0.95;                                     // raise the cloud to make room for the rain
  cloud.translate(new paper.Point(0, -lift));
  g.addChild(cloud);
  const drop = (x, y, h) => { const p = new paper.Path.Rectangle({ rectangle: new paper.Rectangle(x - w * 0.085, y, w * 0.17, h), radius: w * 0.085, insert: false }); p.fillColor = INK; p.rotate(10); return named(p, 'Raindrop'); };
  const top = base - lift + w * 0.16, room = s.top - top - w * 0.12;
  const dg = named(new paper.Group({ insert: false }), 'Raindrops');
  dg.addChildren([drop(cx - w * 0.42, top + room * 0.05, room * 0.5), drop(cx + w * 0.08, top + room * 0.3, room * 0.5), drop(cx + w * 0.56, top, room * 0.42)]);
  g.addChild(dg);
  g.name = 'RAIN logo';
  return { logo: g, cap: 'The dot of the i becomes a rain cloud' };
}

// EYE: each e gets a white eyeball with a pupil looking at the other eye (pupil glint cut with Subtract)
async function eye(ed) {
  const g = await word('eye', 'poppins', 900, 330);
  const es = letters(g, 'e');
  es.forEach((e, k) => {
    const b = e.bounds; const R = b.height * 0.27;
    const c = new paper.Point(b.center.x, b.center.y - b.height * 0.03);
    const ball = new paper.Path.Circle({ center: c, radius: R, insert: false }); ball.fillColor = '#ffffff'; ball.strokeColor = INK; ball.strokeWidth = R * 0.12;
    const look = k === 0 ? 1 : -1;
    const pc = c.add(new paper.Point(look * R * 0.32, R * 0.1)); const pr = R * 0.55;
    const pupil = new paper.Path.Circle({ center: pc, radius: pr, insert: false });
    const glint = new paper.Path.Circle({ center: pc.add(new paper.Point(-pr * 0.32, -pr * 0.34)), radius: pr * 0.3, insert: false });
    const pp = pupil.subtract(glint, { insert: false }); pp.fillColor = INK;
    g.addChild(named(ball, k ? 'Right eyeball' : 'Left eyeball')); g.addChild(named(pp, k ? 'Right pupil' : 'Left pupil'));
  });
  g.name = 'EYE logo';
  return { logo: g, cap: 'Both e letters open their eyes' };
}

// FLY: a small fly (body, head, outlined wings) takes off from the word along a dashed looping flight path
async function fly(ed) {
  const s = 330;
  const g = await word('fly', 'poppins', 800, s);
  const fb = letters(g, 'f')[0].bounds, lb = letters(g, 'l')[0].bounds, yb = letters(g, 'y')[0].bounds;
  const F = new paper.Point(yb.right - s * 0.02, lb.top - s * 0.16);
  const body = new paper.Path.Ellipse({ rectangle: new paper.Rectangle(F.x - s * 0.11, F.y - s * 0.055, s * 0.22, s * 0.11), insert: false }); body.rotate(-18, F); body.fillColor = INK;
  const head = new paper.Path.Circle({ center: F.add(new paper.Point(s * 0.125, -s * 0.045)), radius: s * 0.05, insert: false }); head.fillColor = INK;
  const wing = (dx, dy, ang, nm) => { const w = new paper.Path.Ellipse({ rectangle: new paper.Rectangle(0, 0, s * 0.19, s * 0.1), insert: false }); w.position = F.add(new paper.Point(dx, dy)); w.rotate(ang); w.fillColor = '#ffffff'; w.strokeColor = INK; w.strokeWidth = s * 0.02; return named(w, nm); };
  const wings = named(new paper.Group({ insert: false }), 'Wings'); wings.addChildren([wing(-s * 0.05, -s * 0.1, -62, 'Back wing'), wing(s * 0.03, -s * 0.1, -28, 'Front wing')]);
  const trail = new paper.Path({ insert: false, segments: [
    [fb.left - s * 0.18, fb.top + s * 0.28], [fb.left + s * 0.05, lb.top - s * 0.2], [lb.center.x - s * 0.02, lb.top - s * 0.34],
    [lb.center.x + s * 0.2, lb.top - s * 0.16], [lb.center.x + s * 0.02, lb.top - s * 0.07], [lb.center.x + s * 0.12, lb.top - s * 0.3], [F.x - s * 0.17, F.y + s * 0.01]] });
  trail.smooth({ type: 'catmull-rom' }); trail.strokeColor = '#8d8e94'; trail.strokeWidth = s * 0.018; trail.dashArray = [s * 0.04, s * 0.036]; trail.strokeCap = 'round'; named(trail, 'Flight path');
  const bug = named(new paper.Group({ insert: false }), 'Fly'); bug.addChildren([wings, named(body, 'Body'), named(head, 'Head')]);
  g.insertChild(0, trail); g.addChild(bug);
  g.name = 'FLY logo';
  return { logo: g, cap: 'A fly takes off from the word along a dashed flight path' };
}

// Hidden number: the g in "eight" is rebuilt as an 8 from two rings (Subtract + Unite)
async function eight(ed) {
  const g = await word('eight', 'poppins', 800, 330);
  const gl = letters(g, 'g')[0]; const gb = gl.bounds;
  const stem = subpaths(letters(g, 'i')[0]).sort((a, b) => b.bounds.height - a.bounds.height)[0];
  const H = gb.height, cx = gb.center.x;
  const rTop = H * 0.255, rBot = H * 0.3;
  const t = Math.min(stem.bounds.width * 0.78, rTop * 0.5);
  const top = ring(new paper.Point(cx, gb.top + rTop), rTop, t);
  const bot = ring(new paper.Point(cx, gb.bottom - rBot), rBot, t);
  const eightShape = top.unite(bot, { insert: false }); eightShape.fillColor = INK; named(eightShape, '8 (hidden number)');
  gl.replaceWith(eightShape);
  g.name = 'eight logo';
  return { logo: g, cap: 'A hidden 8 replaces the g' };
}

export const DEMOS = [
  { id: 'rain', name: 'RAIN', build: rain },
  { id: 'eye', name: 'EYE', build: eye },
  { id: 'fly', name: 'FLY', build: fly },
  { id: 'eight', name: 'Hidden 8', build: eight },
];

export async function buildDemo(ed, id) {
  const d = DEMOS.find(x => x.id === id) || DEMOS[0];
  await Promise.all([loadFont('poppins', 800), loadFont('poppins', 900), loadFont('inter', 500)]);
  ed.content.removeChildren(); ed.scope = null; ed.sel = [];
  ed.doc = { ...ed.doc, name: `${d.name} logo`, w: 1200, h: 800, bg: null, id: undefined };
  const { logo, cap } = await d.build(ed);
  ed.content.addChild(logo); centerIn(logo, ed, -40);
  const c = await caption(ed, cap, logo.bounds.bottom + 90);
  ed.content.addChild(c);
  ed.drawBoard();
  return logo;
}
