// Font library: SIL OFL fonts as font packs (real glyph outlines extracted by tools/build-fonts.mjs).
export const FAMILIES = [
  { id: 'poppins', name: 'Poppins', weights: [400, 600, 800, 900] },
  { id: 'inter', name: 'Inter', weights: [400, 500, 600, 800] },
  { id: 'montserrat', name: 'Montserrat', weights: [400, 700, 900] },
  { id: 'space-grotesk', name: 'Space Grotesk', weights: [400, 700] },
  { id: 'fraunces', name: 'Fraunces', weights: [400, 700, 900] },
  { id: 'dm-serif-display', name: 'DM Serif Display', weights: [400] },
  { id: 'bebas-neue', name: 'Bebas Neue', weights: [400] },
  { id: 'pacifico', name: 'Pacifico', weights: [400] },
];
export const WEIGHT_NAMES = { 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extrabold', 900: 'Black' };

const cache = new Map();      // key -> font pack
const pending = new Map();    // key -> Promise

export const fam = id => FAMILIES.find(f => f.id === id) || FAMILIES[0];
export function nearestWeight(id, w) {
  const ws = fam(id).weights;
  return ws.reduce((a, b) => Math.abs(b - w) < Math.abs(a - w) ? b : a, ws[0]);
}
const key = (id, w) => `${id}-${nearestWeight(id, w)}`;
// Font packs (fonts/*.json) hold each glyph's real outline from the OFL font file, built by tools/build-fonts.mjs.
export const fontUrl = (id, w) => `fonts/${key(id, w)}.json`;

export function getFont(id, w) { return cache.get(key(id, w)) || null; }

export function loadFont(id, w) {
  const k = key(id, w);
  if (cache.has(k)) return Promise.resolve(cache.get(k));
  if (pending.has(k)) return pending.get(k);
  const p = fetch(fontUrl(id, w))
    .then(r => { if (!r.ok) throw new Error(`Font ${k} failed (${r.status})`); return r.json(); })
    .then(f => { cache.set(k, f); pending.delete(k); return f; })
    .catch(e => { pending.delete(k); throw e; });
  pending.set(k, p);
  return p;
}

// Scale + move absolute path data (M/L/Q/C/Z, as written by the font pack builder).
export function transformPath(d, k, ox, oy) {
  let i = 0;
  return d.replace(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi, n => {
    const v = parseFloat(n) * k + ((i++ % 2) ? oy : ox);
    return String(Math.round(v * 1000) / 1000);
  });
}

// Lay out text as per-glyph outline path data (project units), with kerning and letter spacing (1/1000 em).
export function layoutText(font, text, size, tracking = 0, lineHeight = 1.15) {
  const k = size / font.upm, glyphs = [];
  const fallback = font.glyphs['?'] || { a: font.upm * 0.5, d: '' };
  let y = 0, maxW = 0;
  String(text).split('\n').forEach((line, li) => {
    let x = 0; const chars = Array.from(line);
    chars.forEach((ch, i) => {
      const g = font.glyphs[ch] || (ch.trim() ? fallback : { a: (font.glyphs[' '] || fallback).a, d: '' });
      const d = g.d ? transformPath(g.d, k, x, y) : '';
      glyphs.push({ ch, d, x, y, adv: g.a * k, line: li });
      let adv = g.a * k;
      if (i < chars.length - 1) adv += (font.kern[ch + chars[i + 1]] || 0) * k;
      x += adv + (tracking / 1000) * size;
    });
    maxW = Math.max(maxW, x - (chars.length ? (tracking / 1000) * size : 0));
    y += size * lineHeight;
  });
  return { glyphs, width: maxW, ascent: font.asc * k, descent: font.desc * k };
}
