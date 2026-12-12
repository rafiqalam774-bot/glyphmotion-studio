// Contextual Design panel: document, position/size, text, fill, stroke, booleans, align, arrange, points.
import { icon } from './icons.js';
import { esc } from './dom.js';
import { FAMILIES, fam, WEIGHT_NAMES } from '../core/fonts.js';
import { updateText } from '../core/text.js';
import { COLORS } from '../core/editor.js';
import { BLEND_MODES, FX_DEFAULTS, gradInfo, applyGradient, cssGradient, mixColor, leaves } from '../core/effects.js';
import { menu } from './dom.js';
import { isPro } from '../core/license.js';
const PRO = () => isPro() ? '' : '<b class="pro">PRO</b>';

export const SWATCHES = ['#0b0b0d', '#ffffff', '#22bf5c', '#139447', '#8d8e94', '#e8e8e4', '#ff3b6b', '#ffb020', '#2f6bff', '#7a5cff'];
export const ARTBOARDS = [['Square post', 1080, 1080], ['Short / Story', 1080, 1920], ['Video 16:9', 1920, 1080], ['Logo sheet', 1200, 800], ['Icon', 512, 512]];

const r2 = n => Math.round(n * 100) / 100;
const hex = c => { if (!c) return null; try { return new paper.Color(c).toCSS(true); } catch (e) { return null; } };

export class Panel {
  constructor(app) { this.app = app; this.ed = app.ed; this.el = document.getElementById('design'); this.sig = ''; this.lockRatio = true; }

  leafPaths(items) {
    const out = [];
    const walk = it => { if (it.data && it.data.placeholder) return; if (it.className === 'Path' || it.className === 'CompoundPath') out.push(it); else (it.children || []).forEach(walk); };
    items.forEach(walk); return out;
  }
  signature() {
    const ed = this.ed;
    const g = ed.sel[0] ? gradInfo(ed.sel[0]) : null;
    const fx = ed.sel[0] && ed.sel[0].data.fx ? Object.keys(ed.sel[0].data.fx).filter(k => ed.sel[0].data.fx[k]).join('+') : '';
    return [ed.toolName === 'direct' ? 'D' : 'S', ed.sel.map(i => ed.kind(i)).join(','), ed.anchorSel.size ? 'A' : '', ed.scope ? 'scope' : '', g ? (g.radial ? 'R' : 'L') + g.stops.length : 'solid', fx].join('|');
  }
  render(force) {
    const sig = this.signature();
    if (!force && sig === this.sig && this.el.innerHTML) { this.refresh(); return; }
    this.sig = sig;
    const ed = this.ed, s = ed.sel;
    let h = '';
    if (!s.length) h = this.toolOptsHTML() + this.docHTML();
    else {
      h += this.posHTML();
      if (s.length === 1 && ed.kind(s[0]) === 'text') h += this.textHTML(s[0]);
      if (ed.toolName === 'direct' && ed.anchorSel.size) h += this.pointsHTML();
      h += this.pathHTML();
      h += this.fillHTML() + this.strokeHTML() + this.fxHTML();
      if (s.length >= 2) h += this.boolHTML();
      h += this.alignHTML() + this.objectHTML();
    }
    this.el.innerHTML = h;
    this.bind();
    this.refresh();
  }

  // ---------------- sections
  docHTML() {
    const d = this.ed.doc;
    const presets = ARTBOARDS.map(([n, w, h]) => `<option value="${w}x${h}" ${d.w === w && d.h === h ? 'selected' : ''}>${n} · ${w}×${h}</option>`).join('');
    return `<div class="sec"><h3>Artboard</h3>
      <div class="row one"><div class="f"><select id="abPreset" aria-label="Artboard preset"><option value="">Custom size</option>${presets}</select>${icon('chev', 16)}</div></div>
      <div class="row"><div class="f"><label for="abW">W</label><input id="abW" inputmode="decimal" value="${d.w}"></div><div class="f"><label for="abH">H</label><input id="abH" inputmode="decimal" value="${d.h}"></div></div>
      <div class="row"><div class="f"><label for="abBg">Bg</label><select id="abBg"><option value="">Transparent</option><option value="#ffffff" ${d.bg === '#ffffff' ? 'selected' : ''}>White</option><option value="#0b0b0d" ${d.bg === '#0b0b0d' ? 'selected' : ''}>Black</option><option value="#22bf5c" ${d.bg === '#22bf5c' ? 'selected' : ''}>Green</option></select></div>
      <button class="btn" data-run="fit">${icon('fit', 16)}Fit</button></div>
      <label class="tog"><input type="checkbox" id="optGrid" ${d.grid ? 'checked' : ''}>Dot grid</label>
      <label class="tog" style="margin-top:8px"><input type="checkbox" id="optSnap" ${!this.ed.noSnap ? 'checked' : ''}>Smart guides & snapping</label></div>
      <div class="sec"><h3>New text style</h3>${this.fontPickers(this.app.textDefaults, 'td')}</div>
      <div class="sec"><h3>Examples</h3><div class="btns">${this.app.demoList().map(d => `<button data-demo="${d.id}">${esc(d.name)}</button>`).join('')}</div>
      <p class="hint" style="margin-top:10px">Every example is real, editable vector artwork. Double-click a group to edit a single letter, or use Direct selection (A) for anchor points.</p></div>
      <div class="sec"><h3>Quick start</h3><p class="hint">T to type · Ctrl/⌘+Shift+O converts text to outlines · Select two shapes for Unite, Subtract, Intersect or Exclude · Two fingers pan and pinch on touch.</p></div>`;
  }
  fontPickers(t, pre) {
    const fams = FAMILIES.map(f => `<option value="${f.id}" ${f.id === t.family ? 'selected' : ''}>${f.name}</option>`).join('');
    const ws = fam(t.family).weights.map(w => `<option value="${w}" ${w === t.weight ? 'selected' : ''}>${WEIGHT_NAMES[w]}</option>`).join('');
    return `<div class="row one"><div class="f"><select id="${pre}Fam" aria-label="Font family">${fams}</select>${icon('chev', 16)}</div></div>
      <div class="row"><div class="f"><select id="${pre}W" aria-label="Font weight">${ws}</select>${icon('chev', 16)}</div><div class="f"><label for="${pre}Size">Size</label><input id="${pre}Size" inputmode="decimal" value="${r2(t.size)}"></div></div>
      <div class="row"><div class="f" title="Letter spacing (1/1000 em)"><label for="${pre}Tr">Spacing</label><input id="${pre}Tr" inputmode="decimal" value="${r2(t.tracking)}"></div>
      <div class="f" title="Line height"><label for="${pre}Lh">Line</label><input id="${pre}Lh" inputmode="decimal" value="${r2(t.lineHeight || 1.1)}"></div></div>`;
  }
  posHTML() {
    const one = this.ed.sel.length === 1 ? this.ed.sel[0] : null;
    return `<div class="sec"><h3>${esc(one ? this.ed.label(one) : this.ed.sel.length + ' objects')}<span class="grow"></span>
      <button id="ratio" aria-pressed="${this.lockRatio}" title="Lock aspect ratio">${icon(this.lockRatio ? 'lock' : 'unlock', 15)}</button></h3>
      <div class="row"><div class="f"><label for="px">X</label><input id="px" inputmode="decimal"></div><div class="f"><label for="py">Y</label><input id="py" inputmode="decimal"></div></div>
      <div class="row"><div class="f"><label for="pw">W</label><input id="pw" inputmode="decimal"></div><div class="f"><label for="ph">H</label><input id="ph" inputmode="decimal"></div></div>
      <div class="row"><div class="f" title="Rotation"><label for="pr">↻</label><input id="pr" inputmode="decimal"></div><div class="btns icons"><button data-run="flipH" title="Flip horizontal">${icon('flipH', 17)}</button><button data-run="flipV" title="Flip vertical">${icon('flipV', 17)}</button></div></div></div>`;
  }
  textHTML(t) {
    const d = t.data;
    return `<div class="sec"><h3>Text</h3>
      <div class="row one"><textarea class="f" id="tContent" rows="2" aria-label="Text content">${esc(d.text)}</textarea></div>
      ${this.fontPickers(d, 't')}
      <div class="row"><div class="btns icons" role="group" aria-label="Alignment">
        <button data-align="left" aria-pressed="${d.align === 'left'}" title="Align left">${icon('alignL', 16)}</button><button data-align="center" aria-pressed="${d.align === 'center'}" title="Align centre">${icon('alignCH', 16)}</button><button data-align="right" aria-pressed="${d.align === 'right'}" title="Align right">${icon('alignR', 16)}</button></div>
      <button class="btn accent" data-run="outline" title="Ctrl/⌘+Shift+O">${icon('outline', 16)}Outline</button></div>
      <p class="hint">Live text. Outline it to move, resize and rotate single letters or edit their anchor points.</p></div>`;
  }
  colorRow(id, val) {
    return `<div class="row"><div class="f"><input type="color" id="${id}C" value="${val || '#000000'}" aria-label="Colour"><input id="${id}Hex" value="${(val || '').replace('#', '').toUpperCase()}" maxlength="7" spellcheck="false" aria-label="Hex colour"></div>`;
  }
  fillHTML() {
    const g = gradInfo(this.ed.sel[0]);
    const type = g ? (g.radial ? 'radial' : 'linear') : 'solid';
    let body;
    if (!g) body = `${this.colorRow('fill')}<span></span></div><div class="sw" id="fillSw">${SWATCHES.map(c => `<button data-c="${c}" style="background:${c}" aria-label="${c}"></button>`).join('')}</div>`;
    else {
      const i = Math.min(this.stopIdx || 0, g.stops.length - 1); this.stopIdx = i; const st = g.stops[i];
      const ang = Math.round(g.D.subtract(g.O).angle);
      body = `<div class="gbar" id="gbar" style="--g:${cssGradient(g.stops)}" title="Click to add a stop, drag stops to move them">
          ${g.stops.map((x, k) => `<button class="gstop" data-stop="${k}" aria-pressed="${k === i}" style="left:${x.o * 100}%;--c:${x.c}" aria-label="Stop ${k + 1}"></button>`).join('')}</div>
        <div class="row"><div class="f"><input type="color" id="gC" value="${new paper.Color(st.c).toCSS(true)}" aria-label="Stop colour"><input id="gHex" value="${new paper.Color(st.c).toCSS(true).replace('#', '').toUpperCase()}" maxlength="7" aria-label="Stop hex"></div>
          <div class="f"><label for="gPos">Pos</label><input id="gPos" inputmode="decimal" value="${Math.round(st.o * 100)}"><span class="k">%</span></div></div>
        <div class="row"><div class="f"><label for="gA">Alpha</label><input type="range" id="gA" min="0" max="100" value="${Math.round(new paper.Color(st.c).alpha * 100)}"></div>
          <div class="btns icons">${type === 'linear' ? `<button data-run="gRev" title="Reverse">${icon('flipH', 16)}</button>` : ''}<button id="gDel" title="Delete stop" ${g.stops.length <= 2 ? 'disabled' : ''}>${icon('trash', 16)}</button></div></div>
        ${type === 'linear' ? `<div class="row one"><div class="f"><label for="gAng">Angle</label><input id="gAng" inputmode="decimal" value="${ang}"><span class="k">°</span></div></div>` : ''}
        <p class="hint">Drag the gradient handles on the canvas to move it.</p>`;
    }
    return `<div class="sec"><h3><label class="tog"><input type="checkbox" id="fillOn">Fill</label></h3>
      <div class="seg mini" role="group" aria-label="Fill type">${['solid', 'linear', 'radial'].map(t => `<button data-ft="${t}" aria-pressed="${t === type}">${t[0].toUpperCase() + t.slice(1)}${t !== 'solid' ? PRO() : ''}</button>`).join('')}</div>${body}</div>`;
  }
  fxHTML() {
    const it = this.ed.sel[0]; const fx = (it.data && it.data.fx) || {};
    const sh = fx.shadow, bl = fx.blur;
    const blend = it.blendMode || 'normal';
    return `<div class="sec"><h3>Layer &amp; effects${PRO()}<span class="grow"></span><button id="fxAdd" aria-haspopup="menu" title="Add effect">${icon('plus', 15)}</button></h3>
      <div class="row"><div class="f"><select id="blend" aria-label="Blend mode">${BLEND_MODES.map(m => `<option value="${m}" ${m === blend ? 'selected' : ''}>${m.replace('-', ' ').replace(/^./, c => c.toUpperCase())}</option>`).join('')}</select>${icon('chev', 16)}</div>
        <div class="f"><input type="range" id="op" min="0" max="100" aria-label="Opacity"><span id="opV" class="k" style="min-width:34px;text-align:right"></span></div></div>
      ${sh ? `<div class="fx"><div class="fxh"><label class="tog"><input type="checkbox" id="shOn" ${sh.on ? 'checked' : ''}>Drop shadow</label><button data-fxdel="shadow" aria-label="Remove drop shadow">${icon('minus', 15)}</button></div>
        <div class="row three"><div class="f"><label for="shX">X</label><input id="shX" inputmode="decimal" value="${sh.x}"></div><div class="f"><label for="shY">Y</label><input id="shY" inputmode="decimal" value="${sh.y}"></div><div class="f"><label for="shB">Blur</label><input id="shB" inputmode="decimal" value="${sh.b}"></div></div>
        <div class="row"><div class="f"><input type="color" id="shC" value="${sh.c}" aria-label="Shadow colour"><input id="shHex" value="${sh.c.replace('#', '').toUpperCase()}" maxlength="7" aria-label="Shadow hex"></div><div class="f"><input type="range" id="shO" min="0" max="100" value="${Math.round(sh.o * 100)}" aria-label="Shadow opacity"><span class="k" id="shOV">${Math.round(sh.o * 100)}%</span></div></div></div>` : ''}
      ${bl ? `<div class="fx"><div class="fxh"><label class="tog"><input type="checkbox" id="blOn" ${bl.on ? 'checked' : ''}>Layer blur</label><button data-fxdel="blur" aria-label="Remove layer blur">${icon('minus', 15)}</button></div>
        <div class="row one"><div class="f"><input type="range" id="blR" min="0" max="60" step="0.5" value="${bl.r}" aria-label="Blur radius"><span class="k" id="blRV">${bl.r}px</span></div></div></div>` : ''}
    </div>`;
  }
  strokeHTML() {
    return `<div class="sec"><h3><label class="tog"><input type="checkbox" id="strokeOn">Stroke</label></h3>${this.colorRow('stroke')}<div class="f"><label for="sw">W</label><input id="sw" inputmode="decimal"></div></div>
      <div class="row"><label class="tog"><input type="checkbox" id="dash">Dashed</label><div class="btns icons" role="group" aria-label="Line join"><button data-join="miter" title="Sharp corners">${icon('joinMiter', 16)}</button><button data-join="round" title="Round corners">${icon('joinRound', 16)}</button></div></div></div>`;
  }
  boolHTML() {
    return `<div class="sec"><h3>Combine shapes</h3><div class="btns">
      ${[['unite', 'Unite'], ['subtract', 'Subtract'], ['intersect', 'Intersect'], ['exclude', 'Exclude']].map(([k, n]) => `<button data-run="${k}" title="${n}">${icon(k, 17)}${n}</button>`).join('')}</div>
      <p class="hint" style="margin-top:8px">Subtract removes every shape in front from the bottom one.</p></div>`;
  }
  alignHTML() {
    const n = this.ed.sel.length;
    return `<div class="sec"><h3>Align${n === 1 ? ' to artboard' : ''}</h3><div class="btns icons">
      ${[['left', 'alignL'], ['hcenter', 'alignCH'], ['right', 'alignR'], ['top', 'alignT'], ['vcenter', 'alignCV'], ['bottom', 'alignB']].map(([k, i]) => `<button data-al="${k}" title="Align ${k}">${icon(i, 17)}</button>`).join('')}</div>
      ${n >= 3 ? `<div class="btns icons" style="margin-top:4px"><button data-run="distH" title="Distribute horizontally">${icon('distH', 17)}</button><button data-run="distV" title="Distribute vertically">${icon('distV', 17)}</button></div>` : ''}</div>`;
  }
  objectHTML() {
    const ed = this.ed, s = ed.sel;
    const hasGroup = s.some(i => i.className === 'Group');
    return `<div class="sec"><h3>Arrange</h3><div class="btns icons">
      <button data-run="front" title="Bring to front">${icon('front', 17)}</button><button data-run="forward" title="Bring forward">${icon('forward', 17)}</button>
      <button data-run="backward" title="Send backward">${icon('backward', 17)}</button><button data-run="back" title="Send to back">${icon('back', 17)}</button></div>
      <div class="btns" style="margin-top:6px">${s.length > 1 ? `<button data-run="group">${icon('group', 16)}Group</button>` : ''}${hasGroup ? `<button data-run="ungroup">${icon('ungroup', 16)}Ungroup</button>` : ''}
      <button data-run="dup">${icon('dup', 16)}Duplicate</button><button data-run="delete">${icon('trash', 16)}Delete</button></div></div>`;
  }
  toolOptsHTML() {
    const t = this.ed.toolName, o = this.app.toolOpts;
    if (t === 'polygon') return `<div class="sec"><h3>Polygon tool</h3><div class="row"><div class="f"><label for="toSides">Sides</label><input id="toSides" type="number" min="3" max="64" value="${o.sides}"></div></div><p class="hint">Drag from the centre. Shift snaps the rotation.</p></div>`;
    if (t === 'star') return `<div class="sec"><h3>Star tool</h3><div class="row"><div class="f"><label for="toPts">Points</label><input id="toPts" type="number" min="3" max="64" value="${o.points}"></div><div class="f"><label for="toIn">Inner</label><input id="toIn" type="number" min="5" max="95" value="${Math.round(o.inner * 100)}"><span class="k">%</span></div></div><p class="hint">Drag from the centre. Shift snaps the rotation.</p></div>`;
    if (t === 'knife') return `<div class="sec"><h3>Knife</h3><p class="hint">Drag across filled shapes or outlined letters to cut them into separate pieces.</p></div>`;
    if (t === 'scissors') return `<div class="sec"><h3>Scissors</h3><p class="hint">Click on an outline to open a closed path there; click an open path to split it in two.</p></div>`;
    return '';
  }
  pathHTML() {
    const ed = this.ed, s = ed.sel, n = s.length;
    const hasText = s.some(i => ed.kind(i) === 'text'), hasPath = s.some(i => i.className === 'Path' || i.className === 'CompoundPath');
    const t = n === 1 && ed.kind(s[0]) === 'text' ? s[0] : null;
    let h = `<div class="sec"><h3>Path tools</h3>
      <div class="row"><div class="f" title="Distance for Offset path (negative insets)"><label for="offV">Offset</label><input id="offV" inputmode="decimal" value="${this.offV ?? 12}"></div><button class="btn" data-run="offset">${icon('fit', 16)}Offset path${PRO()}</button></div>
      <div class="row"><div class="f" title="Corner radius"><label for="radV">Radius</label><input id="radV" inputmode="decimal" value="${this.radV ?? 16}"></div><button class="btn" data-run="corners">${icon('smooth', 16)}Round corners</button></div>
      <div class="btns"><button data-run="outlineStroke">${icon('outline', 16)}Outline stroke</button>${n >= 2 ? `<button data-run="divide">${icon('exclude', 16)}Divide${PRO()}</button><button data-run="builder">${icon('unite', 16)}Shape builder${PRO()}</button>` : ''}
      ${n === 2 && hasText && hasPath ? `<button data-run="textOnPath" class="accent">${icon('text', 16)}Text on path${PRO()}</button>` : ''}</div></div>`;
    if (t && t.data.onPath) h += `<div class="sec"><h3>Text on path</h3><div class="row one"><div class="f"><label for="poff">Start</label><input type="range" id="poff" min="0" max="100" value="${Math.round((t.data.pathOffset ?? 0) * 100)}"><span class="k" id="poffV">${Math.round((t.data.pathOffset ?? 0) * 100)}%</span></div></div>
      <div class="btns"><button id="pflip">${icon('flipV', 16)}Flip side</button></div><p class="hint">Edit the curve with Direct selection (A); the letters follow it.</p></div>`;
    return h;
  }
  pointsHTML() {
    return `<div class="sec"><h3>Points · ${this.ed.anchorSel.size} selected</h3><div class="btns">
      <button data-run="ptSmooth">${icon('smooth', 16)}Smooth</button><button data-run="ptCorner">${icon('corner', 16)}Corner</button>
      <button data-run="ptDelete">${icon('delPt', 16)}Delete</button><button data-run="ptClose">${icon('closePath', 16)}Close</button></div>
      <p class="hint" style="margin-top:8px">Double-click a curve to add a point. Drag a handle with Alt to break its pair.</p></div>`;
  }

  // ---------------- values
  refresh() {
    const ed = this.ed, s = ed.sel, q = id => this.el.querySelector('#' + id);
    const set = (id, v) => { const el = q(id); if (el && document.activeElement !== el) el.value = v; };
    if (!s.length) { const d = ed.doc; set('abW', d.w); set('abH', d.h); return; }
    const b = ed.selBounds();
    set('px', r2(b.x)); set('py', r2(b.y)); set('pw', r2(b.width)); set('ph', r2(b.height));
    set('pr', s.length === 1 ? r2(s[0].data.rot || 0) : '');
    const paths = this.leafPaths(s); const p0 = paths[0];
    if (p0) {
      const fill = p0.fillColor && p0.fillColor.gradient ? 'grad' : hex(p0.fillColor), stroke = hex(p0.strokeColor);
      const fo = q('fillOn'); if (fo) fo.checked = !!fill;
      if (fill !== 'grad') { set('fillC', fill || '#000000'); set('fillHex', fill ? fill.replace('#', '').toUpperCase() : ''); }
      const so = q('strokeOn'); if (so) so.checked = !!stroke && p0.strokeWidth > 0;
      set('strokeC', stroke || '#0b0b0d'); set('strokeHex', stroke ? stroke.replace('#', '').toUpperCase() : ''); set('sw', r2(p0.strokeWidth || 0));
      const dsh = q('dash'); if (dsh) dsh.checked = !!(p0.dashArray && p0.dashArray.length);
      this.el.querySelectorAll('#fillSw button').forEach(bn => bn.setAttribute('aria-pressed', String(!!fill && fill !== 'grad' && bn.dataset.c.toLowerCase() === fill.toLowerCase())));
      this.el.querySelectorAll('[data-join]').forEach(bn => bn.setAttribute('aria-pressed', String(p0.strokeJoin === bn.dataset.join)));
    }
    const op = q('op'); if (op) { const v = Math.round((s[0].opacity ?? 1) * 100); if (document.activeElement !== op) op.value = v; q('opV').textContent = v + '%'; }
    if (s.length === 1 && ed.kind(s[0]) === 'text') { const t = s[0].data; set('tContent', t.text); set('tSize', r2(t.size)); set('tTr', r2(t.tracking)); set('tLh', r2(t.lineHeight || 1.1)); }
  }

  // ---------------- events
  bind() {
    const app = this.app, ed = this.ed, el = this.el, q = id => el.querySelector('#' + id);
    const num = v => { const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : null; };
    el.querySelectorAll('[data-run]').forEach(b => b.onclick = () => app.run(b.dataset.run));
    el.querySelectorAll('[data-al]').forEach(b => b.onclick = () => app.run('align', b.dataset.al));
    el.querySelectorAll('[data-demo]').forEach(b => b.onclick = () => app.loadDemo(b.dataset.demo));
    const on = (id, ev, fn) => { const e = q(id); if (e) e.addEventListener(ev, fn); };
    const enter = e => { if (e.key === 'Enter') { e.target.blur(); } };
    el.querySelectorAll('input:not([type=checkbox]):not([type=color]):not([type=range])').forEach(i => i.addEventListener('keydown', enter));

    // document
    on('abPreset', 'change', e => { if (!e.target.value) return; const [w, h] = e.target.value.split('x').map(Number); app.setDoc({ w, h }, true); });
    on('abW', 'change', e => { const v = num(e.target.value); if (v > 0) app.setDoc({ w: Math.min(16000, v) }, true); });
    on('abH', 'change', e => { const v = num(e.target.value); if (v > 0) app.setDoc({ h: Math.min(16000, v) }, true); });
    on('abBg', 'change', e => app.setDoc({ bg: e.target.value || null }, true));
    on('optGrid', 'change', e => app.setDoc({ grid: e.target.checked }));
    on('optSnap', 'change', e => { ed.noSnap = !e.target.checked; });
    const td = app.textDefaults;
    on('tdFam', 'change', e => { td.family = e.target.value; td.weight = fam(td.family).weights.includes(td.weight) ? td.weight : fam(td.family).weights.slice(-1)[0]; this.render(true); });
    on('tdW', 'change', e => { td.weight = +e.target.value; });
    on('tdSize', 'change', e => { const v = num(e.target.value); if (v > 0) td.size = v; });
    on('tdTr', 'change', e => { const v = num(e.target.value); if (v !== null) td.tracking = v; });
    on('tdLh', 'change', e => { const v = num(e.target.value); if (v > 0) td.lineHeight = v; });

    // position & size
    const B = () => ed.selBounds();
    on('px', 'change', e => { const v = num(e.target.value); if (v === null) return; const d = v - B().x; ed.sel.forEach(i => i.translate(new paper.Point(d, 0))); ed.commit('Move'); });
    on('py', 'change', e => { const v = num(e.target.value); if (v === null) return; const d = v - B().y; ed.sel.forEach(i => i.translate(new paper.Point(0, d))); ed.commit('Move'); });
    const resize = (w, h) => { const b = B(); let sx = w / b.width, sy = h / b.height; if (!isFinite(sx) || !isFinite(sy) || sx <= 0 || sy <= 0) return; ed.sel.forEach(i => i.scale(sx, sy, b.topLeft)); ed.commit('Resize'); };
    on('pw', 'change', e => { const v = num(e.target.value); const b = B(); if (v > 0) resize(v, this.lockRatio ? b.height * v / b.width : b.height); });
    on('ph', 'change', e => { const v = num(e.target.value); const b = B(); if (v > 0) resize(this.lockRatio ? b.width * v / b.height : b.width, v); });
    on('pr', 'change', e => { const v = num(e.target.value); if (v === null) return; const c = B().center; ed.sel.forEach(i => { const cur = i.data.rot || 0; i.rotate(v - cur, c); i.data.rot = v; }); ed.commit('Rotate'); });
    on('ratio', 'click', () => { this.lockRatio = !this.lockRatio; this.render(true); });

    // text
    const t = ed.sel.length === 1 && ed.kind(ed.sel[0]) === 'text' ? ed.sel[0] : null;
    if (t) {
      const upd = async (patch, label) => { await updateText(ed, t, patch); ed.commit(label); ed.redraw(); this.refresh(); };
      on('tContent', 'input', async e => { await updateText(ed, t, { text: e.target.value }); ed.redraw(); });
      on('tContent', 'change', () => ed.commit('Edit text'));
      on('tFam', 'change', async e => { const f = fam(e.target.value); const w = f.weights.includes(t.data.weight) ? t.data.weight : f.weights[f.weights.length - 1]; await upd({ family: f.id, weight: w }, 'Font'); this.render(true); });
      on('tW', 'change', e => upd({ weight: +e.target.value }, 'Weight'));
      on('tSize', 'change', e => { const v = num(e.target.value); if (v > 0) upd({ size: Math.min(4000, v) }, 'Font size'); });
      on('tTr', 'change', e => { const v = num(e.target.value); if (v !== null) upd({ tracking: Math.max(-500, Math.min(2000, v)) }, 'Letter spacing'); });
      on('tLh', 'change', e => { const v = num(e.target.value); if (v > 0) upd({ lineHeight: Math.min(5, v) }, 'Line height'); });
      el.querySelectorAll('[data-align]').forEach(b => b.onclick = async () => {
        const L = t.bounds.left, R = t.bounds.right, C = t.bounds.center.x; await updateText(ed, t, { align: b.dataset.align });
        const nb = t.bounds; const dx = b.dataset.align === 'center' ? C - nb.center.x : b.dataset.align === 'right' ? R - nb.right : L - nb.left; t.translate(new paper.Point(dx, 0));
        ed.commit('Text align'); this.render(true);
      });
    }

    // fill & stroke
    const paths = () => this.leafPaths(ed.sel);
    const setFill = (c, commit) => { paths().forEach(p => p.fillColor = c); if (commit && /\|[LR]\d/.test(this.sig)) { this.render(true); } ed.defaults.fill = c || ed.defaults.fill; if (commit) ed.commit('Fill'); this.refresh(); };
    on('fillOn', 'change', e => setFill(e.target.checked ? (q('fillC').value || COLORS.ink) : null, true));
    on('fillC', 'input', e => setFill(e.target.value, false)); on('fillC', 'change', () => ed.commit('Fill'));
    on('fillHex', 'change', e => { const v = '#' + e.target.value.replace(/[^0-9a-f]/gi, '').slice(0, 6); if (v.length === 7 || v.length === 4) setFill(v, true); });
    el.querySelectorAll('#fillSw button').forEach(b => b.onclick = () => setFill(b.dataset.c, true));
    const setStroke = (c, commit) => { paths().forEach(p => { p.strokeColor = c; if (c && !p.strokeWidth) p.strokeWidth = 2; }); if (commit) ed.commit('Stroke'); this.refresh(); };
    on('strokeOn', 'change', e => setStroke(e.target.checked ? (q('strokeC').value || COLORS.ink) : null, true));
    on('strokeC', 'input', e => setStroke(e.target.value, false)); on('strokeC', 'change', () => ed.commit('Stroke'));
    on('strokeHex', 'change', e => { const v = '#' + e.target.value.replace(/[^0-9a-f]/gi, '').slice(0, 6); if (v.length === 7 || v.length === 4) setStroke(v, true); });
    on('sw', 'change', e => { const v = num(e.target.value); if (v === null || v < 0) return; paths().forEach(p => { p.strokeWidth = Math.min(500, v); if (v > 0 && !p.strokeColor) p.strokeColor = COLORS.ink; }); ed.commit('Stroke width'); this.refresh(); });
    on('dash', 'change', e => { paths().forEach(p => { const w = Math.max(1, p.strokeWidth || 2); p.dashArray = e.target.checked ? [w * 3, w * 2] : []; if (e.target.checked && !p.strokeColor) { p.strokeColor = COLORS.ink; p.strokeWidth = 2; } }); ed.commit('Dashes'); this.refresh(); });
    el.querySelectorAll('[data-join]').forEach(b => b.onclick = () => { paths().forEach(p => { p.strokeJoin = b.dataset.join; p.strokeCap = b.dataset.join === 'round' ? 'round' : 'butt'; }); ed.commit('Corners'); this.refresh(); });
    this.bindGradient(); this.bindFx();
    on('toSides', 'change', e => { this.app.toolOpts.sides = Math.max(3, Math.min(64, parseInt(e.target.value) || 6)); });
    on('toPts', 'change', e => { this.app.toolOpts.points = Math.max(3, Math.min(64, parseInt(e.target.value) || 5)); });
    on('toIn', 'change', e => { this.app.toolOpts.inner = Math.max(0.05, Math.min(0.95, (parseFloat(e.target.value) || 50) / 100)); });
    on('offV', 'change', e => { this.offV = num(e.target.value) ?? 12; });
    on('radV', 'change', e => { this.radV = Math.max(0, num(e.target.value) ?? 16); });
    const ob = el.querySelector('[data-run="offset"]'); if (ob) ob.onclick = () => app.run('offset', num(q('offV').value) ?? 12);
    const cb = el.querySelector('[data-run="corners"]'); if (cb) cb.onclick = () => app.run('corners', Math.max(0, num(q('radV').value) ?? 16));
    const pt = ed.sel.length === 1 && ed.sel[0].data && ed.sel[0].data.onPath ? ed.sel[0] : null;
    if (pt) {
      on('poff', 'input', async e => { await updateText(ed, pt, { pathOffset: e.target.value / 100 }); q('poffV').textContent = e.target.value + '%'; ed.redraw(); });
      on('poff', 'change', () => ed.commit('Path text start'));
      on('pflip', 'click', async () => { await updateText(ed, pt, { pathFlip: !pt.data.pathFlip }); ed.commit('Flip path text'); ed.redraw(); });
    }
    on('op', 'input', e => { ed.sel.forEach(i => i.opacity = e.target.value / 100); q('opV').textContent = e.target.value + '%'; });
    on('op', 'change', () => ed.commit('Opacity'));
  }

  // ---------------- gradient editor
  bindGradient() {
    const ed = this.ed, el = this.el, q = id => el.querySelector('#' + id);
    const items = () => ed.sel;
    const info = () => gradInfo(ed.sel[0]);
    const write = (patch, commit, label = 'Gradient') => {
      const g = info();
      const next = { radial: g ? g.radial : false, stops: g ? g.stops : [{ c: '#0b0b0d', o: 0 }, { c: '#22bf5c', o: 1 }], ...patch };
      items().forEach((it, k) => {
        const gi = patch.reset ? null : gradInfo(it);
        const O = k === 0 && patch.O ? patch.O : gi ? gi.O : null, D = k === 0 && patch.D ? patch.D : gi ? gi.D : null;
        applyGradient(it, { ...next, O, D });
      });
      ed.redraw(); if (commit) ed.commit(label);
    };
    el.querySelectorAll('[data-ft]').forEach(b => b.onclick = () => {
      const t = b.dataset.ft, g = info();
      if (t !== 'solid' && !this.app.requirePro('gradient')) return;
      if (t === 'solid') { const c = g ? new paper.Color(g.stops[0].c).toCSS(true) : null; this.leafPaths(items()).forEach(p => p.fillColor = c || COLORS.ink); ed.commit('Solid fill'); }
      else {
        const base = !g ? (() => { const p = this.leafPaths(items())[0]; const c = p && p.fillColor && !p.fillColor.gradient ? p.fillColor.toCSS(true) : '#0b0b0d'; return [{ c, o: 0 }, { c: c.toLowerCase() === '#22bf5c' ? '#0b0b0d' : '#22bf5c', o: 1 }]; })() : g.stops;
        write({ radial: t === 'radial', stops: base, reset: true }, true, t === 'radial' ? 'Radial gradient' : 'Linear gradient');
      }
      this.stopIdx = 0; this.render(true);
    });
    const bar = q('gbar'); if (!bar) return;
    const g0 = info();
    const sel = i => { this.stopIdx = i; this.render(true); };
    bar.querySelectorAll('.gstop').forEach(btn => {
      btn.addEventListener('pointerdown', e => {
        e.preventDefault(); e.stopPropagation(); const i = +btn.dataset.stop; this.stopIdx = i;
        bar.querySelectorAll('.gstop').forEach(x => x.setAttribute('aria-pressed', String(x === btn)));
        const r = bar.getBoundingClientRect(); btn.setPointerCapture(e.pointerId); let moved = false;
        const mv = ev => { moved = true; const o = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)); const g = info(); g.stops[i].o = o; write({ stops: g.stops }, false); btn.style.left = o * 100 + '%'; bar.style.setProperty('--g', cssGradient(g.stops)); const p = q('gPos'); if (p) p.value = Math.round(o * 100); };
        const up = () => { btn.removeEventListener('pointermove', mv); btn.removeEventListener('pointerup', up); if (moved) ed.commit('Move gradient stop'); this.render(true); };
        btn.addEventListener('pointermove', mv); btn.addEventListener('pointerup', up);
      });
    });
    bar.addEventListener('pointerdown', e => {
      if (e.target.closest('.gstop')) return;
      const r = bar.getBoundingClientRect(); const o = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      const g = info(); const st = g.stops.slice().sort((a, b) => a.o - b.o);
      let c = st[0].c; for (let k = 0; k < st.length - 1; k++) if (o >= st[k].o && o <= st[k + 1].o) c = mixColor(st[k].c, st[k + 1].c, (o - st[k].o) / Math.max(1e-6, st[k + 1].o - st[k].o));
      if (o > st[st.length - 1].o) c = st[st.length - 1].c;
      g.stops.push({ c, o }); write({ stops: g.stops }, true, 'Add gradient stop'); sel(g.stops.length - 1);
    });
    const setStop = (patch, commit) => { const g = info(); Object.assign(g.stops[this.stopIdx], patch); write({ stops: g.stops }, commit); if (commit) this.render(true); };
    const on = (id, ev, fn) => { const e = q(id); if (e) e.addEventListener(ev, fn); };
    const withAlpha = (hex, a) => { const c = new paper.Color(hex); c.alpha = a; return c.toCSS(false); };
    on('gC', 'input', e => { const g = info(); const a = new paper.Color(g.stops[this.stopIdx].c).alpha; setStop({ c: withAlpha(e.target.value, a) }, false); });
    on('gC', 'change', () => { ed.commit('Gradient colour'); this.render(true); });
    on('gHex', 'change', e => { const v = '#' + e.target.value.replace(/[^0-9a-f]/gi, '').slice(0, 6); if (v.length === 7) { const g = info(); setStop({ c: withAlpha(v, new paper.Color(g.stops[this.stopIdx].c).alpha) }, true); } });
    on('gA', 'input', e => { const g = info(); setStop({ c: withAlpha(new paper.Color(g.stops[this.stopIdx].c).toCSS(true), e.target.value / 100) }, false); });
    on('gA', 'change', () => { ed.commit('Gradient opacity'); this.render(true); });
    on('gPos', 'change', e => { const v = parseFloat(e.target.value); if (isFinite(v)) setStop({ o: Math.max(0, Math.min(100, v)) / 100 }, true); });
    on('gDel', 'click', () => { const g = info(); if (g.stops.length <= 2) return; g.stops.splice(this.stopIdx, 1); this.stopIdx = 0; write({ stops: g.stops }, true, 'Delete gradient stop'); this.render(true); });
    on('gAng', 'change', e => { const v = parseFloat(e.target.value); if (!isFinite(v)) return; const g = info(); const len = g.D.subtract(g.O).length; const c = g.O.add(g.D).divide(2);
      const d = new paper.Point({ angle: v, length: len / 2 }); write({ O: c.subtract(d), D: c.add(d) }, true, 'Gradient angle'); });
    el.querySelector('[data-run="gRev"]') && (el.querySelector('[data-run="gRev"]').onclick = e => { e.stopPropagation(); const g = info(); write({ stops: g.stops.map(s => ({ c: s.c, o: 1 - s.o })) }, true, 'Reverse gradient'); this.render(true); });
  }

  // ---------------- effects
  bindFx() {
    const ed = this.ed, el = this.el, q = id => el.querySelector('#' + id);
    const on = (id, ev, fn) => { const e = q(id); if (e) e.addEventListener(ev, fn); };
    const fxOf = it => (it.data.fx ||= {});
    const set = (kind, patch, commit) => { ed.sel.forEach(it => { const f = fxOf(it); f[kind] = { ...(f[kind] || FX_DEFAULTS[kind]), ...patch }; }); ed.view.update(); if (commit) ed.commit(kind === 'shadow' ? 'Drop shadow' : 'Layer blur'); };
    const add = btn => menu(btn, [
      { label: 'Drop shadow', icon: 'spark', run: () => { set('shadow', { ...FX_DEFAULTS.shadow }, true); this.render(true); } },
      { label: 'Layer blur', icon: 'spark', run: () => { set('blur', { ...FX_DEFAULTS.blur }, true); this.render(true); } },
    ], { align: 'right' });
    on('fxAdd', 'click', e => { if (this.app.requirePro('effects')) add(e.currentTarget); });
    el.querySelectorAll('[data-fxdel]').forEach(b => b.onclick = () => { ed.sel.forEach(it => { if (it.data.fx) delete it.data.fx[b.dataset.fxdel]; }); ed.view.update(); ed.commit('Remove effect'); this.render(true); });
    const num = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
    on('shOn', 'change', e => set('shadow', { on: e.target.checked }, true));
    on('shX', 'change', e => set('shadow', { x: num(e.target.value) }, true));
    on('shY', 'change', e => set('shadow', { y: num(e.target.value) }, true));
    on('shB', 'change', e => set('shadow', { b: Math.max(0, num(e.target.value)) }, true));
    on('shC', 'input', e => set('shadow', { c: e.target.value }, false)); on('shC', 'change', () => ed.commit('Shadow colour'));
    on('shHex', 'change', e => { const v = '#' + e.target.value.replace(/[^0-9a-f]/gi, '').slice(0, 6); if (v.length === 7) set('shadow', { c: v }, true); });
    on('shO', 'input', e => { set('shadow', { o: e.target.value / 100 }, false); q('shOV').textContent = e.target.value + '%'; }); on('shO', 'change', () => ed.commit('Shadow opacity'));
    on('blOn', 'change', e => set('blur', { on: e.target.checked }, true));
    on('blR', 'input', e => { set('blur', { r: num(e.target.value) }, false); q('blRV').textContent = e.target.value + 'px'; }); on('blR', 'change', () => ed.commit('Layer blur'));
    on('blend', 'change', e => { if (!this.app.requirePro('effects')) { e.target.value = ed.sel[0].blendMode || 'normal'; return; } ed.sel.forEach(it => it.blendMode = e.target.value); ed.commit('Blend mode'); });
  }
}
