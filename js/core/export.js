// PNG / SVG export. Exports the artboard (or the selection) as clean vector SVG; PNG is rasterised from that SVG
// so both formats always match. Effects export as SVG filters. Saving uses the host's download capability
// when the app runs inside Claude, and a normal browser download everywhere else.
import { itemsToSVG } from './effects.js';

export function exportSVGString(ed, { selection = false } = {}) {
  const items = selection && ed.sel.length ? ed.sel : null;
  const pad = it => { const fx = it.data && it.data.fx; let p = 0; if (fx && fx.shadow && fx.shadow.on) p = Math.max(p, fx.shadow.b * 1.5 + Math.max(Math.abs(fx.shadow.x), Math.abs(fx.shadow.y))); if (fx && fx.blur && fx.blur.on) p = Math.max(p, fx.blur.r * 1.5); return it.strokeBounds.expand(p * 2); };
  const area = items ? items.reduce((r, i) => r ? r.unite(pad(i)) : pad(i), null) : new paper.Rectangle(0, 0, ed.doc.w, ed.doc.h);
  const w = Math.max(1, Math.round(area.width)), h = Math.max(1, Math.round(area.height));
  const { defs, body: g } = itemsToSVG(items || ed.content.children.filter(c => c.visible));
  const bg = !items && ed.doc.bg ? `<rect x="${area.x}" y="${area.y}" width="${area.width}" height="${area.height}" fill="${ed.doc.bg}"/>` : '';
  const title = escapeXml(ed.doc.name || 'GlyphMotion Studio');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${r3(area.x)} ${r3(area.y)} ${r3(area.width)} ${r3(area.height)}"><title>${title}</title>${defs ? `<defs>${defs}</defs>` : ''}${bg}${g}</svg>`;
}
const r3 = n => Math.round(n * 1000) / 1000;
export const escapeXml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));

export function exportPNGBlob(ed, { scale = 2, selection = false } = {}) {
  const svg = exportSVGString(ed, { selection });
  const m = svg.match(/width="(\d+)" height="(\d+)"/);
  const w = +m[1], h = +m[2];
  const max = 8192; scale = Math.min(scale, max / w, max / h);
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = Math.round(w * scale); c.height = Math.round(h * scale);
      const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(b => b ? resolve(b) : reject(new Error('PNG encoding failed')), 'image/png');
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not render the SVG')); };
    img.src = url;
  });
}

let dl = undefined;   // undefined = not yet asked, null = not available
export function initDownloads() {
  try {
    if (window.claude && typeof window.claude.use === 'function') window.claude.use('downloads').then(d => { dl = d || null; }).catch(() => { dl = null; });
    else dl = null;
  } catch (e) { dl = null; }
}

export async function saveFile(blob, filename) {
  if (dl) {
    await dl.save({ filename, data: blob });
    return 'saved';
  }
  const insideClaude = !!(window.claude && window.claude.use);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return insideClaude ? 'maybe' : 'saved';
}

export const slug = s => (String(s || 'glyphmotion').trim().replace(/[^\w\- ]+/g, '').replace(/\s+/g, '-').toLowerCase() || 'glyphmotion');
