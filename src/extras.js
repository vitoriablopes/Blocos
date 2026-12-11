/* Bloco — recursos do Notion além do básico: desfazer/refazer, seleção de blocos, abas, blocos sincronizados,
   menções e lembretes, comentários, histórico de versões, verificação, botões, automações, modelos recorrentes,
   realce de código e diagramas, configurações, exportação HTML/PDF */
'use strict';

/* ---------- utilidades de blocos ---------- */
function walkBlocks(blocks, fn) {
  for (const b of blocks || []) {
    if (fn(b, blocks) === false) return false;
    if (b.cols) for (const c of b.cols) if (walkBlocks(c.blocks, fn) === false) return false;
    if (b.tabs) for (const t of b.tabs) if (walkBlocks(t.blocks, fn) === false) return false;
    if (b.type === 'synced' && b.blocks) if (walkBlocks(b.blocks, fn) === false) return false;
  }
}
function findBlockDeep(blocks, id) { let out = null; walkBlocks(blocks, (b, arr) => { if (b.id === id) { out = { b, arr }; return false; } }); return out; }
function freshIds(blocks) {
  for (const b of blocks) {
    b.id = uid(10);
    if (b.cols) for (const c of b.cols) freshIds(c.blocks || []);
    if (b.tabs) for (const t of b.tabs) { t.id = uid(6); freshIds(t.blocks || []); }
    if (b.type === 'synced' && b.blocks) freshIds(b.blocks);
  }
  return blocks;
}
function editorOf(el) { for (const e of Editors) if (e.root.contains(el)) return e; return null; }
function hostOf(list) { return list.opts.ownerId ? Store.get(list.opts.ownerId) : list.page; }
function writeClip(text) {
  const ta = h('textarea', { style: { position: 'fixed', left: '-9999px', top: '0' } }); ta.value = text; document.body.append(ta);
  const prev = document.activeElement; ta.select(); let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { }
  ta.remove(); if (prev && prev.focus) prev.focus({ preventScroll: true });
  if (!ok && navigator.clipboard) navigator.clipboard.writeText(text).catch(() => { });
}
function trashChildPages(host, gone) {
  walkBlocks(gone, g => { if ((g.type === 'page' || g.type === 'db') && g.pageId && !g.views) { const c = Store.get(g.pageId); if (c && c.parent === host.id && !c.trashed) { c.trashed = true; c.trashedAt = Date.now(); Store.touch(c); } } });
}

/* ---------- desfazer / refazer por página ---------- */
const Hist = {
  m: new Map(), restoring: false,
  sig(bs) { return (bs || []).map(b => b.id + b.type + (b.indent || 0)).join('|'); },
  ensure(p) {
    let st = this.m.get(p.id);
    if (!st) { const j = JSON.stringify(p.blocks || []); st = { last: j, prev: j, sig: this.sig(p.blocks), undo: [], redo: [], pend: false, t: 0 }; this.m.set(p.id, st); }
    return st;
  },
  push(st, j) { if (st.undo[st.undo.length - 1] === j) return; st.undo.push(j); if (st.undo.length > 150) st.undo.shift(); },
  onSave(p) {
    if (this.restoring || p.kind === 'db') return;
    const st = this.ensure(p); const cur = JSON.stringify(p.blocks || []);
    if (cur === st.prev) return;
    const sg = this.sig(p.blocks);
    clearTimeout(st.t);
    if (sg !== st.sig) {
      if (st.pend && st.last !== st.prev) this.push(st, st.last);
      this.push(st, st.prev); st.last = cur; st.pend = false;
    } else {
      st.pend = true;
      st.t = setTimeout(() => { if (st.pend) { this.push(st, st.last); st.last = st.prev; st.pend = false; } }, 900);
    }
    st.prev = cur; st.sig = sg; st.redo = [];
  },
  undo(ed, redo) {
    const p = ed && ed.page; if (!p || p.kind === 'db' || p.locked) return false;
    const st = this.ensure(p);
    if (st.pend) { clearTimeout(st.t); this.push(st, st.last); st.last = st.prev; st.pend = false; }
    const from = redo ? st.redo : st.undo, to = redo ? st.undo : st.redo;
    if (!from.length) { toast(redo ? 'Nada para refazer' : 'Nada para desfazer', { ms: 1500 }); return true; }
    const cur = JSON.stringify(p.blocks || []); const state = from.pop(); to.push(cur);
    const old = p.blocks || []; p.blocks = JSON.parse(state);
    st.last = st.prev = state; st.sig = this.sig(p.blocks);
    this.fixPages(p, old, p.blocks);
    this.restoring = true; try { bumpValues(); Store.touch(p, { src: ed }); } finally { this.restoring = false; }
    const oldMap = new Map(); walkBlocks(old, b => { oldMap.set(b.id, JSON.stringify(b)); });
    let focus = null; walkBlocks(p.blocks, b => { if (oldMap.get(b.id) !== JSON.stringify(b)) { focus = b.id; return false; } });
    BlockSel.clear(); ed.render();
    if (focus) for (const l of ed.lists) if (l.el.isConnected && l.blocks.some(x => x.id === focus)) { l.focusBlock(focus); const n = l.el.querySelector(`:scope > .blk[data-id="${focus}"]`); n && n.scrollIntoView({ block: 'nearest' }); break; }
    return true;
  },
  fixPages(p, old, nw) {
    const ids = (bs) => { const s = new Set(); walkBlocks(bs, b => { if ((b.type === 'page' || b.type === 'db') && b.pageId && !b.views) s.add(b.pageId); }); return s; };
    const a = ids(old), b = ids(nw);
    for (const id of b) if (!a.has(id)) { const c = Store.get(id); if (c && c.trashed && c.parent === p.id) { c.trashed = false; Store.touch(c); } }
    for (const id of a) if (!b.has(id)) { const c = Store.get(id); if (c && !c.trashed && c.parent === p.id) { c.trashed = true; c.trashedAt = Date.now(); Store.touch(c); } }
  }
};
document.addEventListener('keydown', e => {
  const mod = e.ctrlKey || e.metaKey; if (!mod || e.altKey) return;
  const k = e.key.toLowerCase(); if (k !== 'z' && k !== 'y') return;
  const t = e.target;
  if (t && t.closest && t.closest('input,textarea,select,.page-title,.pop,.modal-bg,.dbw')) return;
  let ed = t && t.closest ? editorOf(t) : null;
  if (!ed) ed = (typeof peekEd !== 'undefined' && peekEd) || (typeof mainEd !== 'undefined' && mainEd);
  if (!ed) return;
  if (Hist.undo(ed, k === 'y' || e.shiftKey)) e.preventDefault();
}, true);

/* ---------- histórico de versões (guardado neste dispositivo) ---------- */
const Versions = {
  t: new Map(), opened: new Set(), MIN: 10 * 60e3,
  db() {
    if (this._p) return this._p;
    this._p = new Promise((res, rej) => { if (!window.indexedDB) return rej(new Error('sem IndexedDB')); const r = indexedDB.open('bloco-hist', 1); r.onupgradeneeded = () => r.result.createObjectStore('v', { keyPath: 'pid' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    this._p.catch(() => { this._p = null; });
    return this._p;
  },
  async get(pid) { const d = await this.db(); return new Promise((res, rej) => { const rq = d.transaction('v').objectStore('v').get(pid); rq.onsuccess = () => res(rq.result || { pid, list: [] }); rq.onerror = () => rej(rq.error); }); },
  async put(rec) { const d = await this.db(); return new Promise((res, rej) => { const tx = d.transaction('v', 'readwrite'); tx.objectStore('v').put(rec); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); }); },
  async clearAll() { const d = await this.db(); return new Promise((res) => { const tx = d.transaction('v', 'readwrite'); tx.objectStore('v').clear(); tx.oncomplete = () => res(); tx.onerror = () => res(); }); },
  snapOf(p) { return { ts: Date.now(), title: p.title || '', icon: p.icon || '', cover: p.cover || '', blocks: clone(p.blocks || []), props: clone(p.props || {}) }; },
  open(p) { if (this.opened.has(p.id) || p.kind === 'db') return; this.opened.add(p.id); setTimeout(() => this.maybe(p.id), 1500); },
  onSave(p) { if (p.kind === 'db') return; clearTimeout(this.t.get(p.id)); this.t.set(p.id, setTimeout(() => this.maybe(p.id), 4000)); },
  async maybe(pid, force) {
    const p = Store.get(pid); if (!p || p.kind === 'db') return;
    try {
      const rec = await this.get(pid);
      const last = rec.list[rec.list.length - 1];
      if (!force && last && Date.now() - last.ts < this.MIN) return;
      const s = this.snapOf(p);
      if (last && last.title === s.title && JSON.stringify(last.blocks) === JSON.stringify(s.blocks) && JSON.stringify(last.props || {}) === JSON.stringify(s.props)) return;
      rec.list.push(s); while (rec.list.length > 60) rec.list.shift();
      await this.put(rec);
    } catch (e) { console.warn('versões', e); }
  }
};
async function openVersions(pid) {
  const p = Store.get(pid); if (!p) return;
  await Versions.maybe(pid);
  const rec = await Versions.get(pid).catch(() => ({ list: [] }));
  openModal('Histórico de versões', (body, close, m) => {
    m.classList.add('wide');
    const list = rec.list.slice().reverse();
    body.append(h('p', { class: 'fine', text: 'Uma versão é guardada a cada 10 minutos de edição, neste dispositivo. Restaurar guarda antes a versão atual.' }));
    if (!list.length) { body.append(h('p', { text: 'Ainda não há versões desta página.' })); return; }
    const side = h('div', { class: 'vlist' }); const prev = h('div', { class: 'vprev' });
    let sel = 0;
    const draw = () => {
      side.innerHTML = '';
      list.forEach((v, i) => side.append(h('button', { class: 'mi' + (i === sel ? ' act' : ''), onclick: () => { sel = i; draw(); } }, h('span', { class: 'md' }, h('span', { text: i === 0 && Date.now() - v.ts < 60e3 ? 'Agora há pouco' : relStamp(v.ts) }), h('small', { text: fmtStamp(v.ts) + ' · ' + (v.title || 'Sem título') })))));
      prev.innerHTML = ''; const v = list[sel];
      prev.append(h('h1', { class: 'vt', text: (v.icon && !/^(n:|i:|u:|\/)/.test(v.icon) ? v.icon + ' ' : '') + (v.title || 'Sem título') }), blocksPreview(v.blocks, 400));
    };
    draw();
    body.append(h('div', { class: 'vers' }, side, prev), h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '12px' } },
      h('button', { class: 'btn sec', text: 'Fechar', onclick: close }),
      h('button', { class: 'btn', text: 'Restaurar esta versão', onclick: async () => {
        await Versions.maybe(pid, true);
        const v = list[sel]; p.title = v.title; p.icon = v.icon; p.cover = v.cover; p.blocks = clone(v.blocks); if (v.props) p.props = clone(v.props);
        Hist.m.delete(pid); bumpValues(); Store.touch(p); rerenderAll(); renderCrumbs(); close(); toast('Versão de ' + fmtStamp(v.ts) + ' restaurada');
      } })));
  });
}
function relStamp(ms) {
  const d = Date.now() - ms; if (d < 60e3) return 'agora';
  if (d < 3600e3) return 'há ' + Math.round(d / 60e3) + ' min';
  if (d < 86400e3) return 'há ' + Math.round(d / 3600e3) + ' h';
  if (d < 7 * 86400e3) return 'há ' + Math.round(d / 86400e3) + (Math.round(d / 86400e3) === 1 ? ' dia' : ' dias');
  return fmtStamp(ms);
}

/* ---------- prévia somente leitura (versões, feed, exportação) ---------- */
function blocksToHtml(blocks, o = {}) {
  let html = ''; let n = 0; const nums = [];
  const limit = o.limit || Infinity;
  const tx = (b) => linkify(sanitize(b.text || ''));
  const colCls = (b) => b.color ? ' ' + (b.color.startsWith('bg-') ? b.color : 'c-' + b.color) : '';
  for (const b of blocks || []) {
    if (n++ >= limit) { html += '<p class="bmore">…</p>'; break; }
    const ind = Math.min(b.indent || 0, 6); const st = ind ? ` style="margin-left:${ind * 24}px"` : '';
    nums.length = ind + 1; if (b.type === 'number') nums[ind] = (nums[ind] || 0) + 1; else nums[ind] = 0;
    const c = colCls(b);
    switch (b.type) {
      case 'h1': case 'h2': case 'h3': case 'h4': html += `<${b.type} class="x${c}"${st}>${tx(b)}</${b.type}>`; break;
      case 'bullet': html += `<div class="xl${c}"${st}><span class="xm">•</span><div>${tx(b)}</div></div>`; break;
      case 'number': html += `<div class="xl${c}"${st}><span class="xm">${numLabel(nums[ind], ind)}</span><div>${tx(b)}</div></div>`; break;
      case 'todo': html += `<div class="xl${c}${b.checked ? ' xdone' : ''}"${st}><span class="xm">${b.checked ? '☑' : '☐'}</span><div>${tx(b)}</div></div>`; break;
      case 'toggle': { const tag = b.heading || 'div'; html += `<${tag} class="xl x${c}"${st}><span class="xm">▸</span><div>${tx(b)}</div></${tag}>`; break; }
      case 'quote': html += `<blockquote class="x${c}"${st}>${tx(b)}</blockquote>`; break;
      case 'callout': html += `<div class="xcall${c || ' bg-gray'}"${st}><span>${b.icon === '' ? '' : (b.icon && (/^(n:|i:|u:|\/?icons\/)/.test(b.icon) || isAssetUrl(b.icon)) ? iconHtml({ icon: b.icon }) : esc(b.icon || '💡'))}</span><div>${tx(b)}</div></div>`; break;
      case 'divider': html += '<hr>'; break;
      case 'code': html += `<pre class="xcode"${st}><code>${esc(b.text || '')}</code></pre>`; break;
      case 'equation': { let eq = `<code>${esc(b.text || '')}</code>`; if (window.katex) try { eq = katex.renderToString(b.text || '', { displayMode: true, throwOnError: false }); } catch (e) { } html += `<div class="xeq"${st}>${eq}</div>`; break; }
      case 'image': html += b.url && isAssetUrl(b.url) ? `<figure${st}><img src="${esc(b.url)}" alt="">${b.text ? `<figcaption>${tx(b)}</figcaption>` : ''}</figure>` : `<p class="mut"${st}>▣ Imagem${b.text ? ': ' + tx(b) : ''}</p>`; break;
      case 'file': case 'bookmark': { const ok = /^https:/.test(b.url || '') || isAssetUrl(b.url); const lab = esc(htmlText(b.text) || b.url || 'Arquivo'); html += `<p${st}>${ok ? `<a href="${esc(b.url)}" target="_blank" rel="noopener">${b.type === 'file' ? '⎘' : '↗'} ${lab}</a>` : lab}</p>`; break; }
      case 'page': case 'link': case 'db': { const p = Store.get(b.pageId); if (p) html += `<p${st}><a class="xpage" href="#p-${esc(p.id)}">${iconHtml(p)} ${esc(p.title || 'Sem título')}</a></p>`; break; }
      case 'table': { html += `<table class="xtbl"${st}>`; (b.rows || []).forEach((r, i) => { html += '<tr>' + r.map((cc, j) => { const th = (b.header && i === 0) || (b.headerCol && j === 0); return `<${th ? 'th' : 'td'}>${linkify(sanitize(cc))}</${th ? 'th' : 'td'}>`; }).join('') + '</tr>'; }); html += '</table>'; break; }
      case 'columns': html += `<div class="xcols"${st}>` + (b.cols || []).map(cc => `<div>${blocksToHtml(cc.blocks, o)}</div>`).join('') + '</div>'; break;
      case 'tabs': for (const t of b.tabs || []) html += `<h4 class="x"${st}>${esc(t.title || 'Aba')}</h4>` + blocksToHtml(t.blocks, o); break;
      case 'synced': { let src = b; if (b.ref) { const sp = Store.get(b.ref.page); const f = sp && findBlockDeep(sp.blocks, b.ref.block); src = f ? f.b : { blocks: [] }; } html += blocksToHtml(src.blocks, o); break; }
      case 'button': html += `<p${st}><span class="pbtn">${tx(b) || 'Botão'}</span></p>`; break;
      case 'toc': case 'crumbs': break;
      default: html += `<p class="x${c}"${st}>${tx(b) || '&nbsp;'}</p>`;
    }
  }
  return html;
}
function blocksPreview(blocks, limit) {
  const d = h('div', { class: 'bprev' }); d.innerHTML = blocksToHtml(blocks, { limit });
  renderInlineEq(d); renderMentions(d);
  for (const s of d.querySelectorAll('[contenteditable]')) s.removeAttribute('contenteditable');
  d.addEventListener('click', e => { const a = e.target.closest('a[href^="#p-"]'); if (a) { e.preventDefault(); closeAllModals(); go(a.getAttribute('href').slice(3)); } });
  return d;
}
function closeAllModals() { closePops(); for (const m of $$('.modal-bg')) m.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); }

/* ---------- seleção de blocos ---------- */
const BlockSel = {
  list: null, ids: new Set(), anchor: null, focus: null,
  select(list, ids, anchor) { this.clear(); this.list = list; this.ids = new Set(ids); this.anchor = anchor || ids[0]; this.focus = ids[ids.length - 1]; this.paint(); },
  clear() { const l = this.list; this.list = null; this.ids = new Set(); this.anchor = this.focus = null; if (l) for (const n of $$('.blk.bsel', l.el)) n.classList.remove('bsel'); },
  paint() { const l = this.list; if (!l) return; for (const n of $$(':scope > .blk', l.el)) n.classList.toggle('bsel', this.ids.has(n.dataset.id)); },
  ordered() { const l = this.list; return l ? l.blocks.filter(b => this.ids.has(b.id)) : []; },
  range(l, a, b) { const vis = visibleIds(l); let i = vis.indexOf(a), j = vis.indexOf(b); if (i < 0) i = j; if (j < 0) j = i; if (i > j) [i, j] = [j, i]; return vis.slice(i, j + 1); }
};
function visibleIds(l) { return $$(':scope > .blk:not(.hidden)', l.el).map(n => n.dataset.id); }
function selChunks(l) { const bs = l.blocks, out = []; for (let i = 0; i < bs.length; i++) if (BlockSel.ids.has(bs[i].id)) { const j = l.subtreeEnd(i); out.push([i, j]); i = j - 1; } return out; }
function chunkBlocks(l) { return selChunks(l).flatMap(([i, j]) => l.blocks.slice(i, j)); }
function removeSelected(l) {
  const chunks = selChunks(l); if (!chunks.length) return;
  const gone = [];
  for (let k = chunks.length - 1; k >= 0; k--) { const [i, j] = chunks[k]; gone.push(...l.blocks.splice(i, j - i)); }
  trashChildPages(hostOf(l), gone);
  BlockSel.clear();
  if (l.opts.col && !l.blocks.length) l.cleanupColumn(); else { l.save(); l.render(); }
  toast(gone.length === 1 ? 'Bloco excluído' : gone.length + ' blocos excluídos', { action: { label: 'Desfazer', fn: () => Hist.undo(l.ed) } });
}
let Clip = null;
function copySelected(l, cut) {
  const bs = clone(chunkBlocks(l)); if (!bs.length) return;
  const base = Math.min(...bs.map(b => b.indent || 0)); for (const b of bs) b.indent = (b.indent || 0) - base;
  const md = blocksToMd(bs).trim();
  Clip = { md, blocks: bs }; writeClip(md);
  if (cut) removeSelected(l); else toast(bs.length === 1 ? 'Bloco copiado' : bs.length + ' blocos copiados', { ms: 1500 });
}
function duplicateSelected(l) {
  const chunks = selChunks(l); if (!chunks.length) return;
  const end = chunks[chunks.length - 1][1];
  const copies = freshIds(clone(chunkBlocks(l)));
  for (const c of copies) if (c.type === 'page') c.type = 'link';
  l.blocks.splice(end, 0, ...copies); l.save();
  BlockSel.list = l; BlockSel.ids = new Set(copies.map(c => c.id)); l.render(); BlockSel.paint();
}
function moveSelected(l, dir) {
  const chunks = selChunks(l); if (!chunks.length) return;
  const bs = l.blocks; const moving = chunkBlocks(l); const first = moving[0];
  const i0 = chunks[0][0], j1 = chunks[chunks.length - 1][1];
  let at;
  if (dir < 0) { if (i0 === 0) return; let k = i0 - 1; const ind = first.indent || 0; while (k > 0 && (bs[k].indent || 0) > ind) k--; at = k; }
  else { if (j1 >= bs.length) return; const ind = bs[j1].indent || 0; let k = j1 + 1; while (k < bs.length && (bs[k].indent || 0) > ind) k++; at = k - moving.length; }
  for (let k = chunks.length - 1; k >= 0; k--) bs.splice(chunks[k][0], chunks[k][1] - chunks[k][0]);
  bs.splice(Math.max(0, at), 0, ...moving);
  l.save(); l.render(); BlockSel.list = l; BlockSel.paint();
}
function indentSelected(l, dir) {
  const bs = l.blocks;
  for (const [i, j] of selChunks(l)) {
    const cur = bs[i].indent || 0;
    if (dir > 0 && (i === 0 || cur > (bs[i - 1].indent || 0))) continue;
    if (dir < 0 && cur === 0) continue;
    for (let k = i; k < j; k++) bs[k].indent = Math.max(0, (bs[k].indent || 0) + dir);
  }
  l.save(); l.render(); BlockSel.list = l; BlockSel.paint();
}
function turnSelected(l, type) {
  for (const b of BlockSel.ordered()) {
    if (!TEXTLIKE.has(b.type) && b.type !== 'code') continue;
    if (/^th[1234]$/.test(type)) { b.type = 'toggle'; b.heading = 'h' + type[2]; b.open = true; continue; }
    if (type === 'code') { if (b.type !== 'code') b.text = htmlText(b.text); b.type = 'code'; delete b.heading; continue; }
    if (b.type === 'code') b.text = esc(b.text || '');
    b.type = type; delete b.heading; if (type === 'toggle') b.open = true;
  }
  l.save(); l.render(); BlockSel.list = l; BlockSel.paint();
}
function selectionMenu(anchor, l) {
  const ids = BlockSel.ordered().map(b => b.id); const n = ids.length;
  const turn = () => [...[...TEXTLIKE].map(t => ({ label: BT[t].label, icon: BT[t].icon, onClick: () => turnSelected(l, t) })), ...['th1', 'th2', 'th3', 'th4'].map(t => ({ label: BT[t].label, icon: BT[t].icon, onClick: () => turnSelected(l, t) })), { label: BT.code.label, icon: BT.code.icon, onClick: () => turnSelected(l, 'code') }, { label: 'Página', icon: '▤', onClick: () => turnIntoPage(l, ids) }, { label: 'Bloco sincronizado', icon: '⟲', onClick: () => wrapInSynced(l, ids) }];
  const colors = () => [{ section: 'Cor do texto' }, ...COLORS.map(([c, nm]) => ({ label: nm, iconHtml: `<span class="c-${c}" style="font-weight:600">A</span>`, onClick: () => { for (const b of BlockSel.ordered()) b.color = c === 'default' ? '' : c; l.save(); l.render(); BlockSel.list = l; BlockSel.paint(); } })), { section: 'Cor de fundo' }, ...COLORS.slice(1).map(([c, nm]) => ({ label: 'Fundo ' + nm.toLowerCase(), iconHtml: `<span class="dot-c bg-${c}" style="display:inline-block;border:1px solid var(--line)"></span>`, onClick: () => { for (const b of BlockSel.ordered()) b.color = 'bg-' + c; l.save(); l.render(); BlockSel.list = l; BlockSel.paint(); } }))];
  openMenu(anchor, [
    { section: n + (n === 1 ? ' bloco selecionado' : ' blocos selecionados') },
    { label: 'Excluir', icon: '🗑︎', kbd: 'Del', danger: true, onClick: () => removeSelected(l) },
    { label: 'Duplicar', icon: '⧉', kbd: 'Ctrl D', onClick: () => duplicateSelected(l) },
    { label: 'Copiar', icon: '⎘', kbd: 'Ctrl C', onClick: () => copySelected(l) },
    { label: 'Transformar em', icon: '⟳', sub: turn },
    { label: 'Cor', icon: '◐', sub: colors },
    { label: 'Mover para…', icon: '↪', onClick: () => moveBlocksTo(l, ids, anchor) },
    { label: 'Mover para cima', icon: '↑', kbd: 'Ctrl Shift ↑', onClick: () => moveSelected(l, -1) },
    { label: 'Mover para baixo', icon: '↓', kbd: 'Ctrl Shift ↓', onClick: () => moveSelected(l, 1) }
  ]);
}
/* teclado com blocos selecionados */
document.addEventListener('keydown', e => {
  const l = BlockSel.list; if (!l) return;
  if (!l.el.isConnected) { BlockSel.clear(); return; }
  const a = document.activeElement; if (a && (a.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(a.tagName))) return;
  if (Pops.length || $('.modal-bg')) return;
  const mod = e.ctrlKey || e.metaKey; const k = e.key; const kl = k.toLowerCase();
  if (k === 'Escape') { e.preventDefault(); BlockSel.clear(); return; }
  if (k === 'Backspace' || k === 'Delete') { e.preventDefault(); removeSelected(l); return; }
  if (mod && (kl === 'c' || kl === 'x')) { e.preventDefault(); copySelected(l, kl === 'x'); return; }
  if (mod && kl === 'd') { e.preventDefault(); duplicateSelected(l); return; }
  if (mod && kl === 'a') { e.preventDefault(); BlockSel.select(l, visibleIds(l)); return; }
  if (k === 'Enter') { e.preventDefault(); const f = BlockSel.ordered()[0]; BlockSel.clear(); if (f) l.focusBlock(f.id); return; }
  if (k === 'Tab') { e.preventDefault(); indentSelected(l, e.shiftKey ? -1 : 1); return; }
  if (k === 'ArrowUp' || k === 'ArrowDown') {
    e.preventDefault();
    if (mod && e.shiftKey) { moveSelected(l, k === 'ArrowUp' ? -1 : 1); return; }
    const vis = visibleIds(l); const ord = vis.filter(id => BlockSel.ids.has(id));
    const cur = e.shiftKey ? (BlockSel.focus || ord[ord.length - 1]) : (k === 'ArrowUp' ? ord[0] : ord[ord.length - 1]);
    const i = Math.max(0, Math.min(vis.length - 1, vis.indexOf(cur) + (k === 'ArrowUp' ? -1 : 1)));
    if (e.shiftKey) { const anc = BlockSel.anchor; BlockSel.ids = new Set(BlockSel.range(l, anc, vis[i])); BlockSel.focus = vis[i]; BlockSel.paint(); }
    else BlockSel.select(l, [vis[i]]);
    const n = l.el.querySelector(`:scope > .blk[data-id="${vis[i]}"]`); n && n.scrollIntoView({ block: 'nearest' });
    return;
  }
  if (k === '/' || (mod && k === '/')) { e.preventDefault(); const f = BlockSel.ordered()[0]; const n = f && l.el.querySelector(`:scope > .blk[data-id="${f.id}"] .drag`); selectionMenu(n || l.el, l); }
});
document.addEventListener('paste', e => {
  const l = BlockSel.list; if (!l || !l.el.isConnected) return;
  const a = document.activeElement; if (a && (a.isContentEditable || /INPUT|TEXTAREA/.test(a.tagName))) return;
  const text = e.clipboardData.getData('text/plain'); if (!text) return;
  e.preventDefault();
  const blocks = Clip && Clip.md.replace(/\s+/g, ' ').trim() === text.replace(/\s+/g, ' ').trim() ? freshIds(clone(Clip.blocks)) : mdToBlocks(text.replace(/\r/g, ''), {});
  const chunks = selChunks(l); const at = chunks.length ? chunks[chunks.length - 1][1] : l.blocks.length;
  l.blocks.splice(at, 0, ...blocks); BlockSel.clear(); l.save(); l.render();
});
/* colar blocos copiados dentro de um bloco de texto */
function pasteInternal(e, l, b) {
  const text = e.clipboardData.getData('text/plain');
  if (!Clip || !text || Clip.md.replace(/\s+/g, ' ').trim() !== text.replace(/\s+/g, ' ').trim()) return false;
  if (Clip.blocks.length === 1 && TEXTLIKE.has(Clip.blocks[0].type) && Clip.blocks[0].type === 'text' && !Clip.sync) return false;
  e.preventDefault();
  const blocks = Clip.sync ? clone(Clip.blocks).map(x => Object.assign(x, { id: uid(10) })) : freshIds(clone(Clip.blocks));
  const i = l.idx(b.id);
  for (const x of blocks) x.indent = (x.indent || 0) + (b.indent || 0);
  if (!htmlText(b.text).trim() && b.type === 'text') l.blocks.splice(i, 1, ...blocks); else l.blocks.splice(l.subtreeEnd(i), 0, ...blocks);
  l.save(); l.render();
  return true;
}
/* clique com Shift, seleção por retângulo e limpeza */
let rectSel = null, swallowClick = false;
document.addEventListener('mousedown', e => {
  if (e.button !== 0) return;
  const t = e.target; if (!t || !t.closest) return;
  if (t.closest('.pop,.modal-bg,#layer')) return;
  const blk = t.closest('.blk');
  if (e.shiftKey && blk) {
    const ed = editorOf(blk); if (!ed) return;
    const l = ed.lists.find(x => x.el.isConnected && x.own(blk)); if (!l) return;
    let anchor = BlockSel.list === l ? BlockSel.anchor : null;
    if (!anchor) { const a = document.activeElement; const ab = a && a.closest && a.closest('.blk'); if (ab && l.own(ab)) anchor = ab.dataset.id; }
    if (!anchor) return;
    e.preventDefault(); getSelection().removeAllRanges(); if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    BlockSel.select(l, BlockSel.range(l, anchor, blk.dataset.id), anchor); BlockSel.focus = blk.dataset.id;
    return;
  }
  const ed = editorOf(t);
  const margin = ed && ed.main && (t === ed.root || t.matches('.page,.page-inner,.tail,.blocks') && (!t.matches('.blocks') || t === ed.main.el));
  if (margin && !(ed.page && ed.page.locked)) {
    rectSel = { x: e.clientX, y: e.clientY, ed, moved: false, box: null };
    return;
  }
  if (BlockSel.list && !(blk && blk.classList.contains('bsel') && t.closest('.gutter'))) BlockSel.clear();
});
document.addEventListener('mousemove', e => {
  if (!rectSel) return;
  const r = rectSel; const dx = e.clientX - r.x, dy = e.clientY - r.y;
  if (!r.moved && Math.abs(dx) + Math.abs(dy) < 6) return;
  if (!r.moved) { r.moved = true; r.box = h('div', { class: 'selrect' }); document.body.append(r.box); getSelection().removeAllRanges(); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }
  e.preventDefault();
  const x1 = Math.min(r.x, e.clientX), y1 = Math.min(r.y, e.clientY), x2 = Math.max(r.x, e.clientX), y2 = Math.max(r.y, e.clientY);
  Object.assign(r.box.style, { left: x1 + 'px', top: y1 + 'px', width: (x2 - x1) + 'px', height: (y2 - y1) + 'px' });
  const l = r.ed.main; if (!l || !l.el.isConnected) return;
  const ids = [];
  for (const n of $$(':scope > .blk:not(.hidden)', l.el)) { const b = n.getBoundingClientRect(); if (b.bottom > y1 && b.top < y2) ids.push(n.dataset.id); }
  if (ids.length) { if (BlockSel.list !== l) BlockSel.select(l, ids); else { BlockSel.ids = new Set(ids); BlockSel.anchor = ids[0]; BlockSel.focus = ids[ids.length - 1]; BlockSel.paint(); } }
  else if (BlockSel.list) BlockSel.clear();
});
document.addEventListener('mouseup', () => {
  if (!rectSel) return;
  if (rectSel.moved) { swallowClick = true; setTimeout(() => { swallowClick = false; }, 50); }
  else if (BlockSel.list) BlockSel.clear();
  if (rectSel.box) rectSel.box.remove(); rectSel = null;
});
document.addEventListener('click', e => { if (swallowClick) { e.stopPropagation(); e.preventDefault(); swallowClick = false; } }, true);

/* ---------- operações de bloco ---------- */
function turnIntoPage(l, ids) {
  const bs = l.blocks; const set = new Set(ids);
  const chunks = []; for (let i = 0; i < bs.length; i++) if (set.has(bs[i].id)) { const j = l.subtreeEnd(i); chunks.push([i, j]); i = j - 1; }
  if (!chunks.length) return;
  const first = bs[chunks[0][0]]; const taken = chunks.flatMap(([i, j]) => bs.slice(i, j));
  let title = '', content;
  if (chunks.length === 1 && TEXTLIKE.has(first.type)) { title = htmlText(first.text).replace(/\s+/g, ' ').trim(); const base = (first.indent || 0) + 1; content = taken.slice(1).map(b => Object.assign(b, { indent: Math.max(0, (b.indent || 0) - base) })); }
  else { const base = Math.min(...taken.map(b => b.indent || 0)); content = taken.map(b => Object.assign(b, { indent: (b.indent || 0) - base })); }
  const host = hostOf(l);
  const child = Store.create({ parent: host.id, title, blocks: content });
  walkBlocks(content, b => { if ((b.type === 'page' || b.type === 'db') && b.pageId && !b.views) { const c = Store.get(b.pageId); if (c && c.parent === host.id) { c.parent = child.id; Store.touch(c); } } });
  const at = chunks[0][0];
  for (let k = chunks.length - 1; k >= 0; k--) bs.splice(chunks[k][0], chunks[k][1] - chunks[k][0]);
  bs.splice(at, 0, newBlock('page', { pageId: child.id, indent: first.indent || 0 }));
  BlockSel.clear(); l.save(); l.render(); renderSidebar();
  toast('Virou a página “' + (title || 'Sem título') + '”', { action: { label: 'Abrir', fn: () => go(child.id) } });
}
function moveBlocksTo(l, ids, anchor) {
  const host = hostOf(l);
  pagePicker(anchor && anchor.isConnected ? anchor : l.el, 'Mover para qual página?', target => {
    const tp = Store.get(target); if (!tp || tp.id === host.id) return;
    const bs = l.blocks; const set = new Set(ids); const chunks = [];
    for (let i = 0; i < bs.length; i++) if (set.has(bs[i].id)) { const j = l.subtreeEnd(i); chunks.push([i, j]); i = j - 1; }
    const moving = chunks.flatMap(([i, j]) => bs.slice(i, j)); if (!moving.length) return;
    const base = Math.min(...moving.map(b => b.indent || 0)); for (const b of moving) b.indent = (b.indent || 0) - base;
    for (let k = chunks.length - 1; k >= 0; k--) bs.splice(chunks[k][0], chunks[k][1] - chunks[k][0]);
    tp.blocks = tp.blocks || []; tp.blocks.push(...moving);
    walkBlocks(moving, b => { if ((b.type === 'page' || b.type === 'db') && b.pageId && !b.views) { const c = Store.get(b.pageId); if (c && c.parent === host.id) { c.parent = tp.id; Store.touch(c); } } });
    Store.touch(tp); BlockSel.clear(); l.save(); l.render(); renderSidebar();
    toast((moving.length === 1 ? 'Bloco movido' : moving.length + ' blocos movidos') + ' para “' + (tp.title || 'Sem título') + '”', { action: { label: 'Abrir', fn: () => go(tp.id) } });
  }, p => p.kind !== 'db' && p.id !== host.id);
}
function wrapInSynced(l, ids) {
  const bs = l.blocks; const set = new Set(ids); const chunks = [];
  for (let i = 0; i < bs.length; i++) if (set.has(bs[i].id)) { const j = l.subtreeEnd(i); chunks.push([i, j]); i = j - 1; }
  const moving = chunks.flatMap(([i, j]) => bs.slice(i, j)); if (!moving.length) return;
  const ind = moving[0].indent || 0; const base = Math.min(...moving.map(b => b.indent || 0)); for (const b of moving) b.indent = (b.indent || 0) - base;
  const at = chunks[0][0];
  for (let k = chunks.length - 1; k >= 0; k--) bs.splice(chunks[k][0], chunks[k][1] - chunks[k][0]);
  const nb = newBlock('synced', { indent: ind, blocks: moving }); bs.splice(at, 0, nb);
  BlockSel.clear(); l.save(); l.render();
  toast('Bloco sincronizado criado. Use “Copiar e sincronizar” para colar em outras páginas.');
}
function tableToDb(l, b) {
  const rows = (b.rows || []).filter(r => r.some(c => htmlText(c).trim())); if (!rows.length) return;
  const host = hostOf(l);
  const head = b.header ? rows[0] : rows[0].map((_, i) => i ? 'Coluna ' + (i + 1) : 'Nome');
  const body = b.header ? rows.slice(1) : rows;
  const used = new Set();
  const schema = head.map((nm, i) => { let n = htmlText(nm).trim() || (i ? 'Coluna ' + (i + 1) : 'Nome'); while (used.has(n)) n += ' 2'; used.add(n); return { id: i ? uid(6) : 'title', name: n, type: i ? 'text' : 'title' }; });
  for (let i = 1; i < schema.length; i++) { const inf = inferType(schema[i].name, body.map(r => htmlText(r[i] || ''))); if (inf.type !== 'relation') { schema[i].type = inf.type; if (inf.format) schema[i].format = inf.format; if (inf.dayFirst === false) schema[i]._dayFirst = false; } if (OPTY.has(schema[i].type)) { const names = [...new Set(body.flatMap(r => schema[i].type === 'multi_select' ? htmlText(r[i] || '').split(/\s*,\s*/) : [htmlText(r[i] || '').trim()]).filter(Boolean))]; schema[i].options = names.map((n, k) => ({ name: n, color: COLOR_KEYS[1 + k % 9], group: schema[i].type === 'status' ? guessStatusGroup(n) : undefined })); } }
  const db = Store.create({ parent: host.id, kind: 'db', title: '', schema });
  db.views = [newViewObj('table', db)]; normalizeDb(db);
  const now = Date.now();
  body.forEach((r, k) => {
    const props = {};
    for (let i = 1; i < schema.length; i++) { const raw = htmlText(r[i] || '').trim(); if (!raw) continue; const p = schema[i]; const v = p.type === 'text' ? sanitize(r[i]) : convertVal(p, raw); if (v != null && v !== '' && !(Array.isArray(v) && !v.length)) props[p.id] = v; }
    Store.create({ parent: db.id, title: htmlText(r[0] || '').trim(), props, order: now + k });
  });
  for (const p of schema) delete p._dayFirst;
  Store.touch(db);
  const i = l.idx(b.id); l.blocks.splice(i, 1, newBlock('db', { pageId: db.id, indent: b.indent || 0 }));
  l.save(); l.render(); toast('A tabela virou um banco de dados com ' + body.length + (body.length === 1 ? ' item' : ' itens'));
}
function copyBlockLink(l, b) { const host = hostOf(l); const link = '#p-' + host.id + '.' + b.id; Clip = null; writeClip(link); toast('Link para o bloco copiado. Cole-o com Ctrl K num texto para criar o link.', { ms: 3500 }); }
function extraBlockItems(l, b, anchor) {
  const items = [];
  items.push({ label: 'Comentar', icon: '💬', kbd: 'Ctrl Shift M', onClick: () => addBlockComment(l, b) });
  items.push({ label: 'Copiar link para o bloco', icon: '🔗', onClick: () => copyBlockLink(l, b) });
  items.push({ label: 'Mover para…', icon: '↪', onClick: () => moveBlocksTo(l, [b.id], anchor) });
  if (b.type === 'table') items.push({ label: 'Transformar em banco de dados', icon: '▦', onClick: () => tableToDb(l, b) });
  if (b.type === 'button') items.push({ label: 'Editar botão', icon: '⚙', onClick: () => editButton(b, l) });
  if (b.type === 'tabs') items.push({ label: 'Adicionar aba', icon: '＋', onClick: () => { b.tabs.push({ id: uid(6), title: 'Aba ' + (b.tabs.length + 1), blocks: [newBlock()] }); TabState.set(b.id, b.tabs.length - 1); l.save(); l.render(); } });
  if (b.type === 'synced') {
    if (b.ref) {
      items.push({ label: 'Ir para o original', icon: '↗', onClick: () => go(b.ref.page + '.' + b.ref.block) });
      items.push({ label: 'Dessincronizar', icon: '⟲', onClick: () => { const sp = Store.get(b.ref.page); const f = sp && findBlockDeep(sp.blocks, b.ref.block); b.blocks = f ? freshIds(clone(f.b.blocks || [])) : []; delete b.ref; const i = l.idx(b.id); l.blocks.splice(i, 1, ...b.blocks.map(x => Object.assign(x, { indent: (x.indent || 0) + (b.indent || 0) }))); l.save(); l.render(); } });
    } else {
      items.push({ label: 'Copiar e sincronizar', icon: '⟲', onClick: () => { const host = hostOf(l); Clip = { md: '⟲ ' + (htmlText((b.blocks || [])[0] && b.blocks[0].text || '').slice(0, 40) || 'Bloco sincronizado'), blocks: [{ id: uid(10), type: 'synced', ref: { page: host.id, block: b.id }, indent: 0 }], sync: true }; writeClip(Clip.md); toast('Copiado. Cole (Ctrl V) em outra página para criar uma cópia sincronizada.', { ms: 4000 }); } });
      items.push({ label: 'Desfazer sincronização', icon: '≡', onClick: () => { const i = l.idx(b.id); l.blocks.splice(i, 1, ...(b.blocks || []).map(x => Object.assign(x, { indent: (x.indent || 0) + (b.indent || 0) }))); l.save(); l.render(); toast('As cópias em outras páginas deixam de mostrar este conteúdo.'); } });
    }
  } else if (!['page', 'db', 'columns', 'tabs'].includes(b.type)) items.push({ label: 'Transformar em bloco sincronizado', icon: '⟲', onClick: () => wrapInSynced(l, [b.id]) });
  return items;
}

/* ---------- abas e blocos sincronizados ---------- */
const TabState = new Map();
Object.assign(BlockList.prototype, {
  tabsNode(b) {
    if (!Array.isArray(b.tabs) || !b.tabs.length) b.tabs = [{ id: uid(6), title: 'Aba 1', blocks: [newBlock()] }, { id: uid(6), title: 'Aba 2', blocks: [newBlock()] }];
    let ai = TabState.get(b.id) || 0; if (ai >= b.tabs.length) ai = 0;
    const box = h('div', { class: 'tabsb' }); const strip = h('div', { class: 'tabstrip', role: 'tablist' });
    const locked = this.locked;
    const rename = (tb, btn) => {
      if (locked) return;
      openPop(btn, (el, close) => {
        const inp = h('input', { type: 'text', 'aria-label': 'Nome da aba' }); inp.value = tb.title || '';
        const ok = () => { tb.title = inp.value.trim() || 'Sem título'; close(); this.save(); this.render(); };
        inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ok(); } });
        el.append(inp, h('div', { class: 'row' }, h('button', { class: 'btn', text: 'Salvar', onclick: ok }), b.tabs.length > 1 ? h('button', { class: 'btn sec danger', text: 'Excluir aba', onclick: () => { close(); const k = b.tabs.indexOf(tb); const gone = b.tabs.splice(k, 1); trashChildPages(hostOf(this), gone[0].blocks || []); TabState.set(b.id, Math.max(0, k - 1)); this.save(); this.render(); } }) : null));
        setTimeout(() => { inp.focus(); inp.select(); }, 0);
      });
    };
    b.tabs.forEach((tb, i) => {
      const btn = h('button', { class: 'tabbtn' + (i === ai ? ' on' : ''), role: 'tab', 'aria-selected': String(i === ai), text: tb.title || 'Sem título', draggable: locked ? 'false' : 'true' });
      btn.addEventListener('click', () => { if (i === ai) rename(tb, btn); else { TabState.set(b.id, i); this.render(); } });
      btn.addEventListener('dragstart', e => e.dataTransfer.setData('text/x-tab', String(i)));
      btn.addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('text/x-tab')) e.preventDefault(); });
      btn.addEventListener('drop', e => { const from = +e.dataTransfer.getData('text/x-tab'); if (isNaN(from) || from === i) return; e.preventDefault(); e.stopPropagation(); const [m] = b.tabs.splice(from, 1); b.tabs.splice(i, 0, m); TabState.set(b.id, i); this.save(); this.render(); });
      strip.append(btn);
    });
    if (!locked) strip.append(h('button', { class: 'tabadd', text: '＋', title: 'Nova aba', 'aria-label': 'Nova aba', onclick: () => { b.tabs.push({ id: uid(6), title: 'Aba ' + (b.tabs.length + 1), blocks: [newBlock()] }); TabState.set(b.id, b.tabs.length - 1); this.save(); this.render(); } }));
    const tab = b.tabs[ai];
    const bl = h('div', { class: 'blocks' });
    box.append(strip, h('div', { class: 'tabpane' }, bl));
    const list = new BlockList(this.ed, bl, () => { tab.blocks = tab.blocks || []; return tab.blocks; }, { nested: true, ownerId: this.opts.ownerId });
    list.render();
    return box;
  },
  syncedNode(b) {
    const box = h('div', { class: 'syncb' + (b.ref ? ' copy' : '') });
    let src = b, owner = this.opts.ownerId || null, sp = null;
    if (b.ref) {
      sp = Store.get(b.ref.page); const f = sp && !Store.isGone(sp) && findBlockDeep(sp.blocks, b.ref.block);
      if (!f) { box.append(h('div', { class: 'synclbl' }, '⟲ O bloco sincronizado original foi excluído.')); return box; }
      src = f.b; owner = sp.id; this.ed.syncSources.add(sp.id);
    }
    const lbl = h('div', { class: 'synclbl' }, h('span', { text: '⟲ ' }), b.ref ? h('span', null, 'Sincronizado com ', h('a', { href: '#p-' + sp.id, text: sp.title || 'Sem título', onclick: e => { e.preventDefault(); go(sp.id + '.' + b.ref.block); } })) : h('span', { text: 'Bloco sincronizado · original' }));
    const bl = h('div', { class: 'blocks' });
    box.append(lbl, bl);
    const list = new BlockList(this.ed, bl, () => { src.blocks = src.blocks || []; return src.blocks; }, { nested: true, ownerId: owner });
    list.render();
    return box;
  },
  applyExtraType(b, type, i, empty, at) {
    let nb;
    if (type === 'h4') return false;
    if (type === 'tabs') { nb = newBlock('tabs', { indent: b.indent, tabs: [{ id: uid(6), title: 'Aba 1', blocks: [newBlock()] }, { id: uid(6), title: 'Aba 2', blocks: [newBlock()] }] }); this.placeBlock(b, i, nb, empty); return true; }
    if (type === 'synced') {
      nb = newBlock('synced', { indent: b.indent, blocks: [empty ? newBlock() : Object.assign(clone(b), { id: uid(10), indent: 0 })] });
      this.blocks.splice(i, 1, nb); if (this.blocks.indexOf(nb) === this.blocks.length - 1) this.blocks.push(newBlock('text', { indent: b.indent }));
      this.save(); this.render();
      const f = this.el.querySelector(`.blk[data-id="${nb.id}"] .syncb .tx`); if (f) setCaret(f, -1);
      return true;
    }
    if (type === 'button') { nb = newBlock('button', { indent: b.indent, text: 'Novo botão', actions: [] }); this.placeBlock(b, i, nb, empty); setTimeout(() => editButton(nb, this), 30); return true; }
    if (type === 'crumbs') { nb = newBlock('crumbs', { indent: b.indent }); this.placeBlock(b, i, nb, empty); return true; }
    if (type === 'video' || type === 'audio') {
      nb = newBlock('file', { indent: b.indent, kind: type === 'video' ? 'Vídeo' : 'Áudio' }); this.placeBlock(b, i, nb, empty);
      if (Caps.assets) pickFile(type === 'video' ? 'video/*' : 'audio/*', async f => { try { toast('Enviando…'); nb.url = await uploadFile(f); nb.text = ''; this.save(); this.render(); } catch (e) { toast(e.message || 'Falha no envio'); } });
      return true;
    }
    if (type === 'mdate' || type === 'mrem' || type === 'mpage') {
      const tx = this.txOf(b.id); if (!tx) return true;
      if (type === 'mpage') { pagePicker(tx, 'Mencionar página', pid => { setCaret(tx, at); insertInlineNode(tx, mentionPageNode(pid)); renderMentions(tx); this.syncTx(tx); }); return true; }
      setCaret(tx, at);
      const node = type === 'mdate' ? dateMentionNode(todayStr()) : dateMentionNode(null, todayStr() + 'T' + nextHour());
      insertInlineNode(tx, node); renderMentions(tx); this.syncTx(tx);
      if (type === 'mrem') setTimeout(() => openDateMention(node, tx, this), 20);
      return true;
    }
    return false;
  }
});
function crumbsNode(p) {
  const box = h('div', { class: 'crumbsb' });
  const chain = [...Store.ancestors(p), p];
  chain.forEach((x, i) => { if (i) box.append(h('span', { class: 'sep', text: '/' })); box.append(h('a', { href: '#p-' + x.id, onclick: e => { e.preventDefault(); go(x.id); } }, h('span', { class: 'ci', html: iconHtml(x) }), ' ' + (x.title || 'Sem título'))); });
  return box;
}
function repositionCover(cv, p, save) {
  if (cv.classList.contains('repos')) return;
  cv.classList.add('repos');
  let y = p.coverY ?? 50; const hint = h('div', { class: 'cover-hint', text: 'Arraste a imagem para reposicionar' });
  const done = h('button', { class: 'chip-btn', text: 'Salvar posição' });
  cv.append(hint); const acts = cv.querySelector('.cover-actions'); acts && acts.prepend(done);
  const down = e => { if (e.target.closest('button')) return; e.preventDefault(); const y0 = e.clientY, s0 = y; const H = cv.offsetHeight || 200; const mv = ev => { y = Math.max(0, Math.min(100, s0 - (ev.clientY - y0) / H * 100)); cv.style.backgroundPosition = 'center ' + y + '%'; }; const up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); }; addEventListener('mousemove', mv); addEventListener('mouseup', up); };
  cv.addEventListener('mousedown', down);
  done.addEventListener('click', () => { p.coverY = Math.round(y); cv.removeEventListener('mousedown', down); cv.classList.remove('repos'); hint.remove(); done.remove(); save(); });
}

/* ---------- menções (@) e datas ---------- */
const WEEKDAYS = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
function nextHour() { const d = new Date(); d.setHours(d.getHours() + 1, 0, 0, 0); return pad2(d.getHours()) + ':00'; }
function relDay(d) {
  const t = todayStr(); if (d === t) return 'Hoje';
  const x = new Date(); x.setDate(x.getDate() + 1); if (d === ymd(x)) return 'Amanhã';
  x.setDate(x.getDate() - 2); if (d === ymd(x)) return 'Ontem';
  return fmtDay(d);
}
function dateMentionNode(d, r) { const s = h('span', { class: 'mdate', contenteditable: 'false' }); if (d) s.setAttribute('data-d', d); if (r) s.setAttribute('data-r', r); return s; }
function mentionPageNode(pid) { const p = Store.get(pid); return h('a', { class: 'ilink mpage', href: '#p-' + pid, contenteditable: 'false', text: (p && p.title) || 'Sem título' }); }
function insertInlineNode(tx, node) {
  const s = getSelection(); let r = s.rangeCount ? s.getRangeAt(0) : null;
  if (!r || !tx.contains(r.startContainer)) { r = document.createRange(); r.selectNodeContents(tx); r.collapse(false); }
  r.deleteContents(); r.insertNode(node);
  const sp = document.createTextNode('\u00a0'); node.after(sp);
  const nr = document.createRange(); nr.setStart(sp, 1); nr.collapse(true); s.removeAllRanges(); s.addRange(nr);
}
function renderMentions(root) {
  for (const s of root.querySelectorAll('span.mdate')) {
    const d = s.getAttribute('data-d'), r = s.getAttribute('data-r');
    s.setAttribute('contenteditable', 'false');
    if (!d && !r) continue;
    const day = d || r.slice(0, 10);
    s.textContent = (r ? '⏰ ' : '@') + relDay(day) + (r && /T\d/.test(r) ? ' ' + r.slice(11, 16) : '');
    s.classList.toggle('due', !!(r && parseYmd(r) <= new Date()));
  }
  for (const a of root.querySelectorAll('a.mpage')) {
    a.setAttribute('contenteditable', 'false');
    const id = (a.getAttribute('href') || '').slice(3).split('.')[0]; const p = Store.get(id);
    if (p) a.textContent = p.title || 'Sem título';
    a.classList.toggle('gone', !p || Store.isGone(p));
  }
}
function parseDateQuery(q) {
  const n = norm(q).trim(); if (!n) return null;
  const now = new Date();
  const pre = (w) => n.length >= 2 && (w.startsWith(n) || n.startsWith(w));
  if (pre('hoje') || pre('today')) return todayStr();
  if ((n.length >= 3 && pre('amanha')) || pre('tomorrow')) { now.setDate(now.getDate() + 1); return ymd(now); }
  if (pre('ontem') || pre('yesterday')) { now.setDate(now.getDate() - 1); return ymd(now); }
  let m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?/.exec(n);
  if (m) { let y = m[3] ? +m[3] : now.getFullYear(); if (y < 100) y += 2000; const d = new Date(y, +m[2] - 1, +m[1]); if (d.getMonth() === +m[2] - 1) return ymd(d); }
  m = /^(?:daqui a |em )?(\d+) (dia|dias|semana|semanas|mes|meses)/.exec(n);
  if (m) { const k = +m[1]; if (/^dia/.test(m[2])) now.setDate(now.getDate() + k); else if (/^semana/.test(m[2])) now.setDate(now.getDate() + 7 * k); else now.setMonth(now.getMonth() + k); return ymd(now); }
  for (let i = 0; i < 7; i++) if (n.replace(/^(proxima |proximo )/, '').startsWith(WEEKDAYS[i]) && n.length >= 3) { const d = new Date(); let add = (i - d.getDay() + 7) % 7; if (!add) add = 7; d.setDate(d.getDate() + add); return ymd(d); }
  return null;
}
Object.assign(BlockList.prototype, {
  checkMention(b, tx, e) {
    if (this.mention) { this.updateMention(tx); return; }
    if (!e.data || e.data !== '@') return;
    const off = caretOffset(tx); const txt = tx.textContent.replace(/ /g, ' ');
    if (off >= 1 && txt[off - 1] === '@' && (off === 1 || /\s/.test(txt[off - 2]))) this.openMention(b.id, off - 1);
  },
  openMention(id, start) {
    this.mention = { id, start, sel: 0, items: [] };
    const r = caretRect() || { x: 100, y: 100, w: 1, h: 20 };
    this.mention.pop = openPop(r, (el) => { this.mention.el = el; }, { onClose: () => { this.mention = null; }, keep: (t) => { const tx = this.txOf(id); return tx && tx.contains(t); } });
    this.mention.pop.el.style.minWidth = '300px';
    this.drawMention('');
  },
  closeMention() { if (this.mention) { const p = this.mention.pop; this.mention = null; p.close('mention'); } },
  updateMention(tx) {
    const s = this.mention; const b = this.blockOf(tx);
    if (!b || b.id !== s.id) return this.closeMention();
    const txt = tx.textContent.replace(/ /g, ' '); const off = caretOffset(tx);
    if (off <= s.start || txt[s.start] !== '@') return this.closeMention();
    const q = txt.slice(s.start + 1, off);
    if (q.length > 40 || /\s\s/.test(q)) return this.closeMention();
    this.drawMention(q);
    if (!s.items.length && q.length > 3) this.closeMention();
  },
  drawMention(q) {
    const s = this.mention; if (!s) return;
    const nq = norm(q).trim(); const items = [];
    const remM = /^(lembrar|lembrete|remind)\s*(.*)$/.exec(nq);
    const tm = /(\d{1,2})[:h](\d{2})?\s*$/.exec(nq);
    const time = tm ? pad2(Math.min(23, +tm[1])) + ':' + pad2(Math.min(59, +(tm[2] || 0))) : '09:00';
    const dq = remM ? remM[2].replace(/\s*(\d{1,2})[:h](\d{2})?\s*$/, '') : nq.replace(/\s*(\d{1,2})[:h](\d{2})?\s*$/, '');
    const d = parseDateQuery(dq) || (remM && !dq ? todayStr() : null);
    if (!nq) {
      items.push({ kind: 'date', d: todayStr(), label: 'Hoje', icon: '@', desc: fmtDay(todayStr()) });
      const t = new Date(); t.setDate(t.getDate() + 1); items.push({ kind: 'date', d: ymd(t), label: 'Amanhã', icon: '@', desc: fmtDay(ymd(t)) });
      items.push({ kind: 'rem', r: todayStr() + 'T' + nextHour(), label: 'Lembrete', icon: '⏰', desc: 'Hoje às ' + nextHour() });
    } else if (d) {
      if (!remM) items.push({ kind: 'date', d, label: relDay(d), icon: '@', desc: 'Data' });
      items.push({ kind: 'rem', r: d + 'T' + time, label: 'Lembrar ' + relDay(d).toLowerCase() + ' às ' + time, icon: '⏰', desc: 'Lembrete' });
    }
    const pages = Store.all().filter(p => !Store.isGone(p) && !p.template && (!nq || norm(p.title).includes(nq))).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, nq ? 8 : 5);
    for (const p of pages) items.push({ kind: 'page', id: p.id, label: p.title || 'Sem título', iconHtml: iconHtml(p), desc: Store.ancestors(p).map(a => a.title || 'Sem título').join(' / ') });
    if (q.trim()) items.push({ kind: 'new', label: 'Nova página “' + q.trim() + '”', icon: '＋', desc: 'Criada dentro desta página' });
    s.items = items; s.sel = Math.min(s.sel, Math.max(0, items.length - 1));
    const el = s.el; el.innerHTML = '';
    if (!items.length) { el.append(h('div', { class: 'mlabel', text: 'Nenhum resultado' })); return; }
    let lastKind = '';
    items.forEach((it, i) => {
      const sec = it.kind === 'page' || it.kind === 'new' ? 'Páginas' : 'Datas e lembretes';
      if (sec !== lastKind) { el.append(h('div', { class: 'mlabel', text: sec })); lastKind = sec; }
      const bt = h('button', { class: 'mi' + (i === s.sel ? ' act' : '') }, h('span', { class: 'big', html: it.iconHtml || esc(it.icon || '') }), h('span', { class: 'md' }, h('span', { text: it.label }), it.desc ? h('small', { text: it.desc }) : null));
      bt.addEventListener('mousedown', e => e.preventDefault());
      bt.addEventListener('click', () => this.pickMention(it));
      el.append(bt);
    });
    const act = el.querySelector('.mi.act'); act && act.scrollIntoView({ block: 'nearest' });
  },
  mentionKey(e, tx) {
    const s = this.mention;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = s.items.length; if (n) { s.sel = (s.sel + (e.key === 'ArrowDown' ? 1 : -1) + n) % n; this.drawMention(tx.textContent.replace(/ /g, ' ').slice(s.start + 1, caretOffset(tx))); } return true; }
    if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); if (s.items[s.sel]) this.pickMention(s.items[s.sel]); else this.closeMention(); return true; }
    if (e.key === 'Escape') { e.preventDefault(); this.closeMention(); return true; }
    return false;
  },
  pickMention(it) {
    const s = this.mention; if (!s) return;
    const b = this.blocks.find(x => x.id === s.id); const tx = this.txOf(s.id); if (!b || !tx) return this.closeMention();
    const off = caretOffset(tx); deleteRange(tx, s.start, Math.max(off, s.start + 1));
    this.closeMention();
    let node;
    if (it.kind === 'date') node = dateMentionNode(it.d);
    else if (it.kind === 'rem') node = dateMentionNode(null, it.r);
    else if (it.kind === 'page') node = mentionPageNode(it.id);
    else if (it.kind === 'new') { const host = hostOf(this); const title = it.label.replace(/^Nova página “|”$/g, ''); const child = Store.create({ parent: host.id, title }); node = mentionPageNode(child.id); renderSidebar(); }
    setCaret(tx, s.start); insertInlineNode(tx, node); renderMentions(tx);
    b.text = serializeTx(tx); this.save();
  },
  inlineMd(b, tx, e) {
    if (e.inputType !== 'insertText' || !e.data || !'*`~_'.includes(e.data) || tx.querySelector('br')) return false;
    const s = getSelection(); if (!s.rangeCount || !s.isCollapsed) return false;
    const r = document.createRange(); r.selectNodeContents(tx); r.setEnd(s.anchorNode, s.anchorOffset);
    const head = r.toString();
    const rules = [[/\*\*([^*\s][^*]*?)\*\*$/, 'b'], [/(?:^|[^*])\*([^*\s][^*]*?)\*$/, 'i', 1], [/`([^`]+)`$/, 'code'], [/~~([^~]+)~~$/, 's'], [/(?:^|\s)~([^~\s][^~]*?)~$/, 's', 1], [/(?:^|\s)_([^_\s][^_]*?)_$/, 'i', 1]];
    for (const [re, tag, lead] of rules) {
      const m = re.exec(head); if (!m) continue;
      let len = m[0].length; if (lead && m[0][0] !== m[0][m[0].length - 1]) len -= 1;
      const off = head.length; deleteRange(tx, off - len, off);
      const el = document.createElement(tag); el.textContent = m[1];
      const sel = getSelection(); const rr = sel.getRangeAt(0); rr.insertNode(el);
      const z = document.createTextNode('\u200b'); el.after(z);
      const nr = document.createRange(); nr.setStart(z, 1); nr.collapse(true); sel.removeAllRanges(); sel.addRange(nr);
      return true;
    }
    return false;
  }
});
function openDateMention(span, tx, l) {
  openPop(span, (el, close) => {
    const r = span.getAttribute('data-r'); const d0 = span.getAttribute('data-d') || (r || '').slice(0, 10) || todayStr();
    const din = h('input', { type: 'date', 'aria-label': 'Data' }); din.value = d0;
    const tin = h('input', { type: 'time', 'aria-label': 'Hora' }); tin.value = r && /T\d/.test(r) ? r.slice(11, 16) : '09:00';
    const rem = h('input', { type: 'checkbox', class: 'chk' }); rem.checked = !!r; tin.hidden = !r;
    const apply = () => {
      if (!din.value) return;
      if (rem.checked) { span.removeAttribute('data-d'); span.setAttribute('data-r', din.value + 'T' + (tin.value || '09:00')); }
      else { span.removeAttribute('data-r'); span.setAttribute('data-d', din.value); }
      renderMentions(tx); l.syncTx(tx);
    };
    din.addEventListener('change', apply); tin.addEventListener('change', apply);
    rem.addEventListener('change', () => { tin.hidden = !rem.checked; apply(); });
    el.append(h('div', { class: 'row' }, din, tin), h('label', { class: 'mi' }, rem, '⏰ Lembrar-me'),
      h('div', { class: 'row' }, h('button', { class: 'btn sec', text: 'Hoje', onclick: () => { din.value = todayStr(); apply(); } }), h('button', { class: 'btn sec danger', text: 'Remover', onclick: () => { span.remove(); l.syncTx(tx); close(); } })));
  }, { stack: true });
}
function inlineClick(e, l) {
  const t = e.target;
  const md = t.closest && t.closest('span.mdate');
  if (md && md.closest('.tx') && !l.locked) { e.preventDefault(); openDateMention(md, md.closest('.tx'), l); return true; }
  const cm = t.closest && t.closest('span.cmt');
  if (cm && !t.closest('a')) { const host = hostOf(l); const d = (host.comments || []).find(x => x.id === cm.getAttribute('data-c')); if (d) { openThreadPop(cm, host, [d], () => l.render()); return true; } }
  const mp = t.closest && t.closest('a.mpage');
  if (mp) { e.preventDefault(); const id = mp.getAttribute('href').slice(3); go(id); return true; }
  return false;
}

/* ---------- comentários ---------- */
function discussions(p) { return p.comments || (p.comments = []); }
function addCommentBtn(ed) { const p = ed.page; if (!p || p.kind === 'db') return null; return h('button', { class: 'ghost', text: '💬 Adicionar comentário', onclick: () => { ed.composeTop = true; ed.render(); setTimeout(() => { const ta = ed.root.querySelector('.pcomments .composer textarea'); ta && ta.focus(); }, 30); } }); }
function composer(onSend, opts = {}) {
  const ta = h('textarea', { placeholder: opts.ph || 'Adicionar um comentário…', rows: '1', 'aria-label': 'Comentário' });
  const send = () => { const v = ta.value.trim(); if (!v) { if (opts.onCancel) opts.onCancel(); return; } ta.value = ''; onSend(v); };
  ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } if (e.key === 'Escape' && opts.onCancel) { e.preventDefault(); e.stopPropagation(); opts.onCancel(); } });
  ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(160, ta.scrollHeight) + 'px'; });
  const box = h('div', { class: 'composer' }, h('span', { class: 'person cav' }, personNode('Você').firstChild), ta, h('button', { class: 'btn', text: 'Enviar', onclick: send }));
  if (opts.focus) setTimeout(() => ta.focus(), 0);
  return box;
}
function threadNode(p, d, redraw) {
  const box = h('div', { class: 'thread' + (d.resolved ? ' resolved' : '') });
  if (d.quote) box.append(h('div', { class: 'tq', text: d.quote }));
  for (const it of d.items || []) {
    const row = h('div', { class: 'cmsg' });
    const body = h('div', { class: 'ctext', text: it.text });
    const more = h('button', { class: 'x cmore', text: '⋯', 'aria-label': 'Opções do comentário' });
    more.addEventListener('click', () => openMenu(more, [
      { label: 'Editar', icon: '✎', onClick: () => { const ta = h('textarea', { class: 'field' }); ta.value = it.text; body.replaceWith(ta); ta.focus(); const fin = () => { const v = ta.value.trim(); if (v && v !== it.text) { it.text = v; it.edited = true; Store.touch(p); } redraw(); }; ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); fin(); } }); ta.addEventListener('blur', fin); } },
      { label: 'Copiar texto', icon: '⎘', onClick: () => writeClip(it.text) },
      { label: 'Excluir comentário', icon: '🗑︎', danger: true, onClick: () => { d.items = d.items.filter(x => x !== it); if (!d.items.length) removeDiscussion(p, d); Store.touch(p); redraw(); } }
    ], { stack: true }));
    row.append(h('div', { class: 'cmeta' }, personNode(it.by || 'Você'), h('span', { class: 'mut', text: relStamp(it.at) + (it.edited ? ' · editado' : '') }), more), body);
    box.append(row);
  }
  const foot = h('div', { class: 'cfoot' },
    composer(text => { d.items.push({ id: uid(8), text, at: Date.now(), by: 'Você' }); Store.touch(p); redraw(); }, { ph: 'Responder…' }),
    h('button', { class: 'chip-btn', text: d.resolved ? 'Reabrir' : '✓ Resolver', onclick: () => { setResolved(p, d, !d.resolved); redraw(); } }));
  box.append(foot);
  return box;
}
function unwrapComment(p, cid) {
  walkBlocks(p.blocks, b => {
    if (b.text && b.text.includes('data-c="' + cid + '"')) { const t = document.createElement('template'); t.innerHTML = b.text; for (const s of t.content.querySelectorAll('span.cmt[data-c="' + cid + '"]')) s.replaceWith(...s.childNodes); b.text = t.innerHTML; }
  });
}
function removeDiscussion(p, d) { p.comments = (p.comments || []).filter(x => x !== d); if (d.anchor === 'i') unwrapComment(p, d.id); }
function setResolved(p, d, v) { d.resolved = v; d.resolvedAt = v ? Date.now() : undefined; if (v && d.anchor === 'i') unwrapComment(p, d.id); Store.touch(p); }
function pageTopExtras(ed, p) {
  const out = [];
  Versions.open(p);
  if (p.verified) out.push(verifyBadge(p, ed));
  if (p.kind === 'db') return out;
  const ds = (p.comments || []).filter(d => !d.anchor && !d.resolved);
  const cm = pageCustom(p, 'comments');
  if (typeof backlinksTop === 'function') { const bt = backlinksTop(ed, p); if (bt) out.push(bt); }
  if (ds.length && !ed.composeTop && (cm === 'off' || (cm === 'minimal' && !ed.showTopC))) {
    if (cm === 'minimal') out.push(h('button', { class: 'chip-btn ctop-min', text: '💬 ' + ds.length + (ds.length === 1 ? ' comentário' : ' comentários'), onclick: () => { ed.showTopC = true; ed.render(); } }));
    return out;
  }
  if (ds.length || ed.composeTop) {
    const box = h('div', { class: 'pcomments' });
    for (const d of ds) box.append(threadNode(p, d, () => ed.render()));
    if (ed.composeTop) box.append(composer(text => { discussions(p).push({ id: uid(8), anchor: null, items: [{ id: uid(8), text, at: Date.now(), by: 'Você' }], at: Date.now() }); ed.composeTop = false; ed.save(); ed.render(); }, { focus: true, onCancel: () => { ed.composeTop = false; ed.render(); } }));
    out.push(box);
  }
  return out;
}
function blockDiscussions(host, b) {
  const cs = (host.comments || []).filter(d => !d.resolved && (d.anchor === 'b:' + b.id || (d.anchor === 'i' && b.text && b.text.includes('data-c="' + d.id + '"'))));
  return cs;
}
function commentBadge(l, b) {
  const host = hostOf(l); if (!host || !host.comments || !host.comments.length) return null;
  const cs = blockDiscussions(host, b); if (!cs.length) return null;
  const n = cs.reduce((a, d) => a + (d.items || []).length, 0);
  const btn = h('button', { class: 'cbadge', title: 'Comentários', 'aria-label': n + ' comentários' }, '💬 ', String(n));
  btn.addEventListener('click', e => { e.stopPropagation(); openThreadPop(btn, host, cs, () => l.render()); });
  return btn;
}
function openThreadPop(anchor, host, ds, after) {
  openPop(anchor, (el, close) => {
    const draw = () => { el.innerHTML = ''; const live = ds.filter(d => (host.comments || []).includes(d)); if (!live.length) { close(); after && after(); return; } for (const d of live) el.append(threadNode(host, d, () => { draw(); after && after(); })); };
    draw();
  }, { cls: 'wide cpop', stack: true });
}
function addInlineComment(tx, l) {
  const s = getSelection(); if (!s.rangeCount || s.isCollapsed) return;
  const r = s.getRangeAt(0); if (!tx.contains(r.commonAncestorContainer)) return;
  const quote = r.toString().replace(/\s+/g, ' ').slice(0, 300);
  const cid = uid(8);
  const span = document.createElement('span'); span.className = 'cmt'; span.setAttribute('data-c', cid);
  try { span.append(r.extractContents()); r.insertNode(span); } catch (e) { return; }
  s.removeAllRanges();
  const host = hostOf(l); const d = { id: cid, anchor: 'i', quote, items: [], at: Date.now() }; let sent = false;
  l.syncTx(tx);
  openPop(span, (el, close) => {
    el.append(h('div', { class: 'tq', text: quote }), composer(text => { d.items.push({ id: uid(8), text, at: Date.now(), by: 'Você' }); discussions(host).push(d); sent = true; Store.touch(host); close('sent'); }, { focus: true, onCancel: () => close('cancel') }));
  }, { cls: 'wide cpop', onClose: () => { if (!sent) { if (span.isConnected) { span.replaceWith(...span.childNodes); l.syncTx(tx); } } else l.render(); } });
}
function addBlockComment(l, b) {
  const node = l.el.querySelector(`:scope > .blk[data-id="${b.id}"]`) || l.el;
  const host = hostOf(l);
  openPop(node.querySelector('.tx') || node, (el, close) => {
    el.append(h('div', { class: 'mlabel', text: 'Comentar neste bloco' }), composer(text => { discussions(host).push({ id: uid(8), anchor: 'b:' + b.id, items: [{ id: uid(8), text, at: Date.now(), by: 'Você' }], at: Date.now() }); Store.touch(host); close('sent'); l.render(); }, { focus: true, onCancel: () => close('cancel') }));
  }, { cls: 'wide cpop' });
}
function openCommentsPanel(anchor) {
  const ed = (typeof peekEd !== 'undefined' && peekEd) || mainEd; const p = ed && ed.page; if (!p) return;
  openPop(anchor, (el, close) => {
    let showResolved = false;
    const draw = () => {
      el.innerHTML = '';
      const all = (p.comments || []).filter(d => !!d.resolved === showResolved).sort((a, b) => (b.at || 0) - (a.at || 0));
      el.append(h('div', { class: 'itabs small' }, h('button', { class: showResolved ? '' : 'on', text: 'Abertos', onclick: () => { showResolved = false; draw(); } }), h('button', { class: showResolved ? 'on' : '', text: 'Resolvidos', onclick: () => { showResolved = true; draw(); } })));
      if (!all.length) el.append(h('p', { class: 'mut', style: { padding: '10px 4px' }, text: showResolved ? 'Nenhum comentário resolvido.' : 'Nenhum comentário aberto. Selecione um texto e clique em 💬, ou use “Adicionar comentário” no topo da página.' }));
      for (const d of all) {
        const where = d.anchor && d.anchor.startsWith('b:') ? d.anchor.slice(2) : null;
        const t = threadNode(p, d, () => { draw(); ed.render(); });
        if (where || d.anchor === 'i') t.prepend(h('button', { class: 'chip-btn goto', text: 'Ir para o trecho', onclick: () => { close(); const n = where ? ed.root.querySelector(`.blk[data-id="${where}"]`) : ed.root.querySelector(`span.cmt[data-c="${d.id}"]`); if (n) { n.scrollIntoView({ behavior: 'smooth', block: 'center' }); flash(n.closest('.blk') || n); } } }));
        el.append(t);
      }
    };
    draw();
  }, { cls: 'wide cpanel', alignRight: true });
}
function flash(n) { n.classList.add('flash'); setTimeout(() => n.classList.remove('flash'), 1600); }

/* ---------- verificação (wikis) ---------- */
function verifyBadge(p, ed) {
  const v = p.verified; const exp = v.until && v.until < Date.now();
  const b = h('button', { class: 'verif' + (exp ? ' exp' : ''), text: exp ? '⚠ Verificação expirada em ' + fmtDay(ymd(new Date(v.until))) : '✓ Verificada' + (v.until ? ' até ' + fmtDay(ymd(new Date(v.until))) : '') + ' · ' + fmtDay(ymd(new Date(v.at))) });
  b.addEventListener('click', () => verifyMenu(b, p));
  return b;
}
function verifyMenu(anchor, p) {
  const set = (days) => { p.verified = { at: Date.now(), until: days ? Date.now() + days * 864e5 : null, by: 'Você' }; Store.touch(p); rerenderAll(); };
  openMenu(anchor, [{ section: 'Verificar página' }, { label: 'Por 7 dias', icon: '✓', onClick: () => set(7) }, { label: 'Por 30 dias', icon: '✓', onClick: () => set(30) }, { label: 'Por 90 dias', icon: '✓', onClick: () => set(90) }, { label: 'Sem prazo', icon: '✓', onClick: () => set(0) }, p.verified ? 'sep' : null, p.verified ? { label: 'Remover verificação', icon: '✕', danger: true, onClick: () => { delete p.verified; Store.touch(p); rerenderAll(); } } : null], { stack: true });
}

/* ---------- lembretes e caixa de entrada ---------- */
const Inbox = {
  load(k) { try { return new Set(JSON.parse(localStorage.getItem(k) || '[]')); } catch (e) { return new Set(); } },
  keep(k, s) { try { localStorage.setItem(k, JSON.stringify([...s].slice(-800))); } catch (e) { } },
  init() { this.done = this.load('bloco-inbox-done'); this.notified = this.load('bloco-notified'); try { this.msgs = JSON.parse(localStorage.getItem('bloco-inbox-msgs') || '[]'); } catch (e) { this.msgs = []; } },
  cache: new Map(),
  collect() {
    const out = [];
    for (const p of Store.pages.values()) {
      if (p.trashed || p.template) continue;
      const c = this.cache.get(p.id);
      let items;
      if (c && c.u === p.updatedAt && c.b === p.blocks && c.pr === p.props) items = c.items;
      else { items = this.scan(p); this.cache.set(p.id, { u: p.updatedAt, b: p.blocks, pr: p.props, items }); }
      if (items.length && !Store.isGone(p)) out.push(...items);
    }
    return out.sort((a, b) => a.at - b.at);
  },
  scan(p) {
    const out = [];
    {
      if (p.blocks && p.blocks.length && JSON.stringify(p.blocks).includes('data-r=')) walkBlocks(p.blocks, b => {
        if (!b.text || !b.text.includes('data-r=')) return;
        const re = /data-r="([^"]+)"/g; let m;
        while ((m = re.exec(b.text))) { const at = parseYmd(m[1]); if (at) out.push({ key: p.id + ':' + b.id + ':' + m[1], pid: p.id, bid: b.id, at, label: htmlText(b.text).replace(/⏰\s*[^\s]+(\s\d\d:\d\d)?/g, '').replace(/\s+/g, ' ').trim().slice(0, 140) || 'Lembrete' }); }
      });
      if (p.props && p.parent) {
        const db = Store.get(p.parent); if (!db || db.kind !== 'db') return out;
        for (const pr of db.schema || []) if (pr.type === 'date') { const v = p.props[pr.id]; if (v && v.rem) { const at = reminderTime(v); if (at) out.push({ key: p.id + ':' + pr.id + ':' + v.s + ':' + v.rem, pid: p.id, at, label: pr.name + ': ' + fmtDate(v) }); } }
      }
    }
    return out;
  },
  addMsg(text, pid) { this.msgs.unshift({ id: uid(8), text, pid, at: Date.now() }); this.msgs = this.msgs.slice(0, 100); try { localStorage.setItem('bloco-inbox-msgs', JSON.stringify(this.msgs)); } catch (e) { } this.badge(); },
  tick() {
    if (!Store.loaded) return;
    const now = new Date(); let fresh = 0;
    for (const r of this.collect()) {
      if (r.at > now || this.notified.has(r.key)) continue;
      this.notified.add(r.key); fresh++;
      if (now - r.at > 2 * 86400e3) continue;
      const p = Store.get(r.pid);
      toast('⏰ ' + (p && p.title ? p.title + ': ' : '') + r.label, { ms: 10000, action: { label: 'Abrir', fn: () => go(r.pid + (r.bid ? '.' + r.bid : '')) } });
      if (window.Notification && Notification.permission === 'granted') try { new Notification('Lembrete · ' + ((p && p.title) || 'Bloco'), { body: r.label }); } catch (e) { }
    }
    if (fresh) this.keep('bloco-notified', this.notified);
    this.badge();
  },
  unread() { const now = new Date(); return this.collect().filter(r => r.at <= now && !this.done.has(r.key)).length + this.msgs.filter(m => !this.done.has(m.id)).length; },
  badge() { clearTimeout(this._bt); this._bt = setTimeout(() => this.badgeNow(), 800); },
  badgeNow() { const b = $('#inboxBadge'); if (!b) return; const n = this.unread(); b.textContent = n > 99 ? '99+' : String(n); b.hidden = !n; },
  markDone(key) { this.done.add(key); this.keep('bloco-inbox-done', this.done); this.badge(); }
};
Inbox.init();
function openInbox() {
  openModal('Caixa de entrada', (body, close, m) => {
    m.classList.add('wide');
    const draw = () => {
      body.innerHTML = '';
      const now = new Date(); const all = Inbox.collect();
      const due = all.filter(r => r.at <= now && !Inbox.done.has(r.key)).reverse();
      const soon = all.filter(r => r.at > now && r.at - now < 14 * 864e5);
      const msgs = Inbox.msgs.filter(x => !Inbox.done.has(x.id));
      const row = (r, isDue) => { const p = Store.get(r.pid); return h('div', { class: 'ibx' + (isDue ? ' due' : '') }, h('span', { class: 'ii', html: p ? iconHtml(p) : '⏰' }), h('div', { class: 'md', style: { flex: '1', minWidth: '0' } }, h('b', { text: (p && p.title) || 'Sem título' }), h('small', { text: r.label })), h('span', { class: 'mut', text: fmtStamp(r.at.getTime()) }), h('button', { class: 'chip-btn', text: 'Abrir', onclick: () => { close(); go(r.pid + (r.bid ? '.' + r.bid : '')); } }), isDue ? h('button', { class: 'chip-btn', text: '✓', title: 'Marcar como lido', onclick: () => { Inbox.markDone(r.key); draw(); } }) : null); };
      if (!due.length && !soon.length && !msgs.length) body.append(h('p', { text: 'Tudo em dia. Lembretes criados com @ no texto, lembretes de propriedades de data e avisos de automações aparecem aqui.' }));
      if (due.length || msgs.length) { body.append(h('div', { class: 'mlabel', text: 'Novos' })); for (const r of due) body.append(row(r, true)); for (const x of msgs) body.append(h('div', { class: 'ibx due' }, h('span', { class: 'ii', text: '⚡' }), h('div', { class: 'md', style: { flex: '1' } }, h('b', { text: x.text }), x.pid && Store.get(x.pid) ? h('small', { text: Store.get(x.pid).title || 'Sem título' }) : null), h('span', { class: 'mut', text: fmtStamp(x.at) }), x.pid ? h('button', { class: 'chip-btn', text: 'Abrir', onclick: () => { close(); go(x.pid); } }) : null, h('button', { class: 'chip-btn', text: '✓', onclick: () => { Inbox.markDone(x.id); draw(); } }))); body.append(h('button', { class: 'btn sec', style: { marginTop: '8px' }, text: 'Marcar tudo como lido', onclick: () => { for (const r of due) Inbox.done.add(r.key); for (const x of msgs) Inbox.done.add(x.id); Inbox.keep('bloco-inbox-done', Inbox.done); Inbox.badge(); draw(); } })); }
      if (soon.length) { body.append(h('div', { class: 'mlabel', text: 'Próximos 14 dias' })); for (const r of soon) body.append(row(r, false)); }
    };
    draw();
  });
}

/* ---------- valores para ações (botões e automações) ---------- */
const DYN_DATES = { '@today': 'Hoje', '@tomorrow': 'Amanhã', '@now': 'Agora', '@next_week': 'Daqui a uma semana' };
function resolveDyn(prop, v, ctx) {
  if (v == null) return v;
  if (prop.type === 'date' && typeof v === 'string') {
    const d = new Date();
    if (v === '@today') return { s: todayStr() };
    if (v === '@tomorrow') { d.setDate(d.getDate() + 1); return { s: ymd(d) }; }
    if (v === '@next_week') { d.setDate(d.getDate() + 7); return { s: ymd(d) }; }
    if (v === '@now') return { s: todayStr() + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) };
    if (/^\d{4}-\d\d-\d\d/.test(v)) return { s: v };
    return null;
  }
  if (prop.type === 'relation' && Array.isArray(v)) return v.map(x => x === '@self' ? ctx.row && ctx.row.id : x).filter(Boolean);
  if ((prop.type === 'person') && typeof v === 'string') return v.split(/\s*,\s*/).filter(Boolean);
  if (prop.type === 'number' && typeof v === 'string') return parseNum(v);
  if ((prop.type === 'text' || prop.type === 'title') && typeof v === 'string') return fillText(v, ctx);
  return clone(v);
}
function fillText(s, ctx) { return String(s || '').replace(/\{data\}/gi, fmtDay(todayStr())).replace(/\{titulo\}|\{título\}/gi, (ctx && ctx.row && ctx.row.title) || ''); }
function applyPropsTo(db, r, props, ctx) {
  for (const [pid, raw] of Object.entries(props || {})) {
    const prop = db.schema.find(x => x.id === pid); if (!prop || READONLY.has(prop.type)) continue;
    const cur = valueOf(r, prop);
    let v;
    if (prop.type === 'checkbox') v = raw === 'toggle' ? !cur : (raw === true || raw === 'true');
    else if (prop.type === 'number' && typeof raw === 'string' && /^[+-]\s*\d/.test(raw.trim())) v = (+cur || 0) + parseNum(raw.replace(/\s/g, ''));
    else if (prop.type === 'multi_select' && raw && raw.add) v = [...new Set([...(cur || []), ...raw.add])];
    else v = resolveDyn(prop, raw, ctx);
    if (prop.type === 'relation') { setRelation(r, prop, v || [], null); continue; }
    if (prop.type === 'title') { r.title = v || ''; continue; }
    if (OPTY.has(prop.type)) for (const n of [].concat(v || [])) if (!optOf(prop, n)) { prop.options = prop.options || []; prop.options.push({ name: n, color: randColor(prop), group: prop.type === 'status' ? 'todo' : undefined }); Store.touch(db); }
    setVal(r, prop, v);
  }
  touchRow(r);
}
function matchWhere(db, r, where) {
  if (!where || !where.prop) return true;
  const prop = db.schema.find(x => x.id === where.prop); if (!prop) return true;
  const v = valueOf(r, prop); const w = resolveDyn(prop, where.value, {});
  if (prop.type === 'checkbox') return !!v === (where.value === true || where.value === 'true');
  if (Array.isArray(v)) return [].concat(w || []).every(x => v.includes(x));
  if (prop.type === 'date') return !!(v && w && v.s && v.s.slice(0, 10) === w.s.slice(0, 10));
  return plainText(v) === plainText(w);
}
function runActionList(actions, ctx) {
  let made = null;
  for (const a of actions || []) {
    try {
      if (a.type === 'insert' && ctx.list && ctx.block) {
        const l = ctx.list; const bl = mdToBlocks(fillText(a.md || '', ctx), {}); if (!bl.length) continue;
        const i = l.idx(ctx.block.id); const base = ctx.block.indent || 0; for (const x of bl) x.indent = (x.indent || 0) + base;
        l.blocks.splice(a.where === 'above' ? i : l.subtreeEnd(i), 0, ...bl); l.save(); l.render();
      } else if (a.type === 'add_page') {
        const db = Store.get(a.db); if (!db || db.kind !== 'db' || Store.isGone(db)) continue; normalizeDb(db);
        const r = newRow(db, null, {}, fillText(a.title || '', ctx)); applyPropsTo(db, r, a.props, ctx); made = r;
        if (a.open) openRow(r.id);
      } else if (a.type === 'edit_pages') {
        if (!a.db || a.db === 'self') { if (ctx.row) { const db = Store.get(ctx.row.parent); if (db) applyPropsTo(db, ctx.row, a.props, ctx); } }
        else { const db = Store.get(a.db); if (!db) continue; normalizeDb(db); for (const r of Store.rows(db.id).filter(r => matchWhere(db, r, a.where))) applyPropsTo(db, r, a.props, ctx); }
      } else if (a.type === 'open') {
        if (a.page && Store.get(a.page)) { const t = Store.get(a.page); if (Store.isRow(t)) openRow(t.id); else go(t.id); }
        else if (/^https:\/\//.test(a.url || '')) window.open(a.url, '_blank', 'noopener');
      } else if (a.type === 'notify') {
        const msg = fillText(a.text || 'Aviso', ctx); toast('🔔 ' + msg, { ms: 6000 });
        if (ctx.auto) Inbox.addMsg(msg, ctx.row && ctx.row.id);
      }
    } catch (e) { console.warn(e); toast('Uma ação falhou: ' + (e.message || e)); }
  }
  bumpValues();
  return made;
}
async function runActions(cfg, ctx) {
  if (cfg.confirm) { const ok = await confirmDialog(cfg.confirmText || 'Executar as ações de “' + (cfg.name || htmlText(cfg.text || '') || 'Botão') + '”?'); if (!ok) return; }
  runActionList(cfg.actions, ctx);
}
function confirmDialog(msg) {
  return new Promise(res => { let done = false; openModal('Confirmar', (body, close) => { body.append(h('p', { text: msg }), h('div', { class: 'row', style: { justifyContent: 'flex-end' } }, h('button', { class: 'btn sec', text: 'Cancelar', onclick: () => { done = true; close(); res(false); } }), h('button', { class: 'btn', text: 'Continuar', onclick: () => { done = true; close(); res(true); } }))); }, { onClose: () => { if (!done) res(false); } }); });
}
function valueInput(db, prop, cur, onChange) {
  const t = prop.type;
  const sel = (opts, v) => { const s = h('select', { class: 'field' }, ...opts.map(([k, n]) => h('option', { value: k, text: n, selected: String(v ?? '') === String(k) }))); s.addEventListener('change', () => onChange(s.value === '' ? null : s.value)); return s; };
  if (t === 'select' || t === 'status') return sel([['', '(vazio)'], ...(prop.options || []).map(o => [o.name, o.name])], cur);
  if (t === 'checkbox') { const s = h('select', { class: 'field' }, ...[['true', 'Marcada'], ['false', 'Desmarcada'], ['toggle', 'Alternar']].map(([k, n]) => h('option', { value: k, text: n, selected: String(cur ?? 'true') === k }))); s.addEventListener('change', () => onChange(s.value === 'toggle' ? 'toggle' : s.value === 'true')); return s; }
  if (t === 'multi_select') { const box = h('div', { class: 'tags' }); const v = new Set(Array.isArray(cur) ? cur : []); for (const o of prop.options || []) { const cb = h('input', { type: 'checkbox', class: 'chk' }); cb.checked = v.has(o.name); cb.addEventListener('change', () => { if (cb.checked) v.add(o.name); else v.delete(o.name); onChange([...v]); }); box.append(h('label', { class: 'fopt' }, cb, tagNode(prop, o.name))); } if (!(prop.options || []).length) box.append(h('span', { class: 'mut', text: 'Sem opções ainda' })); return box; }
  if (t === 'date') { const wrap = h('div', { class: 'row' }); const s = h('select', { class: 'field' }, ...[...Object.entries(DYN_DATES), ['custom', 'Data específica…'], ['', '(vazio)']].map(([k, n]) => h('option', { value: k, text: n }))); const d = h('input', { type: 'date', class: 'field' }); const isC = typeof cur === 'string' && /^\d{4}/.test(cur); s.value = cur == null ? '' : isC ? 'custom' : cur; d.hidden = !isC; if (isC) d.value = cur.slice(0, 10); s.addEventListener('change', () => { d.hidden = s.value !== 'custom'; onChange(s.value === 'custom' ? (d.value || todayStr()) : (s.value || null)); }); d.addEventListener('change', () => onChange(d.value || null)); wrap.append(s, d); return wrap; }
  if (t === 'relation') {
    const tg = Store.get(prop.target);
    const s = h('select', { class: 'field' }, ...[['', '(vazio)'], ['@self', 'A página que acionou'], ...(tg ? Store.rows(tg.id).slice(0, 300).map(r => [r.id, r.title || 'Sem título']) : [])].map(([k, n]) => h('option', { value: k, text: n, selected: (Array.isArray(cur) ? cur[0] : cur) === k })));
    s.addEventListener('change', () => onChange(s.value ? [s.value] : []));
    return s;
  }
  const inp = h('input', { class: 'field', type: 'text', placeholder: t === 'number' ? 'Número, ou +1 para somar' : t === 'person' ? 'Nomes separados por vírgula' : 'Texto ({data} e {titulo} viram a data e o título)' });
  inp.value = cur == null ? '' : Array.isArray(cur) ? cur.join(', ') : String(cur);
  inp.addEventListener('input', () => onChange(inp.value === '' ? null : inp.value));
  return inp;
}
function propsEditor(db, obj, onChange) {
  const box = h('div', { class: 'pedit' });
  const draw = () => {
    box.innerHTML = '';
    for (const pid of Object.keys(obj)) {
      const prop = db.schema.find(p => p.id === pid); if (!prop) { delete obj[pid]; continue; }
      box.append(h('div', { class: 'perow' }, h('span', { class: 'pen' }, propIcon(prop), ' ' + prop.name), valueInput(db, prop, obj[pid], v => { obj[pid] = v; onChange && onChange(); }), h('button', { class: 'x', text: '✕', 'aria-label': 'Remover', onclick: () => { delete obj[pid]; draw(); onChange && onChange(); } })));
    }
    const free = db.schema.filter(p => !READONLY.has(p.type) && p.type !== 'files' && !(pid => pid in obj)(p.id));
    if (free.length) box.append(h('button', { class: 'ghost', text: '＋ Definir propriedade', onclick: e => openMenu(e.currentTarget, free.map(p => ({ label: p.name, iconHtml: esc((PT[p.type] || PT.text).icon), onClick: () => { obj[p.id] = p.type === 'checkbox' ? true : p.type === 'date' ? '@today' : null; draw(); onChange && onChange(); } })), { stack: true }) }));
  };
  draw(); return box;
}
const ACTION_TYPES = { insert: 'Inserir blocos', add_page: 'Adicionar página em…', edit_pages: 'Editar páginas', open: 'Abrir página ou link', notify: 'Mostrar aviso' };
function actionsEditor(actions, kind, hostDb) {
  const box = h('div', { class: 'acts' });
  const dbs = () => Store.all().filter(p => p.kind === 'db' && !Store.isGone(p)).sort((a, b) => (a.title || '').localeCompare(b.title || ''));
  const dbSel = (val, onch, withSelf) => { const s = h('select', { class: 'field' }, h('option', { value: '', text: withSelf ? 'Esta página' : 'Escolha um banco…' }), ...dbs().map(d => h('option', { value: d.id, text: d.title || 'Sem título', selected: d.id === val }))); if (withSelf && (!val || val === 'self')) s.value = ''; s.addEventListener('change', () => onch(s.value || (withSelf ? 'self' : ''))); return s; };
  const draw = () => {
    box.innerHTML = '';
    actions.forEach((a, i) => {
      const card = h('div', { class: 'acard' });
      const head = h('div', { class: 'ahead' }, h('b', { text: (i + 1) + '. ' + (ACTION_TYPES[a.type] || a.type) }), h('span', { style: { flex: '1' } }),
        i ? h('button', { class: 'x', text: '↑', title: 'Mover para cima', onclick: () => { actions.splice(i - 1, 0, actions.splice(i, 1)[0]); draw(); } }) : null,
        h('button', { class: 'x', text: '✕', title: 'Remover ação', onclick: () => { actions.splice(i, 1); draw(); } }));
      card.append(head);
      if (a.type === 'insert') {
        const ta = h('textarea', { class: 'field', rows: '4', placeholder: 'Conteúdo em Markdown. Ex.:\n## {data}\n- [ ] Tarefa' }); ta.value = a.md || ''; ta.addEventListener('input', () => { a.md = ta.value; });
        const w = h('select', { class: 'field' }, h('option', { value: 'below', text: 'Abaixo do botão' }), h('option', { value: 'above', text: 'Acima do botão' })); w.value = a.where || 'below'; w.addEventListener('change', () => { a.where = w.value; });
        card.append(ta, h('label', { class: 'srow' }, h('span', { text: 'Onde' }), w));
      } else if (a.type === 'add_page') {
        const db = Store.get(a.db);
        card.append(h('label', { class: 'srow' }, h('span', { text: 'Banco' }), dbSel(a.db, v => { a.db = v; a.props = {}; draw(); })));
        if (db) {
          normalizeDb(db);
          const tt = h('input', { class: 'field', type: 'text', placeholder: 'Título (aceita {data})' }); tt.value = a.title || ''; tt.addEventListener('input', () => { a.title = tt.value; });
          const op = h('input', { type: 'checkbox', class: 'chk' }); op.checked = !!a.open; op.addEventListener('change', () => { a.open = op.checked; });
          a.props = a.props || {};
          card.append(h('label', { class: 'srow' }, h('span', { text: 'Título' }), tt), propsEditor(db, a.props), h('label', { class: 'mi' }, op, 'Abrir a página criada'));
        }
      } else if (a.type === 'edit_pages') {
        const self = kind !== 'block';
        card.append(h('label', { class: 'srow' }, h('span', { text: 'Quais páginas' }), dbSel(a.db, v => { a.db = v; a.props = {}; a.where = null; draw(); }, self)));
        const db = !a.db || a.db === 'self' ? hostDb : Store.get(a.db);
        if (!a.db && !self) card.append(h('p', { class: 'mut', text: 'Escolha o banco de dados cujas páginas serão editadas.' }));
        if (db && db.kind === 'db') {
          normalizeDb(db); a.props = a.props || {};
          if (a.db && a.db !== 'self') {
            a.where = a.where || { prop: '', value: null };
            const wp = h('select', { class: 'field' }, h('option', { value: '', text: 'Todas as páginas do banco' }), ...db.schema.filter(p => !READONLY.has(p.type) && p.type !== 'title' && p.type !== 'files').map(p => h('option', { value: p.id, text: 'Onde ' + p.name + ' é…', selected: p.id === a.where.prop })));
            wp.addEventListener('change', () => { a.where = { prop: wp.value, value: null }; draw(); });
            card.append(h('label', { class: 'srow' }, h('span', { text: 'Filtro' }), wp));
            const wprop = db.schema.find(p => p.id === a.where.prop);
            if (wprop) card.append(h('div', { class: 'perow' }, h('span', { class: 'pen', text: wprop.name + ' =' }), valueInput(db, wprop, a.where.value, v => { a.where.value = v; })));
          }
          card.append(h('div', { class: 'mlabel', text: 'Definir' }), propsEditor(db, a.props));
        }
      } else if (a.type === 'open') {
        const pg = a.page && Store.get(a.page);
        const pick = h('button', { class: 'btn sec', text: pg ? (pg.title || 'Sem título') : 'Escolher página…', onclick: () => pagePicker(pick, 'Abrir qual página?', id => { a.page = id; a.url = ''; draw(); }) });
        const url = h('input', { class: 'field', type: 'url', placeholder: 'ou um link https://…' }); url.value = a.url || ''; url.addEventListener('input', () => { a.url = url.value.trim(); if (a.url) a.page = null; });
        card.append(h('div', { class: 'row' }, pick, url));
      } else if (a.type === 'notify') {
        const tt = h('input', { class: 'field', type: 'text', placeholder: 'Mensagem (aceita {titulo} e {data})' }); tt.value = a.text || ''; tt.addEventListener('input', () => { a.text = tt.value; });
        card.append(tt);
      }
      box.append(card);
    });
    const types = Object.keys(ACTION_TYPES).filter(t => kind === 'block' || t !== 'insert');
    box.append(h('button', { class: 'ghost', text: '＋ Nova ação', onclick: e => openMenu(e.currentTarget, types.map(t => ({ label: ACTION_TYPES[t], onClick: () => { actions.push({ type: t, props: {}, db: t === 'edit_pages' && kind !== 'block' ? 'self' : '' }); draw(); } })), { stack: true }) }));
  };
  draw(); return box;
}
function editActionsModal(title, cfg, kind, hostDb, onSave) {
  openModal(title, (body, close, m) => {
    m.classList.add('wide');
    const name = h('input', { class: 'field', type: 'text', placeholder: 'Nome do botão' }); name.value = cfg.name || '';
    const conf = h('input', { type: 'checkbox', class: 'chk' }); conf.checked = !!cfg.confirm;
    body.append(h('label', { class: 'srow' }, h('span', { text: 'Nome' }), name), h('div', { class: 'mlabel', text: 'Ao clicar' }), actionsEditor(cfg.actions, kind, hostDb), h('label', { class: 'mi' }, conf, 'Pedir confirmação antes de executar'),
      h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '12px' } }, h('button', { class: 'btn sec', text: 'Cancelar', onclick: close }), h('button', { class: 'btn', text: 'Salvar', onclick: () => { cfg.name = name.value.trim() || 'Botão'; cfg.confirm = conf.checked; onSave(cfg); close(); } })));
    setTimeout(() => name.focus(), 0);
  });
}
function buttonBlockNode(b, l) {
  const wrap = h('div', { class: 'bbtn' });
  const btn = h('button', { class: 'pbtn big', text: htmlText(b.text) || 'Botão' });
  btn.addEventListener('click', () => {
    if (!(b.actions || []).length) { if (b.imported) toast('As ações deste botão vieram do Notion e não puderam ser importadas. Configure em ⚙.'); if (!l.locked) editButton(b, l); return; }
    runActions({ actions: b.actions, confirm: b.confirm, name: htmlText(b.text) }, { list: l, block: b });
  });
  wrap.append(btn);
  if (!l.locked) wrap.append(h('button', { class: 'icon-btn bcfg', text: '⚙', title: 'Editar botão', 'aria-label': 'Editar botão', onclick: () => editButton(b, l) }));
  return wrap;
}
function editButton(b, l) {
  editActionsModal('Editar botão', { name: htmlText(b.text) || 'Novo botão', confirm: b.confirm, actions: clone(b.actions || []) }, 'block', null, cfg => { b.text = esc(cfg.name); b.actions = cfg.actions; b.confirm = cfg.confirm; delete b.imported; l.save(); l.render(); });
}
function runPropButton(db, row, prop) {
  if (!(prop.actions || []).length) { if (db.locked) return; editPropButton(db, prop, () => rerenderAll()); return; }
  runActions({ actions: prop.actions, confirm: prop.confirm, name: prop.label || prop.name }, { row });
}
function editPropButton(db, prop, after) {
  editActionsModal('Botão “' + prop.name + '”', { name: prop.label || prop.name, confirm: prop.confirm, actions: clone(prop.actions || []) }, 'prop', db, cfg => { prop.label = cfg.name; prop.actions = cfg.actions; prop.confirm = cfg.confirm; Store.touch(db); after && after(); });
}

/* ---------- automações de banco de dados ---------- */
const Auto = {
  snaps: new Map(), running: 0, ready: false, timers: new Map(),
  baseline() { for (const db of Store.all()) if (db.kind === 'db' && (db.automations || []).length) for (const r of Store.rows(db.id)) if (!this.snaps.has(r.id)) this.snaps.set(r.id, JSON.stringify(r.props || {})); this.ready = true; },
  onChange(ids, info) {
    if (!Store.loaded) return;
    if (!this.ready || info.initial || info.loaded) this.baseline();
    for (const id of ids) {
      const r = Store.get(id); if (!r || r.template || r.trashed) { this.snaps.delete(id); continue; }
      const db = r.parent && Store.get(r.parent); if (!db || db.kind !== 'db') continue;
      const autos = (db.automations || []).filter(a => a.on !== false); if (!autos.length) continue;
      const prevJ = this.snaps.get(id); const curJ = JSON.stringify(r.props || {}); this.snaps.set(id, curJ);
      if (!info.local || info.bulk || info.remote || this.running || prevJ === curJ && !info.created) continue;
      const prev = prevJ ? JSON.parse(prevJ) : null;
      for (const a of autos) {
        const t = a.trigger || {}; let fire = false;
        if (t.type === 'added') fire = !!info.created;
        else if (t.type === 'edited' && !info.created && prev) {
          const pr = db.schema.find(x => x.id === t.prop); if (!pr) continue;
          const before = prev[pr.id], after = (r.props || {})[pr.id];
          if (JSON.stringify(before ?? null) !== JSON.stringify(after ?? null)) fire = t.value == null || t.value === '' || matchWhere(db, r, { prop: pr.id, value: t.value });
        }
        if (!fire) continue;
        const pr = t.type === 'edited' && db.schema.find(x => x.id === t.prop);
        const go2 = () => { if (Store.isGone(r)) return; this.running++; try { runActionList(a.actions, { row: r, auto: true }); } finally { this.running--; } for (const x of Store.rows(db.id)) this.snaps.set(x.id, JSON.stringify(x.props || {})); };
        if (pr && ['text', 'title', 'number', 'url', 'email', 'phone', 'place'].includes(pr.type)) { const key = r.id + a.id; clearTimeout(this.timers.get(key)); this.timers.set(key, setTimeout(() => { this.timers.delete(key); go2(); }, 1500)); }
        else go2();
      }
    }
  }
};
Store.on((ids, info) => Auto.onChange(ids, info));
function openAutomations(db, after) {
  normalizeDb(db);
  openModal('Automações de “' + (db.title || 'Sem título') + '”', (body, close, m) => {
    m.classList.add('wide');
    const draw = () => {
      body.innerHTML = '';
      body.append(h('p', { class: 'fine', text: 'Automações rodam quando a mudança é feita no Bloco aberto (em qualquer dispositivo), uma vez por mudança.' }));
      const list = db.automations || [];
      if (!list.length) body.append(h('p', { class: 'mut', text: 'Nenhuma automação ainda.' }));
      for (const a of list) {
        const on = h('input', { type: 'checkbox', class: 'chk', 'aria-label': 'Ativa' }); on.checked = a.on !== false; on.addEventListener('change', () => { a.on = on.checked; Store.touch(db); });
        body.append(h('div', { class: 'arow' }, on, h('div', { class: 'md', style: { flex: '1' } }, h('b', { text: a.name || 'Automação' }), h('small', { text: autoSummary(db, a) })), h('button', { class: 'chip-btn', text: 'Editar', onclick: () => editAutomation(db, a, () => { draw(); after && after(); }) }), h('button', { class: 'x', text: '✕', title: 'Excluir', onclick: () => { db.automations = list.filter(x => x !== a); Store.touch(db); draw(); after && after(); } })));
      }
      body.append(h('div', { class: 'row', style: { justifyContent: 'space-between', marginTop: '10px' } }, h('button', { class: 'btn sec', text: '＋ Nova automação', onclick: () => { const a = { id: uid(6), name: 'Nova automação', on: true, trigger: { type: 'edited', prop: '', value: null }, actions: [] }; editAutomation(db, a, () => { db.automations = db.automations || []; if (!db.automations.includes(a)) db.automations.push(a); Store.touch(db); Auto.baseline(); draw(); after && after(); }); } }), h('button', { class: 'btn', text: 'Fechar', onclick: close })));
    };
    draw();
  });
}
function autoSummary(db, a) {
  const t = a.trigger || {}; const pr = db.schema.find(p => p.id === t.prop);
  const when = t.type === 'added' ? 'Quando uma página é adicionada' : 'Quando ' + (pr ? pr.name : '?') + (t.value != null && t.value !== '' ? ' muda para ' + (Array.isArray(t.value) ? t.value.join(', ') : String(t.value === true ? 'marcada' : t.value === false ? 'desmarcada' : t.value)) : ' é editada');
  return when + ' → ' + ((a.actions || []).map(x => ACTION_TYPES[x.type]).join(', ') || 'sem ações');
}
function editAutomation(db, a0, onSave) {
  const a = clone(a0);
  openModal('Automação', (body, close, m) => {
    m.classList.add('wide');
    const name = h('input', { class: 'field', type: 'text' }); name.value = a.name || '';
    const trig = h('div');
    const drawTrig = () => {
      trig.innerHTML = '';
      const ts = h('select', { class: 'field' }, h('option', { value: 'added', text: 'Página adicionada' }), h('option', { value: 'edited', text: 'Propriedade editada' })); ts.value = a.trigger.type;
      ts.addEventListener('change', () => { a.trigger = { type: ts.value, prop: '', value: null }; drawTrig(); });
      trig.append(h('label', { class: 'srow' }, h('span', { text: 'Gatilho' }), ts));
      if (a.trigger.type === 'edited') {
        const ps = h('select', { class: 'field' }, h('option', { value: '', text: 'Escolha a propriedade…' }), ...db.schema.filter(p => !READONLY.has(p.type) && p.type !== 'files').map(p => h('option', { value: p.id, text: p.name, selected: p.id === a.trigger.prop })));
        ps.addEventListener('change', () => { a.trigger.prop = ps.value; a.trigger.value = null; drawTrig(); });
        trig.append(h('label', { class: 'srow' }, h('span', { text: 'Propriedade' }), ps));
        const pr = db.schema.find(p => p.id === a.trigger.prop);
        if (pr && pr.type !== 'title') { const any = h('input', { type: 'checkbox', class: 'chk' }); any.checked = a.trigger.value == null || a.trigger.value === ''; any.addEventListener('change', () => { a.trigger.value = any.checked ? null : (pr.type === 'checkbox' ? true : ''); drawTrig(); }); trig.append(h('label', { class: 'mi' }, any, 'Qualquer mudança')); if (!any.checked) trig.append(h('div', { class: 'perow' }, h('span', { class: 'pen', text: 'Muda para' }), valueInput(db, pr, a.trigger.value, v => { a.trigger.value = v; }))); }
      }
    };
    drawTrig();
    body.append(h('label', { class: 'srow' }, h('span', { text: 'Nome' }), name), trig, h('div', { class: 'mlabel', text: 'Então' }), actionsEditor(a.actions, 'auto', db),
      h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '12px' } }, h('button', { class: 'btn sec', text: 'Cancelar', onclick: close }), h('button', { class: 'btn', text: 'Salvar', onclick: () => {
        if (a.trigger.type === 'edited' && !a.trigger.prop) { toast('Escolha a propriedade do gatilho'); return; }
        a.name = name.value.trim() || 'Automação'; Object.assign(a0, a); onSave(a0); close();
      } })));
  });
}

/* ---------- modelos recorrentes ---------- */
const FREQ = { day: 'Diariamente', week: 'Semanalmente', month: 'Mensalmente', year: 'Anualmente' };
function nextOccurrence(rep, from) {
  const [hh, mm] = (rep.time || '09:00').split(':').map(Number);
  const anchor = parseYmd(rep.start || todayStr()); const n = Math.max(1, +rep.n || 1);
  const d = new Date(from); d.setHours(0, 0, 0, 0);
  for (let k = 0; k < 800; k++) {
    const t = new Date(d); t.setDate(d.getDate() + k); t.setHours(hh || 0, mm || 0, 0, 0);
    if (t <= from || t < anchor) continue;
    const days = Math.round((new Date(t.getFullYear(), t.getMonth(), t.getDate()) - anchor) / 864e5);
    let ok = false;
    if (rep.freq === 'day') ok = days % n === 0;
    else if (rep.freq === 'week') { const wk = Math.floor((days + anchor.getDay()) / 7); ok = (rep.days && rep.days.length ? rep.days : [anchor.getDay()]).includes(t.getDay()) && wk % n === 0; }
    else if (rep.freq === 'month') { const months = (t.getFullYear() - anchor.getFullYear()) * 12 + t.getMonth() - anchor.getMonth(); const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate(); ok = months % n === 0 && t.getDate() === Math.min(anchor.getDate(), last); }
    else if (rep.freq === 'year') ok = t.getMonth() === anchor.getMonth() && t.getDate() === anchor.getDate() && (t.getFullYear() - anchor.getFullYear()) % n === 0;
    if (ok) return t.getTime();
  }
  return null;
}
function openRepeat(t, db) {
  const rep = Object.assign({ freq: 'week', n: 1, days: [new Date().getDay()], time: '09:00', start: todayStr() }, clone(t.repeat || {}));
  openModal('Repetir “' + (t.tplTitle || t.title || 'modelo') + '”', (body, close) => {
    const draw = () => {
      body.innerHTML = '';
      const fs = h('select', { class: 'field' }, ...Object.entries(FREQ).map(([k, n]) => h('option', { value: k, text: n, selected: rep.freq === k })));
      fs.addEventListener('change', () => { rep.freq = fs.value; draw(); });
      const ni = h('input', { class: 'field', type: 'number', min: '1', max: '99', style: { width: '80px' } }); ni.value = rep.n; ni.addEventListener('change', () => { rep.n = Math.max(1, +ni.value || 1); });
      const ti = h('input', { class: 'field', type: 'time' }); ti.value = rep.time; ti.addEventListener('change', () => { rep.time = ti.value || '09:00'; });
      const si = h('input', { class: 'field', type: 'date' }); si.value = rep.start; si.addEventListener('change', () => { rep.start = si.value || todayStr(); });
      body.append(h('label', { class: 'srow' }, h('span', { text: 'Repetir' }), fs), h('label', { class: 'srow' }, h('span', { text: 'A cada' }), ni, h('span', { class: 'mut', text: { day: 'dia(s)', week: 'semana(s)', month: 'mês(es)', year: 'ano(s)' }[rep.freq] })));
      if (rep.freq === 'week') { const wd = h('div', { class: 'wdays' }); ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].forEach((l, i) => { const on = (rep.days || []).includes(i); wd.append(h('button', { class: 'wd' + (on ? ' on' : ''), text: l, title: WEEKDAYS[i], onclick: () => { rep.days = on ? rep.days.filter(x => x !== i) : [...(rep.days || []), i]; draw(); } })); }); body.append(h('label', { class: 'srow' }, h('span', { text: 'Nos dias' }), wd)); }
      body.append(h('label', { class: 'srow' }, h('span', { text: 'Horário' }), ti), h('label', { class: 'srow' }, h('span', { text: 'A partir de' }), si));
      const nx = nextOccurrence(rep, new Date()); body.append(h('p', { class: 'fine', text: nx ? 'Próxima página: ' + fmtStamp(nx) + '. As páginas são criadas enquanto o Bloco estiver aberto em algum dispositivo; ao abrir depois do horário, ele cria a que ficou pendente.' : 'Nenhuma data futura com essas regras.' }));
      body.append(h('div', { class: 'row', style: { justifyContent: 'space-between', marginTop: '10px' } }, t.repeat ? h('button', { class: 'btn sec danger', text: 'Não repetir', onclick: () => { delete t.repeat; Store.touch(t); close(); toast('Repetição desligada'); } }) : h('span'),
        h('div', { class: 'row' }, h('button', { class: 'btn sec', text: 'Cancelar', onclick: close }), h('button', { class: 'btn', text: 'Salvar', onclick: () => { rep.next = nextOccurrence(rep, new Date()); t.repeat = rep; Store.touch(t); close(); toast('Repetição salva: ' + FREQ[rep.freq].toLowerCase()); } }))));
    };
    draw();
  });
}
function recurringTick() {
  if (!Store.loaded) return;
  const now = Date.now();
  for (const t of Store.all()) {
    if (!t.template || !t.repeat || !t.repeat.next || t.repeat.next > now || Store.isGone(t)) continue;
    const db = Store.get(t.parent); if (!db || db.kind !== 'db') continue;
    t.repeat.last = now; t.repeat.next = nextOccurrence(t.repeat, new Date(now)); Store.touch(t);
    const r = newRow(db, { filter: { op: 'and', items: [] }, defaultTemplate: t.id }, {});
    toast('Página criada pelo modelo recorrente “' + (t.tplTitle || t.title || 'modelo') + '”', { action: { label: 'Abrir', fn: () => openRow(r.id) } });
  }
}

/* ---------- código: realce de sintaxe e diagramas Mermaid ---------- */
const HL_LANG = { 'c++': 'cpp', 'c#': 'csharp', html: 'xml', latex: 'latex', 'texto simples': null, mermaid: null, bash: 'bash', powershell: 'powershell', dockerfile: 'dockerfile' };
let mermaidN = 0;
function codeExtras(node, tx, b, l) {
  const lang = b.lang || 'texto simples';
  const L = lang in HL_LANG ? HL_LANG[lang] : lang;
  const hl = () => { if (!window.hljs || !L || document.activeElement === tx || !hljs.getLanguage(L)) return; try { tx.innerHTML = hljs.highlight(b.text || '', { language: L, ignoreIllegals: true }).value; } catch (e) { } };
  if (L) { if (window.hljs) hl(); else loadScript(LIBS.hljs).then(hl).catch(() => { }); tx.addEventListener('blur', hl); }
  if (lang === 'mermaid') {
    const mode = b.mview || 'split';
    const pv = h('div', { class: 'mmd' });
    const bar = h('div', { class: 'mmbar' }, ...[['code', 'Código'], ['preview', 'Visualização'], ['split', 'Dividir']].map(([k, n]) => h('button', { class: mode === k ? 'on' : '', text: n, onclick: () => { b.mview = k; l.save(); l.render(); } })));
    node.classList.add('mm-' + mode);
    node.append(bar, pv);
    const draw = async () => {
      if (!(b.text || '').trim()) { pv.innerHTML = '<span class="mut">Escreva um diagrama Mermaid (flowchart, sequenceDiagram, gantt…)</span>'; return; }
      try {
        await loadScript(LIBS.mermaid);
        if (!window.__mmInit) { mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: matchMedia('(prefers-color-scheme: dark)').matches && document.documentElement.dataset.theme !== 'light' || document.documentElement.dataset.theme === 'dark' ? 'dark' : 'default', fontFamily: 'inherit' }); window.__mmInit = true; }
        const { svg } = await mermaid.render('mmd' + (++mermaidN), b.text);
        pv.innerHTML = svg;
      } catch (e) { pv.innerHTML = ''; pv.append(h('span', { class: 'ferr', text: '⚠ ' + String(e && e.message || e).split('\n')[0].slice(0, 200) })); }
    };
    draw(); tx.addEventListener('input', debounce(draw, 600));
    pv.addEventListener('click', () => { if (mode === 'preview' && !l.locked) { b.mview = 'split'; l.save(); l.render(); } });
  }
}

/* ---------- configurações ---------- */
const Settings = {
  all() { try { return JSON.parse(localStorage.getItem('bloco-set') || '{}'); } catch (e) { return {}; } },
  get(k, d) { const v = this.all()[k]; return v === undefined ? d : v; },
  set(k, v) { const a = this.all(); a[k] = v; try { localStorage.setItem('bloco-set', JSON.stringify(a)); } catch (e) { } }
};
function applyTheme() { const t = Settings.get('theme', 'system'); if (t === 'system') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t; }
applyTheme();
{ const _create = Store.create.bind(Store); Store.create = function (o = {}) { const f = Settings.get('font', 'default'); if (f !== 'default' && !o.font && (o.kind || 'page') === 'page' && !o.template) o = Object.assign({ font: f }, o); return _create(o); }; }
function openSettingsModal() {
  openModal('Configurações', (body, close, m) => {
    m.classList.add('wide');
    const sel = (label, k, d, opts, after) => { const s = h('select', { class: 'field' }, ...opts.map(([v, n]) => h('option', { value: v, text: n, selected: String(Settings.get(k, d)) === String(v) }))); s.addEventListener('change', () => { Settings.set(k, s.value); after && after(s.value); }); return h('label', { class: 'srow' }, h('span', { text: label }), s); };
    const chk = (label, k, d, after) => { const c = h('input', { type: 'checkbox', class: 'chk' }); c.checked = !!Settings.get(k, d); c.addEventListener('change', () => { Settings.set(k, c.checked); after && after(c.checked); }); return h('label', { class: 'srow' }, h('span', { text: label }), c); };
    const start = Settings.get('startPage', ''); const sp = start && Store.get(start);
    const startBtn = h('button', { class: 'btn sec', text: sp ? (sp.title || 'Sem título') : 'Última página visitada', onclick: () => pagePicker(startBtn, 'Página inicial', id => { Settings.set('startPage', id); startBtn.textContent = (Store.get(id) || {}).title || 'Sem título'; }) });
    const notif = h('button', { class: 'btn sec', text: window.Notification ? (Notification.permission === 'granted' ? 'Notificações permitidas ✓' : 'Permitir notificações do sistema') : 'Indisponível aqui', disabled: !window.Notification || Notification.permission === 'granted', onclick: async () => { try { const r = await Notification.requestPermission(); notif.textContent = r === 'granted' ? 'Notificações permitidas ✓' : 'Não permitidas'; } catch (e) { notif.textContent = 'Indisponível aqui'; } } });
    body.append(
      h('div', { class: 'mlabel', text: 'Aparência' }),
      sel('Tema', 'theme', 'system', [['system', 'Usar o do sistema'], ['light', 'Claro'], ['dark', 'Escuro']], applyTheme),
      sel('Fonte das novas páginas', 'font', 'default', [['default', 'Padrão'], ['serif', 'Serifada'], ['mono', 'Monoespaçada']]),
      h('div', { class: 'mlabel', text: 'Ao abrir' }),
      h('label', { class: 'srow' }, h('span', { text: 'Começar em' }), startBtn, start ? h('button', { class: 'x', text: '✕', title: 'Voltar para a última página visitada', onclick: () => { Settings.set('startPage', ''); startBtn.textContent = 'Última página visitada'; } }) : null),
      h('div', { class: 'mlabel', text: 'Calendário e datas' }),
      sel('A semana começa', 'weekStart', 0, [[0, 'Domingo'], [1, 'Segunda-feira']], () => rerenderAll()),
      h('div', { class: 'mlabel', text: 'Lembretes' }),
      h('label', { class: 'srow' }, h('span', { text: 'Avisos fora do app' }), notif),
      h('div', { class: 'mlabel', text: 'Lixeira e histórico' }),
      chk('Excluir da lixeira após 30 dias', 'purge', true),
      h('label', { class: 'srow' }, h('span', { text: 'Versões guardadas neste dispositivo' }), h('button', { class: 'btn sec danger', text: 'Apagar histórico de versões', onclick: async e => { await Versions.clearAll(); e.target.textContent = 'Apagado ✓'; } })),
      h('div', { class: 'mlabel', text: 'Atalhos de teclado' }),
      shortcutsTable());
  });
}
function shortcutsTable() {
  const rows = [['Ctrl K / Ctrl P', 'Buscar'], ['Ctrl N', 'Nova página (app de desktop)'], ['Ctrl Z · Ctrl Shift Z', 'Desfazer · refazer'], ['/', 'Menu de blocos'], ['@', 'Mencionar página, data ou lembrete'], ['Esc', 'Selecionar o bloco atual'], ['Shift + clique', 'Selecionar vários blocos'], ['Ctrl Shift ↑ / ↓', 'Mover bloco'], ['Ctrl D', 'Duplicar bloco'], ['Ctrl Enter', 'Marcar tarefa / abrir alternante'], ['Ctrl Alt 0–8', 'Texto, títulos, tarefa, listas, alternante, código'], ['Ctrl B / I / U / E', 'Negrito, itálico, sublinhado, código'], ['Ctrl Shift S', 'Tachado'], ['Ctrl Shift E', 'Equação em linha'], ['Ctrl Shift M', 'Comentar'], ['Ctrl K (com seleção)', 'Link'], ['**x** · *x* · `x` · ~x~', 'Formatação enquanto digita'], ['Ctrl \\', 'Mostrar ou ocultar a barra lateral']];
  const t = h('table', { class: 'kbdt' }); for (const [k, d] of rows) t.append(h('tr', null, h('td', null, h('kbd', { text: k })), h('td', { text: d }))); return t;
}

/* ---------- exportação HTML e impressão ---------- */
function pageToHtml(p) {
  let props = '';
  if (Store.isRow(p)) { const db = Store.get(p.parent); normalizeDb(db); props = '<table class="props">' + db.schema.filter(x => x.type !== 'title').map(x => { const t = displayText(p, x); return t ? `<tr><th>${esc(x.name)}</th><td>${esc(t)}</td></tr>` : ''; }).join('') + '</table>'; }
  let body;
  if (p.kind === 'db') {
    normalizeDb(p); const rows = rowsFor(p, p.views[0] || { filter: { op: 'and', items: [] }, sort: [] });
    body = '<table class="dbt"><tr>' + p.schema.map(x => `<th>${esc(x.name)}</th>`).join('') + '</tr>' + rows.map(r => '<tr>' + p.schema.map(x => `<td>${esc(x.type === 'title' ? r.title || '' : displayText(r, x))}</td>`).join('') + '</tr>').join('') + '</table>';
  } else {
    const d = blocksPreview(p.blocks || []); body = d.innerHTML;
  }
  const icon = p.icon && !/^(n:|i:|u:|\/)/.test(p.icon) ? esc(p.icon) + ' ' : '';
  const css = `body{font:16px/1.6 ui-sans-serif,-apple-system,"Segoe UI",Helvetica,Arial,sans-serif;font-variant-numeric:lining-nums;color:#37352f;max-width:760px;margin:40px auto;padding:0 24px}h1{font-size:2.2em;margin:.2em 0 .4em}h2{font-size:1.5em}h3{font-size:1.25em}h4{font-size:1.05em}blockquote{border-left:3px solid currentColor;margin:4px 0;padding:0 14px}.xl{display:flex;gap:6px}.xm{min-width:1.2em}.xdone>div{text-decoration:line-through;opacity:.6}.xcall{display:flex;gap:10px;padding:14px;border-radius:6px;background:#f1f1ef}pre{background:#f7f6f3;padding:14px;border-radius:6px;overflow:auto;font:13px/1.5 ui-monospace,Menlo,monospace}table{border-collapse:collapse;width:100%;margin:8px 0}td,th{border:1px solid #e9e9e7;padding:6px 8px;text-align:left;vertical-align:top}th{background:#f7f6f3}.props th{width:30%;background:none;color:#787774;font-weight:400}.xcols{display:flex;gap:24px}.xcols>div{flex:1}img{max-width:100%}a{color:inherit}.mdate,.mpage{color:#787774}.c-gray{color:#787774}.c-brown{color:#9f6b53}.c-orange{color:#d9730d}.c-yellow{color:#cb912f}.c-green{color:#448361}.c-blue{color:#337ea9}.c-purple{color:#9065b0}.c-pink{color:#c14c8a}.c-red{color:#d44c47}.bg-gray{background:#f1f1ef}.bg-brown{background:#f4eeee}.bg-orange{background:#fbecdd}.bg-yellow{background:#fbf3db}.bg-green{background:#edf3ec}.bg-blue{background:#e7f3f8}.bg-purple{background:rgba(244,240,247,.8)}.bg-pink{background:rgba(249,238,243,.8)}.bg-red{background:#fdebec}`;
  return `<!DOCTYPE html>\n<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(p.title || 'Sem título')}</title><link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.11/katex.min.css"><style>${css}</style></head><body><article><h1>${icon}${esc(p.title || 'Sem título')}</h1>${props}${body}</article></body></html>`;
}
async function exportHtml(pid) { const p = Store.get(pid); if (!p) return; if (JSON.stringify(p.blocks || []).includes('equation') || JSON.stringify(p.blocks || []).includes('data-tex')) await loadKatex().catch(() => { }); saveDownload(safeName(p.title || 'pagina') + '.html', pageToHtml(p)); }
function printPage() { closePops(); document.documentElement.classList.add('printing'); setTimeout(() => { try { window.print(); } catch (e) { toast('A impressão não está disponível aqui. Use “Exportar HTML” e imprima pelo navegador.'); } document.documentElement.classList.remove('printing'); }, 60); }

/* ---------- lixeira: exclusão automática após 30 dias ---------- */
function purgeTrash() {
  if (!Store.loaded || Store.cacheOnly || !Settings.get('purge', true)) return;
  const lim = Date.now() - 30 * 864e5; let n = 0;
  for (const p of Store.all()) if (p.trashed && p.trashedAt && p.trashedAt < lim && !Store.ancestors(p).some(a => a.trashed)) { hardDelete(p.id); n++; }
  if (n) toast(n + (n === 1 ? ' página antiga foi excluída' : ' páginas antigas foram excluídas') + ' da lixeira (mais de 30 dias).');
}

/* ---------- ciclo de fundo ---------- */
let bgStarted = false;
Store.on((ids, info) => {
  if (!bgStarted && Store.loaded && (info.loaded || info.initial || info.remote)) {
    bgStarted = true;
    setTimeout(() => { purgeTrash(); recurringTick(); Inbox.tick(); }, 2500);
    setInterval(() => { recurringTick(); Inbox.tick(); }, 30000);
  }
  if (bgStarted) Inbox.badge();
});
