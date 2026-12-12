// GlyphMotion Studio — app controller.
import { Editor, newId } from './core/editor.js';
import { attachInput } from './core/input.js';
import { loadFont, FAMILIES } from './core/fonts.js';
import { updateText, TEXT_DEFAULTS } from './core/text.js';
import * as ops from './core/ops.js';
import * as store from './core/storage.js';
import { exportSVGString, exportPNGBlob, initDownloads, saveFile, slug } from './core/export.js';
import { SelectTool } from './tools/select.js';
import { DirectTool } from './tools/direct.js';
import { PenTool, RectTool, EllipseTool, TextTool, HandTool } from './tools/draw.js';
import { KnifeTool, ScissorsTool, BuilderTool, PolygonTool, StarTool, LineTool } from './tools/advanced.js';
import { refreshPathTexts } from './core/text.js';
import { Panel } from './ui/panel.js';
import { Layers } from './ui/layers.js';
import { icon } from './ui/icons.js';
import { $, esc, menu, closeMenu, dialog, toast } from './ui/dom.js';
import { DEMOS, buildDemo } from './demos/demos.js';
import { installEffectsRenderer, FX_DEFAULTS, applyGradient, gradInfo } from './core/effects.js';
import { buildCommands, MENUS } from './ui/commands.js';
import * as lic from './core/license.js';
import { CONFIG } from './config.js';

const TOOLS = { select: SelectTool, direct: DirectTool, pen: PenTool, text: TextTool, rect: RectTool, ellipse: EllipseTool, hand: HandTool,
  polygon: PolygonTool, star: StarTool, line: LineTool, knife: KnifeTool, scissors: ScissorsTool, builder: BuilderTool };
export const TOOL_INFO = {
  select: ['select', 'Select', 'V'], direct: ['direct', 'Direct selection', 'A'], pen: ['pen', 'Pen', 'P'], text: ['text', 'Text', 'T'],
  rect: ['rect', 'Rectangle', 'M'], ellipse: ['ellipse', 'Ellipse', 'L'], polygon: ['polygon', 'Polygon', 'Y'], star: ['star', 'Star', 'S'], line: ['line', 'Line', '\\'],
  knife: ['knife', 'Knife', 'K'], scissors: ['scissors', 'Scissors', 'C'], builder: ['builder', 'Shape builder', 'B'], hand: ['hand', 'Hand', 'H'],
};
const TOOLBAR = [['select'], ['direct'], ['pen'], ['text'], ['rect', 'ellipse', 'polygon', 'star', 'line'], ['builder', 'knife', 'scissors'], ['hand']];
const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';
const mobile = () => matchMedia('(max-width:760px)').matches;

class App {
  constructor() {
    this.ed = new Editor($('#cv'));
    installEffectsRenderer(this.ed);
    this.ed.beforeCommit = () => refreshPathTexts(this.ed.content);
    this.ed.insets = () => mobile() ? { t: 56, r: 16, b: (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sheet')) || 56) + 84, l: 16 } : { t: 84 + (this.rulers ? 20 : 0), r: 48, b: 48, l: 48 + (this.rulers ? 20 : 0) };
    this.toolName = 'select'; this.toolLock = false;
    this.textDefaults = { ...TEXT_DEFAULTS };
    this.toolOpts = { sides: 6, points: 5, inner: 0.5 };
    this.MOD = MOD;
    this.rulers = false;
    this.clip = null;
    this.panel = new Panel(this); this.layers = new Layers(this);
    this.buildChrome();
    attachInput(this.ed, this);
    this.commands = buildCommands(this);
    this.buildMenubar();
    this.wireRulers();
    this.wire();
    initDownloads();
  }
  tool() { return TOOLS[this.toolName]; }
  toast(msg, opt) { toast(msg, opt); }
  isPro() { return lic.isPro(); }
  demoList() { return DEMOS; }

  // ------------------------------------------------------------------ chrome
  buildChrome() {
    const ib = (id, ic) => { $(id).innerHTML = icon(ic); };
    ib('#menuBtn', 'menu'); ib('#undoBtn', 'undo'); ib('#redoBtn', 'redo'); ib('#panelBtn', 'sliders');
    $('#exportBtn .ib-in').innerHTML = icon('export', 18);
    const t = $('#tools');
    this.groupCur = {};
    const slot = (grp, gi) => { const id = this.groupCur[gi] || grp[0]; const [ic, name, k] = TOOL_INFO[id];
      return `<button data-tool="${id}" data-gi="${gi}" aria-label="${name}" aria-pressed="false" ${grp.length > 1 ? 'aria-haspopup="menu"' : ''}>${icon(ic)}${grp.length > 1 ? '<i class="more"></i>' : ''}<span class="tip">${name}<kbd>${k}</kbd></span></button>`; };
    this.renderTools = () => {
      t.innerHTML = TOOLBAR.map(slot).join('') + `<span class="sep"></span>` + [['unite', 'Unite'], ['subtract', 'Subtract'], ['intersect', 'Intersect'], ['exclude', 'Exclude']].map(([k, n]) => `<button data-bool="${k}" aria-label="${n}" disabled>${icon(k)}<span class="tip">${n}</span></button>`).join('');
      t.querySelectorAll('[data-tool]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tool === this.toolName)));
      document.querySelectorAll('#tools [data-bool]').forEach(b => b.disabled = this.ed.sel.length < 2);
    };
    this.renderTools();
    const flyout = b => { const gi = +b.dataset.gi, grp = TOOLBAR[gi]; if (grp.length < 2) return false;
      menu(b, grp.map(id => ({ label: TOOL_INFO[id][1], icon: TOOL_INFO[id][0], kbd: TOOL_INFO[id][2], run: () => this.setTool(id) })), mobile() ? { at: (() => { const r = b.getBoundingClientRect(); return { x: r.left, y: r.top - 8 - grp.length * 36 - 14 }; })() } : {}); return true; };
    let lp = null, lpFired = false;
    t.addEventListener('pointerdown', e => { const b = e.target.closest('[data-gi]'); if (!b) return; lpFired = false; clearTimeout(lp); lp = setTimeout(() => { lpFired = flyout(b); }, 420); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(n => t.addEventListener(n, () => clearTimeout(lp)));
    t.addEventListener('contextmenu', e => { const b = e.target.closest('[data-gi]'); if (b) { e.preventDefault(); flyout(b); } });
    t.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (lpFired) { lpFired = false; return; }
      if (b.dataset.tool) { if (e.target.closest('.more') || (b.dataset.tool === this.toolName && TOOLBAR[+b.dataset.gi].length > 1)) { flyout(b); return; } this.setTool(b.dataset.tool); }
      if (b.dataset.bool) this.run(b.dataset.bool);
    });
    t.addEventListener('dblclick', e => { const b = e.target.closest('[data-tool]'); if (b && ['rect', 'ellipse', 'polygon', 'star', 'line'].includes(b.dataset.tool)) { this.toolLock = true; toast('Tool locked: draw several shapes. Press V to release.'); } });
  }

  setTool(name) {
    if (!TOOLS[name]) return;
    if ((name === 'knife' && !this.requirePro('knife')) || (name === 'builder' && !this.requirePro('builder'))) return;
    const prev = this.tool(); if (prev && prev !== TOOLS[name] && prev.leave) prev.leave(this.ed);
    if (!['rect', 'ellipse', 'polygon', 'star', 'line'].includes(name)) this.toolLock = false;
    const gi = TOOLBAR.findIndex(g => g.includes(name)); if (gi >= 0 && TOOLBAR[gi].length > 1) this.groupCur[gi] = name;
    this.toolName = name; this.ed.toolName = name;
    const T = TOOLS[name];
    this.ed.penPreview = T.preview ? (ui, z) => T.preview(this.ed, ui, z) : null;
    if (name === 'builder' && !BuilderTool.enter(this.ed, this)) { this.toolName = 'select'; this.ed.toolName = 'select'; this.ed.penPreview = null; }
    this.ed.hover = null; this.ed.anchorSel.clear();
    this.ed.canvas.style.cursor = name === 'hand' ? 'grab' : (name === 'select' || name === 'direct') ? 'default' : (name === 'text' ? 'text' : 'crosshair');
    this.renderTools();
    this.ed.redraw(); this.refreshUI();
    if (name === 'pen' && this.ed.touch) toast('Tap to add points, drag for curves. Tap the first point to close.');
  }

  refreshUI() {
    const ed = this.ed;
    $('#undoBtn').disabled = !ed.history.canUndo; $('#redoBtn').disabled = !ed.history.canRedo;
    document.querySelectorAll('#tools [data-bool]').forEach(b => b.disabled = ed.sel.length < 2);
    $('#zoomBtn').textContent = Math.round(ed.zoom * 100) + '%';
    $('#zoomHud').textContent = mobile() ? Math.round(ed.zoom * 100) + '%' : '';
    const sb = $('#scopeBar'); sb.hidden = !ed.scope; if (ed.scope) $('#scopeName').textContent = ed.label(ed.scope);
    this.panel.render(); this.layers.render(); this.quick();
  }

  quick() {
    const ed = this.ed, q = $('#quick'), s = ed.sel, b = [];
    const btn = (cmd, ic, label, show = true) => show && b.push(`<button data-q="${cmd}" title="${label}" aria-label="${label}">${icon(ic, 18)}${mobile() ? '' : `<span>${label}</span>`}</button>`);
    if (this.toolName === 'pen' && PenTool.path) btn('penDone', 'check', 'Finish path');
    else if (s.length) {
      const one = s.length === 1 ? s[0] : null;
      if (one && ed.kind(one) === 'text') { btn('editText', 'text', 'Edit text'); btn('outline', 'outline', 'Outline'); }
      if (one && one.className === 'Group' && ed.kind(one) !== 'text') btn('enter', 'group', 'Edit inside');
      if (one && (one.className === 'Path' || one.className === 'CompoundPath') && this.toolName !== 'direct') btn('points', 'direct', 'Edit points');
      if (this.toolName === 'direct' && ed.anchorSel.size) { btn('ptSmooth', 'smooth', 'Smooth'); btn('ptCorner', 'corner', 'Corner'); btn('ptDelete', 'delPt', 'Delete point'); }
      if (s.length > 1) { if (mobile()) { btn('unite', 'unite', 'Unite'); btn('subtract', 'subtract', 'Subtract'); btn('intersect', 'intersect', 'Intersect'); btn('exclude', 'exclude', 'Exclude'); } btn('group', 'group', 'Group'); }
      btn('dup', 'dup', 'Duplicate'); btn('delete', 'trash', 'Delete');
      if (mobile()) btn('more', 'more', 'More');
    }
    q.innerHTML = b.join('');
    q.classList.toggle('on', b.length > 0 && (mobile() || this.toolName === 'pen' || ed.sel.length > 0) && !this.textEditing && !(mobile() && this.sheet === 'full'));
    q.style.display = !mobile() && this.toolName !== 'pen' ? 'none' : '';
  }

  // ------------------------------------------------------------------ commands
  async run(cmd, arg) {
    const ed = this.ed;
    switch (cmd) {
      case 'unite': case 'subtract': case 'intersect': case 'exclude': {
        const r = ops.boolean(ed, cmd); if (r.error) toast(r.error); else toast(`${ops.BOOLEAN[cmd]} applied`); break;
      }
      case 'divide': if (!this.requirePro('divide')) break; { const r = ops.divide(ed); toast(r.error || `Divided into ${r.n} pieces`); break; }
      case 'offset': if (!this.requirePro('offset')) break; { const r = ops.offsetPath(ed, arg ?? 12); if (r.error) toast(r.error); break; }
      case 'outlineStroke': { const r = ops.outlineStroke(ed); toast(r.error || 'Stroke converted to a filled shape'); break; }
      case 'corners': { const r = ops.cornerRadius(ed, arg ?? 16); toast(r.error || `Rounded ${r.n} corner${r.n > 1 ? 's' : ''}`); break; }
      case 'textOnPath': if (!this.requirePro('textOnPath')) break; { const r = ops.textOnPath(ed); toast(r.error || 'Text placed on the path · edit the path with Direct selection (A)'); break; }
      case 'builder': if (this.requirePro('builder')) this.setTool('builder'); break;
      case 'align': ops.align(ed, arg); break;
      case 'distH': ops.distribute(ed, 'h'); break; case 'distV': ops.distribute(ed, 'v'); break;
      case 'group': ops.group(ed); break; case 'ungroup': ops.ungroup(ed); break;
      case 'outline': if (!ops.outline(ed)) toast('Select live text to convert'); else toast('Converted to vector outlines · double-click to edit letters'); break;
      case 'front': case 'back': case 'forward': case 'backward': ops.arrange(ed, cmd); break;
      case 'flipH': ops.flip(ed, 'h'); break; case 'flipV': ops.flip(ed, 'v'); break;
      case 'dup': ops.duplicate(ed); break;
      case 'delete': if (this.toolName === 'direct' && ed.anchorSel.size) ops.anchorOp(ed, 'delete'); else ops.remove(ed); break;
      case 'ptSmooth': ops.anchorOp(ed, 'smooth'); break; case 'ptCorner': ops.anchorOp(ed, 'corner'); break;
      case 'ptDelete': ops.anchorOp(ed, 'delete'); break; case 'ptClose': ops.anchorOp(ed, 'close'); break;
      case 'editText': if (ed.sel[0]) this.editText(ed.sel[0]); break;
      case 'enter': if (ed.sel[0]) ed.enterScope(ed.sel[0], ed.sel[0].lastChild); break;
      case 'points': this.setTool('direct'); break;
      case 'penDone': PenTool.finish(ed); this.refreshUI(); break;
      case 'fit': ed.fit(); break;
      case 'undo': if (this.toolName === 'pen') PenTool.finish(ed); { const l = ed.history.undo(); if (l) toast(typeof l === 'string' ? `Undo ${l}` : 'Undo'); } break;
      case 'redo': { const l = ed.history.redo(); if (l) toast(typeof l === 'string' ? `Redo ${l}` : 'Redo'); } break;
      case 'more': this.contextMenu(null, $('#quick')); break;
    }
    this.refreshUI();
  }

  async editText(item, { selectAll = false } = {}) {
    const ed = this.ed, box = $('#textEdit'), ta = $('#textInput');
    this.textEditing = item; box.hidden = false; ta.value = item.data.text;
    const place = () => {
      const b = item.bounds, tl = ed.toClient(b.topLeft), br = ed.toClient(b.bottomRight);
      const w = box.offsetWidth, h = box.offsetHeight;
      let x = (tl.x + br.x) / 2 - w / 2, y = tl.y - h - 12;
      if (y < 60) y = Math.min(br.y + 12, innerHeight - h - 12);
      box.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) + 'px'; box.style.top = Math.max(8, y) + 'px';
    };
    const fitTa = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; ta.style.width = Math.max(180, Math.min(420, ta.value.split('\n').reduce((m, l) => Math.max(m, l.length), 4) * 10 + 30)) + 'px'; };
    fitTa(); place();
    ta.oninput = async () => { fitTa(); await updateText(ed, item, { text: ta.value }); ed.redraw(); place(); this.panel.refresh(); };
    const done = () => {
      if (!this.textEditing) return; this.textEditing = null; box.hidden = true;
      ta.oninput = null; ed.commit('Edit text'); this.refreshUI();
      this.offView && this.offView(); this.offView = null;
    };
    this.offView && this.offView(); this.offView = ed.on('view', place);
    $('#textDone').onclick = done;
    ta.onkeydown = e => { if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); done(); } };
    const opened = performance.now();
    ta.onblur = () => setTimeout(() => {
      if (!this.textEditing) return;
      if (performance.now() - opened < 700) { ta.focus({ preventScroll: true }); return; }   // the tap that opened us can steal focus on touch
      if (document.activeElement !== ta && !box.contains(document.activeElement)) done();
    }, 150);
    ta.focus({ preventScroll: true }); if (selectAll) ta.select(); else ta.setSelectionRange(ta.value.length, ta.value.length);
    this.quick();
  }

  setDoc(patch, commit) {
    Object.assign(this.ed.doc, patch); this.ed.drawBoard(); this.syncGrid();
    if (patch.w || patch.h) this.ed.fit();
    if (commit) this.ed.commit('Artboard'); else store.autosave(this.ed);
    this.panel.render(true);
  }

  // ------------------------------------------------------------------ keyboard
  key(e) {
    const ed = this.ed, k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (mod) {
      if (k === 'z' && !e.shiftKey) { this.run('undo'); return true; }
      if ((k === 'z' && e.shiftKey) || k === 'y') { this.run('redo'); return true; }
      if (k === 'd') { this.run('dup'); return true; }
      if (k === 'g' && !e.shiftKey) { this.run('group'); return true; }
      if (k === 'g' && e.shiftKey) { this.run('ungroup'); return true; }
      if (k === 'o' && e.shiftKey) { this.run('outline'); return true; }
      if (k === 'a') { ed.select(ed.root().children.filter(i => i.visible && !i.locked)); this.refreshUI(); return true; }
      if (k === 'c' || k === 'x') { this.copy(k === 'x'); return true; }
      if (k === 'v') { this.paste(); return true; }
      if (k === 's') { this.save(); return true; }
      if (k === 'k') { this.palette(); return true; }
      if (k === 'r') { this.toggleRulers(); return true; }
      if (k === "'") { this.setDoc({ grid: !ed.doc.grid }); return true; }
      if (k === 'e') { this.exportDialog(); return true; }
      if (k === 'o') { $('#fileIn').click(); return true; }
      if (k === '0') { ed.fit(); return true; }
      if (k === '1') { ed.setZoom(1); return true; }
      if (k === '=' || k === '+') { ed.setZoom(ed.zoom * 1.25); return true; }
      if (k === '-') { ed.setZoom(ed.zoom / 1.25); return true; }
      if (k === ']') { this.run(e.shiftKey ? 'front' : 'forward'); return true; }
      if (k === '[') { this.run(e.shiftKey ? 'back' : 'backward'); return true; }
      return false;
    }
    if (k === '/') { this.palette(); return true; }
    if (k === 'escape') {
      if (this.toolName === 'pen' && PenTool.path) { PenTool.finish(ed); this.refreshUI(); return true; }
      if (ed.anchorSel.size) { ed.anchorSel.clear(); ed.redraw(); this.refreshUI(); return true; }
      if (ed.exitScope()) { this.refreshUI(); return true; }
      if (this.toolName !== 'select') { this.setTool('select'); return true; }
      ed.clearSel(); this.refreshUI(); return true;
    }
    if (k === 'enter') {
      if (this.toolName === 'pen') { PenTool.finish(ed); this.refreshUI(); return true; }
      const s = ed.sel[0]; if (s && ed.kind(s) === 'text') { this.editText(s); return true; }
      if (s && s.className === 'Group') { this.run('enter'); return true; }
    }
    if (k === 'delete' || k === 'backspace') { this.run('delete'); return true; }
    if (k.startsWith('arrow')) {
      const n = e.shiftKey ? 10 : 1; const d = { arrowleft: [-n, 0], arrowright: [n, 0], arrowup: [0, -n], arrowdown: [0, n] }[k];
      if (this.toolName === 'direct' && ed.anchorSel.size) { ed.anchorSel.forEach(s => s.point = s.point.add(new paper.Point(d))); ed.redraw(); clearTimeout(this._nt); this._nt = setTimeout(() => ed.commit('Move points'), 350); }
      else ops.nudge(ed, d[0], d[1]);
      return true;
    }
    if (k === 'm' && e.shiftKey) { this.setTool('builder'); return true; }
    const map = { v: 'select', a: 'direct', p: 'pen', t: 'text', m: 'rect', r: 'rect', l: 'ellipse', o: 'ellipse', h: 'hand', y: 'polygon', s: 'star', '\\': 'line', k: 'knife', c: 'scissors', b: 'builder' };
    if (map[k] && !e.altKey) { this.setTool(map[k]); return true; }
    return false;
  }

  copy(cut) {
    const ed = this.ed; if (!ed.sel.length) return;
    this.clip = ed.sel.map(i => i.exportJSON({ precision: 3 }));
    if (cut) ops.remove(ed); toast(cut ? 'Cut' : 'Copied');
    this.refreshUI();
  }
  paste() {
    const ed = this.ed; if (!this.clip) return;
    const items = this.clip.map(j => { const it = ed.root().importJSON(j); return it; }).filter(Boolean);
    items.forEach(i => { const re = x => { if (x.data) x.data.id = newId(); (x.children || []).forEach(re); }; re(i); i.translate(new paper.Point(24, 24)); });
    this.clip = items.map(i => i.exportJSON({ precision: 3 }));
    ed.select(items); ed.commit('Paste'); this.refreshUI();
  }

  // ------------------------------------------------------------------ menus
  mainMenu(anchor) {
    const items = [];
    for (const m of ['File', 'Edit', 'Object', 'Type', 'Effect', 'View', 'Help']) { items.push({ section: m }); items.push(...this.menuItems(m)); }
    menu(anchor, items.filter((x, i, a) => !(x === '-' && (a[i - 1] === '-' || (a[i - 1] && a[i - 1].section)))));
  }
  zoomMenu(anchor) {
    const ed = this.ed;
    menu(anchor, [
      { label: 'Zoom in', kbd: MOD + '+', run: () => ed.setZoom(ed.zoom * 1.25) }, { label: 'Zoom out', kbd: MOD + '−', run: () => ed.setZoom(ed.zoom / 1.25) },
      { label: 'Zoom to fit', kbd: MOD + '0', run: () => ed.fit() }, { label: 'Zoom to selection', disabled: !ed.sel.length, run: () => ed.fit(ed.selBounds().expand(40)) },
      { label: 'Actual size (100%)', kbd: MOD + '1', run: () => ed.setZoom(1) },
    ], { align: 'right' });
  }
  contextMenu(e, anchor) {
    const ed = this.ed;
    if (e) { const hit = ed.hitItem(ed.toProject(e.clientX, e.clientY)); if (hit && !ed.sel.includes(hit)) { ed.select([hit]); this.refreshUI(); } }
    const s = ed.sel, n = s.length, txt = n === 1 && ed.kind(s[0]) === 'text';
    const items = n ? [
      txt && { label: 'Edit text', icon: 'text', kbd: 'Enter', run: () => this.run('editText') },
      ed.sel.some(i => ed.kind(i) === 'text') && { label: 'Convert to outlines', icon: 'outline', kbd: MOD + '⇧O', run: () => this.run('outline') },
      n > 1 && { label: 'Unite', icon: 'unite', run: () => this.run('unite') }, n > 1 && { label: 'Subtract', icon: 'subtract', run: () => this.run('subtract') },
      n > 1 && { label: 'Intersect', icon: 'intersect', run: () => this.run('intersect') }, n > 1 && { label: 'Exclude', icon: 'exclude', run: () => this.run('exclude') },
      n > 1 && '-', { label: 'Copy', icon: 'copy', kbd: MOD + 'C', run: () => this.copy() }, { label: 'Duplicate', icon: 'dup', kbd: MOD + 'D', run: () => this.run('dup') },
      n > 1 && { label: 'Group', icon: 'group', kbd: MOD + 'G', run: () => this.run('group') },
      s.some(i => i.className === 'Group') && { label: 'Ungroup', icon: 'ungroup', kbd: MOD + '⇧G', run: () => this.run('ungroup') },
      { label: 'Flip horizontal', icon: 'flipH', run: () => this.run('flipH') }, { label: 'Flip vertical', icon: 'flipV', run: () => this.run('flipV') },
      { label: 'Bring to front', icon: 'front', run: () => this.run('front') }, { label: 'Send to back', icon: 'back', run: () => this.run('back') },
      { label: 'Export selection…', icon: 'export', run: () => this.exportDialog(true) },
      '-', { label: 'Delete', icon: 'trash', kbd: 'Del', run: () => this.run('delete') },
    ].filter(Boolean) : [
      { label: 'Paste', icon: 'copy', disabled: !this.clip, kbd: MOD + 'V', run: () => this.paste() },
      { label: 'Select all', kbd: MOD + 'A', run: () => { ed.select(ed.root().children.filter(i => i.visible && !i.locked)); this.refreshUI(); } },
      { label: 'Zoom to fit', icon: 'fit', run: () => ed.fit() },
    ];
    menu(anchor || null, items, e ? { at: { x: e.clientX, y: e.clientY } } : {});
  }
  closeFloating() { closeMenu(); }

  // ------------------------------------------------------------------ menu bar, palette, rulers
  label(c) { return typeof c.label === 'function' ? c.label() : c.label; }
  menuItems(name) {
    const out = [];
    for (const c of this.commands) {
      if (c.sep === name) { if (out.length && out[out.length - 1] !== '-') out.push('-'); continue; }
      if (c.menu !== name) continue;
      out.push({ label: this.label(c) + (c.pro && !lic.isPro() ? '  · PRO' : ''), icon: c.icon, kbd: c.kbd, disabled: c.when ? !c.when() : false, run: () => { c.run(); this.refreshUI(); } });
    }
    return out;
  }
  buildMenubar() {
    const bar = $('#menubar');
    bar.innerHTML = MENUS.map(m => `<button data-m="${m}" aria-haspopup="menu" aria-expanded="false">${m}</button>`).join('');
    const open = b => { bar.querySelectorAll('button').forEach(x => x.setAttribute('aria-expanded', 'false')); b.setAttribute('aria-expanded', 'true');
      const mm = menu(b, this.menuItems(b.dataset.m)); this.openBarMenu = b.dataset.m;
      const obs = new MutationObserver(() => { if (!mm.isConnected) { b.setAttribute('aria-expanded', 'false'); this.openBarMenu = null; obs.disconnect(); } }); obs.observe(document.getElementById('menus'), { childList: true }); };
    bar.addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; if (this.openBarMenu === b.dataset.m) { closeMenu(); return; } open(b); });
    bar.addEventListener('pointerover', e => { const b = e.target.closest('[data-m]'); if (b && this.openBarMenu && this.openBarMenu !== b.dataset.m) open(b); });
    const wide = () => $('#app').classList.toggle('wide', innerWidth >= 1000);
    wide(); addEventListener('resize', wide);
  }
  palette() {
    const all = this.commands.filter(c => c.id && c.run);
    let q = '', idx = 0, list = [];
    const render = d => {
      const words = q.toLowerCase().split(/\s+/).filter(Boolean);
      list = all.filter(c => { const t = (this.label(c) + ' ' + c.menu).toLowerCase(); return words.every(w => t.includes(w)); })
        .map(c => ({ c, ok: !c.when || c.when() })).sort((a, b) => b.ok - a.ok).slice(0, 60);
      idx = Math.min(idx, Math.max(0, list.length - 1));
      d.querySelector('ul').innerHTML = list.length ? list.map(({ c, ok }, i) => `<li role="option" data-i="${i}" aria-selected="${i === idx}" ${ok ? '' : 'aria-disabled="true" title="Select something first"'}>${c.icon ? icon(c.icon, 18) : '<span style="width:18px"></span>'}<span>${esc(this.label(c))}</span><span class="m">${esc(c.menu)}</span>${c.kbd ? `<kbd>${esc(c.kbd)}</kbd>` : ''}</li>`).join('') : '<li aria-disabled="true">No matching command</li>';
      const cur = d.querySelector('[aria-selected=true]'); cur && cur.scrollIntoView({ block: 'nearest' });
    };
    dialog(`<div class="pal"><input id="palQ" placeholder="Search commands, tools, effects…" autocomplete="off" spellcheck="false" autofocus aria-label="Search commands"><ul role="listbox"></ul></div>`, (d, close) => {
      d.classList.add('pal'); const inp = d.querySelector('#palQ');
      const go = i => { const it = list[i]; if (!it) return; if (!it.ok) { toast('Select an object first'); return; } close(); setTimeout(() => { it.c.run(); this.refreshUI(); }, 0); };
      inp.oninput = () => { q = inp.value; idx = 0; render(d); };
      inp.onkeydown = e => { if (e.key === 'ArrowDown') { idx = Math.min(list.length - 1, idx + 1); render(d); e.preventDefault(); } if (e.key === 'ArrowUp') { idx = Math.max(0, idx - 1); render(d); e.preventDefault(); } if (e.key === 'Enter') go(idx); };
      d.querySelector('ul').onclick = e => { const li = e.target.closest('[data-i]'); if (li) go(+li.dataset.i); };
      render(d); setTimeout(() => inp.focus(), 30);
      const sc = document.getElementById('dialog'); const obs = new MutationObserver(() => { if (sc.hidden) { d.classList.remove('pal'); obs.disconnect(); } }); obs.observe(sc, { attributes: true });
    });
  }
  promptNumber(title, label, def, cb) {
    dialog(`<h2>${esc(title)}</h2><p>${esc(label)}</p><div class="f" style="height:42px"><input id="pnV" inputmode="decimal" value="${def}" autofocus aria-label="${esc(label)}"></div>
      <div class="foot"><button class="btn" data-close>Cancel</button><button class="primary" id="pnGo">Apply</button></div>`, (d, close) => {
      const inp = d.querySelector('#pnV'); setTimeout(() => { inp.focus(); inp.select(); }, 30);
      const go = () => { const v = parseFloat(inp.value.replace(',', '.')); if (!isFinite(v)) return; close(); cb(v); this.refreshUI(); };
      d.querySelector('#pnGo').onclick = go; inp.onkeydown = e => { if (e.key === 'Enter') go(); };
    });
  }
  addFx(kind) { if (!this.requirePro('effects')) return; const ed = this.ed; ed.sel.forEach(it => { it.data.fx ||= {}; it.data.fx[kind] = { ...FX_DEFAULTS[kind] }; }); ed.view.update(); ed.commit(kind === 'shadow' ? 'Drop shadow' : 'Layer blur'); this.panel.render(true); }
  clearFx() { const ed = this.ed; ed.sel.forEach(it => { if (it.data.fx) delete it.data.fx; it.blendMode = 'normal'; }); ed.view.update(); ed.commit('Remove effects'); this.panel.render(true); }
  gradientFill(radial) {
    if (!this.requirePro('gradient')) return;
    const ed = this.ed;
    ed.sel.forEach(it => { const g = gradInfo(it); const base = g ? g.stops : [{ c: '#0b0b0d', o: 0 }, { c: '#22bf5c', o: 1 }]; applyGradient(it, { radial, stops: base }); });
    ed.commit(radial ? 'Radial gradient' : 'Linear gradient'); this.panel.render(true);
  }
  toggleRulers(on = !this.rulers) { this.rulers = on && !mobile(); $('#app').classList.toggle('rulers', this.rulers); this.drawRulers(); }
  clearGuides() { this.ed.doc.guides = { x: [], y: [] }; this.ed.commit('Clear guides'); }
  drawRulers() {
    if (!this.rulers) return;
    const ed = this.ed, dpr = devicePixelRatio || 1, cs = getComputedStyle(document.documentElement);
    const body = getComputedStyle(document.body).color;          // resolved colour (light-dark() aware)
    const ink = body.replace('rgb(', 'rgba(').replace(')', ', 0.62)'), line = body.replace('rgb(', 'rgba(').replace(')', ', 0.28)');
    const stage = $('#stage').getBoundingClientRect();
    for (const axis of ['x', 'y']) {
      const c = axis === 'x' ? $('#rulerX') : $('#rulerY'); const r = c.getBoundingClientRect();
      const W = Math.round(r.width * dpr), H = Math.round(r.height * dpr); if (c.width !== W) c.width = W; if (c.height !== H) c.height = H;
      const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, r.width, r.height);
      const z = ed.zoom; let step = 1; const nice = [1, 2, 5]; let k = 0, base = 1;
      while (step * z < 60) { k++; step = nice[k % 3] * base; if (k % 3 === 2) base *= 10; }
      const len = axis === 'x' ? r.width : r.height;
      const off = axis === 'x' ? r.left - stage.left : r.top - stage.top;
      const p0 = axis === 'x' ? ed.view.viewToProject(new paper.Point(off, 0)).x : ed.view.viewToProject(new paper.Point(0, off)).y;
      const p1 = p0 + len / z;
      g.fillStyle = ink; g.strokeStyle = line; g.font = '500 10px Inter, system-ui'; g.lineWidth = 1;
      const sel = ed.selBounds();
      if (sel) { g.fillStyle = 'rgba(34,191,92,0.18)'; const a = ((axis === 'x' ? sel.left : sel.top) - p0) * z, b = ((axis === 'x' ? sel.right : sel.bottom) - p0) * z;
        if (axis === 'x') g.fillRect(a, 0, b - a, 20); else g.fillRect(0, a, 20, b - a); g.fillStyle = ink; }
      for (let v = Math.floor(p0 / step) * step; v <= p1; v += step / 5) {
        const pos = Math.round((v - p0) * z) + 0.5; const major = Math.abs(v / step - Math.round(v / step)) < 1e-6;
        g.beginPath(); if (axis === 'x') { g.moveTo(pos, major ? 8 : 15); g.lineTo(pos, 20); } else { g.moveTo(major ? 8 : 15, pos); g.lineTo(20, pos); } g.stroke();
        if (major) { const t = String(Math.round(v)); if (axis === 'x') g.fillText(t, pos + 3, 9); else { g.save(); g.translate(9, pos - 3); g.rotate(-Math.PI / 2); g.fillText(t, 0, 0); g.restore(); } }
      }
    }
  }
  wireRulers() {
    const ed = this.ed;
    for (const [id, axis] of [['#rulerX', 'y'], ['#rulerY', 'x']]) {
      const c = $(id);
      c.addEventListener('pointerdown', e => {
        e.preventDefault(); c.setPointerCapture(e.pointerId);
        ed.doc.guides ||= { x: [], y: [] }; const arr = ed.doc.guides[axis]; arr.push(NaN); const i = arr.length - 1;
        const mv = ev => { const p = ed.toProject(ev.clientX, ev.clientY); arr[i] = Math.round(axis === 'x' ? p.x : p.y); this.status(`${axis === 'x' ? 'X' : 'Y'} ${arr[i]}`); ed.redraw(); };
        const up = ev => { c.removeEventListener('pointermove', mv); c.removeEventListener('pointerup', up);
          const r = c.getBoundingClientRect(); const inside = ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
          if (inside || !isFinite(arr[i])) { arr.splice(i, 1); ed.redraw(); } else ed.commit('Add guide'); };
        c.addEventListener('pointermove', mv); c.addEventListener('pointerup', up);
      });
    }
  }
  guideAt(pt) {
    const G = this.ed.doc.guides; if (!G) return null; const t = this.ed.tol();
    for (const axis of ['x', 'y']) { const i = G[axis].findIndex(v => Math.abs((axis === 'x' ? pt.x : pt.y) - v) <= t); if (i >= 0) return { axis, i }; }
    return null;
  }
  status(text) {
    const ed = this.ed, el = $('#status'); if (!el) return;
    if (text) { el.textContent = text; return; }
    const b = ed.selBounds(); const c = this.cursorPt;
    el.textContent = [c ? `X ${Math.round(c.x)}  Y ${Math.round(c.y)}` : '', b ? `${Math.round(b.width)} × ${Math.round(b.height)}` : '', ed.sel.length > 1 ? `${ed.sel.length} selected` : ''].filter(Boolean).join('   ·   ');
  }

  // ------------------------------------------------------------------ Pro
  requirePro(feature) { if (lic.isPro()) return true; this.upgrade(feature); return false; }
  proUI() {
    const pro = lic.isPro(), b = $('#proBtn');
    b.hidden = !lic.licensingEnabled() || pro;
    $('#app').classList.toggle('isPro', pro);
  }
  upgrade(feature) {
    const C = CONFIG, has = v => v && String(v).trim();
    const bin = has(C.binance.payId) || has(C.binance.payLink) || has(C.binance.usdtAddress), loc = ['easypaisa', 'nayapay', 'sadapay'].some(k => has(C.local[k]));
    let tab = bin ? 'binance' : 'local';
    const relay = C.telegram && has(C.telegram.relay) ? C.telegram.relay : '';
    const tg = !!relay || (C.telegram && has(C.telegram.botToken) && has(C.telegram.chatId));
    const months = C.plan && C.plan.months !== undefined ? Number(C.plan.months) : 3;
    const row = (label, v) => has(v) ? `<div class="payrow"><span>${esc(label)}</span><b>${esc(v)}</b><button class="btn" data-copy="${esc(v)}">${icon('copy', 15)}Copy</button></div>` : '';
    const contactLinks = () => {
      const msg = encodeURIComponent(`Hi! I paid for ${C.product}. My email: ... Transaction ID: ...`);
      const out = [];
      if (has(C.contact.whatsapp)) out.push(`<a class="btn" href="https://wa.me/${esc(C.contact.whatsapp.replace(/[^0-9]/g, ''))}?text=${msg}" target="_blank" rel="noopener">WhatsApp ${esc(C.contact.whatsapp)}</a>`);
      if (has(C.contact.instagram)) out.push(`<a class="btn" href="https://instagram.com/${esc(C.contact.instagram.replace(/^@/, ''))}" target="_blank" rel="noopener">Instagram @${esc(C.contact.instagram.replace(/^@/, ''))}</a>`);
      if (has(C.contact.email)) out.push(`<span class="btn" style="user-select:all">${esc(C.contact.email)}</span>`);
      return out.join('');
    };
    const html = () => {
      if (lic.isPro()) return `<h2>GlyphMotion Studio Pro</h2><p>Licensed to <b>${esc(lic.licensee() || 'you')}</b>${lic.expires() ? ` until <b>${esc(lic.expires())}</b>` : ''}. Every feature is unlocked on this browser.</p>
        <div class="foot"><button class="btn" id="lOut">Remove licence from this browser</button><button class="primary" data-close>Done</button></div>`;
      return `<h2>Unlock GlyphMotion Studio Pro</h2>
      <p>${feature && lic.PRO_FEATURES[feature] ? `<b>${esc(lic.PRO_FEATURES[feature])}</b> is part of Pro. ` : ''}${lic.endedOn() ? `Your Pro licence ended on <b>${esc(lic.endedOn())}</b>. ` : ''}${months ? `Pro for ${months} months` : 'One payment, yours for life'}: <b>$${C.price.usd}</b>${loc && C.price.pkr ? ` or <b>Rs ${Number(C.price.pkr).toLocaleString()}</b>` : ''}.</p>
      <ul class="perks">${Object.values(lic.PRO_FEATURES).map(f => `<li>${icon('check', 15)}${esc(f)}</li>`).join('')}</ul>
      ${bin || loc ? `<h3 class="step">1 · Pay</h3>
      <div class="seg" role="group" aria-label="Payment method">${bin ? `<button data-t="binance" aria-pressed="${tab === 'binance'}">Binance (USDT)</button>` : ''}${loc ? `<button data-t="local" aria-pressed="${tab === 'local'}">Easypaisa · NayaPay · SadaPay</button>` : ''}</div>
      <div class="pay">${tab === 'binance' ? `${row('Amount', `${C.price.usd} USDT`)}${has(C.binance.payLink) ? `<div class="payqr"><img src="assets/binance-qr.png" alt="Binance Pay QR code" width="180" height="180" onerror="this.remove()"><a class="primary" href="${esc(C.binance.payLink)}" target="_blank" rel="noopener">Pay with Binance</a><span class="hint">Scan with the Binance app, or tap the button on your phone.</span></div>` : ''}${row('Binance Pay ID', C.binance.payId)}${has(C.binance.usdtAddress) ? row(`USDT address (${C.binance.network})`, C.binance.usdtAddress) : ''}
        ${has(C.binance.usdtAddress) ? `<p class="hint">Send on the ${esc(C.binance.network)} network only. Other networks can lose the payment.</p>` : ''}`
        : `${row('Amount', `Rs ${Number(C.price.pkr).toLocaleString()}`)}${row('Account name', C.local.accountName)}${row('Easypaisa', C.local.easypaisa)}${row('NayaPay', C.local.nayapay)}${row('SadaPay', C.local.sadapay)}`}</div>
      ${tg ? `<h3 class="step">2 · Upload your payment screenshot</h3>
      <div class="proof">
        <div class="f"><input id="pEmail" type="email" inputmode="email" autocomplete="email" placeholder="Your email (we send the key here)" aria-label="Your email"></div>
        <label class="btn pfile"><input id="pFile" type="file" accept="image/*" hidden><span id="pName">Choose screenshot</span></label>
        <button class="primary" id="pSend">Send to GlyphMotion</button>
        <div class="pbar" id="pBar" hidden><i></i></div>
        <p class="hint" id="pMsg" role="status"></p>
      </div>` : ''}
      ${contactLinks() ? `<h3 class="step">${tg ? 'Or message us' : '2 · Send your email and transaction ID'}</h3><div class="btns">${contactLinks()}</div>` : ''}
      ${tg ? '' : '<p class="hint">You will get your licence key, usually within a few hours.</p>'}
      <h3 class="step">3 · Activate</h3>` : `<p class="hint">Pro purchases open very soon. If you already have a licence key, enter it below.</p>`}
      <div class="row one"><textarea class="f" id="lKey" rows="2" placeholder="Paste your licence key" spellcheck="false" aria-label="Licence key"></textarea></div>
      <p class="hint" id="lMsg" role="status"></p>
      <div class="foot"><button class="btn" data-close>Not now</button><button class="primary" id="lGo">${icon('check', 16)}Activate</button></div>`;
    };
    const bind = (d, close) => {
      d.querySelectorAll('[data-close]').forEach(b => b.onclick = close);
      d.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { tab = b.dataset.t; d.innerHTML = html(); bind(d, close); });
      d.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.copy); toast('Copied'); } catch (e) { toast(b.dataset.copy); } });
      const out = d.querySelector('#lOut'); if (out) out.onclick = () => { lic.deactivate(); close(); this.proUI(); this.refreshUI(); toast('Licence removed from this browser'); };
      const pf = d.querySelector('#pFile'), ps = d.querySelector('#pSend');
      if (pf) pf.onchange = () => { d.querySelector('#pName').textContent = pf.files[0] ? pf.files[0].name : 'Choose screenshot'; };
      if (ps) ps.onclick = async () => {
        const msg = d.querySelector('#pMsg'), email = d.querySelector('#pEmail').value.trim(), file = pf.files[0];
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg.textContent = 'Enter the email where you want your licence key.'; return; }
        if (!file || !/^image\//.test(file.type)) { msg.textContent = 'Choose the screenshot of your payment.'; return; }
        if (file.size > 10e6) { msg.textContent = 'That image is over 10 MB. Send a normal screenshot.'; return; }
        let last = 0; try { last = +localStorage.getItem('gms.proof.t') || 0; } catch (e) {}
        if (Date.now() - last < 120000) { msg.textContent = 'Already sent. You will get your key by email soon.'; return; }
        const caption = `GlyphMotion Pro payment\nEmail: ${email}\nPlan: ${months ? months + ' months' : 'lifetime'} · $${C.price.usd}\n\nnode tools/keygen.mjs issue ${email}${months ? ' ' + months : ' 0'}`;
        const bar = d.querySelector('#pBar'), fill = bar.firstElementChild;
        const setP = (f, text) => { bar.hidden = false; fill.style.width = Math.round(f * 100) + '%'; msg.textContent = text; };
        ps.disabled = true; setP(0.03, 'Preparing screenshot…');
        // Shrink big screenshots first: faster on mobile data, and inside Telegram's photo limits.
        const shrink = f => new Promise(res => {
          const url = URL.createObjectURL(f), img = new Image();
          img.onload = () => { const k = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight)); const cv = document.createElement('canvas');
            cv.width = Math.max(1, Math.round(img.naturalWidth * k)); cv.height = Math.max(1, Math.round(img.naturalHeight * k));
            const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
            cv.toBlob(b => res(b || f), 'image/jpeg', 0.85); };
          img.onerror = () => { URL.revokeObjectURL(url); res(f); };
          img.src = url; });
        const blob = await shrink(file);
        const form = (field, method) => { const fd = new FormData(); fd.append('chat_id', C.telegram.chatId); fd.append('caption', caption); fd.append(field, blob, 'payment.jpg'); return [fd, method]; };
        const base = `https://api.telegram.org/bot${C.telegram.botToken}/`;
        const upload = ([fd, method]) => new Promise(res => {
          const x = new XMLHttpRequest(); x.open('POST', base + method); x.timeout = 90000;
          x.upload.onprogress = e => { if (e.lengthComputable) setP(0.05 + 0.9 * e.loaded / e.total, `Uploading… ${Math.round(100 * e.loaded / e.total)}%`); };
          x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch (e) {} res({ status: x.status, ok: x.status === 200 && j.ok !== false, error: j.description }); };
          x.onerror = () => res({ status: 0 }); x.ontimeout = () => res({ status: -1 });
          x.send(fd); });
        let r;
        if (relay) {
          // Google Apps Script relay (tools/relay.mjs): it holds the bot token and forwards to Telegram.
          const dataUrl = await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = () => res(''); fr.readAsDataURL(blob); });
          const body = JSON.stringify({ email, plan: months ? months + ' months' : 'lifetime', months, price: C.price.usd, image: dataUrl.split(',')[1] || '' });
          r = await new Promise(res => {
            const x = new XMLHttpRequest(); x.open('POST', relay); x.timeout = 120000;
            x.upload.onprogress = e => { if (e.lengthComputable) setP(0.05 + 0.85 * e.loaded / e.total, `Uploading… ${Math.round(100 * e.loaded / e.total)}%`); };
            x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch (e) {} res({ status: x.status, ok: x.status === 200 && j.ok === true, error: j.error || (x.status !== 200 ? 'server ' + x.status : 'no reply') }); };
            x.onerror = () => res({ status: 0, error: 'network error' }); x.ontimeout = () => res({ status: -1 });
            x.send(body); });   // sent as text/plain, so no CORS preflight
          if (r.status === 0 && navigator.onLine !== false) {
            // Some browsers refuse the page's own request. A plain form post is a normal navigation, which they allow.
            // enctype text/plain sends "name=value": the '=' falls inside a JSON string, so the relay still reads valid JSON.
            setP(0.6, 'Sending another way…');
            r = await new Promise(res => {
              const name = 'gmsrl' + Date.now(), fr = document.createElement('iframe'), f = document.createElement('form'), i = document.createElement('input');
              fr.name = name; fr.hidden = true; f.hidden = true; f.method = 'POST'; f.enctype = 'text/plain'; f.action = relay; f.target = name;
              const cut = body.indexOf('"image":"') + 9;
              i.type = 'hidden'; i.name = body.slice(0, cut - 9) + '"_pad":"'; i.value = '",' + body.slice(cut - 9);
              f.appendChild(i); document.body.append(fr, f);
              const t = setTimeout(() => { fr.remove(); f.remove(); res({ status: -1 }); }, 120000);
              fr.onload = () => { clearTimeout(t); setTimeout(() => { fr.remove(); f.remove(); }, 1000); res({ ok: true }); };
              f.submit(); });
          }
        } else r = await upload(form('photo', 'sendPhoto'));
        if (!relay && r.status === 400) { setP(0.05, 'Retrying…'); r = await upload(form('document', 'sendDocument')); }   // odd sizes: send as a file instead
        if (!relay && r.status === 0 && navigator.onLine !== false) {
          // Browser blocked reading the reply (or the request). An opaque request still reaches Telegram.
          // The browser would not let the page talk to Telegram directly, so post a real form into a hidden frame instead.
          setP(0.5, 'Sending another way…');
          r = await new Promise(res => {
            const name = 'gmsup' + Date.now(), fr = document.createElement('iframe'), f = document.createElement('form');
            fr.name = name; fr.hidden = true; f.hidden = true; f.method = 'POST'; f.enctype = 'multipart/form-data'; f.action = base + 'sendPhoto'; f.target = name;
            const add = (k, v) => { const i = document.createElement('input'); i.type = 'hidden'; i.name = k; i.value = v; f.appendChild(i); };
            add('chat_id', C.telegram.chatId); add('caption', caption);
            const fi = document.createElement('input'); fi.type = 'file'; fi.name = 'photo';
            try { const dt = new DataTransfer(); dt.items.add(new File([blob], 'payment.jpg', { type: blob.type || 'image/jpeg' })); fi.files = dt.files; } catch (e) { return res({ status: 0 }); }
            f.appendChild(fi); document.body.append(fr, f);
            const done = ok => { clearTimeout(t); setTimeout(() => { fr.remove(); f.remove(); }, 1000); res(ok ? { ok: true, unconfirmed: true } : { status: -1 }); };
            const t = setTimeout(() => done(false), 90000);
            fr.onload = () => done(true);
            f.submit(); });
        }
        if (r.ok) { setP(1, `Sent! Your licence key will come to ${email}, usually within a few hours. Then paste it in step 3.`); try { localStorage.setItem('gms.proof.t', String(Date.now())); } catch (e) {} }
        else { bar.hidden = true; ps.disabled = false;
          msg.textContent = r.status === -1 ? 'The upload took too long. Check your internet and try again.'
            : navigator.onLine === false ? 'You are offline. Connect to the internet and try again.'
            : `Could not send${r.error ? ': ' + r.error : ''}. Try again in a minute.`; }
      };
      const go = d.querySelector('#lGo');
      if (go) go.onclick = async () => {
        const r = await lic.activate(d.querySelector('#lKey').value);
        if (!r.ok) { d.querySelector('#lMsg').textContent = r.error; return; }
        close(); this.proUI(); this.panel.render(true); this.refreshUI(); toast(`Pro unlocked for ${r.email} · thank you!`, { ms: 4000 });
      };
    };
    dialog(html(), bind);
  }

  // ------------------------------------------------------------------ files
  newProject() {
    const go = () => { const ed = this.ed; ed.content.removeChildren(); ed.sel = []; ed.scope = null; ed.doc = { name: 'Untitled', w: 1200, h: 800, bg: null, grid: true };
      ed.drawBoard(); ed.history.reset(); ed.fit(); this.syncDoc(); this.refreshUI(); store.autosave(ed); };
    this.confirmLeave(go);
  }
  confirmLeave(go) {
    if (!this.ed.content.children.length || this.savedAt === this.ed.history.i) return go();
    dialog(`<h2>Start fresh?</h2><p>Your current work is kept in autosave until you change something in the new project. Save it first if you want to keep it as its own project.</p>
      <div class="foot"><button class="btn" data-close>Cancel</button><button class="btn" id="dSave">Save first</button><button class="primary" id="dGo">Continue</button></div>`,
      (d, close) => { d.querySelector('#dGo').onclick = () => { close(); go(); }; d.querySelector('#dSave').onclick = () => { this.save(); close(); go(); }; });
  }
  async loadDemo(id) {
    this.confirmLeave(async () => {
      await buildDemo(this.ed, id);
      const ed = this.ed; ed.history.reset(); ed.fit(); this.syncDoc(); this.setTool('select'); this.refreshUI(); store.autosave(ed);
      toast('Example loaded · every part is editable');
    });
  }
  save() {
    if (!lic.isPro() && !store.listProjects().some(p => p.id === this.ed.doc.id) && store.listProjects().length >= lic.FREE_PROJECTS) { this.requirePro('projects'); return; }
    const ok = store.saveProject(this.ed);
    if (ok) { this.savedAt = this.ed.history.i; $('#saveState').textContent = 'Saved'; toast(`Saved “${this.ed.doc.name}” in this browser`); }
    else toast('This browser blocked local storage. Use “Download project file” instead.');
  }
  async downloadProject() {
    const data = JSON.stringify(store.serialize(this.ed));
    try { const r = await saveFile(new Blob([data], { type: 'application/json' }), slug(this.ed.doc.name) + '.gms'); toast(r === 'maybe' ? 'Download started (if your viewer allows downloads)' : 'Project file saved'); }
    catch (e) { toast('Download was cancelled'); }
  }
  projectsDialog() {
    const render = () => {
      const list = store.listProjects();
      return `<h2>Saved projects</h2><p>Kept in this browser on this device. Download a project file to move it to another device.</p>
        ${list.length ? `<ul class="plist">${list.map(p => `<li><div class="grow"><b>${esc(p.name)}</b><small>${new Date(p.saved).toLocaleString()}</small></div>
          <button class="btn" data-open="${esc(p.id)}">Open</button><button class="btn" data-del="${esc(p.id)}" aria-label="Delete ${esc(p.name)}">${icon('trash', 16)}</button></li>`).join('')}</ul>` : '<p class="hint">No saved projects yet. Use Save (' + MOD + 'S) to keep one here.</p>'}
        <div class="foot"><button class="btn" data-close>Close</button></div>`;
    };
    const bind = (d, close) => {
      d.querySelectorAll('[data-open]').forEach(b => b.onclick = () => { const data = store.openProject(b.dataset.open); close(); if (data) { store.load(this.ed, data); this.savedAt = 0; this.syncDoc(); this.refreshUI(); toast(`Opened “${data.name}”`); } else toast('That project could not be read'); });
      d.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { store.deleteProject(b.dataset.del); d.innerHTML = render(); bind(d, close); d.querySelectorAll('[data-close]').forEach(x => x.onclick = close); });
    };
    dialog(render(), bind);
  }
  async openFile(file) {
    const text = await file.text();
    if (/\.svg$/i.test(file.name) || text.trim().startsWith('<')) {
      const ed = this.ed;
      const item = ed.project.importSVG(text, { insert: false, expandShapes: true });
      if (!item) { toast('That SVG could not be read'); return; }
      const strip = it => { if (it.clipMask) return; (it.children || []).slice().forEach(strip); ed.ensure(it); };
      strip(item); item.name = file.name.replace(/\.svg$/i, '');
      ed.root().addChild(item);
      const b = item.bounds; const z = Math.min(1, (ed.doc.w * 0.8) / b.width, (ed.doc.h * 0.8) / b.height); if (z < 1) item.scale(z);
      item.position = new paper.Point(ed.doc.w / 2, ed.doc.h / 2);
      ed.select([item]); ed.commit('Import SVG'); this.refreshUI(); toast('SVG imported as editable vectors');
      return;
    }
    try { const data = JSON.parse(text); this.confirmLeave(() => { store.load(this.ed, data); this.syncDoc(); this.refreshUI(); toast(`Opened “${data.name}”`); }); }
    catch (e) { toast(e.message.includes('GlyphMotion') ? e.message : 'That file is not a GlyphMotion Studio project'); }
  }

  // ------------------------------------------------------------------ export
  exportDialog(selection = false) {
    const ed = this.ed; let fmt = 'png', scale = 2, sel = selection && ed.sel.length > 0;
    const html = () => `<h2>Export</h2><p>${sel ? 'The current selection' : 'The whole artboard'}, ${fmt === 'png' ? (ed.doc.bg ? 'with its background colour' : 'on a transparent background') : 'as editable vector paths'}.</p>
      <div class="seg" role="group" aria-label="Format"><button data-f="png" aria-pressed="${fmt === 'png'}">PNG</button><button data-f="svg" aria-pressed="${fmt === 'svg'}">SVG</button></div>
      <div class="seg" role="group" aria-label="Area"><button data-s="0" aria-pressed="${!sel}">Artboard</button><button data-s="1" aria-pressed="${sel}" ${ed.sel.length ? '' : 'disabled'}>Selection</button></div>
      ${fmt === 'png' ? `<div class="seg" role="group" aria-label="Scale">${[1, 2, 4].map(s => `<button data-x="${s}" aria-pressed="${scale === s}">${s}×${s === 4 && !lic.isPro() ? ' <b class="pro">PRO</b>' : ''}</button>`).join('')}</div>` : ''}
      <p class="hint">${this.exportSize(fmt, scale, sel)}</p>
      <div class="foot">${fmt === 'svg' ? '<button class="btn" id="xCopy">Copy SVG</button>' : ''}<button class="btn" data-close>Cancel</button><button class="primary" id="xGo">${icon('export', 16)}Export ${fmt.toUpperCase()}</button></div>`;
    const bind = (d, close) => {
      d.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { fmt = b.dataset.f; d.innerHTML = html(); bind(d, close); });
      d.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { sel = b.dataset.s === '1'; d.innerHTML = html(); bind(d, close); });
      d.querySelectorAll('[data-x]').forEach(b => b.onclick = () => { if (+b.dataset.x === 4 && !lic.isPro()) { close(); this.requirePro('export4x'); return; } scale = +b.dataset.x; d.innerHTML = html(); bind(d, close); });
      d.querySelectorAll('[data-close]').forEach(b => b.onclick = close);
      const c = d.querySelector('#xCopy'); if (c) c.onclick = () => { this.copySVG(sel); };
      d.querySelector('#xGo').onclick = async () => {
        const name = slug(ed.doc.name) + (sel ? '-selection' : '');
        try {
          const blob = fmt === 'svg' ? new Blob([exportSVGString(ed, { selection: sel })], { type: 'image/svg+xml' }) : await exportPNGBlob(ed, { scale, selection: sel });
          const r = await saveFile(blob, `${name}${fmt === 'png' ? '@' + scale + 'x' : ''}.${fmt}`);
          close(); toast(r === 'maybe' ? 'Download started (if your viewer allows downloads)' : `${fmt.toUpperCase()} saved`);
        } catch (e) { toast(e && e.message ? 'Export stopped: ' + e.message : 'Export was cancelled'); }
      };
    };
    dialog(html(), bind);
  }
  exportSize(fmt, scale, sel) {
    const ed = this.ed; const b = sel && ed.sel.length ? ed.selBounds() : new paper.Rectangle(0, 0, ed.doc.w, ed.doc.h);
    return fmt === 'png' ? `${Math.round(b.width * scale)} × ${Math.round(b.height * scale)} px` : `${Math.round(b.width)} × ${Math.round(b.height)} viewBox · text is exported as outlines, so it opens the same everywhere`;
  }
  async copySVG(sel = false) {
    const svg = exportSVGString(this.ed, { selection: sel && this.ed.sel.length > 0 });
    try { await navigator.clipboard.writeText(svg); toast('SVG code copied'); }
    catch (e) {
      dialog(`<h2>SVG code</h2><p>Copy it from here:</p><textarea class="f" style="height:180px;font-family:ui-monospace,monospace;font-size:11px" readonly>${esc(svg)}</textarea><div class="foot"><button class="primary" data-close>Done</button></div>`,
        d => { const t = d.querySelector('textarea'); t.focus(); t.select(); });
    }
  }
  shortcuts() {
    const rows = [['Select / Direct select', 'V / A'], ['Pen · Text · Rectangle · Ellipse · Hand', 'P · T · M · L · H'], ['Pan', 'Space + drag, wheel'], ['Zoom', MOD + 'wheel / pinch'],
      ['Undo / Redo', `${MOD}Z / ${MOD}⇧Z`], ['Duplicate · Alt-drag to duplicate', MOD + 'D'], ['Group / Ungroup', `${MOD}G / ${MOD}⇧G`], ['Convert text to outlines', MOD + '⇧O'],
      ['Copy / Paste / Cut', `${MOD}C / V / X`], ['Nudge (×10 with Shift)', 'Arrows'], ['Arrange forward / backward', `${MOD}] / ${MOD}[`], ['Edit text · enter group', 'Enter or double-click'],
      ['Finish pen path · leave group', 'Esc'], ['Fit artboard / 100%', `${MOD}0 / ${MOD}1`], ['Proportional resize · rotate 15°', 'Shift'], ['Resize from centre · break handles', 'Alt'],
      ['Touch: pan and zoom', 'Two fingers'], ['Touch: double-tap', 'Edit text / enter group']];
    dialog(`<h2>Shortcuts</h2><p>Work the way you already do in Figma or Illustrator.</p><div class="keys">${rows.map(([a, b]) => `<span>${esc(a)}</span><kbd>${esc(b)}</kbd>`).join('')}</div><div class="foot"><button class="primary" data-close>Got it</button></div>`);
  }
  about() {
    dialog(`<h2>GlyphMotion Studio</h2><p>A typography and logo editor that runs entirely in your browser. Nothing is uploaded: projects stay on this device.</p>
      <p class="hint"><b>Fonts</b> (SIL Open Font License 1.1, free for logos and commercial work): ${FAMILIES.map(f => esc(f.name)).join(', ')}.</p>
      <p class="hint"><b>Open-source engines</b> (MIT): Paper.js for vectors and boolean operations; Clipper (Boost licence) for offset path, outline stroke and the knife. The font outlines were extracted from the font files with opentype.js.</p>
      <div class="foot"><button class="primary" data-close>Close</button></div>`);
  }

  // ------------------------------------------------------------------ wiring
  syncDoc() { $('#docName').value = this.ed.doc.name; this.syncGrid(); }
  syncGrid() {
    const ed = this.ed, g = $('#grid'); g.classList.toggle('off', !ed.doc.grid);
    let step = 20 * ed.zoom; while (step < 10) step *= 5;
    const o = ed.view.projectToView(new paper.Point(0, 0));
    g.style.backgroundSize = `${step}px ${step}px`; g.style.backgroundPosition = `${o.x - step / 2}px ${o.y - step / 2}px`;
  }
  wire() {
    const ed = this.ed;
    ed.on('selection', () => this.refreshUI());
    ed.on('scope', () => this.refreshUI());
    ed.on('storageFull', () => toast('Autosave is not available in this browser. Download the project file to keep your work.', { ms: 6000 }));
    ed.on('history', () => { $('#undoBtn').disabled = !ed.history.canUndo; $('#redoBtn').disabled = !ed.history.canRedo; });
    ed.on('change', () => { store.autosave(ed); $('#saveState').textContent = this.savedAt === ed.history.i ? 'Saved' : 'Autosaved'; this.refreshUI(); });
    ed.on('view', () => { this.syncGrid(); $('#zoomBtn').textContent = Math.round(ed.zoom * 100) + '%'; if (mobile()) $('#zoomHud').textContent = Math.round(ed.zoom * 100) + '%'; });
    $('#cmdBtn').innerHTML = icon('spark'); $('#cmdBtn').onclick = () => this.palette();
    $('#proBtn').onclick = () => this.upgrade();
    ed.on('view', () => this.drawRulers()); ed.on('selection', () => { this.drawRulers(); this.status(); });
    ed.canvas.addEventListener('pointermove', e => { this.cursorPt = ed.toProject(e.clientX, e.clientY); this.status(); });
    $('#undoBtn').onclick = () => this.run('undo'); $('#redoBtn').onclick = () => this.run('redo');
    $('#menuBtn').onclick = e => this.mainMenu(e.currentTarget);
    $('#zoomBtn').onclick = e => this.zoomMenu(e.currentTarget);
    $('#exportBtn').onclick = () => this.exportDialog();
    $('#panelBtn').onclick = () => { $('#app').classList.toggle('nopanel'); this.resize(); };
    $('#scopeExit').onclick = () => { ed.exitScope(); this.refreshUI(); };
    $('#docName').onchange = e => { ed.doc.name = e.target.value.trim() || 'Untitled'; e.target.value = ed.doc.name; store.autosave(ed); };
    $('#docName').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
    $('#fileIn').onchange = e => { const f = e.target.files[0]; if (f) this.openFile(f); e.target.value = ''; };
    $('#quick').onclick = e => { const b = e.target.closest('[data-q]'); if (b) this.run(b.dataset.q); };
    // tabs
    const tab = which => {
      $('#tabDesign').setAttribute('aria-selected', String(which === 'design')); $('#tabLayers').setAttribute('aria-selected', String(which === 'layers'));
      $('#design').hidden = which !== 'design'; $('#layers').hidden = which !== 'layers'; this.layers.render();
      if (mobile() && this.sheet === 'peek') this.setSheet('half');
    };
    $('#tabDesign').onclick = () => tab('design'); $('#tabLayers').onclick = () => tab('layers');
    // drag & drop files
    const st = $('#stage');
    st.addEventListener('dragover', e => e.preventDefault());
    st.addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) this.openFile(f); });
    // mobile bottom sheet
    this.sheet = 'peek';
    const grip = $('#grip'); let drag = null;
    grip.addEventListener('pointerdown', e => { drag = { y: e.clientY, h: $('#panel').offsetHeight }; grip.setPointerCapture(e.pointerId); $('#panel').style.transition = 'none'; });
    grip.addEventListener('pointermove', e => { if (!drag) return; const h = Math.max(56, Math.min(innerHeight * 0.85, drag.h + drag.y - e.clientY)); document.documentElement.style.setProperty('--sheet', h + 'px'); });
    grip.addEventListener('pointerup', e => { if (!drag) return; $('#panel').style.transition = ''; const h = $('#panel').offsetHeight; const moved = Math.abs(e.clientY - drag.y) > 6; drag = null;
      if (!moved) this.setSheet(this.sheet === 'peek' ? 'half' : 'peek'); else this.setSheet(h < innerHeight * 0.22 ? 'peek' : h < innerHeight * 0.62 ? 'half' : 'full'); });
    addEventListener('resize', () => this.resize());
    window.visualViewport && visualViewport.addEventListener('resize', () => this.resize());
  }
  setSheet(s) {
    this.sheet = s; const h = s === 'peek' ? 56 : s === 'half' ? Math.round(innerHeight * 0.46) : Math.round(innerHeight * 0.82);
    document.documentElement.style.setProperty('--sheet', h + 'px');
    if (s !== 'peek') this.ensureVisible();
    this.quick();
  }
  // keep the selection visible in the canvas area that is left above the sheet and toolbar
  ensureVisible() {
    const ed = this.ed, b = ed.selBounds(); if (!b || !mobile()) return;
    const I = ed.insets(), vs = ed.view.viewSize;
    const top = I.t, bottom = vs.height - I.b - 60; if (bottom - top < 60) return;
    const c = ed.view.projectToView(b.center), want = (top + bottom) / 2;
    if (c.y > top && c.y < bottom) return;
    ed.pan(0, want - c.y);
  }
  onInputKind() { this.refreshUI(); }
  resize() {
    const st = $('#stage'); const r = st.getBoundingClientRect();
    this.ed.view.viewSize = new paper.Size(Math.max(1, r.width), Math.max(1, r.height));
    this.ed.afterView(); this.quick();
  }

  async boot() {
    const bar = $('#boot .bar i'), msg = $('#bootMsg');
    bar.style.width = '25%';
    try {
      await Promise.all([loadFont('poppins', 800), loadFont('inter', 500), lic.restore()]);
      this.proUI();
      bar.style.width = '70%'; msg.textContent = 'Preparing canvas…';
      const saved = store.readAutosave();
      let restored = false;
      if (saved) { try { store.load(this.ed, saved); restored = this.ed.content.children.length > 0;
        const fams = new Set(); const walk = it => { if (it.data && it.data.kind === 'text') fams.add(it.data.family + ':' + it.data.weight); (it.children || []).forEach(walk); }; walk(this.ed.content);
        await Promise.all([...fams].map(s => { const [f, w] = s.split(':'); return loadFont(f, +w).catch(() => {}); }));
      } catch (e) { restored = false; } }
      if (!restored) { await buildDemo(this.ed, 'rain'); this.ed.history.reset(); }
      this.toggleRulers(!mobile());
      this.resize(); this.ed.fit(); this.syncDoc(); this.setTool('select');
      if (mobile()) this.setSheet('peek');
      bar.style.width = '100%';
      $('#app').classList.remove('booting');
      if (restored) toast('Restored your last session');
    } catch (e) {
      console.error(e); msg.textContent = 'Could not load the fonts. Check your connection and reload.';
    }
  }
}

const app = new App();
window.__gms = app;           // handy for debugging and automated tests
app.boot();
