// Command registry: one list drives the desktop menu bar, the command palette and the mobile actions sheet.
import { DEMOS } from '../demos/demos.js';

export function buildCommands(app) {
  const ed = app.ed, MOD = app.MOD;
  const sel = () => ed.sel.length, has = n => () => ed.sel.length >= n;
  const text = () => ed.sel.some(i => ed.kind(i) === 'text');
  const tool = (id, label, k) => ({ id: 'tool.' + id, menu: 'Tools', label, kbd: k, run: () => app.setTool(id) });
  return [
    // File
    { id: 'new', menu: 'File', label: 'New project', icon: 'plus', run: () => app.newProject() },
    { id: 'open', menu: 'File', label: 'Open saved projects…', icon: 'folder', run: () => app.projectsDialog() },
    { id: 'openFile', menu: 'File', label: 'Open file (project or SVG)…', icon: 'folder', kbd: MOD + 'O', run: () => document.getElementById('fileIn').click() },
    { id: 'save', menu: 'File', label: 'Save in this browser', icon: 'save', kbd: MOD + 'S', run: () => app.save() },
    { id: 'download', menu: 'File', label: 'Download project file', icon: 'export', run: () => app.downloadProject() },
    { sep: 'File' },
    { id: 'export', menu: 'File', label: 'Export PNG or SVG…', icon: 'export', kbd: MOD + 'E', run: () => app.exportDialog() },
    { id: 'exportSel', menu: 'File', label: 'Export selection…', icon: 'export', when: has(1), run: () => app.exportDialog(true) },
    { id: 'copySVG', menu: 'File', label: 'Copy SVG code', icon: 'copy', run: () => app.copySVG() },
    { sep: 'File' },
    ...DEMOS.map(d => ({ id: 'demo.' + d.id, menu: 'File', label: `Example: ${d.name} logo`, icon: 'spark', run: () => app.loadDemo(d.id) })),
    // Edit
    { id: 'undo', menu: 'Edit', label: 'Undo', icon: 'undo', kbd: MOD + 'Z', when: () => ed.history.canUndo, run: () => app.run('undo') },
    { id: 'redo', menu: 'Edit', label: 'Redo', icon: 'redo', kbd: MOD + '⇧Z', when: () => ed.history.canRedo, run: () => app.run('redo') },
    { sep: 'Edit' },
    { id: 'cut', menu: 'Edit', label: 'Cut', kbd: MOD + 'X', when: has(1), run: () => app.copy(true) },
    { id: 'copy', menu: 'Edit', label: 'Copy', icon: 'copy', kbd: MOD + 'C', when: has(1), run: () => app.copy() },
    { id: 'paste', menu: 'Edit', label: 'Paste', kbd: MOD + 'V', when: () => !!app.clip, run: () => app.paste() },
    { id: 'dup', menu: 'Edit', label: 'Duplicate', icon: 'dup', kbd: MOD + 'D', when: has(1), run: () => app.run('dup') },
    { id: 'delete', menu: 'Edit', label: 'Delete', icon: 'trash', kbd: 'Del', when: has(1), run: () => app.run('delete') },
    { sep: 'Edit' },
    { id: 'selectAll', menu: 'Edit', label: 'Select all', kbd: MOD + 'A', run: () => { ed.select(ed.root().children.filter(i => i.visible && !i.locked)); app.refreshUI(); } },
    { id: 'deselect', menu: 'Edit', label: 'Deselect', kbd: 'Esc', when: has(1), run: () => { ed.clearSel(); app.refreshUI(); } },
    // Object
    { id: 'group', menu: 'Object', label: 'Group', icon: 'group', kbd: MOD + 'G', when: has(2), run: () => app.run('group') },
    { id: 'ungroup', menu: 'Object', label: 'Ungroup', icon: 'ungroup', kbd: MOD + '⇧G', when: () => ed.sel.some(i => i.className === 'Group'), run: () => app.run('ungroup') },
    { sep: 'Object' },
    { id: 'front', menu: 'Object', label: 'Bring to front', icon: 'front', kbd: MOD + '⇧]', when: has(1), run: () => app.run('front') },
    { id: 'forward', menu: 'Object', label: 'Bring forward', icon: 'forward', kbd: MOD + ']', when: has(1), run: () => app.run('forward') },
    { id: 'backward', menu: 'Object', label: 'Send backward', icon: 'backward', kbd: MOD + '[', when: has(1), run: () => app.run('backward') },
    { id: 'back', menu: 'Object', label: 'Send to back', icon: 'back', kbd: MOD + '⇧[', when: has(1), run: () => app.run('back') },
    { sep: 'Object' },
    { id: 'flipH', menu: 'Object', label: 'Flip horizontal', icon: 'flipH', when: has(1), run: () => app.run('flipH') },
    { id: 'flipV', menu: 'Object', label: 'Flip vertical', icon: 'flipV', when: has(1), run: () => app.run('flipV') },
    { sep: 'Object' },
    { id: 'unite', menu: 'Object', label: 'Pathfinder: Unite', icon: 'unite', when: has(2), run: () => app.run('unite') },
    { id: 'subtract', menu: 'Object', label: 'Pathfinder: Subtract', icon: 'subtract', when: has(2), run: () => app.run('subtract') },
    { id: 'intersect', menu: 'Object', label: 'Pathfinder: Intersect', icon: 'intersect', when: has(2), run: () => app.run('intersect') },
    { id: 'exclude', menu: 'Object', label: 'Pathfinder: Exclude', icon: 'exclude', when: has(2), run: () => app.run('exclude') },
    { id: 'divide', pro: true, menu: 'Object', label: 'Pathfinder: Divide', icon: 'exclude', when: has(2), run: () => app.run('divide') },
    { id: 'builder', pro: true, menu: 'Object', label: 'Shape builder', icon: 'unite', kbd: '⇧M', when: has(2), run: () => app.run('builder') },
    { sep: 'Object' },
    { id: 'offset', pro: true, menu: 'Object', label: 'Offset path…', icon: 'fit', when: has(1), run: () => app.promptNumber('Offset path', 'Distance (negative shrinks)', 12, v => app.run('offset', v)) },
    { id: 'outlineStroke', menu: 'Object', label: 'Outline stroke', icon: 'outline', when: has(1), run: () => app.run('outlineStroke') },
    { id: 'corners', menu: 'Object', label: 'Round corners…', icon: 'smooth', when: has(1), run: () => app.promptNumber('Round corners', 'Corner radius', 16, v => app.run('corners', v)) },
    { id: 'align.l', menu: 'Object', label: 'Align left', icon: 'alignL', when: has(1), run: () => app.run('align', 'left') },
    { id: 'align.c', menu: 'Object', label: 'Align centre', icon: 'alignCH', when: has(1), run: () => app.run('align', 'hcenter') },
    { id: 'align.r', menu: 'Object', label: 'Align right', icon: 'alignR', when: has(1), run: () => app.run('align', 'right') },
    { id: 'align.t', menu: 'Object', label: 'Align top', icon: 'alignT', when: has(1), run: () => app.run('align', 'top') },
    { id: 'align.m', menu: 'Object', label: 'Align middle', icon: 'alignCV', when: has(1), run: () => app.run('align', 'vcenter') },
    { id: 'align.b', menu: 'Object', label: 'Align bottom', icon: 'alignB', when: has(1), run: () => app.run('align', 'bottom') },
    // Type
    { id: 'tool.text2', menu: 'Type', label: 'Add text', icon: 'text', kbd: 'T', run: () => app.setTool('text') },
    { id: 'editText', menu: 'Type', label: 'Edit text', icon: 'text', kbd: 'Enter', when: () => sel() === 1 && text(), run: () => app.run('editText') },
    { id: 'outline', menu: 'Type', label: 'Convert to outlines', icon: 'outline', kbd: MOD + '⇧O', when: text, run: () => app.run('outline') },
    { id: 'textOnPath', pro: true, menu: 'Type', label: 'Put text on path', icon: 'text', when: () => sel() === 2 && text(), run: () => app.run('textOnPath') },
    // Effect
    { id: 'fx.shadow', pro: true, menu: 'Effect', label: 'Add drop shadow', icon: 'spark', when: has(1), run: () => app.addFx('shadow') },
    { id: 'fx.blur', pro: true, menu: 'Effect', label: 'Add layer blur', icon: 'spark', when: has(1), run: () => app.addFx('blur') },
    { id: 'fx.linear', pro: true, menu: 'Effect', label: 'Linear gradient fill', icon: 'spark', when: has(1), run: () => app.gradientFill(false) },
    { id: 'fx.radial', pro: true, menu: 'Effect', label: 'Radial gradient fill', icon: 'spark', when: has(1), run: () => app.gradientFill(true) },
    { id: 'fx.clear', menu: 'Effect', label: 'Remove all effects', when: () => ed.sel.some(i => i.data && i.data.fx), run: () => app.clearFx() },
    // View
    { id: 'zoomIn', menu: 'View', label: 'Zoom in', kbd: MOD + '+', run: () => ed.setZoom(ed.zoom * 1.25) },
    { id: 'zoomOut', menu: 'View', label: 'Zoom out', kbd: MOD + '−', run: () => ed.setZoom(ed.zoom / 1.25) },
    { id: 'fit', menu: 'View', label: 'Zoom to fit', icon: 'fit', kbd: MOD + '0', run: () => ed.fit() },
    { id: 'zoomSel', menu: 'View', label: 'Zoom to selection', when: has(1), run: () => ed.fit(ed.selBounds().expand(40)) },
    { id: 'zoom100', menu: 'View', label: 'Actual size', kbd: MOD + '1', run: () => ed.setZoom(1) },
    { sep: 'View' },
    { id: 'rulers', menu: 'View', label: () => (app.rulers ? 'Hide' : 'Show') + ' rulers', kbd: MOD + 'R', run: () => app.toggleRulers() },
    { id: 'grid', menu: 'View', label: () => (ed.doc.grid ? 'Hide' : 'Show') + ' dot grid', icon: 'grid', kbd: MOD + "'", run: () => app.setDoc({ grid: !ed.doc.grid }) },
    { id: 'snap', menu: 'View', label: () => (ed.noSnap ? 'Turn on' : 'Turn off') + ' snapping', run: () => { ed.noSnap = !ed.noSnap; app.toast(ed.noSnap ? 'Snapping off' : 'Snapping on'); } },
    { id: 'clearGuides', menu: 'View', label: 'Clear guides', when: () => (ed.doc.guides || { x: [], y: [] }).x.length + (ed.doc.guides || { x: [], y: [] }).y.length > 0, run: () => app.clearGuides() },
    { id: 'panel', menu: 'View', label: 'Toggle properties panel', icon: 'sliders', run: () => document.getElementById('panelBtn').click() },
    // Tools
    tool('select', 'Selection', 'V'), tool('direct', 'Direct selection', 'A'), tool('pen', 'Pen', 'P'), tool('text', 'Text', 'T'),
    tool('rect', 'Rectangle', 'M'), tool('ellipse', 'Ellipse', 'L'), tool('polygon', 'Polygon', 'Y'), tool('star', 'Star', 'S'), tool('line', 'Line', '\\'),
    { ...tool('knife', 'Knife', 'K'), pro: true }, tool('scissors', 'Scissors', 'C'), tool('hand', 'Hand', 'H'),
    // Help
    { id: 'palette', menu: 'Help', label: 'Search all commands…', icon: 'spark', kbd: MOD + 'K', run: () => app.palette() },
    { id: 'licence', menu: 'Help', label: () => app.isPro() ? 'Your Pro licence' : 'Upgrade to Pro / enter licence key…', icon: 'spark', run: () => app.upgrade() },
    { id: 'shortcuts', menu: 'Help', label: 'Keyboard & touch shortcuts', icon: 'keyboard', run: () => app.shortcuts() },
    { id: 'about', menu: 'Help', label: 'About & font licences', icon: 'spark', run: () => app.about() },
  ];
}
export const MENUS = ['File', 'Edit', 'Object', 'Type', 'Effect', 'View', 'Help'];
