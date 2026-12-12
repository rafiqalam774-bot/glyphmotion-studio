// Local persistence: autosave, named projects (localStorage) and portable .gms project files.
const AUTO = 'gms.autosave.v1', LIST = 'gms.projects.v1';
export const FORMAT = 'glyphmotion-studio';

function ls(fn, fallback) { try { return fn(window.localStorage); } catch (e) { return fallback; } }

export function serialize(ed) {
  return { format: FORMAT, version: 1, name: ed.doc.name, doc: { ...ed.doc }, content: ed.content.exportJSON({ asString: false, precision: 3 }), saved: Date.now() };
}

export function load(ed, data) {
  if (!data || data.format !== FORMAT || !data.content) throw new Error('This is not a GlyphMotion Studio project');
  ed.content.removeChildren();
  ed.content.importJSON(data.content);
  ed.doc = { ...ed.doc, ...data.doc };
  ed.sel = []; ed.scope = null; ed.anchorSel.clear();
  ed.drawBoard(); ed.history.reset(); ed.fit();
  ed.emit('selection'); ed.emit('scope'); ed.emit('change', 'load'); ed.emit('doc');
}

let timer = null, warned = false;
export function autosave(ed) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const ok = ls(s => { s.setItem(AUTO, JSON.stringify(serialize(ed))); return true; }, false);
    if (!ok && !warned) { warned = true; ed.emit('storageFull'); }
  }, 400);
}
export function readAutosave() { return ls(s => { const v = s.getItem(AUTO); return v ? JSON.parse(v) : null; }, null); }

export function listProjects() { return ls(s => JSON.parse(s.getItem(LIST) || '[]'), []); }
export function saveProject(ed) {
  const data = serialize(ed);
  const list = listProjects().filter(p => p.id !== ed.doc.id);
  if (!ed.doc.id) ed.doc.id = 'p' + Date.now().toString(36);
  data.doc.id = ed.doc.id;
  list.unshift({ id: ed.doc.id, name: ed.doc.name, saved: data.saved });
  const ok = ls(s => { s.setItem('gms.p.' + ed.doc.id, JSON.stringify(data)); s.setItem(LIST, JSON.stringify(list.slice(0, 60))); return true; }, false);
  return ok;
}
export function openProject(id) { return ls(s => JSON.parse(s.getItem('gms.p.' + id)), null); }
export function deleteProject(id) { ls(s => { s.removeItem('gms.p.' + id); s.setItem(LIST, JSON.stringify(listProjects().filter(p => p.id !== id))); }); }
