// Builds the font packs in fonts/*.json from OFL font files (npm @fontsource packages) with opentype.js.
// A pack holds each glyph's real outline (path data in font units, y down, baseline at 0),
// its advance width and the font's kerning pairs, so the browser needs no font parser.
// Usage: npm i opentype.js@1.3.4 @fontsource/<family>... && node tools/build-fonts.mjs <fontsource node_modules dir> <out dir>
import fs from 'node:fs';
import path from 'node:path';
import opentype from 'opentype.js';

const FAMILIES = { poppins: [400, 600, 800, 900], inter: [400, 500, 600, 800], montserrat: [400, 700, 900], 'space-grotesk': [400, 700],
  fraunces: [400, 700, 900], 'dm-serif-display': [400], 'bebas-neue': [400], pacifico: [400] };
const CHARS = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('') + '’‘“”–—•…©®™€£¥°·×÷áàâäãåéèêëíìîïóòôöõúùûüñçÁÀÂÄÃÅÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÑÇßøØæÆœŒ¿¡';
const [src = 'node_modules/@fontsource', out = 'fonts'] = process.argv.slice(2);
const r = n => Math.round(n);

for (const [id, weights] of Object.entries(FAMILIES)) {
  for (const w of weights) {
    const file = path.join(src, id, 'files', `${id}-latin-${w}-normal.woff`);
    const buf = fs.readFileSync(file);
    const font = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
    const upm = font.unitsPerEm, glyphs = {}, kern = {};
    const present = [];
    for (const ch of CHARS) {
      const g = font.charToGlyph(ch);
      if (!g || (g.index === 0 && ch !== ' ')) continue;
      const d = g.getPath(0, 0, upm).toPathData(0);
      glyphs[ch] = { a: r(g.advanceWidth || 0), d };
      present.push([ch, g]);
    }
    for (const [a, ga] of present) for (const [b, gb] of present) {
      const k = font.getKerningValue(ga, gb);
      if (k) kern[a + b] = r(k);
    }
    const pack = { family: id, weight: w, upm, asc: r(font.ascender), desc: r(font.descender), glyphs, kern,
      license: 'SIL Open Font License 1.1 — see OFL-' + id + '.txt' };
    fs.writeFileSync(path.join(out, `${id}-${w}.json`), JSON.stringify(pack));
    console.log(id, w, Object.keys(glyphs).length, 'glyphs', Object.keys(kern).length, 'kerning pairs');
  }
}
