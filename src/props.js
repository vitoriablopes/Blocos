/* Bloco — propriedades de bancos de dados: tipos, exibição, edição, filtros, ordenação, grupos */
'use strict';

const PT = {
  title: { label: 'Título', icon: 'Aa' }, text: { label: 'Texto', icon: '≡' }, number: { label: 'Número', icon: '#' },
  select: { label: 'Seleção', icon: '◉' }, multi_select: { label: 'Seleção múltipla', icon: '☰' }, status: { label: 'Status', icon: '◐' },
  date: { label: 'Data', icon: '▦' }, person: { label: 'Pessoa', icon: '☺' }, files: { label: 'Arquivos e mídia', icon: '⎘' },
  checkbox: { label: 'Caixa de seleção', icon: '☑' }, url: { label: 'URL', icon: '↗' }, email: { label: 'E-mail', icon: '@' }, phone: { label: 'Telefone', icon: '✆' },
  formula: { label: 'Fórmula', icon: 'Σ' }, relation: { label: 'Relação', icon: '⇄' }, rollup: { label: 'Rollup', icon: '⌕' },
  created_time: { label: 'Data de criação', icon: '◷' }, created_by: { label: 'Criado por', icon: '☺' },
  edited_time: { label: 'Última edição', icon: '◷' }, edited_by: { label: 'Editado por', icon: '☺' },
  unique_id: { label: 'ID', icon: '№' }, button: { label: 'Botão', icon: '▣' }, place: { label: 'Local', icon: '⌖' }
};
const ADDABLE = ['text', 'number', 'select', 'multi_select', 'status', 'date', 'person', 'files', 'checkbox', 'url', 'email', 'phone', 'formula', 'relation', 'rollup', 'created_time', 'created_by', 'edited_time', 'edited_by', 'unique_id', 'button', 'place'];
const OPTY = new Set(['select', 'status', 'multi_select']);
const READONLY = new Set(['formula', 'rollup', 'created_time', 'created_by', 'edited_time', 'edited_by', 'unique_id', 'button']);
const STATUS_GROUPS = [['todo', 'A fazer'], ['doing', 'Em andamento'], ['done', 'Concluído']];
const DEFAULT_STATUS = () => [{ name: 'Não iniciado', color: 'default', group: 'todo' }, { name: 'Em andamento', color: 'blue', group: 'doing' }, { name: 'Concluído', color: 'green', group: 'done' }];
const getVal = (row, prop) => valueOf(row, prop);
function setVal(row, prop, v) {
  if (prop.type === 'title') { row.title = v || ''; return; }
  row.props = row.props || {};
  if (v == null || v === '' || (Array.isArray(v) && !v.length)) delete row.props[prop.id]; else row.props[prop.id] = v;
}
function optOf(prop, name) { return (prop.options || []).find(o => o.name === name); }
function statusGroupOf(prop, name) { const o = optOf(prop, name); return (o && o.group) || 'todo'; }
function randColor(prop) { const used = new Set((prop.options || []).map(o => o.color)); const free = COLOR_KEYS.slice(1).filter(c => !used.has(c)); const pool = free.length ? free : COLOR_KEYS.slice(1); return pool[Math.floor(Math.random() * pool.length)]; }
function propIcon(prop) { return h('span', { class: 'pi', text: (PT[prop.type] || PT.text).icon }); }

/* ---------- exibição ---------- */
function tagNode(prop, name, rm) {
  const o = optOf(prop, name);
  const c = (o && o.color) || 'default';
  const t = h('span', { class: 'opt-tag tag-' + c + (prop.type === 'status' ? ' status st-' + c : '') }, h('span', { class: 'tg', text: name }));
  if (rm) t.append(h('button', { class: 'rm', text: '✕', 'aria-label': 'Remover ' + name, onclick: e => { e.stopPropagation(); rm(); } }));
  return t;
}
function personNode(name) {
  const n = String(name || ''); const ini = (n.replace(/^user:\/\//, '').trim()[0] || '?').toUpperCase();
  let hsh = 0; for (const ch of n) hsh = (hsh * 31 + ch.charCodeAt(0)) | 0;
  return h('span', { class: 'person' }, h('span', { class: 'av', style: { background: `var(--b-${COLOR_KEYS[1 + Math.abs(hsh) % 9]})` }, text: ini }), h('span', { text: n.replace(/^user:\/\//, 'Usuário ') }));
}
function pageChip(id) {
  const t = Store.get(id);
  if (!t || Store.isGone(t)) return h('span', { class: 'pchip gone', text: 'Página indisponível' });
  return h('a', { class: 'pchip', href: '#p-' + id, onclick: e => { e.preventDefault(); e.stopPropagation(); openRow(id); } }, h('span', { class: 'li', html: iconHtml(t) }), h('span', { class: 'lt', text: t.title || 'Sem título' }));
}
function propValueNode(db, row, prop, inPage, opts = {}) {
  const v = valueOf(row, prop);
  const empty = () => h('span', { class: 'empty', text: inPage ? 'Vazio' : '' });
  if (v && typeof v === 'object' && v.__err) return h('span', { class: 'ferr', title: v.__err, text: '⚠ Erro na fórmula' });
  const k = kindOf(prop, v);
  switch (prop.type) {
    case 'title': return h('span', { text: row.title || '' });
    case 'select': case 'status': return v ? tagNode(prop, v) : empty();
    case 'multi_select': { if (!v.length) return empty(); const w = h('div', { class: 'tags' + (opts.nowrap ? ' nw' : '') }); for (const n of v) w.append(tagNode(prop, n)); return w; }
    case 'person': case 'created_by': case 'edited_by': { if (!v || !v.length) return empty(); const w = h('div', { class: 'tags' }); for (const n of v) w.append(personNode(n)); return w; }
    case 'relation': { if (!v.length) return empty(); const w = h('div', { class: 'tags' }); for (const id of v) w.append(pageChip(id)); return w; }
    case 'files': {
      if (!v.length) return empty();
      const w = h('div', { class: 'tags' });
      for (const f of v) { const safe = /^https:/.test(f.url || '') || isAssetUrl(f.url); w.append(safe ? h('a', { class: 'fchip', href: f.url, target: '_blank', rel: 'noopener', onclick: e => e.stopPropagation() }, '⎘ ', f.name || 'arquivo') : h('span', { class: 'fchip', text: '⎘ ' + (f.name || f.url || 'arquivo') })); }
      return w;
    }
    case 'checkbox': {
      const cb = h('input', { type: 'checkbox', class: 'chk', 'aria-label': prop.name }); cb.checked = !!v;
      cb.addEventListener('click', e => e.stopPropagation());
      cb.addEventListener('change', () => { setVal(row, prop, cb.checked); touchRow(row); });
      return cb;
    }
    case 'url': return v ? (/^https?:\/\//i.test(v) ? h('a', { class: 'ulink', href: v, target: '_blank', rel: 'noopener', text: v.replace(/^https?:\/\/(www\.)?/, ''), onclick: e => e.stopPropagation() }) : h('span', { text: v })) : empty();
    case 'text': return v ? h('span', { class: 'rtext', html: linkify(sanitize(v)) }) : empty();
    case 'button': return h('button', { class: 'pbtn', text: prop.label || prop.name, onclick: e => { e.stopPropagation(); if (row.template) return; runPropButton(db, row, prop); } });
    case 'number': {
      if (v == null) return empty();
      const show = prop.showAs || 'number';
      if (show === 'bar' || show === 'ring') {
        const max = +(prop.divide || 100) || 100, f = Math.max(0, Math.min(1, v / max));
        const lab = h('span', { class: 'nlab', text: fmtNumber(v, prop) });
        if (show === 'bar') return h('span', { class: 'nbar' }, lab, h('span', { class: 'track' }, h('i', { style: { width: (f * 100) + '%', background: `var(--c-${prop.barColor || 'green'})` } })));
        const deg = Math.round(f * 360);
        return h('span', { class: 'nring' }, h('i', { style: { background: `conic-gradient(var(--c-${prop.barColor || 'green'}) ${deg}deg, var(--hov2) 0)` } }), lab);
      }
      return h('span', { text: fmtNumber(v, prop) });
    }
  }
  if (k === 'checkbox') { const cb = h('input', { type: 'checkbox', class: 'chk', disabled: true, 'aria-label': prop.name }); cb.checked = !!v; return cb; }
  if (k === 'list' && Array.isArray(v)) {
    if (!v.length) return empty();
    const w = h('div', { class: 'tags' });
    const target = prop.type === 'rollup' ? rollupTargetProp(db, prop) : null;
    for (const x of v) {
      if (typeof x === 'string' && Store.get(x) && /^[a-z0-9]{10,}$/.test(x)) w.append(pageChip(x));
      else if (target && OPTY.has(target.type)) w.append(tagNode(target, x));
      else if (x && typeof x === 'object' && x.s) w.append(h('span', { class: 'ltag', text: fmtDateV(x, target || prop) }));
      else if (typeof x === 'boolean') { const cb = h('input', { type: 'checkbox', class: 'chk', disabled: true }); cb.checked = x; w.append(cb); }
      else if (typeof x === 'number') w.append(h('span', { class: 'ltag', text: fmtNumber(x, target || prop) }));
      else w.append(h('span', { class: 'ltag', text: plainText(x) }));
    }
    return w;
  }
  const t = displayText(row, prop);
  return t ? h('span', { text: t, class: prop.type === 'unique_id' ? 'uid' : '' }) : empty();
}
function rollupTargetProp(db, prop) { const rel = db && db.schema.find(p => p.id === prop.rel); const t = rel && Store.get(rel.target); return t && t.schema.find(p => p.id === prop.tprop); }
function touchRow(row, src) { row.editedBy = row.editedBy || ''; bumpValues(); Store.touch(row, { src }); }

/* ---------- relações (com sincronização de mão dupla) ---------- */
function setRelation(row, prop, ids, src) {
  const before = new Set(valueOf(row, prop));
  if (prop.limit === 1 && ids.length > 1) ids = ids.slice(-1);
  setVal(row, prop, ids); touchRow(row, src);
  const target = Store.get(prop.target); const dual = target && prop.dual && target.schema.find(p => p.id === prop.dual);
  if (!dual) return;
  const after = new Set(ids);
  for (const id of new Set([...before, ...after])) {
    const t = Store.get(id); if (!t) continue;
    const cur = new Set(valueOf(t, dual));
    if (after.has(id) && !cur.has(row.id)) cur.add(row.id); else if (!after.has(id) && cur.has(row.id)) cur.delete(row.id); else continue;
    setVal(t, dual, [...cur]); Store.touch(t);
  }
}

/* ---------- edição de célula ---------- */
function editCell(anchor, db, row, prop, onDone, src) {
  const commit = (v) => { setVal(row, prop, v); touchRow(row, src); onDone && onDone(); };
  const t = prop.type;
  if (t === 'formula') { formulaEditor(db, prop, () => { onDone && onDone(); }); return; }
  if (t === 'rollup') { rollupEditor(anchor, db, prop, () => onDone && onDone()); return; }
  if (READONLY.has(t)) return;
  if (t === 'checkbox') { commit(!valueOf(row, prop)); return; }
  if (t === 'text') return textEditor(anchor, row, prop, onDone, src);
  if (['title', 'number', 'url', 'email', 'phone', 'place'].includes(t)) {
    const inp = h('input', { class: 'cell-in', type: 'text', inputmode: t === 'number' ? 'decimal' : null, spellcheck: 'false' });
    const cur = valueOf(row, prop);
    inp.value = cur == null ? '' : (t === 'number' ? String(cur).replace('.', ',') : String(cur));
    const r = anchor.getBoundingClientRect();
    let done = false;
    const finish = (save) => {
      if (done) return; done = true;
      if (save) { let v = inp.value; if (t === 'number') v = parseNum(v); else v = v.trim() === '' ? null : v.trim(); if (t === 'title') v = v || ''; if (t === 'url' && v && !/^[a-z]+:/i.test(v) && /\./.test(v)) v = 'https://' + v; setVal(row, prop, v); touchRow(row, src); }
      onDone && onDone();
    };
    openPop(anchor, (el, close) => {
      el.classList.add('cellpop'); el.style.width = Math.max(r.width, 240) + 'px';
      el.append(inp); inp.focus(); inp.select();
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); finish(true); close('done'); } });
    }, { over: true, onClose: (why) => finish(why !== 'esc') });
    return;
  }
  if (OPTY.has(t)) return optionPicker(anchor, db, row, prop, onDone, src);
  if (t === 'date') return datePicker(anchor, row, prop, onDone, src, db);
  if (t === 'relation') return relationPicker(anchor, db, row, prop, onDone, src);
  if (t === 'person') return personPicker(anchor, db, row, prop, onDone, src);
  if (t === 'files') return filesEditor(anchor, row, prop, onDone, src);
}
function parseNum(s) {
  if (typeof s === 'number') return s;
  s = String(s || '').trim().replace(/[R$US€£¥%\s]/g, ''); if (!s) return null;
  if (/,\d+$/.test(s) && !/\.\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(/,/g, '');
  const n = Number(s); return isFinite(n) ? n : null;
}
function textEditor(anchor, row, prop, onDone, src) {
  const r = anchor.getBoundingClientRect();
  openPop(anchor, (el) => {
    el.classList.add('cellpop'); el.style.width = Math.max(r.width, 300) + 'px';
    const ed = h('div', { class: 'cell-rich', contenteditable: 'true' }); ed.innerHTML = sanitize(valueOf(row, prop) || '');
    ed.addEventListener('input', () => { setVal(row, prop, ed.innerHTML === '<br>' ? '' : sanitize(ed.innerHTML)); touchRow(row, src); });
    ed.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); closePops(); } if ((e.ctrlKey || e.metaKey) && /^[biu]$/.test(e.key)) { e.preventDefault(); document.execCommand({ b: 'bold', i: 'italic', u: 'underline' }[e.key]); } });
    ed.addEventListener('paste', e => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); });
    el.append(ed); setTimeout(() => setCaret(ed), 0);
  }, { over: true, onClose: () => onDone && onDone() });
}
function optionPicker(anchor, db, row, prop, onDone, src) {
  const multi = prop.type === 'multi_select';
  openPop(anchor, (el, close) => {
    const top = h('div', { class: 'tags', style: { padding: '4px', minHeight: '28px' } });
    const inp = h('input', { type: 'text', placeholder: multi ? 'Busque ou crie opções' : 'Busque ou crie uma opção' });
    const list = h('div');
    const cur = () => { const v = valueOf(row, prop); return multi ? (v || []) : (v ? [v] : []); };
    const set = (names) => { setVal(row, prop, multi ? names : (names[0] || null)); touchRow(row, src); onDone && onDone(); };
    const optRow = (o) => {
      const on = cur().includes(o.name);
      const r2 = h('div', { class: 'mi' + (on ? ' act' : ''), style: { cursor: 'pointer' } }, h('span', { class: 'grip', text: '⋮⋮' }), tagNode(prop, o.name), h('span', { style: { flex: '1' } }));
      const more = h('button', { class: 'x', text: '⋯', 'aria-label': 'Editar opção' });
      more.addEventListener('click', e => { e.stopPropagation(); optionMenu(more, db, prop, o, draw); });
      r2.append(more);
      r2.addEventListener('click', () => { if (multi) { set(on ? cur().filter(x => x !== o.name) : [...cur(), o.name]); draw(); } else { set(on ? [] : [o.name]); close(); } });
      return r2;
    };
    const draw = () => {
      top.innerHTML = '';
      for (const n of cur()) top.append(tagNode(prop, n, () => { set(cur().filter(x => x !== n)); draw(); }));
      list.innerHTML = '';
      const q = inp.value.trim(); const nq = norm(q);
      const opts = (prop.options || []).filter(o => !nq || norm(o.name).includes(nq));
      if (prop.type === 'status') {
        for (const [g, gn] of STATUS_GROUPS) { const os = opts.filter(o => (o.group || 'todo') === g); if (!os.length) continue; list.append(h('div', { class: 'mlabel', text: gn })); for (const o of os) list.append(optRow(o)); }
      } else { list.append(h('div', { class: 'mlabel', text: 'Selecione uma opção ou crie uma' })); for (const o of opts) list.append(optRow(o)); }
      if (q && !(prop.options || []).some(o => o.name === q)) list.append(h('button', { class: 'mi', onclick: () => create(q) }, h('span', { class: 'mic', text: '＋' }), h('span', { text: 'Criar ' }), tagNode(prop, q)));
    };
    const create = (q) => {
      prop.options = prop.options || [];
      prop.options.push({ name: q, color: randColor(prop), group: prop.type === 'status' ? 'todo' : undefined });
      Store.touch(db); inp.value = '';
      if (multi) { set([...cur(), q]); draw(); } else { set([q]); close(); }
    };
    inp.addEventListener('input', draw);
    inp.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); const q = inp.value.trim(); if (!q) return; const ex = (prop.options || []).find(o => norm(o.name) === norm(q)) || (prop.options || []).find(o => norm(o.name).includes(norm(q))); if (ex) { if (multi) { if (!cur().includes(ex.name)) set([...cur(), ex.name]); inp.value = ''; draw(); } else { set([ex.name]); close(); } } else create(q); }
      if (e.key === 'Backspace' && !inp.value && multi && cur().length) { set(cur().slice(0, -1)); draw(); }
    });
    el.append(top, inp, list); draw(); setTimeout(() => inp.focus(), 0);
  }, { onClose: () => onDone && onDone() });
}
function optionMenu(anchor, db, prop, o, redraw) {
  openPop(anchor, (el, close) => {
    const inp = h('input', { type: 'text', 'aria-label': 'Nome da opção' }); inp.value = o.name;
    const rename = () => {
      const nv = inp.value.trim(); if (!nv || nv === o.name || (prop.options || []).some(x => x.name === nv)) return;
      const old = o.name; o.name = nv;
      for (const r of Store.rows(db.id, true)) { const v = r.props && r.props[prop.id]; if (v === old) { r.props[prop.id] = nv; Store.touch(r); } else if (Array.isArray(v) && v.includes(old)) { r.props[prop.id] = v.map(x => x === old ? nv : x); Store.touch(r); } }
      Store.touch(db); redraw && redraw();
    };
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { rename(); close(); } });
    inp.addEventListener('blur', rename);
    el.append(inp);
    if (prop.type === 'status') {
      el.append(h('div', { class: 'mlabel', text: 'Grupo' }));
      for (const [g, gn] of STATUS_GROUPS) el.append(h('button', { class: 'mi' + ((o.group || 'todo') === g ? ' act' : ''), onclick: () => { o.group = g; Store.touch(db); close(); redraw && redraw(); } }, h('span', { class: 'mic', text: (o.group || 'todo') === g ? '✓' : '' }), gn));
    }
    el.append(h('button', { class: 'mi danger', onclick: () => {
      prop.options = prop.options.filter(x => x !== o);
      for (const r of Store.rows(db.id, true)) { const v = r.props && r.props[prop.id]; if (v === o.name) { delete r.props[prop.id]; Store.touch(r); } else if (Array.isArray(v) && v.includes(o.name)) { r.props[prop.id] = v.filter(x => x !== o.name); Store.touch(r); } }
      Store.touch(db); close(); redraw && redraw();
    } }, h('span', { class: 'mic', text: '🗑︎' }), 'Excluir opção'), h('div', { class: 'mlabel', text: 'Cores' }));
    for (const [c, n] of COLORS) el.append(h('button', { class: 'mi' + (o.color === c ? ' act' : ''), onclick: () => { o.color = c; Store.touch(db); close(); redraw && redraw(); } }, h('span', { class: 'dot-c tag-' + c, style: { border: '1px solid var(--line)' } }), n, o.color === c ? h('span', { class: 'mk', text: '✓' }) : null));
  }, { stack: true, side: 'right' });
}
function datePicker(anchor, row, prop, onDone, src, db) {
  openPop(anchor, (el, close) => {
    const v = Object.assign({ s: '', e: '' }, valueOf(row, prop) || {});
    const hasTime = /T/.test(v.s);
    const d1 = h('input', { type: 'date', 'aria-label': 'Data' }); d1.value = (v.s || '').slice(0, 10);
    const t1 = h('input', { type: 'time', 'aria-label': 'Hora' }); t1.value = hasTime ? v.s.slice(11, 16) : '';
    const d2 = h('input', { type: 'date', 'aria-label': 'Data final' }); d2.value = (v.e || '').slice(0, 10);
    const t2 = h('input', { type: 'time', 'aria-label': 'Hora final' }); t2.value = /T/.test(v.e || '') ? v.e.slice(11, 16) : '';
    const endRow = h('div', { class: 'row' }, d2, t2);
    const endChk = h('input', { type: 'checkbox', class: 'chk' }); endChk.checked = !!v.e; endRow.hidden = !v.e;
    const timeChk = h('input', { type: 'checkbox', class: 'chk' }); timeChk.checked = hasTime; t1.hidden = t2.hidden = !hasTime;
    const remSel = h('select', { 'aria-label': 'Lembrete' });
    const remOpts = () => { const cur = remSel.value || v.rem || ''; remSel.innerHTML = ''; for (const [k, n] of Object.entries(timeChk.checked ? REM_TIMED : REM_DAY)) remSel.append(h('option', { value: k, text: n, selected: k === cur })); };
    remOpts();
    const dyn = h('input', { type: 'checkbox', class: 'chk' }); dyn.checked = !!v.dyn;
    const save = () => {
      if (!d1.value && !dyn.checked) setVal(row, prop, null);
      else { const nv = { s: (d1.value || todayStr()) + (timeChk.checked && t1.value ? 'T' + t1.value : '') }; if (endChk.checked && d2.value) nv.e = d2.value + (timeChk.checked && t2.value ? 'T' + t2.value : ''); if (remSel.value) nv.rem = remSel.value; if (dyn.checked) nv.dyn = true; setVal(row, prop, nv); }
      touchRow(row, src); onDone && onDone();
    };
    for (const x of [d1, t1, d2, t2, remSel]) x.addEventListener('change', save);
    dyn.addEventListener('change', save);
    endChk.addEventListener('change', () => { endRow.hidden = !endChk.checked; if (endChk.checked && !d2.value) d2.value = d1.value; save(); });
    timeChk.addEventListener('change', () => { t1.hidden = t2.hidden = !timeChk.checked; if (timeChk.checked && !t1.value) t1.value = '09:00'; if (timeChk.checked && !t2.value) t2.value = '10:00'; remOpts(); save(); });
    el.append(h('div', { class: 'row' }, d1, t1), endRow,
      h('label', { class: 'mi' }, endChk, 'Data final'), h('label', { class: 'mi' }, timeChk, 'Incluir horário'),
      h('label', { class: 'srow' }, h('span', { text: '⏰ Lembrete' }), remSel),
      row.template ? h('label', { class: 'mi', title: 'Cada página criada com este modelo recebe a data do dia em que foi criada' }, dyn, 'Usar a data de criação (dinâmica)') : null,
      db ? h('button', { class: 'mi', onclick: () => { close(); dateFormatMenu(anchor, db, prop); } }, h('span', { class: 'mic', text: '⚙' }), 'Formato de data e hora') : null,
      h('div', { class: 'row' }, h('button', { class: 'btn sec', text: 'Hoje', onclick: () => { d1.value = todayStr(); save(); } }), h('button', { class: 'btn sec', text: 'Limpar', onclick: () => { d1.value = ''; d2.value = ''; save(); close(); } })));
    setTimeout(() => d1.focus(), 0);
  }, { onClose: () => onDone && onDone() });
}
const REM_DAY = { '': 'Nenhum', d0: 'No dia (9:00)', d1: '1 dia antes (9:00)', d2: '2 dias antes (9:00)', w1: '1 semana antes (9:00)' };
const REM_TIMED = { '': 'Nenhum', t0: 'Na hora do evento', m5: '5 minutos antes', m10: '10 minutos antes', m30: '30 minutos antes', h1: '1 hora antes', h2: '2 horas antes', d1: '1 dia antes', d2: '2 dias antes' };
function reminderTime(v) {
  if (!v || !v.rem || !v.s) return null;
  const d = parseYmd(v.s); if (!d) return null; const timed = /T\d/.test(v.s); const k = v.rem;
  const t = new Date(d);
  if (!timed) { t.setHours(9, 0, 0, 0); const days = { d0: 0, d1: 1, d2: 2, w1: 7 }[k]; if (days == null) return null; t.setDate(t.getDate() - days); return t; }
  const mins = { t0: 0, m5: 5, m10: 10, m30: 30, h1: 60, h2: 120, d1: 1440, d2: 2880, d0: 0, w1: 10080 }[k]; if (mins == null) return null;
  return new Date(t.getTime() - mins * 6e4);
}
function dateFormatMenu(anchor, db, prop, after) {
  openMenu(anchor, [{ section: 'Formato da data' }, ...Object.entries(DATEFMT).map(([k, n]) => ({ label: n, checked: (prop.dateFormat || 'default') === k, onClick: () => { prop.dateFormat = k; Store.touch(db); after && after(); } })), { section: 'Formato da hora' },
  { label: '24 horas (13:00)', checked: prop.timeFormat !== '12', onClick: () => { prop.timeFormat = '24'; Store.touch(db); after && after(); } },
  { label: '12 horas (1:00 PM)', checked: prop.timeFormat === '12', onClick: () => { prop.timeFormat = '12'; Store.touch(db); after && after(); } }], { stack: true });
}
function relationPicker(anchor, db, row, prop, onDone, src) {
  const target = Store.get(prop.target);
  if (!target) { relationConfig(anchor, db, prop, () => onDone && onDone()); return; }
  openPop(anchor, (el) => {
    const inp = h('input', { type: 'search', placeholder: 'Buscar em ' + (target.title || 'Sem título') });
    const list = h('div');
    const cur = () => valueOf(row, prop) || [];
    const draw = () => {
      list.innerHTML = ''; const q = norm(inp.value);
      const sel = cur();
      if (sel.length) { list.append(h('div', { class: 'mlabel', text: 'Selecionadas' })); for (const id of sel) { const r = Store.get(id); if (!r) continue; list.append(h('button', { class: 'mi act', onclick: () => { setRelation(row, prop, cur().filter(x => x !== id), src); draw(); onDone && onDone(); } }, h('span', { class: 'mic', html: iconHtml(r) }), h('span', { text: r.title || 'Sem título', style: { flex: '1' } }), h('span', { class: 'mk', text: '−' }))); } }
      list.append(h('div', { class: 'mlabel', text: prop.limit === 1 ? 'Escolha uma página' : 'Adicionar páginas' }));
      const rows = Store.rows(target.id).filter(r => !sel.includes(r.id) && (!q || norm(r.title).includes(q))).sort((a, b) => (a.title || '').localeCompare(b.title || '')).slice(0, 60);
      for (const r of rows) list.append(h('button', { class: 'mi', onclick: () => { setRelation(row, prop, prop.limit === 1 ? [r.id] : [...cur(), r.id], src); draw(); onDone && onDone(); } }, h('span', { class: 'mic', html: iconHtml(r) }), h('span', { text: r.title || 'Sem título', style: { flex: '1' } }), h('span', { class: 'mk', text: '＋' })));
      if (inp.value.trim()) list.append(h('button', { class: 'mi', onclick: () => { const r = newRow(target, null, {}, inp.value.trim()); setRelation(row, prop, [...cur(), r.id], src); inp.value = ''; draw(); onDone && onDone(); } }, h('span', { class: 'mic', text: '＋' }), 'Criar “' + inp.value.trim() + '”'));
    };
    inp.addEventListener('input', draw);
    el.append(inp, list); draw(); setTimeout(() => inp.focus(), 0);
  }, { onClose: () => onDone && onDone() });
}
function allPeople() { const s = new Set(); for (const p of Store.all()) { const db = dbOf(p); if (!db || !db.schema) continue; for (const pr of db.schema) if (pr.type === 'person' && Array.isArray(p.props && p.props[pr.id])) for (const n of p.props[pr.id]) s.add(n); } return [...s].sort(); }
function personPicker(anchor, db, row, prop, onDone, src) {
  openPop(anchor, (el) => {
    const top = h('div', { class: 'tags', style: { padding: '4px' } });
    const inp = h('input', { type: 'text', placeholder: 'Digite um nome' });
    const list = h('div');
    const cur = () => valueOf(row, prop) || [];
    const set = (v) => { setVal(row, prop, v); touchRow(row, src); onDone && onDone(); };
    const draw = () => {
      top.innerHTML = ''; for (const n of cur()) { const pn = personNode(n); pn.append(h('button', { class: 'rm', text: '✕', onclick: e => { e.stopPropagation(); set(cur().filter(x => x !== n)); draw(); } })); top.append(pn); }
      list.innerHTML = ''; const q = norm(inp.value);
      const ppl = ['Você', ...allPeople()].filter((n, i, a) => a.indexOf(n) === i && !cur().includes(n) && (!q || norm(n).includes(q))).slice(0, 12);
      for (const n of ppl) list.append(h('button', { class: 'mi', onclick: () => { set([...cur(), n]); inp.value = ''; draw(); } }, personNode(n)));
      if (inp.value.trim() && !ppl.includes(inp.value.trim())) list.append(h('button', { class: 'mi', onclick: () => { set([...cur(), inp.value.trim()]); inp.value = ''; draw(); } }, h('span', { class: 'mic', text: '＋' }), 'Adicionar “' + inp.value.trim() + '”'));
    };
    inp.addEventListener('input', draw);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter' && inp.value.trim()) { set([...cur(), inp.value.trim()]); inp.value = ''; draw(); } });
    el.append(top, inp, list); draw(); setTimeout(() => inp.focus(), 0);
  }, { onClose: () => onDone && onDone() });
}
function filesEditor(anchor, row, prop, onDone, src) {
  openPop(anchor, (el) => {
    const cur = () => valueOf(row, prop) || [];
    const set = (v) => { setVal(row, prop, v); touchRow(row, src); onDone && onDone(); };
    const draw = () => {
      el.innerHTML = '';
      for (const f of cur()) el.append(h('div', { class: 'row' }, h('span', { text: '⎘ ' + (f.name || f.url), style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }), h('button', { class: 'x', text: '✕', onclick: () => { set(cur().filter(x => x !== f)); draw(); } })));
      if (Caps.assets) el.append(h('button', { class: 'mi', onclick: () => pickFile('*/*', async fs => { for (const f of fs) { try { toast('Enviando ' + f.name + '…'); const url = await uploadFile(f); set([...cur(), { name: f.name, url }]); draw(); } catch (e) { toast(e.message || 'Falha no envio'); } } }, true) }, h('span', { class: 'mic', text: '⇡' }), 'Enviar arquivo'));
      const link = h('input', { type: 'url', placeholder: 'Ou cole um link e aperte Enter' });
      link.addEventListener('keydown', e => { if (e.key === 'Enter' && link.value.trim()) { let u = link.value.trim(); if (!/^https?:/.test(u)) u = 'https://' + u; set([...cur(), { name: u.split('/').pop() || u, url: u }]); draw(); } });
      el.append(link);
    };
    draw();
  }, { onClose: () => onDone && onDone() });
}

/* ---------- configuração de propriedades ---------- */
function propMenu(anchor, db, prop, onChange, view, viewObj) {
  if (db.locked) { toast('Banco de dados bloqueado. Desbloqueie em ⋯ para mudar as propriedades.'); return; }
  const items = [];
  const rename = h('input', { type: 'text', 'aria-label': 'Nome da propriedade' }); rename.value = prop.name;
  const doRename = () => { const v = rename.value.trim(); if (v && v !== prop.name) { prop.name = v; Store.touch(db); onChange && onChange(); } };
  rename.addEventListener('keydown', e => { if (e.key === 'Enter') { doRename(); closePops(); } });
  rename.addEventListener('blur', doRename);
  items.push({ node: h('div', { style: { padding: '2px 2px 6px', display: 'flex', gap: '6px', alignItems: 'center' } }, propIcon(prop), rename) });
  if (prop.type !== 'title') items.push({ label: 'Tipo: ' + (PT[prop.type] || PT.text).label, icon: (PT[prop.type] || PT.text).icon, sub: () => ADDABLE.map(t => ({ label: PT[t].label, icon: PT[t].icon, checked: prop.type === t, onClick: () => changeType(db, prop, t, onChange) })) });
  if (prop.type === 'number') {
    items.push({ label: 'Formato: ' + (NUMFMT[prop.format || 'number'] || 'Número'), icon: '#', sub: () => Object.entries(NUMFMT).map(([k, n]) => ({ label: n, checked: (prop.format || 'number') === k, onClick: () => { prop.format = k; Store.touch(db); onChange && onChange(); } })) });
    items.push({ label: 'Casas decimais: ' + (prop.decimals == null || prop.decimals === '' ? 'automático' : prop.decimals), icon: '.0', sub: () => [['', 'Automático'], [0, '0'], [1, '1'], [2, '2'], [3, '3'], [4, '4']].map(([k, n]) => ({ label: n, checked: String(prop.decimals ?? '') === String(k), onClick: () => { prop.decimals = k === '' ? null : k; Store.touch(db); onChange && onChange(); } })) });
    items.push({ label: 'Mostrar como: ' + ({ number: 'número', bar: 'barra', ring: 'anel' }[prop.showAs || 'number']), icon: '▭', sub: () => [['number', 'Número'], ['bar', 'Barra'], ['ring', 'Anel']].map(([k, n]) => ({ label: n, checked: (prop.showAs || 'number') === k, onClick: () => { prop.showAs = k; if (k !== 'number' && !prop.divide) prop.divide = prop.format === 'percent' ? 1 : 100; Store.touch(db); onChange && onChange(); } })) });
    if (prop.showAs && prop.showAs !== 'number') {
      items.push({ label: 'Cor da barra', icon: '◐', sub: () => COLORS.slice(1).map(([c, n]) => ({ label: n, iconHtml: `<span class="dot-c" style="display:inline-block;background:var(--c-${c})"></span>`, checked: (prop.barColor || 'green') === c, onClick: () => { prop.barColor = c; Store.touch(db); onChange && onChange(); } })) });
      const dv = h('input', { type: 'number', 'aria-label': 'Dividir por' }); dv.value = prop.divide || 100;
      dv.addEventListener('change', () => { prop.divide = parseNum(dv.value) || 100; Store.touch(db); onChange && onChange(); });
      items.push({ node: h('div', { class: 'row' }, h('span', { text: 'Dividir por', style: { flex: 'none', color: 'var(--mut)' } }), dv) });
    }
  }
  if (prop.type === 'date' || prop.type === 'created_time' || prop.type === 'edited_time' || prop.type === 'formula' || (prop.type === 'rollup')) items.push({ label: 'Formato de data e hora', icon: '▦', onClick: () => dateFormatMenu(anchor, db, prop, onChange) });
  if (OPTY.has(prop.type)) items.push({ label: 'Editar opções', icon: '◉', onClick: () => optionsEditor(anchor, db, prop, onChange) });
  if (prop.type === 'relation') items.push({ label: 'Configurar relação', icon: '⇄', onClick: () => relationConfig(anchor, db, prop, onChange) });
  if (prop.type === 'rollup') items.push({ label: 'Configurar rollup', icon: '⌕', onClick: () => rollupEditor(anchor, db, prop, onChange) });
  if (prop.type === 'formula') items.push({ label: prop.expr ? 'Editar fórmula' : 'Escrever fórmula', icon: 'Σ', onClick: () => formulaEditor(db, prop, onChange) });
  if (prop.type === 'button') items.push({ label: 'Configurar botão', icon: '▣', onClick: () => editPropButton(db, prop, onChange) });
  if (prop.type === 'unique_id') {
    const px = h('input', { type: 'text', placeholder: 'Prefixo (opcional)', 'aria-label': 'Prefixo do ID' }); px.value = prop.prefix || '';
    px.addEventListener('change', () => { prop.prefix = px.value.trim().replace(/-$/, ''); Store.touch(db); onChange && onChange(); });
    items.push({ node: h('div', { class: 'row' }, h('span', { text: 'Prefixo', style: { flex: 'none', color: 'var(--mut)' } }), px) });
  }
  if (view) {
    items.push('sep');
    items.push({ label: 'Ordenar crescente', icon: '↑', onClick: () => { view.sort = [{ prop: prop.id, dir: 'asc' }]; Store.touch(db); onChange && onChange(); } });
    items.push({ label: 'Ordenar decrescente', icon: '↓', onClick: () => { view.sort = [{ prop: prop.id, dir: 'desc' }]; Store.touch(db); onChange && onChange(); } });
    items.push({ label: 'Filtrar', icon: '⧩', onClick: () => { view.filter = view.filter || { op: 'and', items: [] }; view.filter.items.push({ prop: prop.id, op: defaultOp(db, prop), value: '' }); Store.touch(db); onChange && onChange(); setTimeout(() => viewObj && viewObj.openFilters(), 60); } });
    if (groupable(prop)) items.push({ label: 'Agrupar por esta', icon: '▤', onClick: () => { view.group = { prop: prop.id }; Store.touch(db); onChange && onChange(); } });
    if (prop.type !== 'title') items.push({ label: 'Ocultar na visualização', icon: '◌', onClick: () => { view.show = (view.show || []).filter(x => x !== prop.id); Store.touch(db); onChange && onChange(); } });
    if (view.type === 'table') items.push({ label: (view.wrap || []).includes?.(prop.id) || view.wrapAll ? 'Não quebrar texto' : 'Quebrar texto', icon: '↩', onClick: () => { view.wrapAll = !view.wrapAll; Store.touch(db); onChange && onChange(); } });
  }
  if (prop.type !== 'title') {
    items.push('sep');
    items.push({ label: 'Duplicar propriedade', icon: '⧉', onClick: () => { const np = Object.assign(clone(prop), { id: uid(6), name: prop.name + ' (cópia)' }); delete np.dual; db.schema.splice(db.schema.indexOf(prop) + 1, 0, np); for (const r of Store.rows(db.id, true)) if (r.props && r.props[prop.id] != null) { r.props[np.id] = clone(r.props[prop.id]); Store.touch(r); } for (const v of db.views || []) if (v.show && v.show.includes(prop.id)) v.show.splice(v.show.indexOf(prop.id) + 1, 0, np.id); Store.touch(db); onChange && onChange(); } });
    items.push({ label: 'Excluir propriedade', icon: '🗑︎', danger: true, onClick: () => {
      const idx = db.schema.indexOf(prop); const saved = clone(prop);
      db.schema.splice(idx, 1); Store.touch(db); onChange && onChange();
      toast('Propriedade “' + prop.name + '” excluída', { action: { label: 'Desfazer', fn: () => { db.schema.splice(idx, 0, saved); Store.touch(db); onChange && onChange(); } }, ms: 6000 });
    } });
  }
  openMenu(anchor, items);
}
function optionsEditor(anchor, db, prop, onChange) {
  openPop(anchor, (el) => {
    const draw = () => {
      el.innerHTML = '';
      const add = h('input', { type: 'text', placeholder: 'Nova opção e Enter' });
      add.addEventListener('keydown', e => { if (e.key === 'Enter' && add.value.trim() && !(prop.options || []).some(o => o.name === add.value.trim())) { prop.options = prop.options || []; prop.options.push({ name: add.value.trim(), color: randColor(prop), group: prop.type === 'status' ? 'todo' : undefined }); Store.touch(db); draw(); onChange && onChange(); setTimeout(() => el.querySelector('input').focus(), 0); } });
      el.append(add);
      const sections = prop.type === 'status' ? STATUS_GROUPS : [[null, 'Opções']];
      for (const [g, gn] of sections) {
        el.append(h('div', { class: 'mlabel', text: gn }));
        (prop.options || []).forEach((o, i) => {
          if (g && (o.group || 'todo') !== g) return;
          const r = h('div', { class: 'mi', draggable: 'true' }, h('span', { class: 'grip', text: '⋮⋮' }), tagNode(prop, o.name), h('span', { style: { flex: '1' } }));
          const more = h('button', { class: 'x', text: '⋯', 'aria-label': 'Editar opção' }); more.addEventListener('click', () => optionMenu(more, db, prop, o, () => { draw(); onChange && onChange(); }));
          r.append(more);
          r.addEventListener('dragstart', e => { e.dataTransfer.setData('text/plain', String(i)); });
          r.addEventListener('dragover', e => e.preventDefault());
          r.addEventListener('drop', e => { e.preventDefault(); const from = +e.dataTransfer.getData('text/plain'); if (isNaN(from) || from === i) return; const [m] = prop.options.splice(from, 1); prop.options.splice(i, 0, m); if (g) m.group = g; Store.touch(db); draw(); onChange && onChange(); });
          el.append(r);
        });
      }
      el.append(h('div', { class: 'msep' }), h('div', { class: 'mlabel', text: 'Arraste para reordenar' }));
      setTimeout(() => add.focus(), 0);
    };
    draw();
  }, { stack: true });
}
function relationConfig(anchor, db, prop, onChange) {
  openPop(anchor && anchor.isConnected ? anchor : document.body, (el, close) => {
    const draw = () => {
      el.innerHTML = '';
      const target = Store.get(prop.target);
      el.append(h('div', { class: 'mlabel', text: 'Relacionar com' }));
      const sel = h('select', { 'aria-label': 'Banco de dados relacionado' }, h('option', { value: '', text: 'Escolha um banco…' }));
      for (const d of Store.all().filter(p => p.kind === 'db' && !Store.isGone(p)).sort((a, b) => (a.title || '').localeCompare(b.title || ''))) sel.append(h('option', { value: d.id, text: (d.title || 'Sem título') + (d.id === db.id ? ' (este)' : ''), selected: d.id === prop.target }));
      sel.addEventListener('change', () => { if (prop.dual) unlinkDual(db, prop); prop.target = sel.value || null; Store.touch(db); draw(); onChange && onChange(); });
      el.append(sel);
      if (target) {
        const two = h('input', { type: 'checkbox', class: 'chk' }); two.checked = !!prop.dual;
        two.addEventListener('change', () => { if (two.checked) linkDual(db, prop); else unlinkDual(db, prop); draw(); onChange && onChange(); });
        el.append(h('label', { class: 'mi' }, two, 'Mostrar em “' + (target.title || 'Sem título') + '” (mão dupla)'));
        const lim = h('input', { type: 'checkbox', class: 'chk' }); lim.checked = prop.limit === 1;
        lim.addEventListener('change', () => { prop.limit = lim.checked ? 1 : null; Store.touch(db); onChange && onChange(); });
        el.append(h('label', { class: 'mi' }, lim, 'Limitar a 1 página'));
      }
    };
    draw();
  }, { stack: true, cls: 'wide' });
}
function linkDual(db, prop) {
  const target = Store.get(prop.target); if (!target) return;
  const np = { id: uid(6), name: 'Relacionado a ' + (db.title || 'Sem título'), type: 'relation', target: db.id, dual: prop.id };
  target.schema.push(np); prop.dual = np.id;
  for (const r of Store.rows(db.id)) for (const id of valueOf(r, prop)) { const t = Store.get(id); if (!t) continue; const cur = new Set(valueOf(t, np)); cur.add(r.id); setVal(t, np, [...cur]); Store.touch(t); }
  for (const v of target.views || []) if (v.type === 'table' && v.show) v.show.push(np.id);
  Store.touch(target); Store.touch(db);
}
function unlinkDual(db, prop) { const target = Store.get(prop.target); const dp = target && target.schema.find(p => p.id === prop.dual); if (dp) { delete dp.dual; Store.touch(target); } delete prop.dual; Store.touch(db); }
function rollupEditor(anchor, db, prop, onChange) {
  openPop(anchor && anchor.isConnected ? anchor : document.body, (el) => {
    const draw = () => {
      el.innerHTML = '';
      const rels = db.schema.filter(p => p.type === 'relation');
      if (!rels.length) { el.append(h('p', { class: 'mlabel', text: 'Crie primeiro uma propriedade de relação neste banco.' })); return; }
      const rs = h('select', { 'aria-label': 'Relação' }, h('option', { value: '', text: 'Relação…' })); for (const r of rels) rs.append(h('option', { value: r.id, text: r.name, selected: r.id === prop.rel }));
      rs.addEventListener('change', () => { prop.rel = rs.value; prop.tprop = null; Store.touch(db); bumpValues(); draw(); onChange && onChange(); });
      el.append(h('div', { class: 'mlabel', text: 'Relação' }), rs);
      const rel = rels.find(r => r.id === prop.rel); const target = rel && Store.get(rel.target);
      if (target) {
        const ps = h('select', { 'aria-label': 'Propriedade' }, h('option', { value: '', text: 'Propriedade…' })); for (const p of target.schema) ps.append(h('option', { value: p.id, text: p.name, selected: p.id === prop.tprop }));
        ps.addEventListener('change', () => { prop.tprop = ps.value; Store.touch(db); bumpValues(); draw(); onChange && onChange(); });
        el.append(h('div', { class: 'mlabel', text: 'Propriedade de ' + (target.title || 'Sem título') }), ps);
        const tp = target.schema.find(p => p.id === prop.tprop);
        if (tp) {
          const k = kindOf(tp, null);
          const fs = h('select', { 'aria-label': 'Calcular' }); for (const f of ['show_original', 'show_unique', ...aggsFor(k)]) fs.append(h('option', { value: f, text: AGG[f], selected: (prop.fn || 'show_original') === f }));
          fs.addEventListener('change', () => { prop.fn = fs.value; Store.touch(db); bumpValues(); onChange && onChange(); });
          el.append(h('div', { class: 'mlabel', text: 'Calcular' }), fs);
        }
      }
    };
    draw();
  }, { stack: true, cls: 'wide' });
}
function formulaEditor(db, prop, onChange) {
  openModal('Fórmula — ' + prop.name, (body, close) => {
    const ta = h('textarea', { class: 'field fta', spellcheck: 'false', placeholder: 'Ex.: if(prop("Concluída"), "✅", formatDate(prop("Prazo"), "DD/MM"))' }); ta.value = prop.expr || '';
    const out = h('div', { class: 'fout' });
    const sample = Store.rows(db.id).slice(0, 3);
    const test = () => {
      out.innerHTML = '';
      if (!ta.value.trim()) { out.append(h('span', { class: 'mut', text: prop.expr === undefined && sample.some(r => r.props && r.props[prop.id] != null) ? 'Valores importados do Notion estão sendo mostrados. Cole aqui a fórmula para que ela volte a ser calculada.' : 'Escreva uma fórmula.' })); return; }
      try { parseFormula(ta.value); } catch (e) { out.append(h('span', { class: 'ferr', text: '⚠ ' + e.message })); return; }
      for (const r of sample) { let v; try { v = fromFormula(evalFormula(ta.value, r)); } catch (e) { v = { __err: e.message }; } out.append(h('div', { class: 'frow' }, h('b', { text: (r.title || 'Sem título') + ': ' }), h('span', { text: v && v.__err ? '⚠ ' + v.__err : (v && v.s ? fmtDateV(v, prop) : plainText(v)) }))); }
      if (!sample.length) out.append(h('span', { class: 'mut', text: 'Sintaxe válida.' }));
    };
    ta.addEventListener('input', debounce(test, 200));
    const names = h('div', { class: 'fprops' }, h('span', { class: 'mut', text: 'Propriedades: ' }));
    for (const p of db.schema) if (p.id !== prop.id) names.append(h('button', { class: 'opt-tag', text: p.name, onclick: () => { const s = ta.selectionStart; const ins = 'prop("' + p.name + '")'; ta.setRangeText(ins, s, ta.selectionEnd, 'end'); ta.focus(); test(); } }));
    body.append(ta, out, names, h('p', { class: 'fhelp', text: FHELP }),
      h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '10px' } }, h('button', { class: 'btn sec', text: 'Cancelar', onclick: close }), h('button', { class: 'btn', text: 'Salvar', onclick: () => {
        const v = ta.value.trim();
        if (v) { try { parseFormula(v); } catch (e) { toast('A fórmula tem um erro: ' + e.message); return; } }
        prop.expr = v || undefined; bumpValues(); Store.touch(db); close(); onChange && onChange();
      } })));
    test(); setTimeout(() => ta.focus(), 0);
  });
}
function changeType(db, prop, t, onChange) {
  const old = prop.type; if (old === t) return;
  const rows = Store.rows(db.id, true);
  for (const r of rows) {
    const v = valueOf(r, prop);
    let nv;
    const asText = Array.isArray(v) ? (old === 'relation' ? v.map(id => (Store.get(id) || {}).title || '').join(', ') : v.map(x => typeof x === 'object' ? (x.name || x.url || '') : x).join(', ')) : (v && typeof v === 'object' ? (v.s || '') : (v == null ? '' : htmlText(String(v))));
    if (t === 'number') nv = parseNum(asText);
    else if (t === 'checkbox') nv = v === true || /^(sim|yes|true|1|x|✓|✅)$/i.test(asText.trim());
    else if (t === 'multi_select' || t === 'person') nv = asText.split(/\s*,\s*/).filter(Boolean);
    else if (t === 'select' || t === 'status') nv = asText.split(/\s*,\s*/)[0] || null;
    else if (t === 'date') { const d = parseAnyDate(asText); nv = d ? { s: d } : null; }
    else if (t === 'files') nv = Array.isArray(v) ? v.filter(x => x && x.url) : (/^https?:/.test(asText) ? [{ name: asText.split('/').pop(), url: asText }] : null);
    else if (READONLY.has(t) || t === 'relation') nv = undefined;
    else nv = asText || null;
    r.props = r.props || {};
    if (nv === undefined) { if (t !== 'formula' || !prop.expr) delete r.props[prop.id]; }
    else if (nv == null || nv === '' || (Array.isArray(nv) && !nv.length)) delete r.props[prop.id]; else r.props[prop.id] = nv;
    Store.touch(r, { silent: true });
  }
  if (old === 'relation' && prop.dual) unlinkDual(db, prop);
  prop.type = t;
  if (OPTY.has(t)) {
    prop.options = prop.options || [];
    const names = new Set(prop.options.map(o => o.name));
    for (const r of rows) { const v = r.props && r.props[prop.id]; for (const n of (Array.isArray(v) ? v : v ? [v] : [])) if (!names.has(n)) { names.add(n); prop.options.push({ name: n, color: randColor(prop), group: t === 'status' ? 'todo' : undefined }); } }
    if (t === 'status' && !prop.options.length) prop.options = DEFAULT_STATUS();
    if (t === 'status') for (const o of prop.options) o.group = o.group || 'todo';
  }
  if (t === 'unique_id') { let n = 1; for (const r of rows.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))) { r.props[prop.id] = n++; Store.touch(r, { silent: true }); } prop.next = n; }
  bumpValues(); Store.touch(db); onChange && onChange();
  if (t === 'relation') relationConfig(document.body, db, prop, onChange);
  if (t === 'rollup') rollupEditor(document.body, db, prop, onChange);
  if (t === 'formula') formulaEditor(db, prop, onChange);
}
function addPropMenu(anchor, db, onChange, view) {
  if (db.locked) { toast('Banco de dados bloqueado'); return; }
  openMenu(anchor, [{ section: 'Tipo da nova propriedade' }, ...ADDABLE.map(t => ({ label: PT[t].label, icon: PT[t].icon, onClick: () => {
    const np = { id: uid(6), name: PT[t].label, type: t };
    let n = 2; while (db.schema.some(p => p.name === np.name)) np.name = PT[t].label + ' ' + n++;
    if (OPTY.has(t)) np.options = t === 'status' ? DEFAULT_STATUS() : [];
    if (t === 'unique_id') { let k = 1; for (const r of Store.rows(db.id, true).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))) { r.props = r.props || {}; r.props[np.id] = k++; Store.touch(r, { silent: true }); } np.next = k; }
    db.schema.push(np);
    for (const v of db.views || []) { if (v.type === 'table' || v === view) { v.show = v.show || []; if (!v.show.includes(np.id)) v.show.push(np.id); } }
    Store.touch(db); onChange && onChange();
    if (t === 'relation') relationConfig(anchor, db, np, onChange);
    if (t === 'rollup') rollupEditor(anchor, db, np, onChange);
    if (t === 'formula') formulaEditor(db, np, onChange);
    if (t === 'button') { np.actions = []; editPropButton(db, np, onChange); }
  } }))]);
}

/* ---------- filtros ---------- */
const OPS = {
  contains: 'contém', not_contains: 'não contém', is: 'é', is_not: 'não é', starts_with: 'começa com', ends_with: 'termina com', empty: 'está vazio', not_empty: 'não está vazio',
  eq: '=', neq: '≠', gt: '>', lt: '<', gte: '≥', lte: '≤', before: 'é antes de', after: 'é depois de', on_or_before: 'é em ou antes de', on_or_after: 'é em ou depois de', within: 'está dentro de',
  checked: 'está marcada', unchecked: 'não está marcada'
};
const RELDATES = { '@today': 'hoje', '@tomorrow': 'amanhã', '@yesterday': 'ontem', '@one_week_ago': 'há uma semana', '@one_week_from_now': 'daqui a uma semana', '@one_month_ago': 'há um mês', '@one_month_from_now': 'daqui a um mês' };
const WITHIN = { this_week: 'esta semana', this_month: 'este mês', this_year: 'este ano', past_week: 'a semana passada', past_month: 'o mês passado', past_year: 'o ano passado', next_week: 'a próxima semana', next_month: 'o próximo mês', next_year: 'o próximo ano' };
const FK = new WeakMap();
function filterKind(prop) {
  const t = prop.type;
  if (t === 'rollup' && prop.fn) { const f = AGG_ALIAS[prop.fn] || prop.fn; if (/^(show_original|show_unique)$/.test(f)) return 'multi'; if (/^(earliest|latest)$/.test(f)) return 'date'; if (f === 'date_range') return 'text'; return 'number'; }
  if (t === 'formula' || t === 'rollup') {
    const c = FK.get(prop); if (c && c.e === VEPOCH) return c.k;
    const r = Store.rows(dbOfProp(prop) || '', false); let k = 'text';
    for (const row of r.slice(0, 20)) { const v = valueOf(row, prop); if (v != null && v !== '' && !(v && v.__err)) { k = kindOf(prop, v); break; } }
    k = k === 'list' ? 'multi' : k; FK.set(prop, { e: VEPOCH, k }); return k;
  }
  if (t === 'number' || t === 'unique_id') return 'number';
  if (t === 'select' || t === 'status') return 'select';
  if (t === 'multi_select') return 'multi';
  if (t === 'relation') return 'relation';
  if (t === 'person' || t === 'created_by' || t === 'edited_by') return 'person';
  if (t === 'files') return 'files';
  if (t === 'date' || t === 'created_time' || t === 'edited_time') return 'date';
  if (t === 'checkbox') return 'checkbox';
  return 'text';
}
function dbOfProp(prop) { for (const p of Store.all()) if (p.kind === 'db' && p.schema && p.schema.includes(prop)) return p.id; return null; }
function opsFor(kind) {
  switch (kind) {
    case 'number': return ['eq', 'neq', 'gt', 'lt', 'gte', 'lte', 'empty', 'not_empty'];
    case 'select': return ['is', 'is_not', 'empty', 'not_empty'];
    case 'multi': case 'relation': case 'person': return ['contains', 'not_contains', 'empty', 'not_empty'];
    case 'files': return ['empty', 'not_empty'];
    case 'date': return ['is', 'before', 'after', 'on_or_before', 'on_or_after', 'within', 'empty', 'not_empty'];
    case 'checkbox': return ['checked', 'unchecked'];
    default: return ['contains', 'not_contains', 'is', 'is_not', 'starts_with', 'ends_with', 'empty', 'not_empty'];
  }
}
const NOVAL = new Set(['empty', 'not_empty', 'checked', 'unchecked']);
function defaultOp(db, prop) { return opsFor(filterKind(prop))[0]; }
function resolveRelDate(v) {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  switch (v) { case '@today': break; case '@tomorrow': d.setDate(d.getDate() + 1); break; case '@yesterday': d.setDate(d.getDate() - 1); break; case '@one_week_ago': d.setDate(d.getDate() - 7); break; case '@one_week_from_now': d.setDate(d.getDate() + 7); break; case '@one_month_ago': d.setMonth(d.getMonth() - 1); break; case '@one_month_from_now': d.setMonth(d.getMonth() + 1); break; default: return v; }
  return ymd(d);
}
function withinRange(w) {
  const now = new Date(); now.setHours(0, 0, 0, 0); const s = new Date(now), e = new Date(now);
  if (typeof w === 'object' && w) { if (w.dir === 'past') s.setDate(s.getDate() - (w.unit === 'week' ? 7 : w.unit === 'month' ? 30 : w.unit === 'year' ? 365 : 1) * (w.count || 1)); else e.setDate(e.getDate() + (w.unit === 'week' ? 7 : w.unit === 'month' ? 30 : w.unit === 'year' ? 365 : 1) * (w.count || 1)); return [ymd(s), ymd(e)]; }
  switch (w) {
    case 'this_week': s.setDate(now.getDate() - now.getDay()); e.setDate(s.getDate() + 6); break;
    case 'this_month': s.setDate(1); e.setMonth(now.getMonth() + 1, 0); break;
    case 'this_year': s.setMonth(0, 1); e.setMonth(11, 31); break;
    case 'past_week': s.setDate(now.getDate() - 7); break;
    case 'past_month': s.setMonth(now.getMonth() - 1); break;
    case 'past_year': s.setFullYear(now.getFullYear() - 1); break;
    case 'next_week': e.setDate(now.getDate() + 7); break;
    case 'next_month': e.setMonth(now.getMonth() + 1); break;
    case 'next_year': e.setFullYear(now.getFullYear() + 1); break;
  }
  return [ymd(s), ymd(e)];
}
function matchItem(row, db, f) {
  if (f.items) { const res = f.items.map(x => matchItem(row, db, x)); return (f.op || 'and') === 'or' ? (res.length ? res.some(Boolean) : true) : res.every(Boolean); }
  const prop = db.schema.find(p => p.id === f.prop); if (!prop) return true;
  const v = valueOf(row, prop); const op = f.op; const kind = filterKind(prop);
  if (v && typeof v === 'object' && v.__err) return op === 'empty';
  const isE = kind === 'checkbox' ? !v : isEmptyV(v);
  if (op === 'empty') return isE; if (op === 'not_empty') return !isE;
  if (op === 'checked') return !!v; if (op === 'unchecked') return !v;
  let fv = f.value;
  if (fv === '' || fv == null || (Array.isArray(fv) && !fv.length)) return true;
  if (kind === 'number') { const a = typeof v === 'number' ? v : parseNum(v), b = parseNum(fv); if (a == null || b == null) return false; return { eq: a === b, neq: a !== b, gt: a > b, lt: a < b, gte: a >= b, lte: a <= b }[op] ?? true; }
  if (kind === 'select') {
    const vals = [].concat(fv);
    const hit = vals.some(x => String(x).startsWith('group:') ? (v && statusGroupOf(prop, v) === String(x).slice(6)) : v === x);
    return op === 'is_not' ? !hit : hit;
  }
  if (kind === 'multi' || kind === 'person' || kind === 'relation') {
    const list = (Array.isArray(v) ? v : [v]).map(x => kind === 'relation' || (typeof x === 'string' && Store.get(x) && /^[a-z0-9]{10,}$/.test(x)) ? x : plainText(x));
    const vals = [].concat(fv);
    const hit = vals.some(x => list.includes(x) || list.some(y => norm(y) === norm(x)) || (kind === 'relation' && list.some(id => norm((Store.get(id) || {}).title) === norm(x))));
    return op === 'not_contains' ? !hit : hit;
  }
  if (kind === 'date') {
    const d = v && v.s ? v.s.slice(0, 10) : ''; if (!d) return false;
    const end = v && v.e ? v.e.slice(0, 10) : d;
    if (op === 'within') { const [a, b] = withinRange(fv); return end >= a && d <= b; }
    const t = resolveRelDate(fv);
    return { is: d <= t && end >= t, before: d < t, after: d > t, on_or_before: d <= t, on_or_after: d >= t }[op] ?? true;
  }
  if (kind === 'checkbox') return op === 'is_not' ? !v === !!fv : !!v === !!fv;
  const s = norm(plainText(v)), q = norm(fv);
  return { contains: s.includes(q), not_contains: !s.includes(q), is: s === q, is_not: s !== q, starts_with: s.startsWith(q), ends_with: s.endsWith(q) }[op] ?? true;
}
function sortKey(row, prop) {
  const v = valueOf(row, prop);
  if (v && typeof v === 'object' && v.__err) return null;
  switch (prop.type) {
    case 'number': case 'unique_id': return v;
    case 'checkbox': return v ? 1 : 0;
    case 'select': case 'status': { const i = (prop.options || []).findIndex(o => o.name === v); return i < 0 ? null : (prop.type === 'status' ? STATUS_GROUPS.findIndex(g => g[0] === statusGroupOf(prop, v)) * 1000 + i : i); }
  }
  const k = kindOf(prop, v);
  if (k === 'number') return v; if (k === 'checkbox') return v ? 1 : 0;
  if (k === 'date') return v && v.s ? v.s : null;
  const t = norm(displayText(row, prop)); return t || null;
}
function cmpRows(a, b, sorts, db) {
  for (const s of sorts) {
    const p = db.schema.find(x => x.id === s.prop); if (!p) continue;
    const x = sortKey(a, p), y = sortKey(b, p);
    if (x === y) continue; if (x == null) return 1; if (y == null) return -1;
    const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'pt-BR', { numeric: true });
    if (c) return s.dir === 'desc' ? -c : c;
  }
  return (a.order ?? a.createdAt ?? 0) - (b.order ?? b.createdAt ?? 0);
}

/* ---------- grupos ---------- */
function groupable(prop) { return !['files', 'button'].includes(prop.type); }
const DATE_GROUPS = { relative: 'Relativo', day: 'Dia', week: 'Semana', month: 'Mês', year: 'Ano' };
function groupKeysOf(row, prop, g) {
  const v = valueOf(row, prop);
  const k = kindOf(prop, v);
  if (prop.type === 'status' && g && g.byGroup) return [v ? statusGroupOf(prop, v) : 'todo'];
  if (prop.type === 'multi_select' || prop.type === 'person' || prop.type === 'relation' || prop.type === 'created_by' || prop.type === 'edited_by' || k === 'list') { const l = Array.isArray(v) ? v.map(x => typeof x === 'object' ? plainText(x) : x) : []; return l.length ? l : ['']; }
  if (k === 'checkbox') return [v ? 'true' : 'false'];
  if (k === 'date') {
    if (!v || !v.s) return [''];
    const d = parseYmd(v.s); const by = (g && g.dateBy) || 'relative';
    if (by === 'day') return [ymd(d)];
    if (by === 'week') { const s = new Date(d); s.setDate(d.getDate() - d.getDay()); return ['w:' + ymd(s)]; }
    if (by === 'year') return ['y:' + d.getFullYear()];
    if (by === 'month') return ['m:' + d.getFullYear() + '-' + pad2(d.getMonth() + 1)];
    const t = new Date(); t.setHours(0, 0, 0, 0); const diff = Math.round((new Date(d).setHours(0, 0, 0, 0) - t) / 864e5);
    if (diff === 0) return ['r:0today']; if (diff === 1) return ['r:1tomorrow']; if (diff === -1) return ['r:-1yesterday'];
    if (diff > 1 && diff <= 7) return ['r:2next7']; if (diff < -1 && diff >= -7) return ['r:-2last7'];
    if (diff > 7 && diff <= 30) return ['r:3next30']; if (diff < -7 && diff >= -30) return ['r:-3last30'];
    return ['m:' + d.getFullYear() + '-' + pad2(d.getMonth() + 1)];
  }
  if (k === 'number') return [v == null ? '' : String(v)];
  if (prop.type === 'text' || prop.type === 'title' || k === 'text') return [htmlText(v || '').trim()];
  return [v == null ? '' : String(v)];
}
function groupLabel(prop, key, g) {
  if (key === '') return 'Sem ' + prop.name.toLowerCase();
  if (prop.type === 'status' && g && g.byGroup) return (STATUS_GROUPS.find(x => x[0] === key) || [0, key])[1];
  if (key === 'true') return prop.name + ' ✓'; if (key === 'false') return prop.name + ' —';
  if (prop.type === 'relation') return (Store.get(key) || {}).title || 'Sem título';
  if (/^r:/.test(key)) return { 'r:0today': 'Hoje', 'r:1tomorrow': 'Amanhã', 'r:-1yesterday': 'Ontem', 'r:2next7': 'Próximos 7 dias', 'r:-2last7': 'Últimos 7 dias', 'r:3next30': 'Próximos 30 dias', 'r:-3last30': 'Últimos 30 dias' }[key];
  if (/^m:/.test(key)) { const [y, m] = key.slice(2).split('-'); return MESES[+m - 1][0].toUpperCase() + MESES[+m - 1].slice(1) + ' de ' + y; }
  if (/^w:/.test(key)) return 'Semana de ' + fmtDay(key.slice(2));
  if (/^y:/.test(key)) return key.slice(2);
  if (/^\d{4}-\d{2}-\d{2}$/.test(key)) return fmtDay(key);
  if (prop.type === 'number' && key !== '') return fmtNumber(+key, prop);
  return key;
}
function groupNode(prop, key, g) {
  if (key !== '' && (prop.type === 'select' || prop.type === 'multi_select' || (prop.type === 'status' && !(g && g.byGroup)))) return tagNode(prop, key);
  if (key !== '' && (prop.type === 'person' || prop.type === 'created_by')) return personNode(key);
  if (key !== '' && prop.type === 'relation') return pageChip(key);
  if (prop.type === 'checkbox') { const cb = h('input', { type: 'checkbox', class: 'chk', disabled: true }); cb.checked = key === 'true'; return h('span', { class: 'gl' }, cb, h('span', { text: ' ' + prop.name })); }
  return h('span', { class: 'gl' + (key === '' ? ' mut' : ''), text: groupLabel(prop, key, g) });
}
function groupOrder(prop, keys, g) {
  let order;
  if (prop.type === 'status' && g && g.byGroup) order = STATUS_GROUPS.map(x => x[0]);
  else if (OPTY.has(prop.type)) order = (prop.options || []).map(o => o.name);
  else if (prop.type === 'checkbox') order = ['true', 'false'];
  else order = [...keys].filter(k => k !== '').sort((a, b) => (g && g.sort === 'desc' ? -1 : 1) * String(a).localeCompare(String(b), 'pt-BR', { numeric: true }));
  if (g && g.sort === 'desc' && OPTY.has(prop.type)) order.reverse();
  if (g && Array.isArray(g.order) && g.order.length) { const o = g.order.filter(k => order.includes(k)); for (const k of order) if (!o.includes(k)) o.push(k); order = o; }
  return [''].concat(order.filter(k => k !== ''));
}
/* valor a gravar quando um item é solto num grupo */
function applyGroup(row, prop, from, to, g) {
  if (READONLY.has(prop.type) || prop.type === 'title') return false;
  if (prop.type === 'status' && g && g.byGroup) { if (to === '') return false; const o = (prop.options || []).find(x => (x.group || 'todo') === to); if (!o) return false; setVal(row, prop, o.name); return true; }
  if (prop.type === 'multi_select' || prop.type === 'person' || prop.type === 'relation') {
    let l = (valueOf(row, prop) || []).filter(x => x !== from);
    if (to !== '' && !l.includes(to)) l.push(to);
    if (prop.type === 'relation') { setRelation(row, prop, l); return 'done'; }
    setVal(row, prop, l); return true;
  }
  if (prop.type === 'checkbox') { setVal(row, prop, to === 'true'); return true; }
  if (prop.type === 'date') { if (to === '') { setVal(row, prop, null); return true; } if (/^\d{4}-\d{2}-\d{2}$/.test(to)) { setVal(row, prop, { s: to }); return true; } return false; }
  if (prop.type === 'number') { setVal(row, prop, to === '' ? null : +to); return true; }
  setVal(row, prop, to === '' ? null : to); return true;
}
