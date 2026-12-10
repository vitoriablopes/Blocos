/* Bloco — visualizações de bancos de dados */
'use strict';

const VT = { table: ['Tabela', '⊞'], board: ['Quadro', '▥'], list: ['Lista', '≡'], gallery: ['Galeria', '▩'], calendar: ['Calendário', '▦'], timeline: ['Linha do tempo', '▬'], chart: ['Gráfico', '▮'], feed: ['Feed', '☰'], form: ['Formulário', '✎'], map: ['Mapa', '⌖'], dashboard: ['Painel', '▦'] };
const CREATABLE_VIEWS = ['table', 'board', 'list', 'gallery', 'calendar', 'timeline', 'chart', 'feed', 'form'];
const DBViews = new Set();
function viewPrefs() { try { return JSON.parse(localStorage.getItem('bloco-views') || '{}'); } catch (e) { return {}; } }
function setViewPref(key, vid) { try { const m = viewPrefs(); m[key] = vid; localStorage.setItem('bloco-views', JSON.stringify(m)); } catch (e) { } }

/* ---------- normalização (compatível com dados antigos) ---------- */
function normalizeDb(db) {
  if (!db.schema || !db.schema.length) db.schema = [{ id: 'title', name: 'Nome', type: 'title' }];
  if (!db.schema.some(p => p.type === 'title')) db.schema.unshift({ id: 'title', name: 'Nome', type: 'title' });
  for (const p of db.schema) {
    if (p.type === 'last_edited_time') p.type = 'edited_time';
    if (p.type === 'last_edited_by') p.type = 'edited_by';
    if (p.type === 'status') for (const o of p.options || []) if (!o.group) o.group = guessStatusGroup(o.name);
    if (p.type === 'number' && p.format) p.format = { int: 'number', brl: 'real', usd: 'dollar', eur: 'euro' }[p.format] || p.format;
  }
  if (!db.views || !db.views.length) db.views = [newViewObj('table', db)];
  for (const v of db.views) normView(v, db);
  return db;
}
function guessStatusGroup(n) { const s = norm(n); if (/conclu|done|feito|complet|finaliz|pronto|entreg/.test(s)) return 'done'; if (/andamento|progress|fazendo|doing|ativo|revis/.test(s)) return 'doing'; return 'todo'; }
function normView(v, db) {
  if (!v.id) v.id = uid(6);
  if (!VT[v.type]) v.type = 'table';
  if (Array.isArray(v.filter)) v.filter = { op: 'and', items: v.filter };
  if (!v.filter || !Array.isArray(v.filter.items)) v.filter = { op: 'and', items: [] };
  if (!Array.isArray(v.sort)) v.sort = [];
  if (!Array.isArray(v.show)) {
    if (v.type === 'table') v.show = db.schema.filter(p => !(v.hidden || []).includes(p.id)).map(p => p.id);
    else v.show = (v.props || []).slice();
    delete v.hidden; delete v.props;
  }
  if (v.groupBy && !v.group) { v.group = { prop: v.groupBy }; delete v.groupBy; }
  if (v.dateProp && !v.calBy) { v.calBy = v.dateProp; delete v.dateProp; }
  if (!v.widths) v.widths = {};
  if (!v.calcs) v.calcs = {};
  return v;
}
function newViewObj(type, db, name) {
  const v = { id: uid(6), name: name || VT[type][0], type, filter: { op: 'and', items: [] }, sort: [], widths: {}, calcs: {} };
  const nonTitle = db.schema.filter(p => p.type !== 'title');
  v.show = type === 'table' ? db.schema.map(p => p.id) : nonTitle.slice(0, 3).map(p => p.id);
  if (type === 'board') { const g = db.schema.find(p => p.type === 'status') || db.schema.find(p => p.type === 'select'); if (g) { v.group = { prop: g.id }; v.show = v.show.filter(x => x !== g.id); } }
  if (type === 'calendar' || type === 'timeline') { const d = db.schema.find(p => p.type === 'date'); if (d) { v.calBy = d.id; v.tl = { start: d.id, end: null, zoom: 'week', table: true }; } }
  if (type === 'chart') { const g = db.schema.find(p => OPTY.has(p.type)) || db.schema.find(p => p.type === 'date'); v.chart = { type: 'column', x: g ? g.id : null, agg: 'count_all', color: 'auto', height: 'medium', sort: 'x_asc' }; }
  if (type === 'gallery') { v.cover = 'page_content'; v.cardSize = 'medium'; }
  if (type === 'form') v.show = nonTitle.filter(p => !READONLY.has(p.type)).map(p => p.id);
  return v;
}

/* ---------- itens ---------- */
function newRow(db, view, extra = {}, title = '') {
  normalizeDb(db);
  const props = {};
  for (const f of (view && view.filter && view.filter.op !== 'or' ? view.filter.items : [])) {
    if (f.items) continue;
    const p = db.schema.find(x => x.id === f.prop); if (!p) continue; const fv = f.value;
    if ((p.type === 'select' || p.type === 'status') && f.op === 'is' && fv && !String(fv).startsWith('group:')) props[p.id] = [].concat(fv)[0];
    else if ((p.type === 'multi_select' || p.type === 'person' || p.type === 'relation') && f.op === 'contains' && fv) props[p.id] = [].concat(fv);
    else if (p.type === 'checkbox') { if (f.op === 'checked') props[p.id] = true; }
    else if (p.type === 'date' && f.op === 'is' && fv) props[p.id] = { s: resolveRelDate(fv) };
    else if (['text', 'url', 'email', 'phone', 'place'].includes(p.type) && f.op === 'is' && fv) props[p.id] = fv;
    else if (p.type === 'number' && f.op === 'eq' && fv !== '') props[p.id] = parseNum(fv);
  }
  for (const k in extra) if (extra[k] === undefined) delete extra[k];
  Object.assign(props, extra);
  for (const p of db.schema) if (p.type === 'unique_id') { p.next = Math.max(p.next || 1, 1 + Math.max(0, ...Store.rows(db.id, true).map(r => +(r.props && r.props[p.id]) || 0))); props[p.id] = p.next++; Store.touch(db); }
  const tplId = (view && view.defaultTemplate) || db.defaultTemplate;
  const tpl = tplId && Store.get(tplId);
  const o = { parent: db.id, title, props, order: Date.now(), createdBy: 'Você' };
  if (tpl && tpl.template) { o.blocks = clone(tpl.blocks || []).map(b => Object.assign(b, { id: uid(10) })); o.icon = tpl.icon; o.cover = tpl.cover; o.props = Object.assign({}, dynProps(tpl.props), props); if (!title) o.title = tplTitleNow(tpl); }
  bumpValues();
  return Store.create(o);
}
/* modelos: datas dinâmicas e títulos com {data} */
function dynProps(props) {
  const out = clone(props || {});
  for (const k in out) { const v = out[k]; if (v && typeof v === 'object' && !Array.isArray(v) && v.dyn) { const t = /T\d/.test(v.s || '') ? v.s.slice(10) : ''; out[k] = Object.assign({}, v, { s: todayStr() + t }); delete out[k].dyn; if (v.e) delete out[k].e; } }
  return out;
}
function tplTitleNow(t) { const s = t.tplTitle || ''; return s.replace(/\{data\}/gi, fmtDay(todayStr())).replace(/\{dia\}/gi, String(new Date().getDate())); }
function rowsFor(db, view, query) {
  let rows = Store.rows(db.id);
  if (view.filter && view.filter.items && view.filter.items.length) rows = rows.filter(r => matchItem(r, db, view.filter));
  if (query) { const q = norm(query); rows = rows.filter(r => norm(r.title).includes(q) || db.schema.some(p => p.type !== 'title' && norm(displayText(r, p)).includes(q))); }
  rows.sort((a, b) => cmpRows(a, b, view.sort || [], db));
  return rows;
}
function groupRows(db, view, rows, g) {
  const prop = g && db.schema.find(p => p.id === g.prop);
  if (!prop) return null;
  const map = new Map(); const keys = new Set();
  for (const r of rows) for (const k of groupKeysOf(r, prop, g)) { keys.add(k); if (!map.has(k)) map.set(k, []); map.get(k).push(r); }
  let order = groupOrder(prop, keys, g);
  for (const k of keys) if (!order.includes(k)) order.push(k);
  if (g.hideEmpty) order = order.filter(k => (map.get(k) || []).length);
  else if (!(map.get('') || []).length && (OPTY.has(prop.type) || prop.type === 'checkbox')) order = order.filter(k => k !== '');
  if (!(map.get('') || []).length && !OPTY.has(prop.type)) order = order.filter(k => k !== '');
  return { prop, groups: order.map(k => ({ key: k, rows: map.get(k) || [], hidden: (g.hidden || []).includes(k) })) };
}
function openRowIn(id, how) {
  if (how === 'full') return go(id);
  openPeek(id, how === 'center');
}

/* ---------- componente ---------- */
class DBView {
  constructor(root, dbId, opts = {}) {
    this.root = root; this.dbId = dbId; this.opts = opts; this.query = ''; this.month = null; this.stale = false; this.sel = new Set(); this.collapsed = new Set(); this.more = 0; this.subOpen = new Set();
    DBViews.add(this);
    this.onFocusOut = (e) => { if (this.stale && !this.root.contains(e.relatedTarget)) setTimeout(() => { if (!this.root.contains(document.activeElement)) this.render(); }, 60); };
    root.addEventListener('focusout', this.onFocusOut);
    this.render();
  }
  get db() { const d = Store.get(this.dbId); if (d && d.kind === 'db') normalizeDb(d); return d; }
  get views() { const b = this.opts.block; if (b && Array.isArray(b.views) && b.views.length) { for (const v of b.views) normView(v, this.db); return b.views; } return this.db.views; }
  get prefKey() { return this.opts.block ? this.opts.block.id : this.dbId; }
  get view() { const vs = this.views; const want = this.viewId || viewPrefs()[this.prefKey]; return vs.find(v => v.id === want) || vs[0]; }
  destroy() { DBViews.delete(this); this.root.removeEventListener('focusout', this.onFocusOut); if (this.ro) this.ro.disconnect(); }
  save() { if (this.opts.block && this.opts.editor && this.views !== this.db.views) this.opts.editor.save(); else Store.touch(this.db, { src: this }); }
  touchRender() { this.save(); bumpValues(); this.render(); }
  refresh() {
    const a = document.activeElement;
    if (a && this.root.contains(a) && (a.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(a.tagName))) { this.stale = true; return; }
    if (Pops.some(p => p.anchor && p.anchor.isConnected && this.root.contains(p.anchor))) { this.stale = true; clearTimeout(this._rt); this._rt = setTimeout(() => this.refresh(), 700); return; }
    this.render();
  }
  open(id) { openRowIn(id, this.view.openIn || 'side'); }
  render() {
    this.stale = false;
    const db = this.db; const root = this.root; root.innerHTML = '';
    if (!db || Store.isGone(db)) { root.append(h('div', { class: 'db-missing', text: 'Banco de dados não encontrado ou na lixeira.' })); return; }
    const view = this.view;
    const w = h('div', { class: 'dbw' + (this.opts.full ? ' is-full' : '') });
    if (!this.opts.full && !(this.opts.block && this.opts.block.hideTitle)) {
      const tt = h('span', { class: 'tt', contenteditable: 'true', spellcheck: 'false' }); tt.textContent = db.title || '';
      tt.addEventListener('input', () => { db.title = tt.textContent; Store.touch(db, { src: this }); });
      tt.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); tt.blur(); } });
      w.append(h('div', { class: 'db-title' }, h('span', { class: 'dbi', html: iconHtml(db) }), tt, h('button', { class: 'icon-btn', title: 'Abrir como página inteira', 'aria-label': 'Abrir como página inteira', text: '⤢', onclick: () => go(db.id) })));
    }
    const bar = h('div', { class: 'db-bar' });
    const tabs = h('div', { class: 'vtabs' });
    for (const v of this.views) {
      const b = h('button', { class: 'vtab' + (v === view ? ' on' : ''), draggable: 'true' }, h('span', { class: 'vi', text: v.icon && !/^icons\//.test(v.icon) ? v.icon : VT[v.type][1] }), h('span', { text: v.name || VT[v.type][0] }));
      b.addEventListener('click', () => { if (v === view) this.openSettings(b); else { this.viewId = v.id; setViewPref(this.prefKey, v.id); this.sel.clear(); this.more = 0; this.render(); } });
      if (db.locked) b.draggable = false;
      b.addEventListener('dragstart', e => e.dataTransfer.setData('text/x-view', v.id));
      b.addEventListener('dragover', e => e.preventDefault());
      b.addEventListener('drop', e => { const id = e.dataTransfer.getData('text/x-view'); if (!id || id === v.id) return; e.preventDefault(); const vs = this.views; const from = vs.findIndex(x => x.id === id); const [m] = vs.splice(from, 1); vs.splice(vs.indexOf(v), 0, m); this.touchRender(); });
      tabs.append(b);
    }
    if (!db.locked) tabs.append(h('button', { class: 'vtab add', title: 'Adicionar visualização', 'aria-label': 'Adicionar visualização', text: '＋', onclick: e => this.addView(e.currentTarget) }));
    else tabs.append(h('span', { class: 'lockb', title: 'Banco de dados bloqueado', text: '🔒︎' }));
    const tools = h('div', { class: 'db-tools' });
    const search = h('input', { class: 'db-search' + (this.query ? ' open' : ''), type: 'search', placeholder: 'Buscar…', 'aria-label': 'Buscar no banco' }); search.value = this.query;
    search.addEventListener('input', debounce(() => { this.query = search.value; this.renderBody(); }, 150));
    const nf = countRules(view.filter), ns = (view.sort || []).length;
    tools.append(...[
      h('button', { class: 'tb' + (nf ? ' active' : ''), title: 'Filtro', onclick: e => this.openFilters(e.currentTarget) }, h('span', { text: '⧩' }), h('span', { class: 'lbl', text: nf ? ` Filtro (${nf})` : ' Filtro' })),
      h('button', { class: 'tb' + (ns ? ' active' : ''), title: 'Ordenar', onclick: e => this.openSorts(e.currentTarget) }, h('span', { text: '⇅' }), h('span', { class: 'lbl', text: ns ? ` Ordenar (${ns})` : ' Ordenar' })),
      h('button', { class: 'tb', title: 'Buscar', 'aria-label': 'Buscar', text: '⌕', onclick: () => { search.classList.add('open'); search.focus(); } }), search,
      h('button', { class: 'tb' + ((db.automations || []).some(a => a.on !== false) ? ' active' : ''), title: 'Automações', 'aria-label': 'Automações', text: '⚡', onclick: () => { if (db.locked) { toast('Banco de dados bloqueado. Desbloqueie em ⋯ para editar automações.'); return; } openAutomations(db, () => this.render()); } }),
      h('button', { class: 'tb', title: 'Configurações da visualização', 'aria-label': 'Configurações da visualização', text: '⋯', onclick: e => this.openSettings(e.currentTarget) }),
      view.type === 'form' || view.type === 'dashboard' ? null : this.newButton()].filter(Boolean));
    bar.append(tabs, tools);
    w.append(bar);
    w.append(this.chipsBar(view));
    if (this.sel.size) w.append(this.bulkBar());
    this.body = h('div', { class: 'db-body v-' + view.type });
    w.append(this.body);
    root.append(w);
    this.renderBody();
  }
  newButton() {
    const db = this.db; const tpls = Store.templates(db.id);
    const main = h('button', { class: 'nb-main', text: 'Nova', onclick: () => this.addRow() });
    const caret = h('button', { class: 'nb-caret', text: '▾', 'aria-label': 'Modelos', onclick: e => this.templatesMenu(e.currentTarget) });
    return h('span', { class: 'newb' + (tpls.length ? '' : ' solo') }, main, caret);
  }
  templatesMenu(anchor) {
    const db = this.db, view = this.view; const tpls = Store.templates(db.id);
    const def = view.defaultTemplate || db.defaultTemplate;
    const items = [{ section: 'Modelos de “' + (db.title || 'Sem título') + '”' }];
    for (const t of tpls) items.push({ label: (t.tplTitle || t.title || 'Sem título') + (t.id === def ? ' · padrão' : '') + (t.repeat ? ' · ↻' : ''), iconHtml: iconHtml(t), sub: () => [
      { label: 'Nova página com este modelo', icon: '＋', onClick: () => { const r = this.rowFromTemplate(t); this.open(r.id); } },
      { label: t.id === def ? 'Remover como padrão' : 'Definir como padrão', icon: '★', onClick: () => { db.defaultTemplate = t.id === def ? null : t.id; if (view.defaultTemplate) view.defaultTemplate = db.defaultTemplate; Store.touch(db); } },
      { label: t.repeat ? 'Repetição: ' + FREQ[t.repeat.freq].toLowerCase() : 'Repetir…', icon: '↻', onClick: () => openRepeat(t, db) },
      { label: 'Editar modelo', icon: '✎', onClick: () => openPeek(t.id) },
      { label: 'Duplicar', icon: '⧉', onClick: () => { const c = Store.create(Object.assign(clone(t), { id: uid(), title: t.title, createdAt: Date.now() })); c.blocks = (c.blocks || []).map(b => Object.assign(b, { id: uid(10) })); Store.touch(c); } },
      { label: 'Excluir', icon: '🗑︎', danger: true, onClick: () => { Store.removeHard(t.id); if (db.defaultTemplate === t.id) { db.defaultTemplate = null; Store.touch(db); } } }] });
    items.push({ label: 'Página em branco' + (!def ? ' · padrão' : ''), icon: '▤', onClick: () => { const r = newRow(db, Object.assign({}, view, { defaultTemplate: null }), {}); db.defaultTemplate === undefined; this.open(r.id); } });
    items.push('sep', { label: 'Novo modelo', icon: '＋', onClick: () => { const t = Store.create({ parent: db.id, template: true, title: '', tplTitle: '', props: {} }); openPeek(t.id); } });
    openMenu(anchor, items, { alignRight: true });
  }
  rowFromTemplate(t) {
    const db = this.db; const r = newRow(db, Object.assign({}, this.view, { defaultTemplate: null }), dynProps(t.props));
    r.blocks = clone(t.blocks || []).map(b => Object.assign(b, { id: uid(10) })); r.icon = t.icon || ''; r.cover = t.cover || ''; r.title = tplTitleNow(t);
    Store.touch(r); return r;
  }
  chipsBar(view) {
    const db = this.db; const bar = h('div', { class: 'chips' });
    for (const s of view.sort || []) { const p = db.schema.find(x => x.id === s.prop); if (p) bar.append(h('button', { class: 'chip', onclick: e => this.openSorts(e.currentTarget) }, (s.dir === 'desc' ? '↓ ' : '↑ ') + p.name)); }
    const f = view.filter || { items: [] };
    if (f.op === 'or' || f.items.some(x => x.items)) { if (f.items.length) bar.append(h('button', { class: 'chip on', onclick: e => this.openFilters(e.currentTarget) }, '⧩ ' + countRules(f) + ' regras de filtro')); }
    else f.items.forEach((it) => { const p = db.schema.find(x => x.id === it.prop); if (!p) return; bar.append(h('button', { class: 'chip' + (isActiveRule(it) ? ' on' : ''), onclick: e => this.ruleEditor(e.currentTarget, it, f) }, p.name + ': ' + ruleSummary(db, it))); });
    if ((view.sort || []).length || f.items.length) bar.append(h('button', { class: 'chip add', text: '＋ Filtro', onclick: e => this.openFilters(e.currentTarget, true) }));
    bar.hidden = !bar.children.length;
    return bar;
  }
  bulkBar() {
    const n = this.sel.size;
    return h('div', { class: 'bulk' }, h('b', { text: n + (n === 1 ? ' selecionada' : ' selecionadas') }),
      h('button', { text: 'Duplicar', onclick: () => { for (const id of this.sel) { const r = Store.get(id); if (r) { const c = Store.create(Object.assign(clone(r), { id: uid(), title: (r.title || '') + ' (cópia)', createdAt: Date.now(), order: (r.order || 0) + 1 })); c.blocks = (c.blocks || []).map(b => Object.assign(b, { id: uid(10) })); Store.touch(c); } } this.sel.clear(); this.render(); } }),
      h('button', { text: 'Excluir', class: 'danger', onclick: () => { const ids = [...this.sel]; for (const id of ids) { const r = Store.get(id); if (r) { r.trashed = true; r.trashedAt = Date.now(); Store.touch(r); } } this.sel.clear(); this.render(); toast(ids.length + ' itens foram para a lixeira', { action: { label: 'Desfazer', fn: () => { for (const id of ids) { const r = Store.get(id); if (r) { r.trashed = false; Store.touch(r); } } this.render(); } } }); } }),
      h('button', { text: 'Limpar seleção', onclick: () => { this.sel.clear(); this.render(); } }));
  }
  renderBody() {
    const db = this.db, view = this.view, body = this.body; if (!body) return;
    if (this.ro) { this.ro.disconnect(); this.ro = null; }
    body.innerHTML = '';
    bumpValues();
    const rows = view.type === 'dashboard' ? [] : rowsFor(db, view, this.query);
    try {
      ({ table: this.table, board: this.board, list: this.list, gallery: this.gallery, calendar: this.calendar, timeline: this.timeline, chart: this.chart, feed: this.feed, form: this.form, map: this.mapv, dashboard: this.dashboard }[view.type] || this.table).call(this, body, rows);
    } catch (e) { console.error(e); body.append(h('div', { class: 'v-empty', text: 'Não consegui desenhar esta visualização: ' + e.message })); }
  }
  addRow(extra, open = true) {
    const view = this.view;
    const r = newRow(this.db, view, extra || {});
    if (view.type === 'table' && !extra && !(view.group && view.group.prop)) { this.render(); const tt = this.root.querySelector(`tr[data-id="${r.id}"] .tt`); if (tt) { setCaret(tt); return r; } }
    if (open) this.open(r.id); else this.render();
    return r;
  }
  shown(view) {
    const db = this.db; const ids = view.show || [];
    const out = ids.map(id => db.schema.find(p => p.id === id)).filter(Boolean);
    if (view.type === 'table' || view.type === 'timeline' && false) { const t = db.schema.find(p => p.type === 'title'); if (!out.includes(t)) out.unshift(t); }
    return view.type === 'table' ? out : out.filter(p => p.type !== 'title');
  }
  limitRows(rows) { const lim = (this.view.limit || 100) + this.more; return rows.length > lim ? { rows: rows.slice(0, lim), more: rows.length - lim } : { rows, more: 0 }; }
  moreBtn(n) { return n > 0 ? h('button', { class: 'loadmore', text: 'Carregar mais (' + n + ')', onclick: () => { this.more += this.view.limit || 100; this.renderBody(); } }) : null; }
  groupSections(body, rows, draw) {
    const db = this.db, view = this.view;
    const gr = groupRows(db, view, rows, view.group);
    if (!gr) { draw(body, rows, null); return; }
    for (const g of gr.groups) {
      if (g.hidden) continue;
      const key = view.id + ':' + g.key; const closed = this.collapsed.has(key);
      const sec = h('div', { class: 'gsec' });
      const head = h('div', { class: 'ghead' }, h('button', { class: 'gtw' + (closed ? '' : ' open'), text: '▶', 'aria-label': closed ? 'Expandir grupo' : 'Recolher grupo', onclick: () => { if (closed) this.collapsed.delete(key); else this.collapsed.add(key); this.renderBody(); } }), groupNode(gr.prop, g.key, view.group), h('span', { class: 'cnt', text: String(g.rows.length) }));
      if (!READONLY.has(gr.prop.type)) head.append(h('button', { class: 'gadd', text: '＋', title: 'Nova neste grupo', onclick: () => { const ex = {}; const tmp = { props: {} }; if (g.key !== '') { applyGroup(tmp, gr.prop, null, g.key, view.group); Object.assign(ex, tmp.props); } this.addRow(ex); } }));
      const calc = this.groupCalc(gr.prop, g.rows); if (calc) head.append(calc);
      sec.append(head);
      if (!closed) { const inner = h('div', { class: 'gbody' }); draw(inner, g.rows, g); sec.append(inner); }
      body.append(sec);
    }
    const hidden = gr.groups.filter(g => g.hidden);
    if (hidden.length) body.append(h('div', { class: 'ghidden' }, h('span', { class: 'mut', text: 'Grupos ocultos: ' }), ...hidden.map(g => h('button', { class: 'chip', onclick: () => { view.group.hidden = (view.group.hidden || []).filter(k => k !== g.key); this.touchRender(); } }, groupLabel(gr.prop, g.key, view.group) + ' (' + g.rows.length + ')'))));
  }
  groupCalc(prop, rows) { return null; }

  /* ===== tabela ===== */
  table(body, rows) {
    this.groupSections(body, rows, (box, rs, g) => this.tableBlock(box, rs, g));
    if (!rows.length && !(this.view.group && this.view.group.prop)) { }
  }
  tableBlock(box, allRows, g) {
    const db = this.db, view = this.view;
    const cols = this.shown(view);
    const tree = this.subTree(allRows);
    const { rows, more } = this.limitRows(tree ? tree.list : allRows);
    const W = (p) => (view.widths || {})[p.id] || (p.type === 'title' ? 280 : p.type === 'checkbox' ? 100 : 200);
    const wrap = h('div', { class: 'dbtw' });
    const t = h('table', { class: 'dbt' + (view.wrapAll ? ' wrap' : '') });
    const cg = h('colgroup');
    for (const p of cols) cg.append(h('col', { style: { width: W(p) + 'px' } }));
    cg.append(h('col', { style: { width: '44px' } }));
    t.append(cg);
    t.style.width = (cols.reduce((a, p) => a + W(p), 0) + 44) + 'px';
    const freeze = Math.min(view.freeze || 0, cols.length);
    const lefts = []; { let x = 0; for (let i = 0; i < cols.length; i++) { lefts.push(x); x += W(cols[i]); } }
    const stick = (cell, i) => { if (i < freeze) { cell.classList.add('frz'); cell.style.left = lefts[i] + 'px'; if (i === freeze - 1) cell.classList.add('frz-last'); } };
    const hr = h('tr');
    cols.forEach((p, ci) => {
      const hc = h('div', { class: 'hc' }, propIcon(p), h('span', { class: 'hn', text: p.name }));
      hc.addEventListener('click', () => { if (db.locked) { toast('Banco de dados bloqueado'); return; } propMenu(hc, db, p, () => this.touchRender(), view, this); });
      const rs = h('div', { class: 'rs' });
      rs.addEventListener('mousedown', e => {
        if (db.locked) return;
        e.preventDefault(); e.stopPropagation(); const col = cg.children[ci]; const x0 = e.clientX, w0 = W(p), tw0 = parseFloat(t.style.width);
        const mv = ev => { const nw = Math.max(60, w0 + ev.clientX - x0); col.style.width = nw + 'px'; t.style.width = (tw0 + nw - w0) + 'px'; };
        const up = ev => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); view.widths[p.id] = Math.round(Math.max(60, w0 + ev.clientX - x0)); this.save(); this.renderBody(); };
        addEventListener('mousemove', mv); addEventListener('mouseup', up);
      });
      const th = h('th', { draggable: db.locked ? 'false' : 'true' }, hc, rs);
      th.addEventListener('dragstart', e => { e.dataTransfer.setData('text/x-col', p.id); });
      th.addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('text/x-col')) { e.preventDefault(); th.classList.add('dropcol'); } });
      th.addEventListener('dragleave', () => th.classList.remove('dropcol'));
      th.addEventListener('drop', e => { th.classList.remove('dropcol'); const id = e.dataTransfer.getData('text/x-col'); if (!id || id === p.id) return; e.preventDefault(); const s = view.show.filter(x => x !== id); let at = s.indexOf(p.id); if (at < 0) at = s.length; s.splice(at, 0, id); view.show = s; this.touchRender(); });
      stick(th, ci);
      hr.append(th);
    });
    hr.append(h('th', { class: 'addcol' }, db.locked ? '' : h('button', { text: '＋', title: 'Nova propriedade', 'aria-label': 'Nova propriedade', onclick: e => addPropMenu(e.currentTarget, db, () => this.touchRender(), view) })));
    t.append(h('thead', null, hr));
    const tb = h('tbody');
    for (const r of rows) {
      const tr = h('tr', { 'data-id': r.id, class: this.sel.has(r.id) ? 'selrow' : '' });
      cols.forEach((p, ci) => {
        const td = h('td', { class: (p.type === 'number' || p.type === 'unique_id' || kindOf(p, valueOf(r, p)) === 'number' ? 'num' : '') });
        if (p.type === 'title') {
          const tt = h('span', { class: 'tt', contenteditable: 'true', spellcheck: 'false' }); tt.textContent = r.title || '';
          tt.addEventListener('input', () => { r.title = tt.textContent; Store.touch(r, { src: this }); });
          tt.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); tt.blur(); } });
          const sel = h('input', { type: 'checkbox', class: 'rsel', 'aria-label': 'Selecionar linha' }); sel.checked = this.sel.has(r.id);
          sel.addEventListener('change', () => { if (sel.checked) this.sel.add(r.id); else this.sel.delete(r.id); this.render(); });
          const subBits = tree ? this.subBits(r, tree) : [];
          const cell = h('div', { class: 'cell tcell' }, sel, ...subBits, r.icon ? h('span', { class: 'ti', html: iconHtml(r) }) : null, tt, tree && !tree.flatKids ? h('button', { class: 'open-btn sub-add', text: '＋', title: 'Novo subitem', onclick: e => { e.stopPropagation(); this.addSub(r, tree); } }) : null, h('button', { class: 'open-btn', text: 'ABRIR', onclick: e => { e.stopPropagation(); this.open(r.id); } }));
          cell.addEventListener('click', e => { if (e.target === cell) setCaret(tt); });
          td.append(cell);
        } else {
          const cell = h('div', { class: 'cell' }); cell.append(propValueNode(db, r, p, false, { nowrap: !view.wrapAll }));
          const redraw = () => { cell.innerHTML = ''; cell.append(propValueNode(db, r, p, false, { nowrap: !view.wrapAll })); };
          cell.addEventListener('click', e => { if (e.target.closest('a,input.chk,.pbtn')) return; editCell(cell, db, r, p, redraw, this); });
          td.append(cell);
        }
        stick(td, ci);
        tr.append(td);
      });
      tr.append(h('td'));
      tb.append(tr);
    }
    t.append(tb);
    // linha de cálculos
    const fr = h('tr', { class: 'calcrow' });
    cols.forEach((p, ci) => {
      const fn = (view.calcs || {})[p.id];
      const a = fn ? aggregate(allRows, p, fn) : null;
      const b = h('button', { class: 'calc' + (fn ? ' on' : '') }, fn ? h('span', { class: 'cl', text: AGG[fn] + ' ' }) : h('span', { class: 'cl', text: 'Calcular ▾' }), fn ? h('b', { text: fmtAgg(a, p) }) : null);
      b.addEventListener('click', () => openMenu(b, [{ label: 'Nenhum', checked: !fn, onClick: () => { delete view.calcs[p.id]; this.touchRender(); } }, ...aggsFor(kindOf(p, allRows[0] ? valueOf(allRows[0], p) : null) === 'list' ? 'text' : (p.type === 'unique_id' ? 'number' : kindOf(p, allRows.length ? valueOf(allRows[0], p) : null))).map(f => ({ label: AGG[f], checked: fn === f, onClick: () => { view.calcs[p.id] = f; this.touchRender(); } }))]));
      const td = h('td', null, b); stick(td, ci); fr.append(td);
    });
    fr.append(h('td'));
    t.append(h('tfoot', null, fr));
    wrap.append(t);
    const extra = {};
    if (g && view.group) { const gp = db.schema.find(p => p.id === view.group.prop); const tmp = { props: {} }; if (gp && g.key !== '') { applyGroup(tmp, gp, null, g.key, view.group); Object.assign(extra, tmp.props); } }
    box.append(wrap, this.moreBtn(more) || '', h('button', { class: 'newrow', onclick: () => this.addRow(g ? extra : undefined) }, '＋ Nova página'));
    if (!g) box.append(h('div', { class: 'db-count', text: allRows.length + (allRows.length === 1 ? ' item' : ' itens') }));
  }

  /* ===== quadro ===== */
  board(body, rows) {
    const db = this.db, view = this.view;
    let gp = view.group && db.schema.find(p => p.id === view.group.prop);
    if (!gp) gp = db.schema.find(p => p.type === 'status') || db.schema.find(p => p.type === 'select');
    if (!gp) {
      body.append(h('div', { class: 'v-empty' }, 'O quadro agrupa por uma propriedade (status, seleção, pessoa, data…). ', h('button', { class: 'btn sec', text: 'Criar propriedade Status', onclick: () => { const np = { id: uid(6), name: 'Status', type: 'status', options: DEFAULT_STATUS() }; db.schema.push(np); view.group = { prop: np.id }; this.touchRender(); } })));
      return;
    }
    if (!view.group || view.group.prop !== gp.id) view.group = Object.assign(view.group || {}, { prop: gp.id });
    const g = view.group;
    this._tree = this.subTree(rows); if (this._tree) rows = this._tree.list;
    const sub = view.subGroup && db.schema.find(p => p.id === view.subGroup.prop);
    const shown = this.shown(view).filter(p => p.id !== gp.id);
    const size = view.cardSize || 'medium';
    const lanes = sub ? groupRows(db, view, rows, view.subGroup).groups.filter(x => !x.hidden) : [{ key: null, rows }];
    const wrap = h('div', { class: 'boardw' });
    for (const lane of lanes) {
      const laneKey = view.id + ':sub:' + lane.key; const closed = sub && this.collapsed.has(laneKey);
      if (sub) wrap.append(h('div', { class: 'ghead lane' }, h('button', { class: 'gtw' + (closed ? '' : ' open'), text: '▶', onclick: () => { if (closed) this.collapsed.delete(laneKey); else this.collapsed.add(laneKey); this.renderBody(); } }), groupNode(sub, lane.key, view.subGroup), h('span', { class: 'cnt', text: String(lane.rows.length) })));
      if (closed) continue;
      const gr = groupRows(db, view, lane.rows, g);
      const board = h('div', { class: 'board sz-' + size + (view.cardLayout === 'compact' ? ' compact' : '') });
      for (const col of gr.groups) {
        if (col.hidden) continue;
        const o = OPTY.has(gp.type) && !g.byGroup ? optOf(gp, col.key) : null;
        const cdiv = h('div', { class: 'bcol' + (o && view.colorCols !== false ? ' tint-' + (o.color || 'default') : '') });
        const menu = h('button', { class: 'gmenu', text: '⋯', 'aria-label': 'Opções do grupo', onclick: e => openMenu(e.currentTarget, [{ label: 'Ocultar grupo', icon: '◌', onClick: () => { g.hidden = [...(g.hidden || []), col.key]; this.touchRender(); } }, o ? { label: 'Editar opção', icon: '✎', onClick: () => optionMenu(menu, db, gp, o, () => this.render()) } : null]) });
        cdiv.append(h('div', { class: 'bhead' }, groupNode(gp, col.key, g), h('span', { class: 'cnt', text: String(col.rows.length) }), menu, READONLY.has(gp.type) ? null : h('button', { class: 'gadd', text: '＋', 'aria-label': 'Nova', onclick: () => this.boardAdd(gp, col.key, sub, lane.key) })));
        const list = h('div', { class: 'bcards' });
        for (const r of col.rows) list.append(this.card(r, shown, col.key, lane.key));
        cdiv.append(list);
        if (!READONLY.has(gp.type)) cdiv.append(h('button', { class: 'addcard', text: '＋ Nova página', onclick: () => this.boardAdd(gp, col.key, sub, lane.key) }));
        cdiv.addEventListener('dragover', e => { if (this.drag) { e.preventDefault(); cdiv.classList.add('over'); const after = [...list.children].find(c => { const rc = c.getBoundingClientRect(); return e.clientY < rc.top + rc.height / 2; }); this.dropBefore = after ? after.dataset.id : null; } });
        cdiv.addEventListener('dragleave', e => { if (!cdiv.contains(e.relatedTarget)) cdiv.classList.remove('over'); });
        cdiv.addEventListener('drop', e => {
          e.preventDefault(); cdiv.classList.remove('over'); const d = this.drag; this.drag = null; if (!d) return;
          const r = Store.get(d.id); if (!r) return;
          let changed = false;
          if (d.from !== col.key) { const ok = applyGroup(r, gp, d.from, col.key, g); if (!ok) { toast('Não dá para mover para este grupo.'); return; } changed = true; }
          if (sub && d.lane !== lane.key) { applyGroup(r, sub, d.lane, lane.key, view.subGroup); changed = true; }
          if (!(view.sort || []).length) { const ids = col.rows.map(x => x.id).filter(x => x !== r.id); const at = this.dropBefore ? ids.indexOf(this.dropBefore) : ids.length; const prev = Store.get(ids[at - 1]), next = Store.get(ids[at]); r.order = prev && next ? ((prev.order || 0) + (next.order || 0)) / 2 : prev ? (prev.order || 0) + 1000 : next ? (next.order || 0) - 1000 : Date.now(); changed = true; }
          if (changed) { bumpValues(); Store.touch(r, { src: this }); this.renderBody(); }
        });
        board.append(cdiv);
      }
      const hidden = gr.groups.filter(x => x.hidden);
      if (hidden.length) board.append(h('div', { class: 'bhidden' }, h('div', { class: 'mlabel', text: 'Grupos ocultos' }), ...hidden.map(x => h('button', { class: 'hgrp', onclick: () => { g.hidden = (g.hidden || []).filter(k => k !== x.key); this.touchRender(); } }, groupNode(gp, x.key, g), h('span', { class: 'cnt', text: String(x.rows.length) })))));
      if (OPTY.has(gp.type) && !g.byGroup) board.append(h('div', { class: 'bnew' }, h('button', { class: 'addcard', text: '＋ Novo grupo', onclick: e => {
        openPop(e.currentTarget, (el, close) => { const inp = h('input', { type: 'text', placeholder: 'Nome do grupo' }); inp.addEventListener('keydown', ev => { if (ev.key === 'Enter' && inp.value.trim()) { gp.options = gp.options || []; if (!gp.options.some(o => o.name === inp.value.trim())) gp.options.push({ name: inp.value.trim(), color: randColor(gp), group: gp.type === 'status' ? 'todo' : undefined }); close(); this.touchRender(); } }); el.append(inp); setTimeout(() => inp.focus(), 0); });
      } })));
      wrap.append(board);
    }
    body.append(wrap);
  }
  boardAdd(gp, key, sub, laneKey) {
    const tmp = { props: {} };
    if (key !== '') applyGroup(tmp, gp, null, key, this.view.group);
    if (sub && laneKey !== '' && laneKey != null) applyGroup(tmp, sub, null, laneKey, this.view.subGroup);
    this.addRow(tmp.props);
  }
  preview(r) {
    const view = this.view; const src = view.cover || (view.type === 'gallery' ? 'page_content' : 'none');
    if (src === 'none') return null;
    const box = h('div', { class: 'gprev fit-' + (view.coverFit || 'cover') + ' ps-' + (view.cardSize || 'medium') });
    if (src === 'page_cover') { const css = r.cover && coverCss(r.cover); if (css) box.setAttribute('style', css); else return view.type === 'gallery' ? box : null; return box; }
    if (src.startsWith('prop:')) {
      const p = this.db.schema.find(x => x.id === src.slice(5)); const files = p ? valueOf(r, p) : [];
      const img = (files || []).find(f => f && isAssetUrl(f.url));
      if (img) { box.style.backgroundImage = `url("${img.url}")`; return box; } return view.type === 'gallery' ? box : null;
    }
    const img = (r.blocks || []).find(b => b.type === 'image' && b.url && isAssetUrl(b.url));
    if (img) { box.style.backgroundImage = `url("${img.url}")`; return box; }
    if (r.cover && coverCss(r.cover)) { box.setAttribute('style', coverCss(r.cover)); return box; }
    const txt = (r.blocks || []).filter(b => TEXTLIKE.has(b.type)).slice(0, 8);
    if (!txt.length && view.type !== 'gallery') return null;
    const doc = h('div', { class: 'pdoc' });
    for (const b of txt) doc.append(h('div', { class: 'pl t-' + b.type, text: (b.type === 'todo' ? (b.checked ? '☑ ' : '☐ ') : b.type === 'bullet' ? '• ' : '') + htmlText(b.text) }));
    box.append(doc); return box;
  }
  card(r, shown, from, lane) {
    const c = h('div', { class: 'card', draggable: 'true', 'data-id': r.id });
    const pv = this.preview(r); if (pv) c.append(pv);
    const inner = h('div', { class: 'cin' });
    inner.append(h('div', { class: 'ct' }, r.icon ? h('span', { class: 'ci', html: iconHtml(r) }) : null, r.title ? h('span', { text: r.title }) : h('span', { class: 'ph', text: 'Sem título' })));
    for (const p of shown) { const v = valueOf(r, p); if (isEmptyV(v) && p.type !== 'checkbox' || (p.type === 'checkbox' && false)) continue; inner.append(h('div', { class: 'cp' + (this.view.wrapProps ? ' wrap' : '') }, propValueNode(this.db, r, p))); }
    if (this._tree && this._tree.cards) { const sc = this.subCard(r, this._tree); if (sc) inner.append(sc); }
    c.append(inner);
    c.addEventListener('click', e => { if (e.target.closest('a,input,.pbtn')) return; this.open(r.id); });
    c.addEventListener('dragstart', e => { this.drag = { id: r.id, from, lane }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', r.id); c.classList.add('dragging'); });
    c.addEventListener('dragend', () => c.classList.remove('dragging'));
    return c;
  }

  /* ===== lista ===== */
  list(body, rows) {
    const shown = this.shown(this.view);
    this.groupSections(body, rows, (box, rs) => {
      const tree = this.subTree(rs);
      const { rows: lr, more } = this.limitRows(tree ? tree.list : rs);
      const l = h('div', { class: 'glist' });
      for (const r of lr) {
        const lp = h('div', { class: 'lp' });
        for (const p of shown) { const v = valueOf(r, p); if (isEmptyV(v) && p.type !== 'checkbox') continue; lp.append(propValueNode(this.db, r, p)); }
        const row = h('div', { class: 'lrow' }, ...(tree ? this.subBits(r, tree) : []), h('span', { class: 'li', html: iconHtml(r) }), h('span', { class: 'lt', text: r.title || 'Sem título' }), lp);
        row.addEventListener('click', e => { if (e.target.closest('a,input,.pbtn')) return; this.open(r.id); });
        l.append(row);
      }
      if (!rs.length) l.append(h('div', { class: 'v-empty', text: this.query || countRules(this.view.filter) ? 'Nada corresponde aos filtros.' : 'Nenhum item ainda.' }));
      box.append(l, this.moreBtn(more) || '', h('button', { class: 'newrow', onclick: () => this.addRow() }, '＋ Nova página'));
    });
  }

  /* ===== galeria ===== */
  gallery(body, rows) {
    const shown = this.shown(this.view);
    this._tree = this.subTree(rows); if (this._tree) rows = this._tree.list;
    this.groupSections(body, rows, (box, rs) => {
      const { rows: lr, more } = this.limitRows(rs);
      const g = h('div', { class: 'gallery sz-' + (this.view.cardSize || 'medium') });
      for (const r of lr) {
        const c = h('div', { class: 'gcard' });
        const pv = this.preview(r); if (pv) c.append(pv);
        const gb = h('div', { class: 'gbody' }, h('div', { class: 'ct' }, r.icon ? h('span', { class: 'ci', html: iconHtml(r) }) : null, h('span', { text: r.title || 'Sem título' })));
        for (const p of shown) { const v = valueOf(r, p); if (isEmptyV(v) && p.type !== 'checkbox') continue; gb.append(h('div', { class: 'cp' + (this.view.wrapProps ? ' wrap' : '') }, propValueNode(this.db, r, p))); }
        if (this._tree && this._tree.cards) { const sc = this.subCard(r, this._tree); if (sc) gb.append(sc); }
        c.append(gb);
        c.addEventListener('click', e => { if (e.target.closest('a,input,.pbtn')) return; this.open(r.id); });
        g.append(c);
      }
      g.append(h('button', { class: 'gcard gnew', text: '＋ Nova página', onclick: () => this.addRow() }));
      box.append(g, this.moreBtn(more) || '');
    });
  }

  /* ===== calendário ===== */
  calendar(body, rows) {
    const db = this.db, view = this.view;
    const dp = db.schema.find(p => p.id === view.calBy && dateLike(p, rows)) || db.schema.find(p => p.type === 'date');
    if (!dp) { body.append(h('div', { class: 'v-empty' }, 'O calendário precisa de uma propriedade de data. ', h('button', { class: 'btn sec', text: 'Criar propriedade Data', onclick: () => { const np = { id: uid(6), name: 'Data', type: 'date' }; db.schema.push(np); view.calBy = np.id; this.touchRender(); } }))); return; }
    if (view.calBy !== dp.id) view.calBy = dp.id;
    const editable = dp.type === 'date';
    if (!this.month) { const n = new Date(); this.month = new Date(n.getFullYear(), n.getMonth(), n.getDate()); }
    const m = this.month; const week = view.calMode === 'week'; const ws = view.weekStart ?? +Settings.get('weekStart', 0); const wk = view.weekends !== false;
    const label = week ? (() => { const s = new Date(m); s.setDate(m.getDate() - ((m.getDay() - ws + 7) % 7)); return 'Semana de ' + fmtDay(ymd(s)); })() : MESES[m.getMonth()][0].toUpperCase() + MESES[m.getMonth()].slice(1) + ' de ' + m.getFullYear();
    const step = (k) => { const d = new Date(m); if (week) d.setDate(d.getDate() + 7 * k); else d.setMonth(d.getMonth() + k, 1); this.month = d; this.renderBody(); };
    const undated = editable ? rows.filter(r => !(valueOf(r, dp) || {}).s) : [];
    const head = h('div', { class: 'cal-head' }, h('b', { text: label }),
      undated.length ? h('button', { text: 'Sem data (' + undated.length + ')', onclick: e => openMenu(e.currentTarget, undated.slice(0, 40).map(r => ({ label: r.title || 'Sem título', iconHtml: iconHtml(r), onClick: () => this.open(r.id) }))) }) : null,
      h('button', { text: week ? 'Mês' : 'Semana', onclick: () => { view.calMode = week ? 'month' : 'week'; this.touchRender(); } }),
      h('button', { text: 'Hoje', onclick: () => { this.month = new Date(); this.renderBody(); } }),
      h('button', { text: '‹', 'aria-label': 'Anterior', onclick: () => step(-1) }), h('button', { text: '›', 'aria-label': 'Próximo', onclick: () => step(1) }));
    const days = [];
    let start;
    if (week) { start = new Date(m); start.setDate(m.getDate() - ((m.getDay() - ws + 7) % 7)); for (let i = 0; i < 7; i++) { const d = new Date(start); d.setDate(start.getDate() + i); days.push(d); } }
    else { const first = new Date(m.getFullYear(), m.getMonth(), 1); start = new Date(first); start.setDate(1 - ((first.getDay() - ws + 7) % 7)); const last = new Date(m.getFullYear(), m.getMonth() + 1, 0); const n = Math.ceil(((first.getDay() - ws + 7) % 7 + last.getDate()) / 7) * 7; for (let i = 0; i < n; i++) { const d = new Date(start); d.setDate(start.getDate() + i); days.push(d); } }
    const vis = days.filter(d => wk || (d.getDay() !== 0 && d.getDay() !== 6));
    const cols = wk ? 7 : 5;
    const grid = h('div', { class: 'cal' + (week ? ' week' : ''), style: { gridTemplateColumns: `repeat(${cols},minmax(0,1fr))` } });
    const names = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    for (let i = 0; i < 7; i++) { const di = (i + ws) % 7; if (!wk && (di === 0 || di === 6)) continue; grid.append(h('div', { class: 'dow', text: names[di] })); }
    const byDay = new Map();
    for (const r of rows) {
      const v = valueOf(r, dp); if (!v || !v.s) continue;
      let d = parseYmd(v.s.slice(0, 10)); const end = parseYmd((v.e || v.s).slice(0, 10)); let guard = 0;
      while (d <= end && guard++ < 62) { const k = ymd(d); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(r); d.setDate(d.getDate() + 1); }
    }
    const today = todayStr(); const shown = this.shown(view);
    for (const d of vis) {
      const k = ymd(d);
      const cell = h('div', { class: 'cday' + (!week && d.getMonth() !== m.getMonth() ? ' out' : '') + (k === today ? ' today' : '') });
      cell.append(h('div', { class: 'dn' }, h('span', { text: String(d.getDate()) })));
      if (editable) cell.append(h('button', { class: 'cadd', text: '＋', 'aria-label': 'Novo em ' + k, onclick: () => this.addRow({ [dp.id]: { s: k } }) }));
      for (const r of byDay.get(k) || []) {
        const ev = h('div', { class: 'cev', draggable: editable ? 'true' : 'false' }, h('div', { class: 'evt' }, r.icon ? h('span', { html: iconHtml(r) }) : null, ' ', r.title || 'Sem título'));
        if (week || view.calProps) for (const p of shown) { const v = valueOf(r, p); if (isEmptyV(v)) continue; ev.append(h('div', { class: 'cp' }, propValueNode(db, r, p))); }
        ev.addEventListener('click', e => { if (e.target.closest('a,input')) return; this.open(r.id); });
        ev.addEventListener('dragstart', e => { this.drag = { id: r.id }; e.dataTransfer.setData('text/plain', r.id); });
        cell.append(ev);
      }
      if (editable) {
        cell.addEventListener('dragover', e => { if (this.drag) { e.preventDefault(); cell.classList.add('over'); } });
        cell.addEventListener('dragleave', () => cell.classList.remove('over'));
        cell.addEventListener('drop', e => {
          e.preventDefault(); cell.classList.remove('over'); const r = Store.get(this.drag && this.drag.id); this.drag = null; if (!r) return;
          const v = Object.assign({}, valueOf(r, dp) || {}); const old = parseYmd((v.s || k).slice(0, 10)); const nd = parseYmd(k);
          const shift = (s) => { const x = parseYmd(s.slice(0, 10)); x.setDate(x.getDate() + Math.round((nd - old) / 864e5)); return ymd(x) + s.slice(10); };
          if (v.e) v.e = shift(v.e);
          v.s = k + (v.s && v.s.length > 10 ? v.s.slice(10) : '');
          setVal(r, dp, v); touchRow(r, this); this.renderBody();
        });
      }
      grid.append(cell);
    }
    body.append(head, grid);
  }

  /* ===== linha do tempo ===== */
  timeline(body, rows) {
    const db = this.db, view = this.view;
    view.tl = view.tl || {};
    const tl = view.tl;
    const sp = db.schema.find(p => p.id === (tl.start || view.calBy) && dateLike(p, rows)) || db.schema.find(p => p.type === 'date');
    if (!sp) { body.append(h('div', { class: 'v-empty' }, 'A linha do tempo precisa de uma propriedade de data. ', h('button', { class: 'btn sec', text: 'Criar propriedade Data', onclick: () => { const np = { id: uid(6), name: 'Data', type: 'date' }; db.schema.push(np); tl.start = np.id; this.touchRender(); } }))); return; }
    tl.start = sp.id;
    const ep = tl.end && db.schema.find(p => p.id === tl.end);
    const PPD = { day: 160, week: 44, biweek: 26, month: 13, quarter: 5, year: 1.8 }[tl.zoom || 'week'];
    const span = (r) => {
      const a = valueOf(r, sp); if (!a || !a.s) return null;
      let s = a.s.slice(0, 10), e = (a.e || a.s).slice(0, 10);
      if (ep) { const b = valueOf(r, ep); if (b && b.s) e = (b.e || b.s).slice(0, 10); }
      if (e < s) e = s; return [s, e];
    };
    const spans = rows.map(span).filter(Boolean);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    let min = new Date(today), max = new Date(today);
    for (const [s, e] of spans) { const a = parseYmd(s), b = parseYmd(e); if (a < min) min = a; if (b > max) max = b; }
    const pad = Math.max(14, Math.round(600 / PPD));
    min = new Date(min); min.setDate(min.getDate() - pad); min.setDate(1); max = new Date(max); max.setDate(max.getDate() + pad * 2);
    const totalDays = Math.round((max - min) / 864e5) + 1;
    const X = (s) => Math.round((parseYmd(s) - min) / 864e5) * PPD;
    const editable = sp.type === 'date' && (!ep || ep.type === 'date');
    const head = h('div', { class: 'cal-head' }, h('b', { text: 'Linha do tempo' }),
      h('select', { class: 'zsel', 'aria-label': 'Zoom', onchange: e => { tl.zoom = e.target.value; this.touchRender(); } }, ...[['day', 'Dia'], ['week', 'Semana'], ['biweek', 'Quinzena'], ['month', 'Mês'], ['quarter', 'Trimestre'], ['year', 'Ano']].map(([k, n]) => h('option', { value: k, text: n, selected: (tl.zoom || 'week') === k }))),
      h('button', { text: tl.table === false ? 'Mostrar tabela' : 'Ocultar tabela', onclick: () => { tl.table = tl.table === false; this.touchRender(); } }),
      h('button', { text: 'Hoje', onclick: () => { sc.scrollLeft = X(ymd(today)) - sc.clientWidth / 3; } }));
    const wrap = h('div', { class: 'tlw' });
    const left = h('div', { class: 'tlleft' + (tl.table === false ? ' hide' : '') });
    const sc = h('div', { class: 'tlscroll' });
    const canvas = h('div', { class: 'tlcanvas', style: { width: totalDays * PPD + 'px' } });
    // escala
    const scale = h('div', { class: 'tlscale' });
    const top = h('div', { class: 'tltop' }), bot = h('div', { class: 'tlbot' });
    for (let i = 0; i < totalDays; i++) {
      const d = new Date(min); d.setDate(min.getDate() + i);
      if (d.getDate() === 1 || i === 0) top.append(h('span', { style: { left: i * PPD + 'px' }, text: (MESES[d.getMonth()][0].toUpperCase() + MESES[d.getMonth()].slice(1, PPD < 4 ? 3 : 20)) + ' ' + d.getFullYear() }));
      const lab = PPD >= 26 ? String(d.getDate()) : (PPD >= 10 && d.getDay() === 1) ? String(d.getDate()) : (PPD >= 4 && d.getDate() === 1) ? String(d.getDate()) : '';
      if (lab) bot.append(h('span', { class: ymd(d) === ymd(today) ? 'tod' : '', style: { left: i * PPD + 'px', width: Math.max(PPD, 20) + 'px' }, text: lab }));
    }
    scale.append(top, bot); canvas.append(scale);
    canvas.append(h('div', { class: 'tltoday', style: { left: X(ymd(today)) + PPD / 2 + 'px' } }));
    left.append(h('div', { class: 'tlhead' }, h('span', { text: db.schema.find(p => p.type === 'title').name })));
    const lanes = h('div', { class: 'tllanes' });
    const barEls = new Map();
    const gr = groupRows(db, view, rows, view.group);
    const groups = gr ? gr.groups.filter(g => !g.hidden) : [{ key: null, rows }];
    for (const g of groups) {
      if (gr) { left.append(h('div', { class: 'tlg' }, groupNode(gr.prop, g.key, view.group), h('span', { class: 'cnt', text: String(g.rows.length) }))); lanes.append(h('div', { class: 'tlg' })); }
      for (const r of g.rows) {
        left.append(h('div', { class: 'tlrow', onclick: () => this.open(r.id) }, h('span', { class: 'li', html: iconHtml(r) }), h('span', { class: 'lt', text: r.title || 'Sem título' })));
        const lane = h('div', { class: 'tllane' });
        const sp2 = span(r);
        if (sp2) {
          const [s, e] = sp2; const x = X(s), w = Math.max(PPD, X(e) - x + PPD);
          const bar = h('div', { class: 'tlbar', 'data-id': r.id, style: { left: x + 'px', width: w + 'px' }, title: (r.title || 'Sem título') + ' · ' + fmtDay(s) + (e !== s ? ' → ' + fmtDay(e) : '') }, h('span', { text: (r.icon && !/^(n:|i:|u:|\/)/.test(r.icon) ? r.icon + ' ' : '') + (r.title || 'Sem título') }));
          barEls.set(r.id, bar);
          if (editable && db.deps && !db.locked) { const dh = h('i', { class: 'dep', title: 'Arraste até outra tarefa para criar uma dependência' }); bar.append(dh); dh.addEventListener('mousedown', ev => { ev.preventDefault(); ev.stopPropagation(); this.depDrag(ev, r, canvas); }); }
          if (editable) {
            const hl = h('i', { class: 'hl' }), hr = h('i', { class: 'hr' }); bar.append(hl, hr);
            bar.addEventListener('mousedown', ev => {
              ev.preventDefault(); const mode = ev.target === hl ? 'l' : ev.target === hr ? 'r' : 'm'; const x0 = ev.clientX; let moved = 0;
              const mv = e2 => { moved = Math.round((e2.clientX - x0) / PPD); if (mode === 'm') bar.style.left = x + moved * PPD + 'px'; else if (mode === 'l') { bar.style.left = x + moved * PPD + 'px'; bar.style.width = Math.max(PPD, w - moved * PPD) + 'px'; } else bar.style.width = Math.max(PPD, w + moved * PPD) + 'px'; };
              const up = () => {
                removeEventListener('mousemove', mv); removeEventListener('mouseup', up);
                if (!moved) { this.open(r.id); return; }
                const sh = (d0, k) => { const d = parseYmd(d0); d.setDate(d.getDate() + k); return ymd(d); };
                let ns = s, ne = e; if (mode === 'm') { ns = sh(s, moved); ne = sh(e, moved); } else if (mode === 'l') ns = sh(s, moved) > e ? e : sh(s, moved); else ne = sh(e, moved) < s ? s : sh(e, moved);
                const a = Object.assign({}, valueOf(r, sp)); const keepT = (old, nw) => nw + (old && old.length > 10 ? old.slice(10) : '');
                if (ep) { setVal(r, sp, Object.assign(a, { s: keepT(a.s, ns) })); const b = Object.assign({}, valueOf(r, ep) || {}); setVal(r, ep, { s: keepT(b.s, ne) }); }
                else { a.s = keepT(a.s, ns); if (ne !== ns) a.e = keepT(a.e, ne); else delete a.e; setVal(r, sp, a); }
                touchRow(r, this); this.shiftDeps(r, sp, ep, Math.round((parseYmd(ne) - parseYmd(e)) / 864e5)); this.renderBody();
              };
              addEventListener('mousemove', mv); addEventListener('mouseup', up);
            });
          } else bar.addEventListener('click', () => this.open(r.id));
          lane.append(bar);
        } else if (editable) {
          lane.classList.add('nodate');
          lane.addEventListener('click', ev => { const rc = lane.getBoundingClientRect(); const day = Math.floor((ev.clientX - rc.left) / PPD); const d = new Date(min); d.setDate(min.getDate() + day); setVal(r, sp, { s: ymd(d) }); touchRow(r, this); this.renderBody(); });
        }
        lanes.append(lane);
      }
    }
    canvas.append(lanes); sc.append(canvas);
    wrap.append(left, sc);
    if (db.deps && (view.tl || {}).arrows !== false) requestAnimationFrame(() => this.drawDeps(canvas, barEls, rows));
    body.append(head, wrap, h('button', { class: 'newrow', onclick: () => this.addRow() }, '＋ Nova página'));
    requestAnimationFrame(() => { sc.scrollLeft = Math.max(0, X(ymd(today)) - sc.clientWidth / 3); });
    sc.addEventListener('scroll', () => { left.scrollTop = sc.scrollTop; });
  }

  /* ===== gráfico ===== */
  chart(body, rows) {
    const db = this.db, view = this.view; view.chart = view.chart || { type: 'column', agg: 'count_all' };
    const c = view.chart;
    const xp = db.schema.find(p => p.id === c.x);
    const yp = c.aggProp && db.schema.find(p => p.id === c.aggProp);
    const fn = c.agg || 'count_all';
    const val = (rs) => fn === 'count_all' || !yp ? rs.length : (aggregate(rs, yp, fn).value || 0);
    const fig = h('div', { class: 'fig ch-' + (c.height || 'medium') });
    const cap = c.caption ? h('div', { class: 'chcap', text: c.caption }) : null;
    if (c.type === 'number' || !xp) {
      const v = val(rows);
      body.append(h('div', { class: 'chnum' }, h('div', { class: 'big', text: yp ? fmtNumber(v, yp) : new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(v) }), h('div', { class: 'mut', text: (AGG[fn] || 'Contagem') + (yp ? ' de ' + yp.name : ' de itens') })), cap || '');
      if (!xp && c.type !== 'number') body.append(h('div', { class: 'v-empty', text: 'Escolha o eixo X nas configurações da visualização (⋯).' }));
      return;
    }
    const g = { prop: xp.id, dateBy: c.dateBy || 'month', sort: 'asc', hideEmpty: !c.showEmpty };
    const gr = groupRows(db, view, rows, g);
    let data = gr.groups.filter(x => x.rows.length || c.showEmpty).map(x => ({ key: x.key, label: groupLabel(xp, x.key, g), rows: x.rows, v: val(x.rows), color: chartColor(c, xp, x.key) }));
    if (c.sort === 'y_desc') data.sort((a, b) => b.v - a.v); else if (c.sort === 'y_asc') data.sort((a, b) => a.v - b.v); else if (c.sort === 'x_desc') data.reverse();
    const stackP = c.stack && db.schema.find(p => p.id === c.stack);
    let stackKeys = [];
    if (stackP && (c.type === 'column' || c.type === 'bar')) {
      const sg = { prop: stackP.id, dateBy: 'month' };
      for (const d of data) { const sgr = groupRows(db, view, d.rows, sg); d.stack = sgr.groups.filter(x => x.rows.length).map(x => ({ key: x.key, v: val(x.rows) })); for (const s of d.stack) if (!stackKeys.includes(s.key)) stackKeys.push(s.key); }
    }
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); fig.append(svg);
    const legend = h('div', { class: 'chleg' });
    if (stackKeys.length) for (const k of stackKeys) legend.append(h('span', null, h('i', { style: { background: chartColor({ color: 'auto' }, stackP, k, stackKeys.indexOf(k)) } }), groupLabel(stackP, k, { prop: stackP.id })));
    body.append(fig, stackKeys.length ? legend : '', cap || '');
    const esc2 = (s) => esc(s);
    const draw = () => {
      const W = svg.clientWidth || fig.clientWidth || 600, H = svg.clientHeight || fig.clientHeight || 300; if (!W) return;
      const fmtV = (v) => yp && fn !== 'count_all' ? fmtNumber(v, yp) : new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(v);
      let out = '';
      if (c.type === 'donut') {
        const tot = data.reduce((a, d) => a + d.v, 0) || 1; const R = Math.min(W * 0.35, H / 2 - 10), r0 = R * 0.6, cx = Math.min(W * 0.35, R + 20), cy = H / 2; let a0 = -Math.PI / 2;
        data.forEach((d, i) => { const a1 = a0 + d.v / tot * Math.PI * 2; const big = a1 - a0 > Math.PI ? 1 : 0; const p = (a, r) => [cx + r * Math.cos(a), cy + r * Math.sin(a)]; const [x0, y0] = p(a0, R), [x1, y1] = p(a1, R), [x2, y2] = p(a1, r0), [x3, y3] = p(a0, r0); if (d.v > 0) out += `<path d="M${x0},${y0}A${R},${R} 0 ${big} 1 ${x1},${y1}L${x2},${y2}A${r0},${r0} 0 ${big} 0 ${x3},${y3}Z" fill="${d.color || chartColor(c, xp, d.key, i)}"><title>${esc2(d.label)}: ${esc2(fmtV(d.v))}</title></path>`; a0 = a1; });
        out += `<text x="${cx}" y="${cy + 6}" text-anchor="middle" class="chtot">${esc2(fmtV(data.reduce((a, d) => a + d.v, 0)))}</text>`;
        let ly = Math.max(14, cy - data.length * 11); const lx = cx + R + 30;
        if (lx < W - 60) data.slice(0, 14).forEach((d, i) => { out += `<rect x="${lx}" y="${ly - 9}" width="10" height="10" rx="2" fill="${d.color || chartColor(c, xp, d.key, i)}"/><text x="${lx + 16}" y="${ly}" class="chl">${esc2(d.label.slice(0, 24))} · ${esc2(fmtV(d.v))}</text>`; ly += 22; });
        svg.innerHTML = out; return;
      }
      const horiz = c.type === 'bar';
      const tot = (d) => d.stack ? d.stack.reduce((a, s) => a + s.v, 0) : d.v;
      const maxV = Math.max(1, ...data.map(tot));
      const nice = niceMax(maxV); const ticks = 4;
      const L = horiz ? Math.min(140, W * 0.3) : 44, B = horiz ? 24 : (W < 520 ? 34 : 44), T = 12, Rm = 12;
      const iw = W - L - Rm, ih = H - T - B;
      for (let i = 0; i <= ticks; i++) { const v = nice * i / ticks; if (horiz) { const x = L + iw * i / ticks; out += `<line x1="${x}" y1="${T}" x2="${x}" y2="${T + ih}" class="grid"/><text x="${x}" y="${H - 6}" text-anchor="middle" class="ax">${esc2(fmtV(v))}</text>`; } else { const y = T + ih - ih * i / ticks; out += `<line x1="${L}" y1="${y}" x2="${L + iw}" y2="${y}" class="grid"/><text x="${L - 6}" y="${y + 4}" text-anchor="end" class="ax">${esc2(fmtV(v))}</text>`; } }
      const n = data.length || 1; const band = (horiz ? ih : iw) / n; const bw = Math.max(4, Math.min(56, band * 0.62));
      if (c.type === 'line') {
        const pts = data.map((d, i) => [L + band * i + band / 2, T + ih - ih * d.v / nice]);
        out += `<polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="${chartColor(c, null, null, 0)}" stroke-width="2.5" stroke-linejoin="round"/>`;
        pts.forEach((p, i) => out += `<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="${chartColor(c, null, null, 0)}"><title>${esc2(data[i].label)}: ${esc2(fmtV(data[i].v))}</title></circle>`);
      } else data.forEach((d, i) => {
        const parts = d.stack ? d.stack.map(s => ({ v: s.v, color: chartColor({ color: 'auto' }, stackP, s.key, stackKeys.indexOf(s.key)), label: groupLabel(stackP, s.key, { prop: stackP.id }) })) : [{ v: d.v, color: d.color || chartColor(c, xp, d.key, i), label: d.label }];
        let acc = 0;
        for (const p of parts) { const len = (horiz ? iw : ih) * p.v / nice; if (horiz) out += `<rect x="${L + iw * acc / nice}" y="${T + band * i + (band - bw) / 2}" width="${Math.max(0, len)}" height="${bw}" rx="3" fill="${p.color}"><title>${esc2(d.label)} · ${esc2(p.label)}: ${esc2(fmtV(p.v))}</title></rect>`; else out += `<rect x="${L + band * i + (band - bw) / 2}" y="${T + ih - ih * (acc + p.v) / nice}" width="${bw}" height="${Math.max(0, len)}" rx="3" fill="${p.color}"><title>${esc2(d.label)} · ${esc2(p.label)}: ${esc2(fmtV(p.v))}</title></rect>`; acc += p.v; }
      });
      data.forEach((d, i) => {
        const lab = esc2(d.label.length > (horiz ? 18 : Math.max(4, Math.floor(band / 7))) ? d.label.slice(0, horiz ? 17 : Math.max(3, Math.floor(band / 7) - 1)) + '…' : d.label);
        if (horiz) out += `<text x="${L - 8}" y="${T + band * i + band / 2 + 4}" text-anchor="end" class="ax">${lab}</text>`;
        else if (n <= 40) out += `<text x="${L + band * i + band / 2}" y="${T + ih + 16}" text-anchor="middle" class="ax">${lab}</text>`;
      });
      svg.innerHTML = out;
    };
    this.ro = new ResizeObserver(draw); this.ro.observe(fig);
  }

  /* ===== formulário ===== */
  form(body) {
    const db = this.db, view = this.view; const fields = this.shown(view).filter(p => !READONLY.has(p.type));
    const f = h('form', { class: 'dform' });
    f.append(h('h3', { text: view.formTitle || db.title || 'Formulário' }));
    if (view.formDesc) f.append(h('p', { class: 'mut', text: view.formDesc }));
    const tp = db.schema.find(p => p.type === 'title');
    const vals = {}; const tIn = h('input', { class: 'field', type: 'text', required: true, 'aria-label': tp.name });
    f.append(h('label', { class: 'ff' }, h('span', { text: tp.name }), tIn));
    for (const p of fields) {
      let inp;
      if (p.type === 'select' || p.type === 'status') { inp = h('select', { class: 'field' }, h('option', { value: '', text: '—' }), ...(p.options || []).map(o => h('option', { value: o.name, text: o.name }))); inp.addEventListener('change', () => vals[p.id] = inp.value || null); }
      else if (p.type === 'multi_select') { inp = h('div', { class: 'tags' }); vals[p.id] = []; for (const o of p.options || []) { const cb = h('input', { type: 'checkbox', class: 'chk' }); cb.addEventListener('change', () => { vals[p.id] = cb.checked ? [...vals[p.id], o.name] : vals[p.id].filter(x => x !== o.name); }); inp.append(h('label', { class: 'fopt' }, cb, tagNode(p, o.name))); } }
      else if (p.type === 'checkbox') { inp = h('input', { type: 'checkbox', class: 'chk' }); inp.addEventListener('change', () => vals[p.id] = inp.checked); }
      else if (p.type === 'date') { inp = h('input', { class: 'field', type: 'date' }); inp.addEventListener('change', () => vals[p.id] = inp.value ? { s: inp.value } : null); }
      else if (p.type === 'number') { inp = h('input', { class: 'field', type: 'text', inputmode: 'decimal' }); inp.addEventListener('input', () => vals[p.id] = parseNum(inp.value)); }
      else if (p.type === 'person') { inp = h('input', { class: 'field', type: 'text', placeholder: 'Nomes separados por vírgula' }); inp.addEventListener('input', () => vals[p.id] = inp.value.split(/\s*,\s*/).filter(Boolean)); }
      else if (p.type === 'relation') { const t = Store.get(p.target); inp = h('select', { class: 'field' }, h('option', { value: '', text: '—' }), ...(t ? Store.rows(t.id) : []).map(r => h('option', { value: r.id, text: r.title || 'Sem título' }))); inp.addEventListener('change', () => vals[p.id] = inp.value ? [inp.value] : []); }
      else if (p.type === 'files') continue;
      else { inp = h(p.type === 'text' ? 'textarea' : 'input', { class: 'field', type: p.type === 'email' ? 'email' : p.type === 'url' ? 'url' : 'text' }); inp.addEventListener('input', () => vals[p.id] = inp.value.trim() ? (p.type === 'text' ? esc(inp.value) : inp.value.trim()) : null); }
      f.append(h('label', { class: 'ff' }, h('span', { text: p.name }), inp));
    }
    const ok = h('div', { class: 'fok', hidden: true, text: 'Resposta enviada ✓' });
    f.append(h('button', { class: 'btn', type: 'submit', text: 'Enviar' }), ok);
    f.addEventListener('submit', e => {
      e.preventDefault(); const r = newRow(db, null, {}, tIn.value.trim());
      for (const p of fields) if (vals[p.id] != null) setVal(r, p, vals[p.id]);
      const relP = fields.filter(p => p.type === 'relation' && p.dual);
      Store.touch(r); for (const p of relP) setRelation(r, p, valueOf(r, p));
      f.reset(); ok.hidden = false; setTimeout(() => ok.hidden = true, 2500);
    });
    body.append(f);
  }

  /* ===== mapa (sem mapas externos: lista de locais) ===== */
  mapv(body, rows) {
    const db = this.db; const pp = db.schema.find(p => p.id === this.view.mapBy) || db.schema.find(p => p.type === 'place') || db.schema.find(p => /local|endere|place|address|cidade/i.test(p.name));
    body.append(h('p', { class: 'mut', text: 'Mapas externos não carregam aqui; os locais aparecem em lista, com link para o OpenStreetMap.' }));
    const l = h('div', { class: 'glist' });
    for (const r of rows) {
      const place = pp ? plainText(valueOf(r, pp)) : '';
      const row = h('div', { class: 'lrow' }, h('span', { class: 'li', text: '⌖' }), h('span', { class: 'lt', text: r.title || 'Sem título' }), h('span', { class: 'lp', text: place }), place ? h('a', { class: 'ulink', href: 'https://www.openstreetmap.org/search?query=' + encodeURIComponent(place), target: '_blank', rel: 'noopener', text: 'ver no mapa', onclick: e => e.stopPropagation() }) : null);
      row.addEventListener('click', () => this.open(r.id)); l.append(row);
    }
    body.append(l);
  }

  /* ===== painel (widgets de outras visualizações) ===== */
  dashboard(body) {
    const ws = this.view.widgets || [];
    if (!ws.length) { body.append(h('div', { class: 'v-empty', text: 'Este painel não tem widgets.' })); return; }
    const grid = h('div', { class: 'dash' });
    for (const w of ws) { const box = h('div', { class: 'dwid' }); grid.append(box); const blk = { id: 'w' + (w.view && w.view.id || uid(4)), views: [w.view], hideTitle: false }; new DBView(box, w.db || this.dbId, { block: blk, editor: this.opts.editor }); }
    body.append(grid);
  }

  /* ---------- barra de ferramentas ---------- */
  addView(anchor) {
    openMenu(anchor, CREATABLE_VIEWS.map(t => ({ label: VT[t][0], icon: VT[t][1], onClick: () => {
      const v = newViewObj(t, this.db); this.views.push(v); this.viewId = v.id; setViewPref(this.prefKey, v.id); this.touchRender();
    } })));
  }
  openSettings(anchor) {
    const db = this.db, view = this.view;
    const rr = () => this.touchRender();
    const props = db.schema;
    const sel = (label, value, opts, onch) => { const s = h('select', { 'aria-label': label }, ...opts.map(([k, n]) => h('option', { value: k, text: n, selected: String(value ?? '') === String(k) }))); s.addEventListener('change', () => onch(s.value)); return h('label', { class: 'srow' }, h('span', { text: label }), s); };
    const chk = (label, on, onch) => { const c = h('input', { type: 'checkbox', class: 'chk' }); c.checked = !!on; c.addEventListener('change', () => onch(c.checked)); return h('label', { class: 'srow' }, h('span', { text: label }), c); };
    openPop(anchor, (el, close) => {
      el.classList.add('settings');
      if (db.locked) {
        el.append(h('div', { class: 'mlabel', text: '🔒︎ Banco de dados bloqueado' }), h('p', { class: 'fine', style: { padding: '0 8px' }, text: 'Você ainda pode adicionar e editar páginas, mas não as propriedades, visualizações e automações.' }));
        el.append(h('button', { class: 'mi', onclick: () => { close(); db.locked = false; Store.touch(db); rr(); } }, h('span', { class: 'mic', text: '🔓︎' }), 'Desbloquear banco de dados'));
        el.append(h('button', { class: 'mi', onclick: () => { close(); saveDownload(safeName(db.title || 'banco') + '.csv', dbToCsv(db, view)); } }, h('span', { class: 'mic', text: '⇣' }), 'Exportar CSV'));
        return;
      }
      const name = h('input', { type: 'text', 'aria-label': 'Nome da visualização' }); name.value = view.name || '';
      name.addEventListener('change', () => { view.name = name.value.trim() || VT[view.type][0]; rr(); });
      const ic = h('button', { class: 'vicon', text: view.icon && !/^icons\//.test(view.icon) ? view.icon : VT[view.type][1], title: 'Ícone da aba', onclick: e => openEmojiPicker(e.currentTarget, em => { view.icon = em; rr(); }) });
      el.append(h('div', { class: 'srow name' }, ic, name));
      el.append(h('div', { class: 'mlabel', text: 'Layout' }));
      const lay = h('div', { class: 'layouts' });
      for (const t of CREATABLE_VIEWS) lay.append(h('button', { class: 'lay' + (view.type === t ? ' on' : ''), onclick: () => { view.type = t; const nv = newViewObj(t, db); for (const k of ['group', 'calBy', 'tl', 'chart', 'cover', 'cardSize']) if (view[k] == null && nv[k] != null) view[k] = nv[k]; if (t !== 'table' && view.show.length === db.schema.length) view.show = nv.show; close(); rr(); } }, h('span', { text: VT[t][1] }), VT[t][0]));
      el.append(lay);
      el.append(h('div', { class: 'mlabel', text: 'Configurações' }));
      el.append(h('button', { class: 'mi', onclick: () => { close(); this.openProps(anchor); } }, h('span', { class: 'mic', text: '☰' }), 'Propriedades', h('span', { class: 'mk', text: (view.type === 'table' ? this.shown(view).length : view.show.length) + ' visíveis ›' })));
      el.append(h('button', { class: 'mi', onclick: () => { close(); this.openFilters(anchor); } }, h('span', { class: 'mic', text: '⧩' }), 'Filtro', h('span', { class: 'mk', text: countRules(view.filter) + ' ›' })));
      el.append(h('button', { class: 'mi', onclick: () => { close(); this.openSorts(anchor); } }, h('span', { class: 'mic', text: '⇅' }), 'Ordenar', h('span', { class: 'mk', text: (view.sort || []).length + ' ›' })));
      if (['table', 'board', 'list', 'gallery', 'timeline'].includes(view.type)) {
        const gopts = [['', 'Nenhum'], ...props.filter(groupable).map(p => [p.id, p.name])];
        el.append(sel('Agrupar por', view.group && view.group.prop, gopts, v => { if (!v) { if (view.type === 'board') return; delete view.group; } else view.group = Object.assign(view.group || {}, { prop: v, hidden: [] }); rr(); close(); this.openSettings(anchor); }));
        if (view.group && view.group.prop) {
          const gp = props.find(p => p.id === view.group.prop);
          if (gp && gp.type === 'status') el.append(sel('Agrupar status por', view.group.byGroup ? 'g' : 'o', [['o', 'Opção'], ['g', 'Grupo (A fazer/Em andamento/Concluído)']], v => { view.group.byGroup = v === 'g'; rr(); }));
          if (gp && kindOf(gp, null) === 'date' || gp && gp.type === 'date') el.append(sel('Datas por', view.group.dateBy || 'relative', Object.entries(DATE_GROUPS), v => { view.group.dateBy = v; rr(); }));
          if (gp && !OPTY.has(gp.type)) el.append(sel('Ordem dos grupos', view.group.sort || 'asc', [['asc', 'Crescente'], ['desc', 'Decrescente']], v => { view.group.sort = v; rr(); }));
          el.append(chk('Ocultar grupos vazios', view.group.hideEmpty, v => { view.group.hideEmpty = v; rr(); }));
        }
      }
      if (view.type === 'board') {
        el.append(sel('Subagrupar por', view.subGroup && view.subGroup.prop, [['', 'Nenhum'], ...props.filter(groupable).filter(p => !view.group || p.id !== view.group.prop).map(p => [p.id, p.name])], v => { if (!v) delete view.subGroup; else view.subGroup = { prop: v }; rr(); }));
        el.append(chk('Colorir colunas', view.colorCols !== false, v => { view.colorCols = v; rr(); }));
      }
      if (view.type === 'board' || view.type === 'gallery') {
        const fileProps = props.filter(p => p.type === 'files').map(p => ['prop:' + p.id, p.name]);
        el.append(sel('Prévia do cartão', view.cover || (view.type === 'gallery' ? 'page_content' : 'none'), [['none', 'Nenhuma'], ['page_cover', 'Capa da página'], ['page_content', 'Conteúdo da página'], ...fileProps], v => { view.cover = v; rr(); }));
        el.append(sel('Tamanho do cartão', view.cardSize || 'medium', [['small', 'Pequeno'], ['medium', 'Médio'], ['large', 'Grande']], v => { view.cardSize = v; rr(); }));
        el.append(sel('Ajuste da imagem', view.coverFit || 'cover', [['cover', 'Preencher'], ['contain', 'Caber inteira']], v => { view.coverFit = v; rr(); }));
        if (view.type === 'board') el.append(sel('Layout do cartão', view.cardLayout || 'default', [['default', 'Padrão'], ['compact', 'Compacto']], v => { view.cardLayout = v; rr(); }));
        el.append(chk('Quebrar texto das propriedades', view.wrapProps, v => { view.wrapProps = v; rr(); }));
      }
      if (['table', 'list', 'board', 'gallery'].includes(view.type)) {
        const selfRels = props.filter(p => p.type === 'relation' && p.target === db.id && (!db.sub || p.id !== db.sub.parent));
        el.append(sel('Subitens', db.sub ? 'on' : '', [['', 'Desligados'], ...(db.sub ? [['on', 'Ligados (' + ((props.find(p => p.id === db.sub.parent) || {}).name || '?') + ')']] : [['new', 'Ligar (cria “Item pai” e “Subitens”)']]), ...selfRels.map(p => ['use:' + p.id, 'Usar “' + p.name + '” como item pai']), ...(db.sub ? [['off', 'Desligar subitens']] : [])], v => { if (v === 'new') enableSubItems(db); else if (v.startsWith('use:')) enableSubItems(db, v.slice(4)); else if (v === 'off') delete db.sub; rr(); close(); this.openSettings(anchor); }));
        if (db.sub) el.append(sel('Mostrar subitens', view.subMode || 'nested', view.type === 'board' || view.type === 'gallery' ? [['nested', 'Dentro do cartão do item pai'], ['flat', 'Como cartões separados']] : [['nested', 'Aninhados no item pai'], ['parents', 'Só itens pai'], ['flat', 'Lista plana']], v => { view.subMode = v; rr(); }));
      }
      if (view.type === 'feed') el.append(chk('Mostrar a página inteira', view.feedFull, v => { view.feedFull = v; rr(); }));
      if (view.type === 'table') {
        el.append(chk('Quebrar texto em todas as colunas', view.wrapAll, v => { view.wrapAll = v; rr(); }));
        el.append(sel('Congelar colunas', view.freeze || 0, [[0, 'Nenhuma'], [1, '1 coluna'], [2, '2 colunas'], [3, '3 colunas']], v => { view.freeze = +v; rr(); }));
      }
      if (view.type === 'calendar') {
        el.append(sel('Calendário por', view.calBy, props.filter(p => dateLike(p)).map(p => [p.id, p.name]), v => { view.calBy = v; rr(); }));
        el.append(sel('Semana começa', view.weekStart ?? +Settings.get('weekStart', 0), [[0, 'Domingo'], [1, 'Segunda-feira']], v => { view.weekStart = +v; rr(); }));
        el.append(chk('Mostrar fins de semana', view.weekends !== false, v => { view.weekends = v; rr(); }));
        el.append(chk('Mostrar propriedades nos eventos', view.calProps, v => { view.calProps = v; rr(); }));
      }
      if (view.type === 'timeline') {
        view.tl = view.tl || {};
        el.append(sel('Início', view.tl.start, props.filter(p => dateLike(p)).map(p => [p.id, p.name]), v => { view.tl.start = v; rr(); }));
        el.append(sel('Fim', view.tl.end || '', [['', 'Mesma propriedade (intervalo)'], ...props.filter(p => dateLike(p)).map(p => [p.id, p.name])], v => { view.tl.end = v || null; rr(); }));
        if (!db.deps) el.append(h('button', { class: 'mi', onclick: () => { enableDeps(db); rr(); close(); this.openSettings(anchor); } }, h('span', { class: 'mic', text: '⇢' }), 'Ligar dependências'));
        else {
          el.append(sel('Ao mover uma tarefa', db.deps.shift === 'auto' || !db.deps.shift ? 'flex' : db.deps.shift, [['flex', 'Adiar as dependentes só se encostarem'], ['strict', 'Mover as dependentes junto (mantém o intervalo)'], ['none', 'Não mexer nas outras']], v => { db.deps.shift = v; Store.touch(db); }));
          el.append(chk('Mostrar setas de dependência', view.tl.arrows !== false, v => { view.tl.arrows = v; rr(); }));
          el.append(h('button', { class: 'mi', onclick: () => { delete db.deps; rr(); close(); } }, h('span', { class: 'mic', text: '✕' }), 'Desligar dependências'));
        }
      }
      if (view.type === 'chart') {
        const c = view.chart = view.chart || { type: 'column', agg: 'count_all' };
        el.append(sel('Tipo', c.type, [['column', 'Colunas'], ['bar', 'Barras horizontais'], ['line', 'Linha'], ['donut', 'Rosca'], ['number', 'Número']], v => { c.type = v; rr(); }));
        if (c.type !== 'number') el.append(sel('Eixo X', c.x || '', [['', '—'], ...props.filter(groupable).map(p => [p.id, p.name])], v => { c.x = v || null; rr(); }));
        const xp = props.find(p => p.id === c.x);
        if (xp && dateLike(xp)) el.append(sel('Datas por', c.dateBy || 'month', [['day', 'Dia'], ['week', 'Semana'], ['month', 'Mês'], ['year', 'Ano']], v => { c.dateBy = v; rr(); }));
        el.append(sel('Valor (eixo Y)', c.agg === 'count_all' || !c.aggProp ? 'count' : c.agg + ':' + c.aggProp, [['count', 'Contagem de itens'], ...props.filter(p => ['number', 'formula', 'rollup', 'unique_id'].includes(p.type)).flatMap(p => ['sum', 'average', 'median', 'min', 'max'].map(f => [f + ':' + p.id, AGG[f] + ' de ' + p.name]))], v => { if (v === 'count') { c.agg = 'count_all'; c.aggProp = null; } else { const [f, id] = v.split(':'); c.agg = f; c.aggProp = id; } rr(); }));
        if (c.type === 'column' || c.type === 'bar') el.append(sel('Empilhar por', c.stack || '', [['', 'Nada'], ...props.filter(p => groupable(p) && p.id !== c.x).map(p => [p.id, p.name])], v => { c.stack = v || null; rr(); }));
        el.append(sel('Cor', c.color || 'auto', [['auto', 'Automática (cores das opções)'], ['colorful', 'Colorida'], ['blue', 'Azul'], ['green', 'Verde'], ['purple', 'Roxo'], ['orange', 'Laranja'], ['red', 'Vermelho'], ['gray', 'Cinza']], v => { c.color = v; rr(); }));
        el.append(sel('Altura', c.height || 'medium', [['small', 'Pequena'], ['medium', 'Média'], ['large', 'Grande'], ['extra_large', 'Extra grande']], v => { c.height = v; rr(); }));
        el.append(sel('Ordenar', c.sort || 'x_asc', [['x_asc', 'Eixo X crescente'], ['x_desc', 'Eixo X decrescente'], ['y_desc', 'Maior valor primeiro'], ['y_asc', 'Menor valor primeiro']], v => { c.sort = v; rr(); }));
        el.append(chk('Mostrar grupos vazios', c.showEmpty, v => { c.showEmpty = v; rr(); }));
        const cap = h('input', { type: 'text', placeholder: 'Legenda do gráfico' }); cap.value = c.caption || ''; cap.addEventListener('change', () => { c.caption = cap.value; rr(); });
        el.append(h('label', { class: 'srow' }, h('span', { text: 'Legenda' }), cap));
      }
      if (view.type === 'form') {
        const ft = h('input', { type: 'text', placeholder: 'Título do formulário' }); ft.value = view.formTitle || ''; ft.addEventListener('change', () => { view.formTitle = ft.value; rr(); });
        const fd = h('input', { type: 'text', placeholder: 'Descrição' }); fd.value = view.formDesc || ''; fd.addEventListener('change', () => { view.formDesc = fd.value; rr(); });
        el.append(h('label', { class: 'srow' }, h('span', { text: 'Título' }), ft), h('label', { class: 'srow' }, h('span', { text: 'Descrição' }), fd));
      }
      if (view.type !== 'form' && view.type !== 'chart') {
        el.append(sel('Abrir páginas em', view.openIn || 'side', [['side', 'Painel lateral'], ['center', 'Janela central'], ['full', 'Página inteira']], v => { view.openIn = v; this.save(); }));
        el.append(sel('Carregar', view.limit || 100, [[10, '10 itens'], [25, '25 itens'], [50, '50 itens'], [100, '100 itens'], [500, '500 itens']], v => { view.limit = +v; rr(); }));
      }
      el.append(h('div', { class: 'msep' }));
      el.append(h('button', { class: 'mi', onclick: () => { close(); openAutomations(db, () => this.render()); } }, h('span', { class: 'mic', text: '⚡' }), 'Automações', h('span', { class: 'mk', text: String((db.automations || []).length) })));
      el.append(h('button', { class: 'mi', onclick: () => { close(); mergeCsvInto(db, () => this.render()); } }, h('span', { class: 'mic', text: '⇡' }), 'Mesclar com CSV'));
      el.append(h('button', { class: 'mi', onclick: () => { close(); db.locked = true; Store.touch(db); rr(); toast('Banco de dados bloqueado'); } }, h('span', { class: 'mic', text: '🔒︎' }), 'Bloquear banco de dados'));
      el.append(h('button', { class: 'mi', onclick: () => { close(); const nv = Object.assign(clone(view), { id: uid(6), name: (view.name || '') + ' (cópia)' }); this.views.splice(this.views.indexOf(view) + 1, 0, nv); this.viewId = nv.id; setViewPref(this.prefKey, nv.id); rr(); } }, h('span', { class: 'mic', text: '⧉' }), 'Duplicar visualização'));
      el.append(h('button', { class: 'mi', onclick: () => { close(); saveDownload(safeName(db.title || 'banco') + '.csv', dbToCsv(db, view)); } }, h('span', { class: 'mic', text: '⇣' }), 'Exportar CSV'));
      if (!this.opts.full) el.append(h('button', { class: 'mi', onclick: () => { close(); go(db.id); } }, h('span', { class: 'mic', text: '⤢' }), 'Abrir como página inteira'));
      if (this.views.length > 1) el.append(h('button', { class: 'mi danger', onclick: () => { close(); const vs = this.views; vs.splice(vs.indexOf(view), 1); this.viewId = null; rr(); } }, h('span', { class: 'mic', text: '🗑︎' }), 'Excluir visualização'));
    }, { cls: 'wide', alignRight: true });
  }
  openProps(anchor) {
    const db = this.db, view = this.view;
    openPop(anchor, (el, close) => {
      const draw = () => {
        el.innerHTML = '';
        el.append(h('div', { class: 'mlabel', text: view.type === 'table' ? 'Propriedades (arraste para reordenar)' : view.type === 'form' ? 'Perguntas do formulário' : 'Mostrar no cartão (arraste para reordenar)' }));
        const order = [...view.show.map(id => db.schema.find(p => p.id === id)).filter(Boolean), ...db.schema.filter(p => !view.show.includes(p.id))];
        for (const p of order) {
          if (p.type === 'title' && view.type !== 'table') continue;
          const on = view.show.includes(p.id) || p.type === 'title';
          const row = h('div', { class: 'mi prow2', draggable: on ? 'true' : 'false' }, h('span', { class: 'grip', text: on ? '⋮⋮' : '' }), propIcon(p), h('span', { text: p.name, style: { flex: '1' } }));
          const eye = h('button', { class: 'x', text: on ? '👁︎' : '—', title: on ? 'Ocultar' : 'Mostrar', 'aria-label': (on ? 'Ocultar ' : 'Mostrar ') + p.name, style: { color: on ? 'var(--ink)' : 'var(--faint)' } });
          eye.addEventListener('click', e => { e.stopPropagation(); if (p.type === 'title') return; view.show = on ? view.show.filter(x => x !== p.id) : [...view.show, p.id]; this.save(); this.renderBody(); draw(); });
          const edit = h('button', { class: 'x', text: '⋯', 'aria-label': 'Editar ' + p.name });
          edit.addEventListener('click', e => { e.stopPropagation(); propMenu(edit, db, p, () => { this.touchRender(); }); });
          row.append(eye, edit);
          row.addEventListener('dragstart', e => e.dataTransfer.setData('text/x-prop', p.id));
          row.addEventListener('dragover', e => { if (on) e.preventDefault(); });
          row.addEventListener('drop', e => { e.preventDefault(); const id = e.dataTransfer.getData('text/x-prop'); if (!id || id === p.id) return; const s = view.show.filter(x => x !== id); s.splice(s.indexOf(p.id), 0, id); view.show = s; this.save(); this.renderBody(); draw(); });
          el.append(row);
        }
        el.append(h('div', { class: 'msep' }),
          h('button', { class: 'mi', onclick: () => { view.show = db.schema.filter(p => view.type === 'table' || p.type !== 'title').map(p => p.id); this.save(); this.renderBody(); draw(); } }, h('span', { class: 'mic', text: '👁︎' }), 'Mostrar todas'),
          h('button', { class: 'mi', onclick: () => { view.show = view.type === 'table' ? [db.schema.find(p => p.type === 'title').id] : []; this.save(); this.renderBody(); draw(); } }, h('span', { class: 'mic', text: '◌' }), 'Ocultar todas'),
          h('button', { class: 'mi', onclick: () => { close(); addPropMenu(anchor, db, () => this.touchRender(), view); } }, h('span', { class: 'mic', text: '＋' }), 'Nova propriedade'));
      };
      draw();
    }, { alignRight: true });
  }
  openFilters(anchor, addNew) {
    anchor = anchor && anchor.isConnected ? anchor : this.root.querySelector('.db-tools .tb') || this.root;
    const db = this.db, view = this.view; const f = view.filter;
    if (addNew) f.items.push({ prop: db.schema[0].id, op: defaultOp(db, db.schema[0]), value: '' });
    openPop(anchor, (el) => {
      const apply = () => { this.save(); this.renderBody(); this.updateBar(); };
      const draw = () => {
        el.innerHTML = '';
        const groupUI = (grp, depth) => {
          const box = h('div', { class: 'fgroup' + (depth ? ' nested' : '') });
          if (!grp.items.length) box.append(h('div', { class: 'mlabel', text: depth ? 'Grupo vazio' : 'Nenhum filtro nesta visualização' }));
          grp.items.forEach((it, i) => {
            const conj = i === 0 ? h('span', { class: 'conj', text: 'Onde' }) : i === 1 ? h('select', { class: 'conj', 'aria-label': 'E/Ou', onchange: e => { grp.op = e.target.value; apply(); draw(); } }, h('option', { value: 'and', text: 'E', selected: grp.op !== 'or' }), h('option', { value: 'or', text: 'Ou', selected: grp.op === 'or' })) : h('span', { class: 'conj', text: grp.op === 'or' ? 'Ou' : 'E' });
            const del = h('button', { class: 'x', text: '✕', 'aria-label': 'Remover', onclick: () => { grp.items.splice(i, 1); apply(); draw(); } });
            if (it.items) { box.append(h('div', { class: 'frow2' }, conj, groupUI(it, depth + 1), del)); return; }
            box.append(h('div', { class: 'frow2' }, conj, ...this.ruleControls(it, apply, draw), del));
          });
          const add = h('div', { class: 'fadd' }, h('button', { class: 'mi', onclick: () => { grp.items.push({ prop: db.schema[0].id, op: defaultOp(db, db.schema[0]), value: '' }); apply(); draw(); } }, h('span', { class: 'mic', text: '＋' }), 'Adicionar regra'));
          if (!depth) add.append(h('button', { class: 'mi', onclick: () => { grp.items.push({ op: 'and', items: [{ prop: db.schema[0].id, op: defaultOp(db, db.schema[0]), value: '' }] }); apply(); draw(); } }, h('span', { class: 'mic', text: '⊞' }), 'Adicionar grupo de regras'));
          if (!depth && grp.items.length) add.append(h('button', { class: 'mi danger', onclick: () => { grp.items = []; apply(); draw(); } }, h('span', { class: 'mic', text: '🗑︎' }), 'Remover todos'));
          box.append(add);
          return box;
        };
        el.append(groupUI(f, 0));
      };
      draw();
    }, { cls: 'wide filters' });
  }
  ruleControls(it, apply, redraw) {
    const db = this.db;
    const prop = db.schema.find(p => p.id === it.prop) || db.schema[0];
    const kind = filterKind(prop);
    const ps = h('select', { 'aria-label': 'Propriedade' }, ...db.schema.map(p => h('option', { value: p.id, text: p.name, selected: p.id === prop.id })));
    ps.addEventListener('change', () => { it.prop = ps.value; const np = db.schema.find(p => p.id === it.prop); it.op = defaultOp(db, np); it.value = ''; apply(); redraw(); });
    const os = h('select', { 'aria-label': 'Condição' }, ...opsFor(kind).map(o => h('option', { value: o, text: OPS[o], selected: o === it.op })));
    os.addEventListener('change', () => { it.op = os.value; if (it.op === 'within') it.value = 'this_week'; apply(); redraw(); });
    let vi = h('span');
    if (!NOVAL.has(it.op)) {
      if (kind === 'select' || (kind === 'multi' && OPTY.has(prop.type))) {
        vi = h('select', { 'aria-label': 'Valor' }, h('option', { value: '', text: '—' }));
        if (prop.type === 'status') for (const [g, gn] of STATUS_GROUPS) vi.append(h('option', { value: 'group:' + g, text: 'Grupo: ' + gn, selected: it.value === 'group:' + g }));
        for (const o of prop.options || []) vi.append(h('option', { value: o.name, text: o.name, selected: o.name === it.value }));
        vi.addEventListener('change', () => { it.value = vi.value; apply(); });
      } else if (kind === 'relation') {
        const t = Store.get(prop.target); vi = h('select', { 'aria-label': 'Valor' }, h('option', { value: '', text: '—' }), ...(t ? Store.rows(t.id) : []).slice(0, 300).map(r => h('option', { value: r.id, text: r.title || 'Sem título', selected: r.id === it.value })));
        vi.addEventListener('change', () => { it.value = vi.value; apply(); });
      } else if (kind === 'date') {
        if (it.op === 'within') { vi = h('select', { 'aria-label': 'Período' }, ...Object.entries(WITHIN).map(([k, n]) => h('option', { value: k, text: n, selected: it.value === k }))); vi.addEventListener('change', () => { it.value = vi.value; apply(); }); }
        else {
          const mode = h('select', { 'aria-label': 'Tipo de data' }, h('option', { value: 'exact', text: 'data exata', selected: !String(it.value).startsWith('@') }), ...Object.entries(RELDATES).map(([k, n]) => h('option', { value: k, text: n, selected: it.value === k })));
          const di = h('input', { type: 'date', 'aria-label': 'Data' }); di.value = String(it.value).startsWith('@') ? '' : (it.value || ''); di.hidden = String(it.value).startsWith('@');
          mode.addEventListener('change', () => { if (mode.value === 'exact') { it.value = di.value; di.hidden = false; } else { it.value = mode.value; di.hidden = true; } apply(); });
          di.addEventListener('change', () => { it.value = di.value; apply(); });
          vi = h('span', { class: 'dpair' }, mode, di);
        }
      } else {
        vi = h('input', { type: 'text', placeholder: 'Valor', 'aria-label': 'Valor', list: kind === 'person' ? 'dl-people' : null }); vi.value = it.value || '';
        vi.addEventListener('input', debounce(() => { it.value = vi.value; apply(); }, 250));
        if (kind === 'person' && !$('#dl-people')) document.body.append(h('datalist', { id: 'dl-people' }, ...['Você', ...allPeople()].map(n => h('option', { value: n }))));
      }
    }
    return [ps, os, vi];
  }
  ruleEditor(anchor, it, grp) {
    openPop(anchor, (el, close) => {
      const apply = () => { this.save(); this.renderBody(); this.updateBar(); };
      const draw = () => { el.innerHTML = ''; el.append(h('div', { class: 'frow2' }, ...this.ruleControls(it, apply, draw)), h('button', { class: 'mi danger', onclick: () => { grp.items.splice(grp.items.indexOf(it), 1); close(); this.save(); this.render(); } }, h('span', { class: 'mic', text: '🗑︎' }), 'Remover filtro')); };
      draw();
    }, { cls: 'wide filters', onClose: () => this.updateBar() });
  }
  updateBar() {
    const w = this.root.querySelector('.dbw'); if (!w) return;
    const old = w.querySelector('.chips'); const nb = this.chipsBar(this.view); if (old) old.replaceWith(nb);
    const v = this.view;
    for (const b of this.root.querySelectorAll('.db-tools .tb')) {
      const l = b.querySelector('.lbl'); if (!l) continue;
      if (/Filtro/.test(l.textContent)) { const n = countRules(v.filter); l.textContent = n ? ` Filtro (${n})` : ' Filtro'; b.classList.toggle('active', !!n); }
      if (/Ordenar/.test(l.textContent)) { const n = (v.sort || []).length; l.textContent = n ? ` Ordenar (${n})` : ' Ordenar'; b.classList.toggle('active', !!n); }
    }
  }
  openSorts(anchor) {
    const db = this.db, view = this.view;
    openPop(anchor, (el) => {
      const apply = () => { this.save(); this.renderBody(); this.updateBar(); };
      const draw = () => {
        el.innerHTML = '';
        if (!view.sort.length) el.append(h('div', { class: 'mlabel', text: 'Sem ordenação (ordem manual)' }));
        view.sort.forEach((s, i) => {
          const ps = h('select', { 'aria-label': 'Propriedade' }, ...db.schema.map(p => h('option', { value: p.id, text: p.name, selected: p.id === s.prop })));
          ps.addEventListener('change', () => { s.prop = ps.value; apply(); });
          const ds = h('select', { 'aria-label': 'Direção' }, h('option', { value: 'asc', text: 'Crescente', selected: s.dir !== 'desc' }), h('option', { value: 'desc', text: 'Decrescente', selected: s.dir === 'desc' }));
          ds.addEventListener('change', () => { s.dir = ds.value; apply(); });
          el.append(h('div', { class: 'row' }, ps, ds, h('button', { class: 'x', text: '✕', 'aria-label': 'Remover ordenação', onclick: () => { view.sort.splice(i, 1); apply(); draw(); } })));
        });
        el.append(h('button', { class: 'mi', onclick: () => { view.sort.push({ prop: db.schema[0].id, dir: 'asc' }); apply(); draw(); } }, h('span', { class: 'mic', text: '＋' }), 'Adicionar ordenação'));
        if (view.sort.length) el.append(h('button', { class: 'mi danger', onclick: () => { view.sort = []; apply(); draw(); } }, h('span', { class: 'mic', text: '🗑︎' }), 'Remover ordenação'));
      };
      draw();
    }, { cls: 'wide' });
  }
}
function countRules(f) { if (!f || !f.items) return 0; return f.items.reduce((a, x) => a + (x.items ? countRules(x) : 1), 0); }
function isActiveRule(it) { return NOVAL.has(it.op) || (it.value !== '' && it.value != null); }
function ruleSummary(db, it) {
  if (NOVAL.has(it.op)) return OPS[it.op];
  if (it.value === '' || it.value == null) return 'Todos';
  let v = it.value;
  if (String(v).startsWith('group:')) v = (STATUS_GROUPS.find(g => g[0] === String(v).slice(6)) || [0, v])[1];
  else if (RELDATES[v]) v = RELDATES[v]; else if (WITHIN[v]) v = WITHIN[v];
  else if (Store.get(v) && /^[a-z0-9]{10,}$/.test(v)) v = Store.get(v).title || 'Sem título';
  else if (/^\d{4}-\d{2}-\d{2}$/.test(v)) v = fmtDay(v);
  return OPS[it.op] + ' ' + v;
}
function dateLike(p, rows) { if (['date', 'created_time', 'edited_time'].includes(p.type)) return true; if (p.type === 'formula' || p.type === 'rollup') { const rs = rows || Store.rows(dbOfProp(p) || '').slice(0, 10); return rs.some(r => { const v = valueOf(r, p); return v && typeof v === 'object' && v.s; }); } return false; }
function niceMax(v) { const e = Math.pow(10, Math.floor(Math.log10(v))); const m = v / e; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * e; }
const CHART_SEQ = ['blue', 'green', 'orange', 'purple', 'pink', 'red', 'yellow', 'brown', 'gray'];
function chartColor(c, prop, key, i = 0) {
  const col = c && c.color || 'auto';
  if (col === 'auto' && prop && OPTY.has(prop.type)) { const o = optOf(prop, key); if (o && o.color && o.color !== 'default') return `var(--c-${o.color})`; return 'var(--c-gray)'; }
  if (col === 'colorful' || (col === 'auto' && prop)) return `var(--c-${CHART_SEQ[i % CHART_SEQ.length]})`;
  if (col === 'auto') return 'var(--acc)';
  return `var(--c-${col})`;
}

/* ---------- subitens, dependências, feed, CSV, bloqueio ---------- */
function enableSubItems(db, existing) {
  if (existing) { const p = db.schema.find(x => x.id === existing); if (!p) return; db.sub = { parent: p.id, children: p.dual || null }; Store.touch(db); return; }
  const par = { id: uid(6), name: 'Item pai', type: 'relation', target: db.id, limit: 1 };
  const kids = { id: uid(6), name: 'Subitens', type: 'relation', target: db.id };
  par.dual = kids.id; kids.dual = par.id;
  db.schema.push(par, kids); db.sub = { parent: par.id, children: kids.id };
  Store.touch(db);
}
function enableDeps(db) {
  const a = { id: uid(6), name: 'Bloqueado por', type: 'relation', target: db.id };
  const b = { id: uid(6), name: 'Bloqueando', type: 'relation', target: db.id };
  a.dual = b.id; b.dual = a.id; db.schema.push(a, b); db.deps = { blockedBy: a.id, blocking: b.id, shift: 'auto' };
  Store.touch(db);
}
function mergeCsvInto(db, after) { pickFile('.csv,text/csv', f => mergeCsvFileInto(db, f, after)); }
async function mergeCsvFileInto(db, f, after) {
  {
    try {
      const rows = parseCSV(await f.text()); if (rows.length < 2) { toast('O CSV está vazio.'); return; }
      normalizeDb(db);
      const head = rows[0].map(x => String(x).trim()); const body = rows.slice(1).filter(r => r.some(c => String(c).trim()));
      const tp = db.schema.find(p => p.type === 'title');
      let ti = head.findIndex(n => norm(n) === norm(tp.name)); if (ti < 0) ti = 0;
      let added = 0;
      const map = head.map((n, i) => {
        if (i === ti) return tp;
        let p = db.schema.find(x => norm(x.name) === norm(n));
        if (!p) { const inf = inferType(n, body.map(r => String(r[i] || ''))); p = { id: uid(6), name: n || 'Coluna ' + (i + 1), type: inf.type === 'relation' ? 'text' : inf.type }; if (inf.format) p.format = inf.format; if (inf.dayFirst === false) p._dayFirst = false; if (OPTY.has(p.type)) p.options = []; db.schema.push(p); added++; for (const v of db.views) if (v.type === 'table' && v.show) v.show.push(p.id); }
        return p;
      });
      const now = Date.now(); const list = [];
      body.forEach((r, k) => {
        const o = { id: uid(), parent: db.id, kind: 'page', title: String(r[ti] || '').trim(), props: {}, blocks: [], createdAt: now, updatedAt: now, order: now + k };
        map.forEach((p, i) => {
          if (i === ti || READONLY.has(p.type) || p.type === 'relation' || p.type === 'files') return;
          const raw = String(r[i] ?? '').trim(); if (!raw) return;
          let v = p.type === 'person' ? raw.split(/\s*,\s*/) : convertVal(p, raw);
          if (v == null || v === '' || (Array.isArray(v) && !v.length)) return;
          if (OPTY.has(p.type)) for (const nm of [].concat(v)) if (!optOf(p, nm)) { p.options = p.options || []; p.options.push({ name: nm, color: randColor(p), group: p.type === 'status' ? guessStatusGroup(nm) : undefined }); }
          o.props[p.id] = v;
        });
        list.push(o);
      });
      for (const p of db.schema) delete p._dayFirst;
      for (const p of db.schema) if (p.type === 'unique_id') { let n = Math.max(p.next || 1, 1 + Math.max(0, ...Store.rows(db.id, true).map(r => +(r.props && r.props[p.id]) || 0))); for (const o of list) o.props[p.id] = n++; p.next = n; }
      Store.touch(db); await Store.putMany(list); bumpValues(); after && after();
      toast(list.length + (list.length === 1 ? ' linha adicionada' : ' linhas adicionadas') + (added ? ' · ' + added + ' propriedades novas' : ''));
    } catch (e) { console.error(e); toast('Não consegui ler o CSV: ' + (e.message || e)); }
  }
}
Object.assign(DBView.prototype, {
  subTree(rows) {
    const db = this.db, view = this.view; const s = db.sub;
    if (!s || (view.subMode || 'nested') === 'flat' || !['table', 'list', 'board', 'gallery'].includes(view.type)) return null;
    const pp = db.schema.find(p => p.id === s.parent); if (!pp) return null;
    const ids = new Set(rows.map(r => r.id)); const kids = new Map(); const parentOf = new Map();
    for (const r of rows) { const p = (valueOf(r, pp) || [])[0]; if (p && p !== r.id && ids.has(p)) { parentOf.set(r.id, p); if (!kids.has(p)) kids.set(p, []); kids.get(p).push(r); } }
    const reach = (id) => { const g = new Set(); let c = id; while (parentOf.has(c)) { if (g.has(c)) return false; g.add(c); c = parentOf.get(c); } return true; };
    const roots = rows.filter(r => !parentOf.has(r.id) || !reach(r.id));
    const list = [], depth = new Map();
    if (view.subMode === 'parents' || view.type === 'board' || view.type === 'gallery') { for (const r of roots) { list.push(r); depth.set(r.id, 0); } return { list, depth, kids, pp, flatKids: true, cards: view.type === 'board' || view.type === 'gallery' }; }
    const seen = new Set();
    const walk = (r, d) => { if (seen.has(r.id)) return; seen.add(r.id); list.push(r); depth.set(r.id, d); if (this.subOpen.has(r.id)) for (const k of kids.get(r.id) || []) walk(k, d + 1); };
    for (const r of roots) walk(r, 0);
    return { list, depth, kids, pp };
  },
  subBits(r, tree) {
    const d = tree.depth.get(r.id) || 0; const n = (tree.kids.get(r.id) || []).length; const open = this.subOpen.has(r.id);
    const out = [];
    if (d) out.push(h('span', { class: 'subpad', style: { width: d * 18 + 'px' } }));
    if (tree.flatKids) { if (n) out.push(h('span', { class: 'subn', text: n + ' subitens' })); return out; }
    out.push(n ? h('button', { class: 'subtw' + (open ? ' open' : ''), text: '▶', 'aria-label': open ? 'Recolher subitens' : 'Mostrar ' + n + ' subitens', title: n + (n === 1 ? ' subitem' : ' subitens'), onclick: e => { e.stopPropagation(); if (open) this.subOpen.delete(r.id); else this.subOpen.add(r.id); this.renderBody(); } }) : h('span', { class: 'subtw empty' }));
    return out;
  },
  addSub(r, tree) {
    const db = this.db; const child = newRow(db, this.view, {});
    setRelation(child, tree.pp, [r.id], this); this.subOpen.add(r.id); this.render();
    const tt = this.root.querySelector(`tr[data-id="${child.id}"] .tt`); if (tt) setCaret(tt); else this.open(child.id);
  },
  feed(body, rows) {
    const shown = this.shown(this.view); const { rows: lr, more } = this.limitRows(rows);
    const f = h('div', { class: 'feed' });
    for (const r of lr) {
      const card = h('article', { class: 'fcard' });
      card.append(h('div', { class: 'fhead' }, h('span', { class: 'li', html: iconHtml(r) }), h('h3', { text: r.title || 'Sem título' }), h('span', { class: 'mut', text: relStamp(r.updatedAt || r.createdAt || Date.now()) })));
      const pl = h('div', { class: 'lp' }); for (const p of shown) { const v = valueOf(r, p); if (isEmptyV(v) && p.type !== 'checkbox') continue; pl.append(propValueNode(this.db, r, p)); }
      if (pl.children.length) card.append(pl);
      if ((r.blocks || []).length) card.append(blocksPreview(r.blocks, this.view.feedFull ? 400 : 12));
      card.addEventListener('click', e => { if (e.target.closest('a,input,.pbtn,button')) return; this.open(r.id); });
      f.append(card);
    }
    if (!rows.length) f.append(h('div', { class: 'v-empty', text: this.query || countRules(this.view.filter) ? 'Nada corresponde aos filtros.' : 'Nenhum item ainda.' }));
    body.append(f, this.moreBtn(more) || '', h('button', { class: 'newrow', onclick: () => this.addRow() }, '＋ Nova página'));
  },
  shiftDeps(r0, sp, ep, delta) {
    const db = this.db; const d = db.deps; if (!d || d.shift === 'none') return;
    if (d.shift === 'strict' && delta) return this.shiftDepsStrict(r0, sp, ep, delta);
    const bp = db.schema.find(p => p.id === d.blockedBy); if (!bp || sp.type !== 'date') return;
    const endOf = (r) => { const a = valueOf(r, sp); if (!a || !a.s) return null; let e = (a.e || a.s).slice(0, 10); if (ep) { const b = valueOf(r, ep); if (b && b.s) e = (b.e || b.s).slice(0, 10); } return e; };
    const startOf = (r) => { const a = valueOf(r, sp); return a && a.s ? a.s.slice(0, 10) : null; };
    const add = (s, k) => { const x = parseYmd(s.slice(0, 10)); x.setDate(x.getDate() + k); return ymd(x) + s.slice(10); };
    const shiftRow = (r, k) => { const a = Object.assign({}, valueOf(r, sp)); a.s = add(a.s, k); if (a.e) a.e = add(a.e, k); setVal(r, sp, a); if (ep) { const b = valueOf(r, ep); if (b && b.s) { const bb = Object.assign({}, b); bb.s = add(bb.s, k); if (bb.e) bb.e = add(bb.e, k); setVal(r, ep, bb); } } touchRow(r, this); };
    const queue = [r0]; const seen = new Set([r0.id]); let n = 0;
    while (queue.length && n < 500) {
      const cur = queue.shift(); const e = endOf(cur); if (!e) continue;
      for (const k of Store.rows(db.id)) {
        if (seen.has(k.id) || !(valueOf(k, bp) || []).includes(cur.id)) continue;
        const s = startOf(k); if (!s || s > e) continue;
        shiftRow(k, Math.round((parseYmd(e) - parseYmd(s)) / 864e5) + 1); seen.add(k.id); queue.push(k); n++;
      }
    }
    if (n) toast(n + (n === 1 ? ' tarefa dependente foi adiada' : ' tarefas dependentes foram adiadas'));
  },
  drawDeps(canvas, barEls, rows) {
    const db = this.db; const bp = db.schema.find(p => p.id === db.deps.blockedBy); if (!bp || !canvas.isConnected) return;
    const cr = canvas.getBoundingClientRect();
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'tldeps'); svg.setAttribute('width', canvas.scrollWidth); svg.setAttribute('height', canvas.scrollHeight);
    let out = '<defs><marker id="tlarr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0L8,4L0,8z" fill="currentColor"/></marker></defs>';
    for (const r of rows) {
      const to = barEls.get(r.id); if (!to) continue;
      for (const bid of valueOf(r, bp) || []) {
        const from = barEls.get(bid); if (!from) continue;
        const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
        const x1 = a.right - cr.left, y1 = a.top + a.height / 2 - cr.top, x2 = b.left - cr.left, y2 = b.top + b.height / 2 - cr.top;
        const bad = x2 < x1 - 1;
        const d = x2 >= x1 + 24 ? `M${x1},${y1} H${x1 + 12} V${y2} H${x2 - 1}` : `M${x1},${y1} H${x1 + 8} V${(y1 + y2) / 2} H${x2 - 12} V${y2} H${x2 - 1}`;
        out += `<path d="${d}" class="${bad ? 'bad' : ''}" marker-end="url(#tlarr)"/>`;
      }
    }
    svg.innerHTML = out; canvas.append(svg);
  },
  depDrag(ev, src, canvas) {
    const db = this.db; const bp = db.schema.find(p => p.id === db.deps.blockedBy); if (!bp) return;
    const line = h('div', { class: 'deplink' }); document.body.append(line);
    const x0 = ev.clientX, y0 = ev.clientY;
    const mv = e => { const dx = e.clientX - x0, dy = e.clientY - y0; const len = Math.hypot(dx, dy); Object.assign(line.style, { left: x0 + 'px', top: y0 + 'px', width: len + 'px', transform: `rotate(${Math.atan2(dy, dx)}rad)` }); };
    const up = e => {
      removeEventListener('mousemove', mv); removeEventListener('mouseup', up); line.remove();
      const el = document.elementFromPoint(e.clientX, e.clientY); const bar = el && el.closest && el.closest('.tlbar');
      const id = bar && bar.dataset.id; if (!id || id === src.id) return;
      const tgt = Store.get(id); if (!tgt) return;
      const cur = valueOf(tgt, bp) || []; if (cur.includes(src.id)) return;
      setRelation(tgt, bp, [...cur, src.id], this); toast('“' + (tgt.title || 'Sem título') + '” agora depende de “' + (src.title || 'Sem título') + '”'); this.shiftDepsFromView(src); this.renderBody();
    };
    addEventListener('mousemove', mv); addEventListener('mouseup', up);
  },
  shiftDepsStrict(r0, sp, ep, delta) {
    const db = this.db; const bp = db.schema.find(p => p.id === db.deps.blockedBy); if (!bp) return;
    const add = (s, k) => { const x = parseYmd(s.slice(0, 10)); x.setDate(x.getDate() + k); return ymd(x) + s.slice(10); };
    const queue = [r0]; const seen = new Set([r0.id]); let n = 0;
    while (queue.length && n < 500) {
      const cur = queue.shift();
      for (const k of Store.rows(db.id)) {
        if (seen.has(k.id) || !(valueOf(k, bp) || []).includes(cur.id)) continue;
        const a = valueOf(k, sp); if (!a || !a.s) continue;
        const na = Object.assign({}, a, { s: add(a.s, delta) }); if (a.e) na.e = add(a.e, delta); setVal(k, sp, na);
        if (ep) { const b = valueOf(k, ep); if (b && b.s) { const nb = Object.assign({}, b, { s: add(b.s, delta) }); if (b.e) nb.e = add(b.e, delta); setVal(k, ep, nb); } }
        touchRow(k, this); seen.add(k.id); queue.push(k); n++;
      }
    }
    if (n) toast(n + (n === 1 ? ' tarefa dependente foi movida junto' : ' tarefas dependentes foram movidas junto'));
  },
  subCard(r, tree) {
    const kids = tree.kids.get(r.id) || []; if (!kids.length) return null;
    const open = this.subOpen.has(r.id);
    const box = h('div', { class: 'subcard' });
    box.append(h('button', { class: 'subcard-t', onclick: e => { e.stopPropagation(); if (open) this.subOpen.delete(r.id); else this.subOpen.add(r.id); this.renderBody(); } }, h('span', { class: 'subtw' + (open ? ' open' : ''), text: '▶' }), kids.length + (kids.length === 1 ? ' subitem' : ' subitens')));
    if (open) {
      const st = this.db.schema.find(p => p.type === 'status') || this.db.schema.find(p => p.type === 'checkbox');
      for (const k of kids) {
        const v = st ? valueOf(k, st) : null; const done = st && (st.type === 'checkbox' ? !!v : (optOf(st, v) || {}).group === 'done');
        box.append(h('button', { class: 'subcard-i' + (done ? ' done' : ''), onclick: e => { e.stopPropagation(); this.open(k.id); } }, h('span', { class: 'li', html: iconHtml(k) }), h('span', { class: 'lt', text: k.title || 'Sem título' })));
      }
      box.append(h('button', { class: 'subcard-i add', text: '＋ Novo subitem', onclick: e => { e.stopPropagation(); this.addSub(r, tree); } }));
    }
    box.addEventListener('dragstart', e => e.stopPropagation());
    return box;
  },
  shiftDepsFromView(r) { const db = this.db, tl = this.view.tl || {}; const sp = db.schema.find(p => p.id === tl.start); const ep = tl.end && db.schema.find(p => p.id === tl.end); if (sp) this.shiftDeps(r, sp, ep); }
});
