/* Bloco — aplicativo: barra lateral, navegação, busca, importação, lixeira */
'use strict';

let mainEd = null, peekEd = null, currentId = null, routed = false;
const expanded = new Set((() => { try { return JSON.parse(localStorage.getItem('bloco-open') || '[]'); } catch (e) { return []; } })());
const saveExpanded = () => { try { localStorage.setItem('bloco-open', JSON.stringify([...expanded])); } catch (e) { } };
const isNarrow = () => matchMedia('(max-width: 820px)').matches;

/* ---------- navegação ---------- */
function go(id) {
  closePeek();
  if (isNarrow()) $('#app').classList.add('sb-hidden');
  if (location.hash === '#p-' + id) route(); else location.hash = 'p-' + id;
}
function route() {
  closePops();
  const m = /^#p-([a-z0-9]+)(?:\.([a-z0-9]+))?$/.exec(location.hash);
  let id = m && m[1]; const blockId = m && m[2];
  let p = id && Store.get(id);
  if (p && Store.isRow(p) && Store.isGone(p)) p = null;
  if (!p || Store.isGone(p)) {
    if (id && !Store.loaded) return showLoading();
    const last = (typeof Settings !== 'undefined' && Settings.get('startPage', '') && Store.get(Settings.get('startPage', '')) && !Store.isGone(Store.get(Settings.get('startPage', '')))) ? Settings.get('startPage', '') : (() => { try { return localStorage.getItem('bloco-last'); } catch (e) { return null; } })();
    const lp = last && Store.get(last);
    if (!id && lp && !Store.isGone(lp)) { p = lp; history.replaceState(null, '', '#p-' + lp.id); }
    else {
      const first = Store.children(null)[0];
      if (!id && first) { p = first; history.replaceState(null, '', '#p-' + first.id); }
      else { if (!Store.loaded && !Store.pages.size) return showLoading(); return showWelcome(!!id); }
    }
  }
  routed = true;
  if (currentId !== p.id || !mainEd) {
    if (mainEd) mainEd.destroy();
    currentId = p.id;
    $('#view').scrollTop = 0;
    mainEd = new PageEditor($('#view'), p.id);
  }
  try { localStorage.setItem('bloco-last', p.id); } catch (e) { }
  for (const a of Store.ancestors(p)) if (!expanded.has(a.id)) { expanded.add(a.id); saveExpanded(); }
  renderCrumbs(); renderSidebar();
  document.title = (p.icon && !/^(n:|i:|u:|\/)/.test(p.icon) ? p.icon + ' ' : '') + (p.title || 'Sem título') + ' · Bloco';
  if (blockId) setTimeout(() => { const n = $('#view').querySelector(`.blk[data-id="${blockId}"]`); if (n) { n.scrollIntoView({ block: 'center' }); flash(n); } }, 80);
}
function showLoading() { if (mainEd) { mainEd.destroy(); mainEd = null; } currentId = null; $('#view').innerHTML = '<div class="boot">Carregando suas páginas…</div>'; renderCrumbs(); }
function showWelcome(missing) {
  if (mainEd) { mainEd.destroy(); mainEd = null; }
  currentId = null; routed = true;
  const v = $('#view'); v.innerHTML = '';
  const w = h('div', { class: 'welcome' },
    h('div', { class: 'stack-art', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i'), h('i')),
    h('h1', { text: missing ? 'Essa página não existe mais' : 'Seu caderno começa aqui' }),
    h('p', { text: missing ? 'Ela pode ter ido para a lixeira. Escolha outra na barra lateral ou comece algo novo.' : 'Escreva em blocos, organize em páginas dentro de páginas e monte bancos de dados com tabela, quadro, calendário, galeria e lista. Já tem tudo no Notion? Traga com a exportação em Markdown & CSV.' }));
  const cards = h('div', { class: 'wel-cards' },
    h('button', { class: 'wel-card', onclick: () => newPage(null) }, h('span', { class: 'wi', text: '✎' }), h('b', { text: 'Nova página' }), h('span', { text: 'Uma página em branco para escrever.' })),
    h('button', { class: 'wel-card', onclick: () => openImport() }, h('span', { class: 'wi', text: '⇣' }), h('b', { text: 'Importar do Notion' }), h('span', { text: 'Envie o .zip exportado e tudo vem junto.' })),
    h('button', { class: 'wel-card', onclick: () => { const p = Store.create({ title: 'Tarefas', kind: 'page' }); makeDatabase(p, 'board'); go(p.id); } }, h('span', { class: 'wi', text: '▥' }), h('b', { text: 'Novo banco de dados' }), h('span', { text: 'Um quadro com status, data e tags.' })));
  w.append(cards); v.append(w);
  renderCrumbs(); renderSidebar();
  document.title = 'Bloco';
}
function rerenderAll() { if (mainEd) mainEd.render(); if (peekEd) peekEd.render(); renderSidebar(); }
function openRow(id) { openPeek(id); }
function openPeek(id, center) {
  const p = Store.get(id); if (!p) return;
  if (peekEd) peekEd.destroy();
  $('#peek').hidden = false; $('#peek').classList.toggle('center', !!center); $('#peekScrim').hidden = !center;
  peekEd = new PageEditor($('#peekBody'), id, { peek: true });
  $('#peekBody').scrollTop = 0;
  if (!p.title) setTimeout(() => { const t = $('#peekBody .page-title'); t && setCaret(t); }, 30);
}
function closePeek() { if (peekEd) { peekEd.destroy(); peekEd = null; } $('#peek').hidden = true; $('#peekScrim').hidden = true; }
function newPage(parentId, o = {}) {
  const parent = parentId && Store.get(parentId);
  if (parent && parent.kind === 'db') { const r = newRow(parent, {}); openPeek(r.id); return r; }
  const p = Store.create(Object.assign({ parent: parentId || null }, o));
  if (parent) { parent.blocks = parent.blocks || []; parent.blocks.push(newBlock('page', { pageId: p.id })); Store.touch(parent); expanded.add(parent.id); saveExpanded(); }
  go(p.id);
  setTimeout(() => { const t = $('#view .page-title'); t && setCaret(t); }, 40);
  return p;
}

/* ---------- barra lateral ---------- */
const renderSidebarSoon = debounce(() => renderSidebar(), 120);
function renderSidebar() {
  const tree = $('#tree'); tree.innerHTML = '';
  const roots = Store.children(null);
  if (!roots.length) tree.append(h('div', { class: 'empty-tree', text: Store.loaded ? 'Nenhuma página ainda' : 'Carregando…' }));
  for (const r of roots) addNode(tree, r, 0);
  const favs = Store.all().filter(p => p.favorite && !Store.isGone(p)).sort((a, b) => (a.title || '').localeCompare(b.title || ''));
  $('#favSec').hidden = !favs.length;
  const fl = $('#favList'); fl.innerHTML = '';
  for (const f of favs) addNode(fl, f, 0, true);
}
function addNode(box, p, depth, flat) {
  const kids = flat ? [] : Store.children(p.id);
  const open = expanded.has(p.id) && !flat;
  const n = h('div', { class: 'node' + (p.id === currentId ? ' on' : ''), style: { paddingLeft: (depth * 14 + 4) + 'px' }, draggable: flat ? 'false' : 'true', role: 'treeitem', 'aria-expanded': kids.length ? String(open) : null });
  const tw = h('button', { class: 'tw' + (open ? ' open' : ''), text: '▶', 'aria-label': open ? 'Recolher' : 'Expandir', style: { visibility: kids.length ? 'visible' : 'hidden' } });
  tw.addEventListener('click', e => { e.stopPropagation(); if (expanded.has(p.id)) expanded.delete(p.id); else expanded.add(p.id); saveExpanded(); renderSidebar(); });
  n.append(tw, h('span', { class: 'ni', html: iconHtml(p) }), h('span', { class: 'nt', text: p.title || 'Sem título' }));
  const acts = h('span', { class: 'na' },
    h('button', { text: '⋯', title: 'Opções', 'aria-label': 'Opções da página', onclick: e => { e.stopPropagation(); pageMenu(e.currentTarget, p.id); } }),
    p.kind === 'db' ? null : h('button', { text: '＋', title: 'Nova subpágina', 'aria-label': 'Nova subpágina', onclick: e => { e.stopPropagation(); newPage(p.id); } }));
  n.append(acts);
  n.addEventListener('click', () => go(p.id));
  n.addEventListener('contextmenu', e => { e.preventDefault(); pageMenu({ x: e.clientX, y: e.clientY }, p.id); });
  if (!flat) {
    n.addEventListener('dragstart', e => { e.dataTransfer.setData('text/x-bloco-page', p.id); e.dataTransfer.effectAllowed = 'move'; window._dragPage = p.id; });
    n.addEventListener('dragend', () => { window._dragPage = null; });
    n.addEventListener('dragover', e => { const d = window._dragPage; if (d && d !== p.id && p.kind !== 'db' && !Store.descendants(d).some(x => x.id === p.id)) { e.preventDefault(); n.classList.add('drop-in'); } });
    n.addEventListener('dragleave', () => n.classList.remove('drop-in'));
    n.addEventListener('drop', e => { e.preventDefault(); n.classList.remove('drop-in'); const d = window._dragPage; window._dragPage = null; if (d) movePage(d, p.id); });
  }
  box.append(n);
  if (open) for (const c of kids) addNode(box, c, depth + 1);
}
function renderCrumbs() {
  const c = $('#crumbs'); c.innerHTML = '';
  const p = currentId && Store.get(currentId);
  $('#btnFav').hidden = $('#btnPageMenu').hidden = !p;
  const cb = $('#btnComments'); if (cb) { const n = p ? (p.comments || []).filter(d => !d.resolved).length : 0; cb.hidden = !p || p.kind === 'db'; cb.textContent = n ? '💬 ' + n : '💬'; }
  if (!p) return;
  $('#btnFav').textContent = p.favorite ? '★' : '☆';
  $('#btnFav').title = p.favorite ? 'Remover dos favoritos' : 'Favoritar';
  const chain = [...Store.ancestors(p), p];
  const show = chain.length > 4 ? [chain[0], null, ...chain.slice(-2)] : chain;
  show.forEach((x, i) => {
    if (i) c.append(h('span', { class: 'sep', text: '/' }));
    if (!x) { c.append(h('span', { class: 'sep', text: '…' })); return; }
    c.append(h('a', { href: '#p-' + x.id, onclick: e => { e.preventDefault(); go(x.id); } }, x.icon ? h('span', { class: 'ci', html: iconHtml(x) }) : null, (x.icon ? ' ' : '') + (x.title || 'Sem título')));
  });
}

/* ---------- ações de página ---------- */
function pageMenu(anchor, id) {
  const p = Store.get(id); if (!p) return;
  openMenu(anchor, [
    { label: p.favorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos', icon: p.favorite ? '★' : '☆', onClick: () => { p.favorite = !p.favorite; Store.touch(p); renderCrumbs(); } },
    { label: 'Duplicar', icon: '⧉', onClick: () => { const c = duplicatePage(id); if (c) go(c.id); } },
    { label: 'Mover para…', icon: '↪', onClick: () => pagePicker(anchor && anchor.getBoundingClientRect ? anchor : $('#btnPageMenu'), 'Mover para qual página?', target => movePage(id, target), t => t.kind !== 'db' && t.id !== id && !Store.descendants(id).some(d => d.id === t.id)) },
    Store.isRow(p) ? null : { label: 'Mover para o topo', icon: '⇡', onClick: () => movePage(id, null) },
    p.kind !== 'db' ? { label: 'Fonte: ' + ({ default: 'Padrão', serif: 'Serifada', mono: 'Monoespaçada' }[p.font || 'default']), icon: 'Ag', sub: () => [['default', 'Padrão'], ['serif', 'Serifada'], ['mono', 'Monoespaçada']].map(([k, n]) => ({ label: n, checked: (p.font || 'default') === k, onClick: () => { p.font = k; Store.touch(p); rerenderAll(); } })) } : null,
    p.kind !== 'db' ? { label: 'Texto pequeno', icon: 'a', checked: !!p.small, onClick: () => { p.small = !p.small; Store.touch(p); rerenderAll(); } } : null,
    p.kind !== 'db' ? { label: 'Largura total', icon: '↔', checked: !!p.full, onClick: () => { p.full = !p.full; Store.touch(p); rerenderAll(); } } : null,
    { label: p.locked ? (p.kind === 'db' ? 'Desbloquear banco de dados' : 'Desbloquear página') : (p.kind === 'db' ? 'Bloquear banco de dados' : 'Bloquear página'), icon: p.locked ? '🔓︎' : '🔒︎', onClick: () => { p.locked = !p.locked; Store.touch(p); rerenderAll(); renderCrumbs(); for (const v of DBViews) v.refresh(); } },
    { label: p.verified ? 'Verificação' : 'Verificar página', icon: '✓', sub: () => { const it = []; const set = (days) => { p.verified = { at: Date.now(), until: days ? Date.now() + days * 864e5 : null, by: 'Você' }; Store.touch(p); rerenderAll(); }; it.push({ label: 'Por 7 dias', onClick: () => set(7) }, { label: 'Por 30 dias', onClick: () => set(30) }, { label: 'Por 90 dias', onClick: () => set(90) }, { label: 'Sem prazo', onClick: () => set(0) }); if (p.verified) it.push({ label: 'Remover verificação', danger: true, onClick: () => { delete p.verified; Store.touch(p); rerenderAll(); } }); return it; } },
    p.kind !== 'db' ? { label: 'Histórico de versões', icon: '◷', onClick: () => openVersions(id) } : null,
    p.kind !== 'db' ? { label: 'Personalizar página', icon: '⚙', onClick: () => openCustomize(id) } : null,
    p.kind !== 'db' ? { label: 'Comentários', icon: '💬', onClick: () => openCommentsPanel($('#btnComments')) } : null,
    'sep',
    { label: p.kind === 'db' ? 'Exportar CSV' : 'Exportar Markdown', icon: '⇣', onClick: () => p.kind === 'db' ? saveDownload(safeName(p.title || 'banco') + '.csv', dbToCsv(p)) : saveDownload(safeName(p.title || 'pagina') + '.md', pageToMd(p)) },
    { label: 'Exportar com subpáginas (.zip)', icon: '⇣', onClick: async () => { try { toast('Preparando o .zip…'); const b = await exportZip(id); await saveDownload(safeName(p.title || 'pagina') + '.zip', b); } catch (e) { toast(e.message || 'Falha ao exportar'); } } },
    { label: 'Exportar PDF', icon: '⇣', onClick: () => openPdfExport(id) },
    { label: 'Exportar HTML', icon: '⇣', onClick: () => exportHtml(id) },
    { label: 'Imprimir ou salvar PDF', icon: '⎙', onClick: () => { if (currentId !== id) go(id); setTimeout(printPage, 120); } },
    'sep',
    { label: 'Mover para a lixeira', icon: '🗑︎', danger: true, onClick: () => trashPage(id) }
  ], anchor && anchor.getBoundingClientRect ? { alignRight: anchor.id === 'btnPageMenu' } : {});
}
function trashPage(id) {
  const p = Store.get(id); if (!p) return;
  p.trashed = true; p.trashedAt = Date.now(); Store.touch(p);
  const back = p.parent && Store.get(p.parent);
  if (peekEd && (peekEd.id === id || Store.ancestors(Store.get(peekEd.id) || {}).some(a => a.id === id))) closePeek();
  if (currentId === id || Store.ancestors(Store.get(currentId) || {}).some(a => a.id === id)) { if (back && !Store.isGone(back)) go(back.id); else { location.hash = ''; route(); } }
  renderSidebar(); for (const v of DBViews) v.refresh();
  toast('“' + (p.title || 'Sem título') + '” foi para a lixeira', { action: { label: 'Desfazer', fn: () => { p.trashed = false; Store.touch(p); renderSidebar(); for (const v of DBViews) v.refresh(); if (mainEd) mainEd.refresh(); } } });
}
function movePage(id, target) {
  const p = Store.get(id); if (!p || p.parent === target) return;
  const old = p.parent && Store.get(p.parent);
  if (old && old.blocks) { const before = old.blocks.length; old.blocks = old.blocks.filter(b => !((b.type === 'page' || b.type === 'db') && b.pageId === id)); if (old.blocks.length !== before) Store.touch(old); }
  const nt = target && Store.get(target);
  if (nt) { nt.blocks = nt.blocks || []; nt.blocks.push(newBlock('page', { pageId: id })); Store.touch(nt); expanded.add(nt.id); saveExpanded(); }
  p.parent = target || null; p.order = Date.now(); Store.touch(p);
  renderSidebar(); rerenderAll();
  toast('Página movida para ' + (nt ? '“' + (nt.title || 'Sem título') + '”' : 'o topo'));
}
function duplicatePage(id) {
  const root = Store.get(id); if (!root) return null;
  const all = [root, ...Store.descendants(id)];
  const map = new Map(all.map(p => [p.id, uid()]));
  const remap = (x) => map.get(x) || x;
  const copies = all.map(p => {
    const c = clone(p); c.id = map.get(p.id); c.parent = p.id === id ? p.parent : remap(p.parent);
    c.createdAt = c.updatedAt = Date.now(); delete c.favorite;
    for (const b of c.blocks || []) { b.id = uid(10); if (b.pageId) b.pageId = remap(b.pageId); if (b.text) b.text = b.text.replace(/#p-([a-z0-9]+)/g, (m, x) => '#p-' + remap(x)); }
    if (c.props) for (const k in c.props) if (Array.isArray(c.props[k])) c.props[k] = c.props[k].map(remap);
    if (c.schema) for (const s of c.schema) if (s.target) s.target = remap(s.target);
    return c;
  });
  copies[0].title = (root.title || 'Sem título') + ' (cópia)';
  copies[0].order = (root.order || 0) + 1;
  Store.putMany(copies);
  const par = root.parent && Store.get(root.parent);
  if (par && par.kind !== 'db') { const i = (par.blocks || []).findIndex(b => b.pageId === id); par.blocks.splice(i < 0 ? par.blocks.length : i + 1, 0, newBlock('page', { pageId: copies[0].id })); Store.touch(par); }
  return copies[0];
}

/* ---------- busca ---------- */
const SearchF = { titles: false, type: '', edited: '', sort: 'rel', within: null };
function openSearch() {
  openModal('Buscar', (body, close, m) => {
    m.querySelector('h2').remove(); body.remove();
    m.classList.add('smodal');
    const inp = h('input', { class: 'search-in', type: 'search', placeholder: 'Buscar páginas e conteúdo…', 'aria-label': 'Buscar' });
    const f = SearchF;
    const mk = (label, k, opts) => { const s = h('select', { class: 'sf' + (f[k] ? ' on' : ''), 'aria-label': label }, ...opts.map(([v, n]) => h('option', { value: v, text: n, selected: String(f[k]) === String(v) }))); s.addEventListener('change', () => { f[k] = s.value === 'true' ? true : s.value === 'false' ? false : s.value; s.classList.toggle('on', !!f[k] && f[k] !== 'rel'); sel = 0; draw(); }); return s; };
    const within = h('button', { class: 'sf' + (f.within ? ' on' : ''), text: f.within && Store.get(f.within) ? 'Em: ' + (Store.get(f.within).title || 'Sem título') : 'Em qualquer página', onclick: () => { if (f.within) { f.within = null; within.textContent = 'Em qualquer página'; within.classList.remove('on'); draw(); return; } pagePicker(within, 'Buscar dentro de…', id => { f.within = id; within.textContent = 'Em: ' + (Store.get(id).title || 'Sem título') + ' ✕'; within.classList.add('on'); draw(); setTimeout(() => inp.focus(), 0); }); } });
    const bar = h('div', { class: 'sfbar' }, mk('Onde', 'titles', [[false, 'Títulos e conteúdo'], [true, 'Só títulos']]), mk('Tipo', 'type', [['', 'Todos os tipos'], ['page', 'Páginas'], ['db', 'Bancos de dados'], ['row', 'Itens de bancos']]), mk('Editado', 'edited', [['', 'Qualquer data'], ['1', 'Hoje'], ['7', 'Últimos 7 dias'], ['30', 'Últimos 30 dias']]), within, mk('Ordenar', 'sort', [['rel', 'Mais relevantes'], ['edited', 'Editados recentemente'], ['created', 'Criados recentemente']]));
    const res = h('div', { class: 'sres' });
    m.append(inp, bar, res);
    let sel = 0, list = [];
    const draw = () => {
      const q = norm(inp.value.trim()); res.innerHTML = ''; list = [];
      let pages = Store.all().filter(p => !Store.isGone(p) && !p.template);
      if (f.type === 'page') pages = pages.filter(p => p.kind !== 'db' && !Store.isRow(p));
      else if (f.type === 'db') pages = pages.filter(p => p.kind === 'db');
      else if (f.type === 'row') pages = pages.filter(p => Store.isRow(p));
      if (f.edited) { const lim = f.edited === '1' ? new Date(new Date().setHours(0, 0, 0, 0)).getTime() : Date.now() - +f.edited * 864e5; pages = pages.filter(p => (p.updatedAt || 0) >= lim); }
      if (f.within && Store.get(f.within)) { const set = new Set(Store.descendants(f.within).map(x => x.id)); pages = pages.filter(p => set.has(p.id)); }
      if (!q) list = pages.map(p => ({ p, score: 0 }));
      else {
        for (const p of pages) {
          const t = norm(p.title);
          if (t.includes(q)) { list.push({ p, score: t === q ? 4 : t.startsWith(q) ? 3 : 2 }); continue; }
          if (f.titles) continue;
          let hit = null;
          for (const b of flatBlocks(p.blocks)) { const txt = b.type === 'table' ? (b.rows || []).flat().map(htmlText).join(' ') : b.type === 'code' || b.type === 'equation' ? (b.text || '') : htmlText(b.text); const k = norm(txt).indexOf(q); if (k >= 0) { hit = txt.slice(Math.max(0, k - 40), k + 80); break; } }
          if (!hit && p.props) { const txt = Object.values(p.props).map(v => typeof v === 'string' ? htmlText(v) : Array.isArray(v) ? v.filter(x => typeof x === 'string' && !/^[a-z0-9]{14,}$/.test(x)).join(' ') : '').join(' · '); const k = norm(txt).indexOf(q); if (k >= 0) hit = txt.slice(Math.max(0, k - 40), k + 80); }
          if (!hit && p.comments) for (const d of p.comments) for (const it of d.items || []) { const k = norm(it.text).indexOf(q); if (k >= 0 && !hit) hit = '💬 ' + it.text.slice(Math.max(0, k - 40), k + 80); }
          if (hit) list.push({ p, score: 1, snip: hit });
        }
      }
      const by = f.sort === 'created' ? (a, b) => (b.p.createdAt || 0) - (a.p.createdAt || 0) : f.sort === 'edited' || !q ? (a, b) => (b.p.updatedAt || 0) - (a.p.updatedAt || 0) : (a, b) => b.score - a.score || (b.p.updatedAt || 0) - (a.p.updatedAt || 0);
      list.sort(by); list = list.slice(0, q ? 50 : 12);
      sel = Math.min(sel, Math.max(0, list.length));
      res.append(h('div', { class: 'mlabel', text: q ? (list.length ? 'Resultados' : 'Nada encontrado') : (f.type || f.edited || f.within ? 'Páginas' : 'Recentes') }));
      list.forEach((r, i) => {
        const anc = Store.ancestors(r.p).map(a => a.title || 'Sem título').join(' / ');
        const row = h('div', { class: 'sr' + (i === sel ? ' act' : '') }, h('span', { class: 'si', html: iconHtml(r.p) }), h('div', { style: { minWidth: '0', flex: '1' } }, h('div', { class: 'st', text: r.p.title || 'Sem título' }), anc ? h('div', { class: 'sp', text: anc }) : null, r.snip ? h('div', { class: 'ss', text: '…' + r.snip + '…' }) : null), h('span', { class: 'sd', text: relStamp(r.p.updatedAt || r.p.createdAt || Date.now()) }));
        row.addEventListener('click', () => pick(i)); res.append(row);
      });
      if (q) { const i = list.length; const row = h('div', { class: 'sr' + (sel === i ? ' act' : '') }, h('span', { class: 'si', text: '＋' }), h('div', { class: 'st', text: 'Criar página “' + inp.value.trim() + '”' })); row.addEventListener('click', () => pick(i)); res.append(row); }
      const a = res.querySelector('.act'); a && a.scrollIntoView({ block: 'nearest' });
    };
    const pick = (i) => {
      close();
      if (i < list.length) { const p = list[i].p; if (Store.isRow(p)) { go(p.parent); setTimeout(() => openPeek(p.id), 60); } else go(p.id); }
      else newPage(null, { title: inp.value.trim() });
    };
    inp.addEventListener('input', () => { sel = 0; draw(); });
    inp.addEventListener('keydown', e => {
      const n = list.length + (inp.value.trim() ? 1 : 0);
      if (e.key === 'ArrowDown') { e.preventDefault(); sel = (sel + 1) % Math.max(1, n); draw(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); sel = (sel - 1 + n) % Math.max(1, n); draw(); }
      if (e.key === 'Enter') { e.preventDefault(); if (n) pick(sel); }
    });
    draw(); setTimeout(() => inp.focus(), 0);
  }, { noTitle: false });
}

/* ---------- importação ---------- */
function keepAwake(ui) {
  // mantém a tela (e o computador) acordados enquanto importa
  let lock = null, on = true, warned = false;
  const chip = h('div', { class: 'iawake', role: 'status' });
  const show = (ok, msg) => { chip.className = 'iawake ' + (ok ? 'ok' : 'warn'); chip.textContent = msg; if (!chip.isConnected && ui.bar && ui.bar.parentNode) ui.bar.parentNode.insertBefore(chip, ui.bar); };
  const get = async () => {
    if (!on) return;
    if (!('wakeLock' in navigator)) { show(false, 'Este navegador não deixa o site manter a tela acesa. Use o Chrome ou o Edge, ou desative o desligamento da tela até a importação terminar.'); return; }
    if (document.visibilityState !== 'visible') return;
    try {
      lock = await navigator.wakeLock.request('screen');
      show(true, '☀ Tela acesa até a importação terminar. Deixe esta aba aberta.');
      lock.addEventListener('release', () => { lock = null; if (on && document.visibilityState === 'visible') setTimeout(get, 500); else if (on) show(false, 'Outra aba está na frente: a tela pode apagar. Volte para esta aba para mantê-la acesa.'); });
    } catch (e) { show(false, 'Não consegui manter a tela acesa (' + (e.message || e.name) + '). Se puder, desative o desligamento da tela até terminar.'); }
  };
  const vis = () => { if (document.visibilityState === 'visible') get(); else if (!warned) { warned = true; ui.log('A aba saiu da frente: a importação continua, mas a tela só fica acesa com esta aba à vista.'); } };
  const bye = (e) => { e.preventDefault(); e.returnValue = ''; };
  get(); document.addEventListener('visibilitychange', vis); window.addEventListener('beforeunload', bye);
  return () => { on = false; chip.remove(); document.removeEventListener('visibilitychange', vis); window.removeEventListener('beforeunload', bye); try { if (lock) lock.release(); } catch (e) { } };
}
function importReportNode(rep, onDone) {
  const box = h('div', { class: 'irep' });
  box.append(h('div', { class: 'irep-t', text: rep.title }));
  if (rep.lines && rep.lines.length) box.append(h('div', { class: 'mlabel', text: 'Desta importação:' }), h('ul', null, ...rep.lines.map(l => h('li', { text: l }))));
  if (rep.always && rep.always.length) box.append(h('div', { class: 'mlabel', text: rep.lines && rep.lines.length ? 'E, por limitação do formato:' : 'Por limitação do formato, não vieram:' }), h('ul', null, ...rep.always.map(l => h('li', { text: l }))));
  box.append(h('div', { class: 'row', style: { justifyContent: 'flex-end', gap: '8px', marginTop: '8px' } },
    h('button', { class: 'chip-btn', text: 'Copiar lista', onclick: () => writeClip([rep.title, ...(rep.lines || []), ...(rep.always || [])].join('\n')) }),
    h('button', { class: 'btn', text: 'Abrir o que importei', onclick: onDone })));
  return box;
}
function openImport(tab) {
  openModal('Importar do Notion', (body, close, m) => {
    m.classList.add('wide');
    const tabs = h('div', { class: 'itabs' });
    const pane = h('div');
    const cur = currentId && Store.get(currentId);
    let into = null;
    const intoRow = () => {
      if (!(cur && cur.kind !== 'db' && !Store.isRow(cur))) return null;
      const cb = h('input', { type: 'checkbox', class: 'chk' }); cb.checked = !!into;
      cb.addEventListener('change', () => { into = cb.checked ? cur.id : null; });
      return h('label', { class: 'mi', style: { padding: '4px 0' } }, cb, 'Importar dentro de “' + (cur.title || 'Sem título') + '”');
    };
    const progressUI = () => {
      const bar = h('div', { class: 'prog' }, h('i')); const logEl = h('div', { class: 'log' }); const lines = []; let raf = 0;
      const statusEl = h('div', { class: 'istatus', hidden: true });
            return { bar, logEl, statusEl, log: (t) => { lines.push(t); if (lines.length > 400) lines.splice(0, lines.length - 400); if (!raf) raf = requestAnimationFrame(() => { raf = 0; logEl.textContent = lines.join('\n') + '\n'; logEl.scrollTop = logEl.scrollHeight; }); },
        status: (x) => { if (!statusEl.isConnected && bar.isConnected) bar.after(statusEl); statusEl.hidden = false; const n = (v) => Number(v || 0).toLocaleString('pt-BR'); const eta = x.eta == null ? 'calculando o tempo…' : x.eta < 1 ? 'quase lá' : x.eta < 90 ? `faltam ~${x.eta} min` : `faltam ~${(x.eta / 60).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h`; statusEl.textContent = `${n(x.done)} lidos · ${n(x.queued)} na fila · ${x.rate.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} consultas/s · ${eta}`; }, set: (f) => { bar.firstChild.style.width = Math.round(Math.min(1, f) * 100) + '%'; } };
    };
    const finish = async (pages, ui, goTo) => {
      const rep = pages.report;
      ui.log(`Salvando ${pages.length} páginas…`);
      await Store.putMany(pages, (a, b) => ui.set(.6 + .4 * a / b));
      bumpValues(); ui.set(1); ui.log('Pronto!'); renderSidebar(); rerenderAll();
      toast(`Importei ${pages.length} páginas do Notion`);
      if (!rep) { setTimeout(() => { close(); if (goTo) go(goTo); }, 800); return; }
      const rn = importReportNode(rep, () => { close(); if (goTo) go(goTo); }); ui.logEl.after(rn); rn.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    const show = (which) => {
      for (const b of tabs.children) b.classList.toggle('on', b.dataset.t === which);
      pane.innerHTML = '';
      if (which === 'full') fullPane(); else if (which === 'conn') (window.BLOCO_HOSTED ? apiPane() : connPane()); else if (which === 'zip') zipPane(false); else if (which === 'other') otherPane(); else zipPane(true);
    };
    for (const [k, n] of [['full', 'Importação completa'], ['conn', window.BLOCO_HOSTED ? 'Pela API do Notion' : 'Pelo conector (recomendado)'], ['zip', 'Arquivo exportado (.zip)'], ['merge', 'Completar com .zip'], ['other', 'Outros formatos']]) tabs.append(h('button', { 'data-t': k, text: n, onclick: () => show(k) }));
    body.append(tabs, pane);

    function connPane() {
      pane.append(h('p', { text: 'Traz exatamente como está no Notion: tipos e cores das propriedades, visualizações com filtros, ordenação, grupos e layout, modelos, ícones, largura da página, colunas, alternantes e menções. Escolha as páginas ou bancos; as subpáginas vêm junto.' }));
      const q = h('input', { class: 'field', type: 'search', placeholder: 'Buscar no seu Notion…' });
      const list = h('div', { class: 'nlist' }, h('div', { class: 'mlabel', text: 'Digite para buscar suas páginas.' }));
      const picked = new Map();
      const kids = h('input', { type: 'checkbox', class: 'chk' }); kids.checked = true;
      const lim = h('select', { class: 'field', style: { width: 'auto' } }, ...[[0, 'só propriedades'], [100, 'até 100 por banco'], [300, 'até 300 por banco'], [1000, 'até 1.000 por banco'], [100000, 'todas']].map(([v, n]) => h('option', { value: v, text: n, selected: v === 300 })));
      const go2 = h('button', { class: 'btn', text: 'Importar selecionadas', disabled: true });
      const ui = progressUI(); ui.bar.hidden = true;
      const run = debounce(async () => {
        list.innerHTML = ''; list.append(h('div', { class: 'mlabel', text: 'Buscando…' }));
        try {
          const res = await notionSearch(q.value.trim());
          list.innerHTML = '';
          if (!res.length) list.append(h('div', { class: 'mlabel', text: 'Nada encontrado.' }));
          for (const r of res) {
            if (r.type !== 'page' && r.type !== 'database') continue;
            const cb = h('input', { type: 'checkbox', class: 'chk' }); cb.checked = picked.has(r.id);
            cb.addEventListener('change', () => { if (cb.checked) picked.set(r.id, r); else picked.delete(r.id); go2.disabled = !picked.size; go2.textContent = picked.size ? `Importar ${picked.size} selecionada${picked.size > 1 ? 's' : ''}` : 'Importar selecionadas'; });
            list.append(h('label', { class: 'nres' }, cb, h('span', { class: 'nic', html: r.type === 'database' ? ICON_DB : ICON_PAGE }), h('span', { class: 'md' }, h('span', { text: r.title || 'Sem título' }), h('small', { text: (r.path || '') + (r.parent_data_source_url ? ' · item de banco' : '') }))));
          }
        } catch (e) { list.innerHTML = ''; list.append(h('div', { class: 'ierr', text: nErr(e) })); }
      }, 350);
      q.addEventListener('input', run);
      go2.addEventListener('click', async () => {
        if (!picked.size) return; go2.disabled = true; q.disabled = true; ui.bar.hidden = false;
        try {
          let n = 0; const pages = await importFromNotion([...picked.values()].map(r => ({ id: r.id, type: r.type })), { log: ui.log, progress: (c) => ui.set(Math.min(.6, c / (c + 25))), into, rowContentLimit: +lim.value, children: kids.checked });
          if (into) { const tgt = Store.get(into); for (const r of pages.filter(p => p.parent === into)) if (!tgt.blocks.some(b => b.pageId === r.id)) tgt.blocks.push(newBlock(r.kind === 'db' ? 'db' : 'page', { pageId: r.id })); Store.touch(tgt); }
          const first = [...picked.keys()].map(nid)[0];
          await finish(pages, ui, into || (pages.find(p => p.id === first) ? first : null));
        } catch (e) { console.error(e); ui.log('Erro: ' + nErr(e)); go2.disabled = false; q.disabled = false; }
      });
      pane.append(q, list, h('div', { class: 'iopts' },
        h('label', { class: 'mi' }, kids, 'Incluir subpáginas e bancos de dentro'),
        h('label', { class: 'mi' }, h('span', { text: 'Conteúdo das páginas dos itens:' }), lim)), intoRow() || '', h('div', { class: 'row', style: { justifyContent: 'flex-end' } }, go2), ui.bar, ui.logEl,
        h('p', { class: 'fine', text: 'O Notion não entrega o texto das fórmulas nem as imagens enviadas por este caminho. Depois, use “Completar com .zip” com o export em Markdown & CSV para trazer as imagens e os valores das fórmulas. Para as fórmulas voltarem a calcular, cole a expressão em cada uma (clique no nome da propriedade → Editar fórmula).' }));
      setTimeout(() => q.focus(), 0);
      mcpApi().then(m => { if (!m) { list.innerHTML = ''; list.append(h('div', { class: 'ierr', text: 'O conector não funciona nesta visualização. Abra o Bloco no claude.ai ou no app de desktop, ou use a aba Arquivo .zip.' })); } });
    }
    function fullPane() {
      const hosted = !!window.BLOCO_HOSTED;
      pane.append(h('p', { text: 'Junta os dois caminhos para não perder nada: a conexão com o Notion traz a estrutura (tipos e cores das propriedades, fórmulas, relações, rollups, visualizações com filtros e grupos, modelos, blocos sincronizados) e o export em .zip completa o que a API não entrega (comentários resolvidos, blocos sem suporte, imagens que falharem, páginas que a conexão não alcançar, fonte e largura das páginas). No fim aparece a lista do que nenhum dos dois trouxe.' }));
      if (hosted && !NApi.base()) { pane.append(h('div', { class: 'ierr', text: 'Falta configurar o Worker (parte 3 do LEIAME) para conectar a conta do Notion. Enquanto isso, use a aba “Arquivo exportado (.zip)”.' })); return; }
      // 1) conexão
      const step = (n, t) => h('div', { class: 'istep' }, h('span', { class: 'istep-n', text: n }), h('b', { text: t }));
      pane.append(step('1', 'Conectar a conta do Notion'));
      let tokOk = !hosted || !!NApi.token();
      const status = h('div', { class: 'fine' });
      if (hosted) {
        const tokIn = h('input', { class: 'field', style: { flex: '1', width: 'auto', minWidth: '0' }, type: 'password', placeholder: 'Cole o “Internal Integration Secret” (ntn_…)', autocomplete: 'off' }); tokIn.value = NApi.token();
        const save = h('button', { class: 'chip-btn', text: NApi.token() ? 'Trocar token' : 'Salvar token', onclick: async () => { NApi.setToken(tokIn.value.trim()); save.textContent = 'Testando…'; try { await NApi.req('GET', 'users/me'); tokOk = true; save.textContent = 'Conectado'; status.textContent = ''; } catch (e) { tokOk = false; save.textContent = 'Salvar token'; status.textContent = napiErr(e); } upd(); } });
        pane.append(h('div', { class: 'row', style: { gap: '6px', flexWrap: 'nowrap', alignItems: 'center' } }, tokIn, save), status,
          h('details', { class: 'fine' }, h('summary', { text: 'Como pegar o token' }), h('ol', null,
            h('li', null, 'notion.so/profile/integrations → ', h('b', { text: 'Nova integração' }), ' (Interna) com ', h('b', { text: 'Ler conteúdo, Ler comentários e Ler informações de usuários' }), '.'),
            h('li', null, 'Copie o ', h('b', { text: 'Internal Integration Secret' }), ' e cole acima.'),
            h('li', null, 'No Notion, em cada página de topo: ', h('b', { text: '⋯ → Conexões → sua integração' }), '.'))));
      } else {
        mcpApi().then(m => { if (!m) { tokOk = false; status.textContent = 'O conector do Notion não funciona nesta visualização. Abra o Bloco no claude.ai ou no app de desktop.'; upd(); } });
        pane.append(h('p', { class: 'fine', text: 'Usa o conector do Notion do Claude.' }), status);
      }
      // o que importar
      const everything = h('input', { type: 'checkbox', class: 'chk' }); everything.checked = hosted;
      const q = h('input', { class: 'field', type: 'search', placeholder: 'Buscar páginas no Notion…' });
      const list = h('div', { class: 'nlist' }, h('div', { class: 'mlabel', text: 'Digite para buscar.' }));
      const picked = new Map();
      const pickBox = h('div', null, q, list);
      const search = debounce(async () => {
        list.innerHTML = ''; list.append(h('div', { class: 'mlabel', text: 'Buscando…' }));
        try {
          const res = hosted ? await napiSearch(q.value.trim()) : (await notionSearch(q.value.trim())).filter(r => r.type === 'page' || r.type === 'database');
          list.innerHTML = ''; if (!res.length) list.append(h('div', { class: 'mlabel', text: 'Nada encontrado.' }));
          for (const r of res) { const cb = h('input', { type: 'checkbox', class: 'chk' }); cb.checked = picked.has(r.id); cb.addEventListener('change', () => { if (cb.checked) picked.set(r.id, r); else picked.delete(r.id); upd(); }); list.append(h('label', { class: 'nres' }, cb, h('span', { class: 'nic', html: r.type === 'database' ? ICON_DB : ICON_PAGE }), h('span', { class: 'md' }, h('span', { text: r.title || 'Sem título' }), h('small', { text: r.path || '' })))); }
        } catch (e) { list.innerHTML = ''; list.append(h('div', { class: 'ierr', text: hosted ? napiErr(e) : nErr(e) })); }
      }, 350);
      q.addEventListener('input', search);
      if (hosted) {
        const rAll = h('input', { type: 'radio', name: 'iscope', checked: true }), rOne = h('input', { type: 'radio', name: 'iscope' });
        const sync = () => { everything.checked = rAll.checked; pickBox.hidden = everything.checked; upd(); if (!everything.checked) setTimeout(() => q.focus(), 0); };
        rAll.addEventListener('change', sync); rOne.addEventListener('change', sync);
        everything.addEventListener('change', () => { rAll.checked = everything.checked; rOne.checked = !everything.checked; pickBox.hidden = everything.checked; upd(); });
        pane.append(h('div', { class: 'iscope' },
          h('label', { class: 'mi' }, rAll, h('span', null, h('b', { text: 'Tudo' }), ' — tudo o que a integração alcança')),
          h('label', { class: 'mi' }, rOne, h('span', null, h('b', { text: 'Só algumas páginas' }), ' — cada uma vem com todas as subpáginas e bancos de dentro'))));
        pickBox.hidden = true;
      }
      pane.append(pickBox);
      // 2) export
      pane.append(step('2', 'Export do Notion (.zip) — opcional, recomendado'), h('p', { class: 'fine', text: 'A formatação, as subpáginas e os bancos vêm da conta do Notion. O export completa o que a API não entrega: comentários resolvidos, fonte e largura das páginas e alguns blocos (como botões). No Notion: ⋯ → Exportar (ou Configurações → Geral → Exportar todo o conteúdo) · formato HTML · Incluir subpáginas e Criar pastas para subpáginas ligados · Incluir conteúdo: Tudo. Exporte as mesmas páginas que escolheu acima e envie o .zip como veio.' }));
      let zipFiles = null;
      const drop = h('div', { class: 'drop', tabindex: '0', role: 'button' }, h('div', { style: { fontSize: '26px' }, text: '⇣' }), h('div', { class: 'dlbl', text: 'Arraste o .zip aqui ou clique para escolher' }));
      const setZip = (fs) => { if (!fs || !fs.length) return; zipFiles = [...fs]; $('.dlbl', drop).textContent = '✓ ' + zipFiles.map(f => f.name).join(', '); upd(); };
      drop.addEventListener('click', () => pickFile('.zip,application/zip', setZip, true));
      drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); drop.click(); } });
      drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
      drop.addEventListener('dragleave', () => drop.classList.remove('over'));
      drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); setZip(e.dataTransfer.files); });
      pane.append(drop);
      const ir = intoRow(); if (ir) pane.append(ir);
      const replaceOld = h('input', { type: 'checkbox', class: 'chk' }); replaceOld.checked = true;
      pane.append(h('label', { class: 'mi', style: { padding: '6px 0' } }, replaceOld, 'Substituir importações anteriores do Notion (as páginas antigas que não vierem de novo vão para a lixeira)'));
      const go2 = h('button', { class: 'btn', text: 'Importar tudo', disabled: true });
      const why = h('span', { class: 'fine' });
      let upd = function () { const sel = (hosted && everything.checked) || picked.size; go2.disabled = !(tokOk && sel); why.textContent = !tokOk ? 'Conecte o Notion' : !sel ? 'Escolha a página' : !zipFiles ? 'Sem o .zip: comentários resolvidos e fonte das páginas não vêm' : ''; }
      const ui = progressUI(); ui.bar.hidden = true;
      pane.append(h('div', { class: 'row', style: { justifyContent: 'flex-end', gap: '10px', alignItems: 'center' } }, why, go2), ui.bar, ui.logEl);
      upd();
      let resumeCk = null;
      if (hosted) ImportCkpt.load().then(ck => {
        if (!ck || ck.mode !== 'full') return;
        const when = new Date(ck.startedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
        const box = h('div', { class: 'irep' }, h('div', { class: 'irep-t', text: 'Importação interrompida' }),
          h('p', { text: `Começou em ${when}: ${Number(ck.done || 0).toLocaleString('pt-BR')} itens já lidos, ${Number(ck.queued || 0).toLocaleString('pt-BR')} na fila. Para continuar, conecte o Notion (se pedir) e escolha de novo o .zip${ck.zipName ? ' (' + ck.zipName + ')' : ''}.` }),
          h('div', { class: 'row', style: { justifyContent: 'flex-end', gap: '8px' } },
            h('button', { class: 'chip-btn', text: 'Descartar e começar do zero', onclick: async () => { await ImportCkpt.clear(); resumeCk = null; box.remove(); go2.textContent = 'Importar tudo'; pickBox.hidden = everything.checked; everything.parentElement.hidden = false; upd(); } }),
            h('button', { class: 'btn', text: 'Continuar', onclick: () => { resumeCk = ck; box.querySelector('.row').replaceWith(h('p', { class: 'fine', text: 'Vai continuar de onde parou. Escolha o .zip abaixo e clique em Continuar importação.' })); go2.textContent = 'Continuar importação'; pickBox.hidden = true; everything.parentElement.hidden = true; upd(); } })));
        pane.prepend(box);
      });
      const baseUpd = upd;
      upd = function () { baseUpd(); if (resumeCk) { const needZip = !!resumeCk.zipName; go2.disabled = !(tokOk && (zipFiles || !needZip)); why.textContent = !tokOk ? 'Conecte o Notion' : needZip && !zipFiles ? 'Escolha de novo o .zip' : ''; } };
      go2.addEventListener('click', async () => {
        go2.disabled = true; ui.bar.hidden = false; drop.style.pointerEvents = 'none';
        const awake = keepAwake(ui);
        try {
          const ck = resumeCk;
          let roots = ck ? ck.roots : null;
          if (!roots) {
            if (hosted && everything.checked) { ui.log('Listando o que a integração alcança…'); roots = await napiEverything(); ui.log(`${roots.length} página(s) e banco(s) de topo.`); }
            else roots = [...picked.values()].map(r => ({ id: r.id, type: r.type }));
          }
          if (!roots.length) throw new Error(hosted ? 'A integração não alcança nenhuma página. No Notion, conecte-a às páginas (⋯ → Conexões).' : 'Escolha o que importar.');
          const into2 = ck ? ck.into : into;
          // 1) o export primeiro: é local e rápido, e diz o que a API não precisa buscar
          let zipPages = [], isHtml = true;
          if (zipFiles) {
            ui.log('— Parte 1: export (.zip) —');
            const entries = await readImport(zipFiles, ui.log);
            isHtml = [...entries.keys()].some(k => /\.html?$/i.test(k)) && ![...entries.keys()].some(k => /\.md$/i.test(k));
            zipPages = isHtml ? await importNotionHtml(entries, { log: ui.log, progress: (w, a, b) => ui.set(.2 * a / b), deferUploads: true, keepIds: true }) : await importNotion(zipFiles, { log: ui.log, progress: (w, a, b) => ui.set(.2 * a / b) });
            if (!isHtml) ui.log('O .zip está em Markdown & CSV: comentários, cores e colunas do export não vêm. Para o máximo, exporte em HTML.');
          }
          ui.set(.2); ui.log('— Conta do Notion —');
          const oneByOne = !(hosted && everything.checked) && !ck;
          const meta = { mode: 'full', roots, into: into2, zipName: zipFiles ? zipFiles.map(f => f.name).join(', ') : '', startedAt: ck ? ck.startedAt : Date.now() };
          const apiPages = hosted
            ? await importFromNotionApi(roots, { log: ui.log, progress: (c) => ui.set(.2 + Math.min(.45, c / (c + 400))), status: ui.status, into: into2, rowContentLimit: 100000, children: true, comments: !zipFiles && oneByOne, files: 'defer', keepIds: true, checkpoint: { meta }, resume: ck })
            : await importFromNotionMcpFull(roots, { log: ui.log, progress: (c) => ui.set(.2 + Math.min(.45, c / (c + 60))), into: into2 });
          ui.set(.66);
          let merged;
          if (zipFiles) { ui.log('— Juntando com o export —'); merged = await mergeNotionSources(apiPages, zipPages, { log: ui.log }); }
          else { merged = apiPages; for (const p of merged) { walkBlocks(p.blocks, b => { delete b.nid; }); } }
          if (hosted) { const fr = await downloadNotionFiles(merged, { log: ui.log }); if (fr.failed) merged.report.lines.push(`${fr.failed} arquivo(s) ou imagem(ns) não puderam ser baixados`); }
          if (!isHtml) merged.report.lines.push('O export enviado estava em Markdown & CSV: comentários resolvidos, cores e colunas que a API não deu ficaram de fora');
          const stamp = Date.now(); for (const p of merged) p.nimp = stamp;
          if (replaceOld.checked) {
            const fresh = new Set(merged.map(p => p.id));
            const old = Store.all().filter(p => !p.trashed && !fresh.has(p.id) && (p.nimp || /^[0-9a-f]{32}$/.test(p.id) || p.title === 'Bancos relacionados (importados)'));
            for (const p of old) { p.trashed = true; p.trashedAt = Date.now(); Store.touch(p); }
            if (old.length) { ui.log(`${old.length} página(s) da importação anterior foram para a lixeira.`); merged.report.lines.unshift(`${old.length} página(s) da importação anterior foram para a lixeira (dá para restaurar por lá)`); }
          }
          const roots2 = merged.filter(p => (p.parent || null) === (into2 || null) && !Store.get(p.id));
          if (into2 && Store.get(into2)) { const tgt = Store.get(into2); for (const r of roots2) if (!tgt.blocks.some(b => b.pageId === r.id)) tgt.blocks.push(newBlock(r.kind === 'db' ? 'db' : 'page', { pageId: r.id })); Store.touch(tgt); }
          const first = nid(roots[0].id);
          await finish(merged, ui, into2 || (merged.find(p => p.id === first) ? first : (roots2[0] && roots2[0].id)));
          if (hosted) await ImportCkpt.clear();
        } catch (e) {
          console.error(e);
          ui.log('Erro: ' + (hosted ? napiErr(e) : nErr(e)));
          if (e.resumable) ui.log('O progresso foi salvo. Quando quiser, abra de novo Importar do Notion → Importação completa e clique em Continuar.');
          go2.disabled = false; drop.style.pointerEvents = '';
        } finally { awake(); }
      });
      if (!hosted) setTimeout(() => q.focus(), 0);
    }
    function apiPane() {
      if (!NApi.base()) {
        pane.append(h('p', { text: 'Para importar direto da sua conta do Notion, o Bloco precisa do seu Worker gratuito da Cloudflare (o Notion não deixa sites chamarem a API direto). Siga a parte 3 do LEIAME e coloque o endereço do Worker em config.js.' }),
          h('p', { class: 'fine', text: 'Enquanto isso, use a aba “Arquivo exportado (.zip)”.' }));
        return;
      }
      ImportCkpt.load().then(ck => {
        if (!ck || ck.mode !== 'api') return;
        const when = new Date(ck.startedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
        const ui2 = progressUI();
        const box = h('div', { class: 'irep' }, h('div', { class: 'irep-t', text: 'Importação interrompida' }),
          h('p', { text: `Começou em ${when}: ${Number(ck.done || 0).toLocaleString('pt-BR')} itens já lidos, ${Number(ck.queued || 0).toLocaleString('pt-BR')} na fila.` }),
          h('div', { class: 'row', style: { justifyContent: 'flex-end', gap: '8px' } },
            h('button', { class: 'chip-btn', text: 'Descartar', onclick: async () => { await ImportCkpt.clear(); box.remove(); } }),
            h('button', { class: 'btn', text: 'Continuar', onclick: async (ev) => {
              ev.target.disabled = true; box.append(ui2.bar, ui2.logEl); const awake = keepAwake(ui2);
              try {
                const o = ck.opts || {};
                const pages = await importFromNotionApi(ck.roots, { log: ui2.log, progress: (c) => ui2.set(Math.min(.6, c / (c + 400))), status: ui2.status, into: ck.into, rowContentLimit: o.rowContentLimit != null ? o.rowContentLimit : 300, children: o.children !== false, comments: !!o.comments, files: o.files !== false, checkpoint: { meta: ck }, resume: ck });
                await finish(pages, ui2, ck.into || (pages.find(p => p.id === nid(ck.roots[0].id)) ? nid(ck.roots[0].id) : null));
                await ImportCkpt.clear();
              } catch (e) { ui2.log('Erro: ' + napiErr(e)); if (e.resumable) ui2.log('O progresso foi salvo de novo.'); ev.target.disabled = false; }
              finally { awake(); }
            } })));
        pane.prepend(box);
      });
      const tokIn = h('input', { class: 'field', style: { flex: '1', width: 'auto', minWidth: '0' }, type: 'password', placeholder: 'Cole aqui o “Internal Integration Secret” (ntn_…)', autocomplete: 'off' });
      tokIn.value = NApi.token();
      const saveTok = h('button', { class: 'chip-btn', text: NApi.token() ? 'Trocar token' : 'Salvar token', onclick: () => { NApi.setToken(tokIn.value.trim()); saveTok.textContent = 'Salvo'; run(); } });
      pane.append(h('p', { text: 'Traz pela API oficial: páginas, subpáginas, bancos com tipos e cores das propriedades, fórmulas (com a expressão), relações de mão dupla, rollups, visualizações com filtros, ordenação e grupos, modelos, ícones, capas, imagens e arquivos.' }),
        h('details', { class: 'fine' }, h('summary', { text: 'Como pegar o token' }), h('ol', null,
          h('li', null, 'Abra notion.so/profile/integrations → ', h('b', { text: 'Nova integração' }), ' (tipo Interna), com ', h('b', { text: 'Ler conteúdo, Ler comentários e Ler informações de usuários' }), '.'),
          h('li', null, 'Copie o ', h('b', { text: 'Internal Integration Secret' }), ' e cole abaixo. Ele fica só neste navegador.'),
          h('li', null, 'No Notion, em cada página de topo que quiser trazer: ', h('b', { text: '⋯ → Conexões → sua integração' }), '. As subpáginas vêm junto.'))),
        h('div', { class: 'row', style: { gap: '6px', flexWrap: 'nowrap', alignItems: 'center' } }, tokIn, saveTok));
      const q = h('input', { class: 'field', type: 'search', placeholder: 'Buscar no seu Notion…' });
      const list = h('div', { class: 'nlist' }, h('div', { class: 'mlabel', text: 'Digite para buscar, ou deixe vazio para ver tudo que a integração alcança.' }));
      const picked = new Map();
      const kids = h('input', { type: 'checkbox', class: 'chk' }); kids.checked = true;
      const cmt = h('input', { type: 'checkbox', class: 'chk' });
      const fil = h('input', { type: 'checkbox', class: 'chk' }); fil.checked = true;
      const lim = h('select', { class: 'field', style: { width: 'auto' } }, ...[[0, 'só propriedades'], [100, 'até 100 por banco'], [300, 'até 300 por banco'], [1000, 'até 1.000 por banco'], [100000, 'todas']].map(([v, n]) => h('option', { value: v, text: n, selected: v === 300 })));
      const go2 = h('button', { class: 'btn', text: 'Importar selecionadas', disabled: true });
      const ui = progressUI(); ui.bar.hidden = true;
      const run = debounce(async () => {
        if (!NApi.token()) { list.innerHTML = ''; list.append(h('div', { class: 'mlabel', text: 'Salve o token primeiro.' })); return; }
        list.innerHTML = ''; list.append(h('div', { class: 'mlabel', text: 'Buscando…' }));
        try {
          const res = await napiSearch(q.value.trim());
          list.innerHTML = '';
          if (!res.length) list.append(h('div', { class: 'mlabel', text: 'Nada encontrado. Lembre de conectar a integração às páginas no Notion (⋯ → Conexões).' }));
          for (const r of res) {
            const cb = h('input', { type: 'checkbox', class: 'chk' }); cb.checked = picked.has(r.id);
            cb.addEventListener('change', () => { if (cb.checked) picked.set(r.id, r); else picked.delete(r.id); go2.disabled = !picked.size; go2.textContent = picked.size ? `Importar ${picked.size} selecionada${picked.size > 1 ? 's' : ''}` : 'Importar selecionadas'; });
            list.append(h('label', { class: 'nres' }, cb, h('span', { class: 'nic', html: r.type === 'database' ? ICON_DB : ICON_PAGE }), h('span', { class: 'md' }, h('span', { text: r.title }), h('small', { text: r.path || '' }))));
          }
        } catch (e) { list.innerHTML = ''; list.append(h('div', { class: 'ierr', text: napiErr(e) })); }
      }, 350);
      q.addEventListener('input', run);
      go2.addEventListener('click', async () => {
        if (!picked.size) return; go2.disabled = true; q.disabled = true; ui.bar.hidden = false;
        try {
          NApi.calls = 0;
          const awake = keepAwake(ui);
          try {
            const roots = [...picked.values()].map(r => ({ id: r.id, type: r.type }));
            const meta = { mode: 'api', roots, into, startedAt: Date.now(), opts: { rowContentLimit: +lim.value, children: kids.checked, comments: cmt.checked, files: fil.checked } };
            const pages = await importFromNotionApi(roots, { log: ui.log, progress: (c) => ui.set(Math.min(.6, c / (c + 400))), status: ui.status, into, rowContentLimit: +lim.value, children: kids.checked, comments: cmt.checked, files: fil.checked, checkpoint: { meta } });
            if (into) { const tgt = Store.get(into); for (const r of pages.filter(p => p.parent === into)) if (!tgt.blocks.some(b => b.pageId === r.id)) tgt.blocks.push(newBlock(r.kind === 'db' ? 'db' : 'page', { pageId: r.id })); Store.touch(tgt); }
            const first = [...picked.keys()].map(nid)[0];
            await finish(pages, ui, into || (pages.find(p => p.id === first) ? first : null));
            await ImportCkpt.clear();
          } finally { awake(); }
        } catch (e) { console.error(e); ui.log('Erro: ' + napiErr(e)); if (e.resumable) ui.log('O progresso foi salvo. Abra Importar do Notion de novo e clique em Continuar.'); go2.disabled = false; q.disabled = false; }
      });
      pane.append(q, list, h('div', { class: 'iopts' },
        h('label', { class: 'mi' }, kids, 'Incluir subpáginas e bancos de dentro'),
        h('label', { class: 'mi' }, fil, 'Baixar imagens e arquivos'),
        h('label', { class: 'mi' }, cmt, 'Comentários abertos (mais lento)'),
        h('label', { class: 'mi' }, h('span', { text: 'Conteúdo das páginas dos itens:' }), lim)), intoRow() || '', h('div', { class: 'row', style: { justifyContent: 'flex-end' } }, go2), ui.bar, ui.logEl);
      if (NApi.token()) run();
    }
    function zipPane(merge) {
      if (merge) pane.append(h('p', { text: 'Use depois de importar pelo conector. Envie o export do Notion em Markdown & CSV das mesmas páginas: o Bloco encaixa as imagens nos lugares certos e preenche os valores das fórmulas e rollups, sem duplicar nada.' }));
      else pane.append(h('p', { text: 'Envie o arquivo que o Notion gera em Exportar. Aceita os dois formatos: HTML (recomendado: traz cores, ícones, capas, colunas, cores das opções e comentários) ou Markdown & CSV. Páginas, subpáginas, bancos, imagens e links entre páginas vêm juntos. Ao final aparece a lista do que não veio.' }));
      pane.append(h('ol', null,
        h('li', null, 'Para tudo: ', h('b', { text: 'Configurações → Geral → Exportar todo o conteúdo do espaço de trabalho' }), '. Para uma página: ', h('b', { text: '⋯ → Exportar' }), '.'),
        h('li', null, 'Formato: ', h('b', { text: merge ? 'Markdown & CSV' : 'HTML' }), ' · Incluir subpáginas e ', h('b', { text: 'Criar pastas para subpáginas' }), ' ligados · Incluir conteúdo: Tudo.'),
        h('li', null, 'Envie o .zip baixado (do jeito que veio, sem descompactar).')));
      if (!merge) { const ir = intoRow(); if (ir) pane.append(ir); }
      const drop = h('div', { class: 'drop', tabindex: '0', role: 'button' }, h('div', { style: { fontSize: '26px' }, text: '⇣' }), h('div', { text: 'Arraste o .zip aqui ou clique para escolher' }));
      const ui = progressUI(); ui.bar.hidden = true;
      pane.append(drop, ui.bar, ui.logEl);
      let busy = false;
      const runZip = async (files) => {
        if (busy || !files || !files.length) return; busy = true;
        ui.bar.hidden = false; drop.style.pointerEvents = 'none'; drop.style.opacity = '.5'; ui.set(.05);
        try {
          if (merge) {
            const pages = await mergeZip([...files], { log: ui.log, progress: f => ui.set(.6 * f) });
            if (!pages.length) { ui.log('Nada para completar: os IDs do .zip não batem com páginas importadas pelo conector.'); busy = false; drop.style.pointerEvents = ''; drop.style.opacity = ''; return; }
            await finish(pages, ui, null); return;
          }
          const pages = await importNotion([...files], { log: ui.log, progress: (what, a, b) => ui.set(.1 + .5 * a / b) });
          const roots = pages.filter(p => !p.parent);
          if (into) { const tgt = Store.get(into); for (const r of roots) { r.parent = into; tgt.blocks.push(newBlock(r.kind === 'db' ? 'db' : 'page', { pageId: r.id })); } Store.touch(tgt); }
          await finish(pages, ui, into || (roots[0] && roots[0].id));
        } catch (e) { console.error(e); ui.log('Erro: ' + (e.message || e)); drop.style.pointerEvents = ''; drop.style.opacity = ''; busy = false; }
      };
      drop.addEventListener('click', () => pickFile('.zip,.md,.csv,.html,application/zip,text/markdown,text/csv,text/html', runZip, true));
      drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); drop.click(); } });
      drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
      drop.addEventListener('dragleave', () => drop.classList.remove('over'));
      drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); runZip(e.dataTransfer.files); });
      if (!Caps.assets) ui.log('Observação: aqui as imagens não podem ser enviadas; elas ficam como espaço reservado.');
    }
    function otherPane() {
      pane.append(h('p', { text: 'Traga documentos de outros apps. Cada arquivo vira uma página; o Evernote e o Trello viram bancos de dados.' }),
        h('ul', null, h('li', null, h('b', { text: 'Word (.docx)' }), ': títulos, listas, negrito/itálico, links, tabelas e imagens.'), h('li', null, h('b', { text: 'HTML (.html)' }), ': páginas salvas, Google Docs (Arquivo → Baixar → Página da Web), Confluence, OneNote.'), h('li', null, h('b', { text: 'Evernote (.enex)' }), ': notas com etiquetas, data, tarefas e anexos.'), h('li', null, h('b', { text: 'Trello (.json)' }), ': cartões viram itens com lista, etiquetas, prazo e checklists; abre num quadro.'), h('li', null, h('b', { text: 'Markdown, texto ou CSV' }), '.')));
      const ir = intoRow(); if (ir) pane.append(ir);
      const drop = h('div', { class: 'drop', tabindex: '0', role: 'button' }, h('div', { style: { fontSize: '26px' }, text: '⇣' }), h('div', { text: 'Arraste os arquivos aqui ou clique para escolher' }));
      const ui = progressUI(); ui.bar.hidden = true;
      pane.append(drop, ui.bar, ui.logEl);
      let busy = false;
      const run = async (files) => {
        if (busy || !files || !files.length) return; busy = true;
        ui.bar.hidden = false; drop.style.pointerEvents = 'none'; drop.style.opacity = '.5'; ui.set(.1);
        try {
          const { pages, goTo } = await importOtherFiles([...files], into || null, ui.log);
          ui.set(.6);
          const roots = pages.filter(p => (p.parent || null) === (into || null));
          if (into) { const tgt = Store.get(into); for (const r of roots) tgt.blocks.push(newBlock(r.kind === 'db' ? 'db' : 'page', { pageId: r.id })); Store.touch(tgt); }
          if (!pages.length) { ui.set(1); ui.log('Pronto!'); renderSidebar(); rerenderAll(); if (goTo) setTimeout(() => { close(); go(goTo); }, 800); else { busy = false; drop.style.pointerEvents = ''; drop.style.opacity = ''; } return; }
          await finish(pages, ui, into || goTo);
        } catch (e) { console.error(e); ui.log('Erro: ' + (e.message || e)); drop.style.pointerEvents = ''; drop.style.opacity = ''; busy = false; }
      };
      drop.addEventListener('click', () => pickFile('.docx,.html,.htm,.enex,.json,.md,.markdown,.txt,.csv', run, true));
      drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); drop.click(); } });
      drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
      drop.addEventListener('dragleave', () => drop.classList.remove('over'));
      drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); run(e.dataTransfer.files); });
    }
    show(tab || (window.BLOCO_HOSTED && !NApi.base() ? 'zip' : 'full'));
  });
}

/* ---------- lixeira ---------- */
function openTrash() {
  openModal('Lixeira', (body) => {
    const draw = () => {
      body.innerHTML = '';
      const items = Store.all().filter(p => p.trashed).sort((a, b) => (b.trashedAt || 0) - (a.trashedAt || 0));
      if (!items.length) { body.append(h('p', { text: 'A lixeira está vazia.' })); return; }
      body.append(h('p', { text: 'Páginas na lixeira continuam guardadas até você excluí-las de vez.' }));
      for (const p of items) {
        const anc = Store.ancestors(p).map(a => a.title || 'Sem título').join(' / ');
        const del = h('button', { text: 'Excluir de vez' });
        del.addEventListener('click', () => { if (del.dataset.c) { hardDelete(p.id); draw(); } else { del.dataset.c = '1'; del.textContent = 'Confirmar exclusão'; del.style.color = 'var(--danger)'; } });
        body.append(h('div', { class: 'trash-row' }, h('span', { html: iconHtml(p) }), h('span', { class: 'tt' }, p.title || 'Sem título', anc ? h('span', { style: { color: 'var(--faint)', fontSize: '12px' }, text: '  em ' + anc }) : null),
          h('button', { text: 'Restaurar', onclick: () => { p.trashed = false; Store.touch(p); renderSidebar(); rerenderAll(); draw(); } }), del));
      }
      const all = h('button', { class: 'btn danger', text: 'Esvaziar lixeira', style: { marginTop: '12px' } });
      all.addEventListener('click', () => { if (all.dataset.c) { for (const p of items) hardDelete(p.id); draw(); } else { all.dataset.c = '1'; all.textContent = 'Confirmar: excluir ' + items.length + ' para sempre'; } });
      body.append(all);
    };
    draw();
  });
}
function hardDelete(id) {
  const p = Store.get(id); if (!p) return;
  const par = p.parent && Store.get(p.parent);
  if (par && par.blocks) { const n = par.blocks.length; par.blocks = par.blocks.filter(b => b.pageId !== id); if (n !== par.blocks.length) Store.touch(par); }
  Store.removeHard(id);
}

/* ---------- backup ---------- */
const BLOB_ANY = /(?:\.?\/)?_blob\/[\w.-]+/g;
async function backupZip() {
  await loadZip();
  const pages = Store.all(); const json = JSON.stringify({ app: 'bloco', version: 1, exportedAt: new Date().toISOString(), pages });
  const zip = new JSZip(); zip.file('bloco.json', json);
  const refs = [...new Set(json.match(BLOB_ANY) || [])]; let miss = 0;
  await pool(refs, 3, async (u) => { try { const r = await fetch(u.startsWith('/') || u.startsWith('./') ? u : './' + u); if (!r.ok) throw 0; zip.file('arquivos/' + u.replace(/^.*_blob\//, ''), await r.blob()); } catch (e) { miss++; } });
  if (miss) toast(miss + ' arquivo(s) não puderam entrar no .zip');
  return zip.generateAsync({ type: 'blob' });
}
async function restoreZipData(f) {
  await loadZip();
  const zip = await JSZip.loadAsync(f); const jf = zip.file('bloco.json'); if (!jf) throw new Error('Esse .zip não é um backup do Bloco.');
  let json = await jf.async('string');
  const files = []; zip.folder('arquivos').forEach((name, e) => { if (!e.dir) files.push([name, e]); });
  if (files.length) {
    if (!Caps.assets) toast('Aqui não dá para guardar os arquivos do backup; só as páginas serão restauradas.');
    else { toast('Enviando ' + files.length + ' arquivos…'); const map = new Map(); await pool(files, 3, async ([name, e]) => { try { const b = await e.async('blob'); map.set(name, await uploadFile(new File([b], name, { type: b.type || '' }))); } catch (err) { } }); json = json.replace(BLOB_ANY, (m) => map.get(m.replace(/^.*_blob\//, '')) || m); }
  }
  return JSON.parse(json);
}
function openBackup() {
  openModal('Backup e restauração', (body, close) => {
    const where = Store.mode === 'drive' ? 'Suas páginas ficam na pasta oculta do Bloco no seu Google Drive e aparecem em qualquer aparelho em que você entrar com a mesma conta.' : Store.mode === 'cloud' ? 'Suas páginas ficam guardadas na sua conta e aparecem em qualquer dispositivo em que você abrir o Bloco.' : 'Agora suas páginas estão salvas só neste navegador. Faça backups de vez em quando.';
    body.append(h('p', { text: where }));
    const row = (title, desc, btn) => h('div', { style: { display: 'flex', gap: '12px', alignItems: 'center', padding: '10px 0', borderTop: '1px solid var(--line)' } }, h('div', { style: { flex: '1' } }, h('b', { text: title }), h('div', { style: { color: 'var(--mut)', fontSize: '13px' }, text: desc })), btn);
    body.append(
      row('Exportar tudo em Markdown & CSV', 'Um .zip no mesmo formato do Notion, para abrir em outros apps.', h('button', { class: 'btn sec', text: 'Exportar .zip', onclick: async () => { try { toast('Preparando o .zip…'); await saveDownload('Bloco ' + todayStr() + '.zip', await exportZip(null)); } catch (e) { toast(e.message || 'Falha'); } } })),
      row('Backup completo', 'Um arquivo .json com tudo exatamente como está aqui.', h('button', { class: 'btn sec', text: 'Baixar .json', onclick: () => saveDownload('Bloco backup ' + todayStr() + '.json', JSON.stringify({ app: 'bloco', version: 1, exportedAt: Date.now(), pages: Store.all() })) })),
      row('Backup completo com imagens e arquivos', 'Um .zip com tudo e com os arquivos enviados. Use para levar suas páginas para a versão do Bloco no seu site (ou de volta).', h('button', { class: 'btn sec', text: 'Baixar .zip', onclick: async () => { try { toast('Juntando páginas e arquivos…'); const z = await backupZip(); await saveDownload('Bloco backup ' + todayStr() + '.zip', z); } catch (e) { toast(e.message || 'Não consegui montar o .zip'); } } })),
      row('Restaurar backup', 'Traz de volta as páginas de um backup do Bloco, .json ou .zip (substitui as que tiverem o mesmo id).', h('button', { class: 'btn sec', text: 'Escolher arquivo', onclick: () => pickFile('.json,.zip,application/json,application/zip', async f => {
        try {
          const data = /\.zip$/i.test(f.name) ? await restoreZipData(f) : JSON.parse(await f.text()); const pages = Array.isArray(data) ? data : data.pages;
          if (!Array.isArray(pages) || !pages.every(p => p && typeof p.id === 'string' && /^[a-z0-9]+$/i.test(p.id))) throw new Error('Esse arquivo não parece um backup do Bloco.');
          for (const p of pages) { for (const b of p.blocks || []) if (b.text) b.text = sanitize(b.text); p.updatedAt = Date.now(); }
          toast('Restaurando ' + pages.length + ' páginas…');
          await Store.putMany(pages); renderSidebar(); rerenderAll(); close(); toast('Backup restaurado');
          if (!currentId) route();
        } catch (e) { toast(e.message || 'Não consegui ler o arquivo'); }
      }) })));
  });
}

/* ---------- eventos do armazenamento ---------- */
let pendIds = new Set(), pendSrcs = new Set(), pendRemoved = false;
const refreshViews = debounce(() => {
  const ids = [...pendIds], srcs = pendSrcs, removed = pendRemoved;
  pendIds = new Set(); pendSrcs = new Set(); pendRemoved = false;
  for (const v of [...DBViews]) {
    if (srcs.size === 1 && srcs.has(v)) continue;
    const db = v.db;
    if (!db) { v.refresh(); continue; }
    const related = new Set([db.id]); for (const pr of db.schema || []) if (pr.type === 'relation' && pr.target) related.add(pr.target);
    if (removed || ids.some(id => related.has(id) || related.has((Store.get(id) || {}).parent))) v.refresh();
  }
}, 90);
Store.on((ids, info) => {
  if (info.initial || info.loaded || info.timeout || info.error) {
    if (!routed || !currentId) route();
  }
  renderSidebarSoon();
  if (currentId && ids.includes(currentId)) {
    const p = Store.get(currentId);
    if (!p || Store.isGone(p)) { if (info.remote || info.removed) { closePeek(); location.hash = ''; route(); return; } }
    renderCrumbs();
  } else if (ids.length) renderCrumbs();
  for (const ed of [...Editors]) {
    if (ed === info.src) continue;
    if (!ids.includes(ed.id) && ed.syncSources && ids.some(id => ed.syncSources.has(id))) { ed.refresh(); continue; }
    if (ids.includes(ed.id)) {
      const p = ed.page;
      if (p && p.kind === 'db' && !info.remote) continue;
      if (!p && ed === peekEd) { closePeek(); continue; }
      ed.refresh();
    } else ed.updateLinks();
  }
  for (const id of ids) pendIds.add(id);
  pendSrcs.add(info.src || null); pendRemoved = pendRemoved || !!info.removed;
  if (ids.length || info.removed) refreshViews();
  if (info.remote && peekEd && !Store.get(peekEd.id)) closePeek();
});

/* ---------- inicialização ---------- */
function bindUI() {
  const app = $('#app');
  if (isNarrow() || localStorage.getItem('bloco-sb') === 'hidden') app.classList.add('sb-hidden');
  const toggleSb = () => { app.classList.toggle('sb-hidden'); if (!isNarrow()) try { localStorage.setItem('bloco-sb', app.classList.contains('sb-hidden') ? 'hidden' : 'shown'); } catch (e) { } };
  $('#sbClose').addEventListener('click', toggleSb);
  $('#sbOpen').addEventListener('click', toggleSb);
  $('#scrim').addEventListener('click', () => app.classList.add('sb-hidden'));
  $('#btnSearch').addEventListener('click', openSearch);
  $('#btnImport').addEventListener('click', () => openImport());
  $('#btnNewTop').addEventListener('click', () => newPage(null));
  $('#btnNewTop2').addEventListener('click', () => newPage(null));
  $('#btnTrash').addEventListener('click', openTrash);
  $('#btnBackup').addEventListener('click', openBackup);
  $('#btnInbox').addEventListener('click', openInbox);
  $('#btnSettings').addEventListener('click', openSettingsModal);
  $('#btnTemplates').addEventListener('click', () => openTemplates(null));
  $('#btnComments').addEventListener('click', e => openCommentsPanel(e.currentTarget));
  $('#btnFav').addEventListener('click', () => { const p = Store.get(currentId); if (p) { p.favorite = !p.favorite; Store.touch(p); renderCrumbs(); } });
  $('#btnPageMenu').addEventListener('click', e => currentId && pageMenu(e.currentTarget, currentId));
  $('#peekClose').addEventListener('click', closePeek);
  $('#peekScrim').addEventListener('click', closePeek);
  $('#peekFull').addEventListener('click', () => { const id = peekEd && peekEd.id; if (id) go(id); });
  addEventListener('hashchange', route);
  document.addEventListener('keydown', e => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.shiftKey && (e.key === 'k' || e.key === 'p') && !e.defaultPrevented) { e.preventDefault(); openSearch(); }
    if (mod && e.key === '\\') { e.preventDefault(); toggleSb(); }
    if (e.key === 'Escape' && !e.defaultPrevented && !Pops.length && !$('.modal-bg') && peekEd && !BlockSel.list) { closePeek(); }
  });
  // arrastar para o topo da barra lateral = mover para a raiz
  const lab = $('#btnNewTop2').parentElement;
  lab.addEventListener('dragover', e => { if (window._dragPage) { e.preventDefault(); lab.style.color = 'var(--acc)'; } });
  lab.addEventListener('dragleave', () => { lab.style.color = ''; });
  lab.addEventListener('drop', e => { e.preventDefault(); lab.style.color = ''; const d = window._dragPage; window._dragPage = null; if (d) movePage(d, null); });
}
/* ---------- app de desktop ---------- */
function drawAppIcon() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  const r = 56; x.fillStyle = '#1f1f1d'; x.beginPath(); x.moveTo(r, 0); x.arcTo(256, 0, 256, 256, r); x.arcTo(256, 256, 0, 256, r); x.arcTo(0, 256, 0, 0, r); x.arcTo(0, 0, 256, 0, r); x.fill();
  x.fillStyle = '#ffffff'; x.font = '700 150px -apple-system, "Segoe UI", Inter, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('B', 120, 136);
  x.fillStyle = '#2f5fff'; x.fillRect(176, 168, 40, 40);
  return c.toDataURL('image/png');
}
async function setupDesktop() {
  const api = window.claude && window.claude.use ? window.claude : null; if (!api) return;
  let d = null; try { d = await api.use('desktop'); } catch (e) { return; }
  if (!d) return;
  if (d.window) {
    document.documentElement.classList.add('desk');
    d.app.dock.setIcon(drawAppIcon()).catch(() => { });
    d.window.setOptions({ titleBarStyle: 'hiddenInset', dragHeight: 46, width: 1280, height: 840, minWidth: 720, minHeight: 480 }).catch(() => { });
    const toggleSb = () => $('#sbClose').click();
    d.Menu.setApplicationMenu([
      { label: 'Arquivo', submenu: [{ label: 'Nova página', accelerator: 'CmdOrCtrl+N', click: () => newPage(null) }, { label: 'Importar do Notion…', accelerator: 'CmdOrCtrl+Shift+I', click: () => openImport() }, { type: 'separator' }, { label: 'Imprimir ou salvar PDF', accelerator: 'CmdOrCtrl+Shift+P', click: printPage }, { label: 'Backup e restauração', click: openBackup }, { label: 'Lixeira', click: openTrash }, { type: 'separator' }, { label: 'Configurações', accelerator: 'CmdOrCtrl+,', click: openSettingsModal }] },
      { role: 'editMenu' },
      { label: 'Ir', submenu: [{ label: 'Buscar', accelerator: 'CmdOrCtrl+P', click: openSearch }, { label: 'Caixa de entrada', accelerator: 'CmdOrCtrl+Shift+U', click: openInbox }, { label: 'Mostrar ou ocultar barra lateral', accelerator: 'CmdOrCtrl+Shift+L', click: toggleSb }] }
    ]).catch(() => { });
    return;
  }
  if (!d.install) return;
  const btn = $('#btnInstall'); const lbl = $('.lbl', btn);
  const offer = (st) => {
    if (st === 'available') { btn.hidden = false; lbl.textContent = 'Instalar app no computador'; btn.onclick = () => d.install.request().then(r => { if (r === 'installed') { toast('Instalando o Bloco como app…'); offer('installed'); } }).catch(() => { }); }
    else if (st === 'installed' && d.install.open) { btn.hidden = false; lbl.textContent = 'Abrir o app do Bloco'; btn.onclick = () => d.install.open().catch(() => { }); }
    else btn.hidden = true;
  };
  try { offer(await d.install.state()); } catch (e) { }
}

bindUI();
renderSidebar();
loadCaps();
Store.start();
// palavras-chave dos ícones (só a busca usa) chegam quando o app estiver parado
(window.requestIdleCallback || ((f) => setTimeout(f, 3000)))(() => loadIconTags().catch(() => { }), { timeout: 6000 });
setupDesktop();
