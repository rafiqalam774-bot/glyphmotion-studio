// Snapshot undo/redo of the content layer + document settings. Selection is restored by item id.
export class History {
  constructor(ed, max = 100) { this.ed = ed; this.max = max; this.stack = []; this.i = -1; }
  snap() {
    const ed = this.ed;
    return { json: ed.content.exportJSON({ precision: 3 }), doc: JSON.parse(JSON.stringify(ed.doc)), sel: ed.sel.map(s => s.data && s.data.id).filter(Boolean),
      scope: ed.scope && ed.scope.data ? ed.scope.data.id : null };
  }
  reset() { this.stack = [this.snap()]; this.i = 0; this.ed.emit('history'); }
  push(label) {
    this.stack.length = this.i + 1;
    const s = this.snap(); s.label = label;
    this.stack.push(s);
    if (this.stack.length > this.max) this.stack.shift();
    this.i = this.stack.length - 1;
    this.ed.emit('history');
  }
  get canUndo() { return this.i > 0; }
  get canRedo() { return this.i < this.stack.length - 1; }
  restore(s) {
    const ed = this.ed;
    const keep = ed.sel.map(i => i.data && i.data.id).filter(Boolean);
    ed.content.removeChildren();
    ed.content.importJSON(s.json);
    ed.doc = JSON.parse(JSON.stringify(s.doc));
    // keep what the user has selected now when it still exists; otherwise use the snapshot's selection
    let sel = keep.map(id => ed.byId(id));
    if (!keep.length || sel.some(x => !x)) sel = s.sel.map(id => ed.byId(id)).filter(Boolean);
    const parent = sel.length && sel.every(x => x.parent === sel[0].parent) ? sel[0].parent : null;
    ed.scope = parent && parent !== ed.content && parent.className === 'Group' ? parent : null;
    if (!parent && sel.length) sel = sel.filter(x => x.parent === ed.content);
    ed.sel = sel;
    ed.anchorSel.clear();
    ed.drawBoard(); ed.redraw();
    ed.emit('selection'); ed.emit('scope'); ed.emit('change', 'restore'); ed.emit('history');
  }
  undo() { if (!this.canUndo) return false; const lbl = this.stack[this.i].label; this.i--; this.restore(this.stack[this.i]); return lbl || true; }
  redo() { if (!this.canRedo) return false; this.i++; this.restore(this.stack[this.i]); return this.stack[this.i].label || true; }
  // revert live edits to the last committed state (used when a 2nd finger cancels an edit)
  revert() { this.restore(this.stack[this.i]); }
}
