// Layers panel: object tree (top level + expandable groups), select, rename, hide, lock, reorder.
import { icon } from './icons.js';
import { esc } from './dom.js';
import { toggle } from '../core/ops.js';

export class Layers {
  constructor(app) { this.app = app; this.ed = app.ed; this.el = document.getElementById('layers'); this.open = new Set(); this.map = new Map(); }
  kindIcon(it) {
    const k = this.ed.kind(it);
    if (k === 'text') return 'text'; if (k === 'group') return 'group';
    if (it.data && it.data.shape === 'Ellipse') return 'ellipse'; if (it.data && it.data.shape === 'Rectangle') return 'rect';
    return 'pen';
  }
  render() {
    if (this.el.hidden) return;
    const ed = this.ed; this.map.clear(); let n = 0;
    const rows = [];
    const walk = (items, d) => {
      for (const it of items.slice().reverse()) {          // topmost first
        const id = ed.ensure(it).data.id; this.map.set(id, it); n++;
        const kids = it.className === 'Group' && ed.kind(it) !== 'text' ? it.children : null;
        const open = this.open.has(id) || (ed.scope === it);
        const on = ed.sel.includes(it);
        rows.push(`<li data-id="${id}" style="--d:${d}" class="${on ? 'on' : ''} ${it.visible ? '' : 'hid'}" ${on ? 'aria-selected="true"' : ''}>
          <span class="tw ${open ? 'open' : ''}" data-tw="${kids ? 1 : ''}">${kids ? icon('chev', 14) : ''}</span>
          <span class="kd">${icon(this.kindIcon(it), 15)}</span><span class="nm">${esc(ed.label(it))}</span>
          <button class="act ${it.locked ? 'set' : ''}" data-act="locked" aria-label="${it.locked ? 'Unlock' : 'Lock'}">${icon(it.locked ? 'lock' : 'unlock', 15)}</button>
          <button class="act ${it.visible ? '' : 'set'}" data-act="visible" aria-label="${it.visible ? 'Hide' : 'Show'}">${icon(it.visible ? 'eye' : 'eyeOff', 15)}</button></li>`);
        if (kids && open) walk(kids, d + 1);
      }
    };
    walk(ed.content.children, 0);
    this.el.innerHTML = n ? `<ul class="lyr" role="tree">${rows.join('')}</ul>` : `<div class="lyr"><p class="empty">Nothing here yet. Pick the Text tool (T) and tap the canvas.</p></div>`;
    this.bind();
  }
  bind() {
    const ed = this.ed;
    this.el.querySelectorAll('li').forEach(li => {
      const it = this.map.get(li.dataset.id);
      li.onclick = e => {
        const a = e.target.closest('[data-act]');
        if (a) { e.stopPropagation(); toggle(ed, it, a.dataset.act); return; }
        if (e.target.closest('[data-tw="1"]')) { const id = li.dataset.id; this.open.has(id) ? this.open.delete(id) : this.open.add(id); this.render(); return; }
        if (it.locked || !it.visible) return;
        // selecting something inside a group enters that group
        const parent = it.parent;
        if (parent !== ed.content) { if (ed.scope !== parent) { ed.scope = parent; ed.emit('scope'); } }
        else if (ed.scope) { ed.scope = null; ed.emit('scope'); }
        ed.select([it], { add: e.shiftKey || e.metaKey || e.ctrlKey });
      };
      li.ondblclick = e => {
        if (e.target.closest('[data-act],[data-tw="1"]')) return;
        const nm = li.querySelector('.nm'); const inp = document.createElement('input'); inp.value = ed.label(it); nm.replaceChildren(inp); inp.focus(); inp.select();
        const done = ok => { if (ok && inp.value.trim()) { const v = inp.value.trim(); it.name = /^\d+$/.test(v) ? `#${v}` : v; ed.commit('Rename'); } this.render(); };
        inp.onkeydown = k => { if (k.key === 'Enter') done(true); if (k.key === 'Escape') done(false); };
        inp.onblur = () => done(true);
      };
    });
  }
}
