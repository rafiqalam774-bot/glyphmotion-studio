// Small DOM helpers: menus, dialogs, toast.
import { icon } from './icons.js';
export const $ = (s, r = document) => r.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let openMenu = null;
export function closeMenu() { if (openMenu) { openMenu.remove(); openMenu = null; } }
// items: [{label, icon, kbd, run, disabled} | '-' | {section:'Title'}]
export function menu(anchor, items, { align = 'left', at } = {}) {
  closeMenu();
  const m = document.createElement('div'); m.className = 'menu'; m.setAttribute('role', 'menu');
  m.innerHTML = items.map((it, i) => it === '-' ? '<hr>' : it.section ? `<div class="lab">${esc(it.section)}</div>` :
    `<button role="menuitem" data-i="${i}" ${it.disabled ? 'disabled' : ''}>${it.icon ? icon(it.icon, 18) : ''}<span>${esc(it.label)}</span>${it.kbd ? `<kbd>${esc(it.kbd)}</kbd>` : ''}</button>`).join('');
  document.getElementById('menus').appendChild(m);
  const r = at ? { left: at.x, right: at.x, bottom: at.y, top: at.y } : anchor.getBoundingClientRect();
  const mw = m.offsetWidth, mh = m.offsetHeight;
  let x = align === 'right' ? r.right - mw : r.left; let y = r.bottom + 6;
  if (y + mh > innerHeight - 8) y = Math.max(8, r.top - mh - 6);
  x = Math.max(8, Math.min(x, innerWidth - mw - 8));
  m.style.left = x + 'px'; m.style.top = y + 'px';
  m.addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (!b) return; const it = items[+b.dataset.i]; closeMenu(); it.run && it.run(); });
  m.addEventListener('keydown', e => {
    const bs = [...m.querySelectorAll('button:not(:disabled)')]; const i = bs.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { bs[(i + 1) % bs.length].focus(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { bs[(i - 1 + bs.length) % bs.length].focus(); e.preventDefault(); }
    if (e.key === 'Escape') { closeMenu(); anchor && anchor.focus && anchor.focus(); }
  });
  openMenu = m;
  setTimeout(() => { const f = m.querySelector('button:not(:disabled)'); if (f && !matchMedia('(hover:none)').matches) f.focus({ preventScroll: true }); });
  return m;
}
document.addEventListener('pointerdown', e => { if (openMenu && !openMenu.contains(e.target) && !e.target.closest('[aria-haspopup]')) closeMenu(); }, true);

export function dialog(html, bind) {
  const sc = document.getElementById('dialog'); const d = sc.firstElementChild;
  d.innerHTML = html; sc.hidden = false;
  const close = () => { sc.hidden = true; d.innerHTML = ''; document.removeEventListener('keydown', onKey, true); };
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  sc.onclick = e => { if (e.target === sc) close(); };
  d.querySelectorAll('[data-close]').forEach(b => b.onclick = close);
  bind && bind(d, close);
  const f = d.querySelector('[autofocus]') || d.querySelector('button.primary'); f && f.focus();
  return close;
}

let tt = null;
export function toast(msg, opt = {}) {
  const t = document.getElementById('toast');
  t.innerHTML = `<span>${esc(msg)}</span>${opt.action ? `<button>${esc(opt.action)}</button>` : ''}`;
  if (opt.action) t.querySelector('button').onclick = () => { t.classList.remove('on'); opt.run && opt.run(); };
  t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), opt.ms || (opt.action ? 4200 : 2200));
}
