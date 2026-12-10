/* Bloco — núcleo: utilidades, armazenamento sincronizado, popovers, toasts */
'use strict';

/* ---------- utilidades ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
function uid(n = 14) { const a = 'abcdefghijklmnopqrstuvwxyz0123456789'; let s = ''; const r = crypto.getRandomValues(new Uint8Array(n)); for (const x of r) s += a[x % 36]; return s; }
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function clone(o) { return JSON.parse(JSON.stringify(o)); }
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
const COLORS = [['default', 'Padrão'], ['gray', 'Cinza'], ['brown', 'Marrom'], ['orange', 'Laranja'], ['yellow', 'Amarelo'], ['green', 'Verde'], ['blue', 'Azul'], ['purple', 'Roxo'], ['pink', 'Rosa'], ['red', 'Vermelho']];
const COLOR_KEYS = COLORS.map(c => c[0]);
const ICON_PAGE = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" style="color:var(--mut)"><path d="M4 1.8h5.2L12.5 5v9.2H4z"/><path d="M9 1.8V5.3h3.4M6 8h4.5M6 10.5h4.5"/></svg>';
const ICON_DB = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" style="color:var(--mut)"><rect x="2" y="2.5" width="12" height="11" rx="1.5"/><path d="M2 6h12M6.5 6v7.5"/></svg>';

/* rich text: only a small set of inline tags survives */
const OK_TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'DEL', 'STRIKE', 'CODE', 'A', 'BR', 'SPAN', 'MARK']);
function sanitize(html) {
  if (!html) return '';
  const t = document.createElement('template');
  t.innerHTML = String(html);
  const walk = (node) => {
    for (const ch of [...node.childNodes]) {
      if (ch.nodeType === 3) continue;
      if (ch.nodeType !== 1) { ch.remove(); continue; }
      walk(ch);
      const tag = ch.tagName;
      if (tag === 'DIV' || tag === 'P') { // flatten blocks from paste into line breaks
        const frag = document.createDocumentFragment();
        frag.append(...ch.childNodes); if (ch.nextSibling) frag.append(document.createElement('br'));
        ch.replaceWith(frag); continue;
      }
      if (!OK_TAGS.has(tag)) { ch.replaceWith(...ch.childNodes); continue; }
      for (const a of [...ch.attributes]) {
        const n = a.name;
        if (tag === 'A' && n === 'href') {
          const v = a.value.trim();
          if (!/^(https?:|mailto:|#p-)/i.test(v)) ch.removeAttribute(n);
        } else if ((n === 'data-tex' || n === 'data-c' || n === 'data-d' || n === 'data-r') && tag === 'SPAN') {
          continue;
        } else if (n === 'class') {
          const keep = a.value.split(/\s+/).filter(c => /^(c|bg)-(gray|brown|orange|yellow|green|blue|purple|pink|red)$/.test(c) || c === 'ilink' || c === 'ieq' || c === 'mdate' || c === 'muser' || c === 'cmt' || c === 'mpage');
          if (keep.length) ch.setAttribute('class', keep.join(' ')); else ch.removeAttribute('class');
        } else ch.removeAttribute(n);
      }
      if (tag === 'SPAN' && !ch.attributes.length) ch.replaceWith(...ch.childNodes);
    }
  };
  walk(t.content);
  return t.innerHTML.replace(/<br>$/, '');
}
function htmlText(html) { const t = document.createElement('template'); t.innerHTML = String(html || '').replace(/<br\s*\/?>/gi, '\n'); return t.content.textContent || ''; }

/* datas: sempre locais */
function pad2(n) { return String(n).padStart(2, '0'); }
function ymd(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function todayStr() { return ymd(new Date()); }
function parseYmd(s) { if (!s) return null; const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(s); if (!m) return null; return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)); }
const DF = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });
const TF = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
function fmtDay(s) { const d = parseYmd(s); if (!d) return ''; let out = DF.format(d).replace(/\./g, ''); if (/T\d/.test(s)) out += ' ' + TF.format(d); return out; }
function fmtDate(v) { if (!v || !v.s) return ''; return fmtDay(v.s) + (v.e ? ' → ' + fmtDay(v.e) : ''); }
function fmtStamp(ms) { if (!ms) return ''; const d = new Date(ms); return DF.format(d).replace(/\./g, '') + ' ' + TF.format(d); }
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
/* arquivos enviados: "/_blob/…" no Claude, "_blob/…" na versão hospedada; fora do Claude, imagens https também carregam */
function isAssetUrl(u) { u = String(u || ''); return /^(\/|\.\/)?_blob\//.test(u) || (!!window.BLOCO_HOSTED && /^https:\/\//.test(u)); }
async function assetUrl(u) { return u; }
function norm(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }

/* ---------- armazenamento ---------- */
const Store = {
  pages: new Map(), mode: 'boot', db: null, uid: null, col: null,
  loaded: false, cacheOnly: true, listeners: new Set(),
  timers: new Map(), writing: new Set(), again: new Set(), errors: 0,
  on(fn) { this.listeners.add(fn); },
  emit(ids, info = {}) { if (typeof bumpValues === 'function') bumpValues(); for (const fn of this.listeners) try { fn(ids, info); } catch (e) { console.error(e); } },
  get(id) { return this.pages.get(id); },
  all() { return [...this.pages.values()]; },

  /* -- ciclo de vida -- */
  async start() {
    if (!(window.claude && window.claude.use) && window.Hosted) return window.Hosted.start();
    let db = null, user = null;
    const api = window.claude && typeof window.claude.use === 'function' ? window.claude : null;
    if (api) {
      try {
        const got = await Promise.race([
          Promise.all([api.use('db'), api.use('user')]),
          new Promise(r => setTimeout(() => r(null), 9000))
        ]);
        if (got) { [db, user] = got; }
      } catch (e) { console.warn(e); }
    }
    let id = null;
    if (db && user) { try { id = await user.id(); } catch (e) { id = null; } }
    if (db && id) return this.startCloud(db, id);
    return this.startLocal();
  },
  startCloud(db, id) {
    this.mode = 'cloud'; this.db = db; this.uid = id;
    this.col = db.collection('data/users/' + id);
    setSync('ok', 'Sincronizando');
    let first = true;
    const timer = setTimeout(() => { if (!this.loaded) { setSync('err', 'Sem conexão com seus dados'); this.emit([], { timeout: true }); } }, 10000);
    this.col.onSnapshot(snap => {
      const changed = [];
      for (const ch of snap.docChanges()) {
        const d = ch.doc, id = d.id;
        if (ch.type === 'removed') {
          if (this.pages.has(id) && !this.timers.has(id) && !this.writing.has(id) && !snap.metadata.fromCache) { this.pages.delete(id); changed.push(id); }
          continue;
        }
        const data = d.data(); if (!data) continue;
        const local = this.pages.get(id);
        if (local && (this.timers.has(id) || this.writing.has(id))) continue;
        if (local && (local.updatedAt || 0) >= (data.updatedAt || 0)) continue;
        this.pages.set(id, clone(data)); changed.push(id);
      }
      if (!snap.metadata.fromCache) { this.loaded = true; this.cacheOnly = false; clearTimeout(timer); setSync('ok', 'Sincronizado'); }
      const initial = first; first = false;
      if (changed.length || initial || this.loaded) this.emit(changed, { remote: true, initial, loaded: this.loaded });
    }, err => {
      clearTimeout(timer);
      console.warn('db', err);
      setSync('err', err && err.code === 'revoked' ? 'Acesso aos dados perdido' : 'Erro de sincronização');
      this.loaded = true; this.emit([], { error: true });
    });
  },
  async startLocal() {
    this.mode = 'local';
    setSync('local', 'Salvo só neste navegador');
    try {
      const rows = await idb('readonly', s => s.getAll());
      for (const p of rows || []) this.pages.set(p.id, p);
    } catch (e) {
      try { const raw = localStorage.getItem('bloco-pages'); if (raw) for (const p of JSON.parse(raw)) this.pages.set(p.id, p); } catch (e2) { }
    }
    this.loaded = true; this.cacheOnly = false;
    this.emit([], { initial: true, loaded: true });
  },

  /* -- escrita -- */
  touch(p, { delay = 500, silent = false, src = null } = {}) {
    p.updatedAt = Date.now();
    this.pages.set(p.id, p);
    this.schedule(p.id, delay);
    if (!silent) this.emit([p.id], { local: true, src });
  },
  schedule(id, delay = 500) {
    clearTimeout(this.timers.get(id));
    this.timers.set(id, setTimeout(() => this.flush(id), delay));
    saveState();
  },
  async flush(id) {
    clearTimeout(this.timers.get(id)); this.timers.delete(id);
    if (this.writing.has(id)) { this.again.add(id); return; }
    this.writing.add(id); saveState();
    const p = this.pages.get(id);
    try { await this.backendWrite(id, p); }
    catch (e) {
      if (e && e.code === 'unavailable') {
        await new Promise(r => setTimeout(r, 600 + Math.random() * 900));
        try { await this.backendWrite(id, this.pages.get(id)); } catch (e2) { this.fail(e2, p); }
      } else this.fail(e, p);
    } finally {
      this.writing.delete(id);
      if (this.again.delete(id)) this.flush(id);
      saveState();
    }
  },
  async backendWrite(id, p) {
    if (this.mode === 'cloud') {
      const ref = this.col.doc(id);
      if (p) await ref.set(clone(p)); else await ref.delete();
    } else if (this.mode === 'drive') {
      await window.Hosted.write(id, p);
    } else if (this.mode === 'local') {
      try { await idb('readwrite', s => p ? s.put(clone(p)) : s.delete(id)); }
      catch (e) { try { localStorage.setItem('bloco-pages', JSON.stringify(this.all())); } catch (e2) { throw { code: 'quota_exceeded', message: 'Sem espaço no navegador' }; } }
    }
  },
  fail(e, p) {
    console.warn('write failed', e);
    this.errors++;
    const code = e && e.code;
    let msg = 'Não consegui salvar uma alteração.';
    if (code === 'quota_exceeded') msg = 'O espaço de armazenamento encheu. Esvazie a lixeira ou apague páginas antigas.';
    else if (code === 'invalid_argument') msg = 'A página “' + ((p && p.title) || 'Sem título') + '” ficou grande demais para sincronizar (limite de ~250 KB por página). Divida em subpáginas.';
    else if (code === 'resource_exhausted') { msg = 'Muitas alterações de uma vez — tentando de novo…'; if (p) setTimeout(() => this.schedule(p.id, 100), 3000); }
    else if (code === 'revoked' || code === 'not_granted') msg = 'Perdi o acesso aos seus dados. Recarregue a página.';
    toast(msg, { ms: 7000 });
  },
  pending() { return this.timers.size + this.writing.size; },
  async flushAll() { await Promise.all([...this.timers.keys()].map(id => this.flush(id))); },

  /* -- modelo de páginas -- */
  create(o = {}) {
    const now = Date.now();
    const p = Object.assign({ id: uid(), parent: null, kind: 'page', title: '', icon: '', cover: '', order: now, blocks: [], props: {}, createdAt: now, updatedAt: now }, o);
    if (p.kind === 'db') {
      p.schema = p.schema || [{ id: 'title', name: 'Nome', type: 'title' }, { id: uid(6), name: 'Tags', type: 'multi_select', options: [] }];
      p.views = p.views || [{ id: uid(6), name: 'Tabela', type: 'table', sort: [], filter: [], hidden: [], widths: {} }];
    }
    this.pages.set(p.id, p);
    this.schedule(p.id, 50);
    this.emit([p.id], { local: true, created: true });
    return p;
  },
  /* criação em lote (importação/restauração) com limite de escritas simultâneas */
  async putMany(list, onProgress) {
    for (const p of list) this.pages.set(p.id, p);
    this.emit(list.map(p => p.id), { local: true, created: true, bulk: true });
    let done = 0; const queue = list.slice();
    const worker = async () => {
      while (queue.length) {
        const p = queue.shift();
        this.writing.add(p.id);
        try { await this.backendWrite(p.id, p); }
        catch (e) {
          if (e && (e.code === 'resource_exhausted' || e.code === 'unavailable')) { await new Promise(r => setTimeout(r, 1500)); try { await this.backendWrite(p.id, p); } catch (e2) { this.fail(e2, p); } }
          else this.fail(e, p);
        }
        finally { this.writing.delete(p.id); }
        done++; onProgress && onProgress(done, list.length);
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    saveState();
  },
  removeHard(id) {
    const ids = [id, ...this.descendants(id).map(p => p.id)];
    for (const x of ids) { this.pages.delete(x); this.schedule(x, 30); }
    this.emit(ids, { local: true, removed: true });
  },
  descendants(id) {
    const out = []; const stack = [id];
    const kids = new Map();
    for (const p of this.pages.values()) { if (p.parent) { if (!kids.has(p.parent)) kids.set(p.parent, []); kids.get(p.parent).push(p); } }
    while (stack.length) { const x = stack.pop(); for (const c of kids.get(x) || []) { out.push(c); stack.push(c.id); } }
    return out;
  },
  children(id, { rows = false } = {}) {
    const out = [];
    for (const p of this.pages.values()) if (p.parent === id && !p.trashed && !p.template) out.push(p);
    const parent = id ? this.get(id) : null;
    if (parent && parent.kind === 'db' && !rows) return [];
    return out.sort((a, b) => (a.order || 0) - (b.order || 0));
  },
  rows(dbId, withTemplates) { const out = []; for (const p of this.pages.values()) if (p.parent === dbId && !p.trashed && (withTemplates || !p.template)) out.push(p); return out; },
  templates(dbId) { const out = []; for (const p of this.pages.values()) if (p.parent === dbId && !p.trashed && p.template) out.push(p); return out.sort((a, b) => (a.order || 0) - (b.order || 0)); },
  isRow(p) { const par = p && p.parent && this.get(p.parent); return !!(par && par.kind === 'db'); },
  ancestors(p) { const out = []; let cur = p, guard = 0; while (cur && cur.parent && guard++ < 50) { cur = this.get(cur.parent); if (cur) out.unshift(cur); } return out; },
  isGone(p) { if (!p) return true; if (p.trashed) return true; return this.ancestors(p).some(a => a.trashed); }
};

/* IndexedDB mínimo */
let _idb = null;
function idb(mode, fn) {
  return new Promise((res, rej) => {
    const go = (dbh) => { try { const tx = dbh.transaction('pages', mode); const rq = fn(tx.objectStore('pages')); tx.oncomplete = () => res(rq && rq.result); tx.onerror = () => rej(tx.error); } catch (e) { rej(e); } };
    if (_idb) return go(_idb);
    if (!window.indexedDB) return rej(new Error('no idb'));
    const r = indexedDB.open('bloco', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('pages', { keyPath: 'id' });
    r.onsuccess = () => { _idb = r.result; go(_idb); };
    r.onerror = () => rej(r.error);
  });
}

function setSync(state, text) { const el = $('#syncState'); if (!el) return; el.className = 'sync ' + state; $('.txt', el).textContent = text; }
function saveState() {
  const el = $('#saveState'); if (!el) return;
  const n = Store.pending();
  el.textContent = n ? 'Salvando…' : (Store.mode === 'cloud' ? 'Salvo' : Store.mode === 'drive' ? (window.Hosted && window.Hosted.dirty() ? 'Enviando ao Drive…' : 'Salvo no Drive') : Store.mode === 'local' ? 'Salvo neste navegador' : '');
}
window.addEventListener('beforeunload', e => { if (Store.pending()) { Store.flushAll(); e.preventDefault(); e.returnValue = ''; } });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') Store.flushAll(); });

/* ---------- capacidades opcionais ---------- */
const Caps = { assets: null, downloads: null };
async function loadCaps() {
  const api = window.claude && window.claude.use ? window.claude : null;
  if (!api) return;
  try { Caps.assets = await api.use('assets'); } catch (e) { }
  try { Caps.downloads = await api.use('downloads'); } catch (e) { }
}
async function uploadFile(blob) {
  if (!Caps.assets) throw new Error('Envio de arquivos indisponível aqui.');
  const r = await Caps.assets.upload(blob);
  return r.url || ('/_blob/' + r.id);
}
async function saveDownload(filename, data) {
  if (Caps.downloads) {
    try { await Caps.downloads.save({ filename, data }); return true; }
    catch (e) { if (e && /declin|cancel|abort/i.test(e.code || e.message || '')) return false; console.warn(e); }
  }
  // sem downloads: mostrar texto para copiar
  if (typeof data === 'string') {
    openModal('Copiar ' + filename, (body) => {
      body.append(h('p', { text: 'Este navegador não deixou baixar o arquivo. Copie o conteúdo abaixo:' }));
      const ta = h('textarea', { class: 'field', style: { height: '260px', fontFamily: 'JetBrains Mono,monospace', fontSize: '12px' } }); ta.value = data;
      body.append(ta, h('div', { style: { marginTop: '10px' } }, h('button', { class: 'btn', text: 'Copiar', onclick: async (e) => { try { await navigator.clipboard.writeText(data); e.target.textContent = 'Copiado'; } catch (er) { ta.select(); } } })));
    });
  } else toast('Não foi possível baixar o arquivo neste navegador.');
  return false;
}

/* ---------- popovers, menus, modais, toasts ---------- */
const Pops = [];
function openPop(anchor, build, opts = {}) {
  const layer = $('#layer');
  const el = h('div', { class: 'pop' + (opts.cls ? ' ' + opts.cls : '') });
  let closed = false;
  const close = (why) => {
    if (closed) return; closed = true;
    const i = Pops.indexOf(api); if (i >= 0) Pops.splice(i, 1);
    el.remove(); opts.onClose && opts.onClose(why);
  };
  const api = { el, close, anchor, keep: opts.keep };
  if (!opts.stack) while (Pops.length) Pops[Pops.length - 1].close('replace');
  Pops.push(api);
  layer.append(el);
  build(el, close);
  place(el, anchor, opts);
  return api;
}
function place(el, anchor, opts = {}) {
  let r;
  if (anchor && anchor.getBoundingClientRect) r = anchor.getBoundingClientRect();
  else r = { left: anchor.x, top: anchor.y, right: anchor.x + (anchor.w || 0), bottom: anchor.y + (anchor.h || 0), width: anchor.w || 0, height: anchor.h || 0 };
  const vw = innerWidth, vh = innerHeight, pw = el.offsetWidth, ph = el.offsetHeight;
  let x = opts.side === 'right' ? r.right + 4 : (opts.alignRight ? r.right - pw : r.left);
  let y = opts.over ? r.top - 2 : opts.side === 'right' ? r.top : r.bottom + 4;
  if (y + ph > vh - 8) y = Math.max(8, (opts.side === 'right' ? r.bottom : r.top - 4) - ph);
  if (x + pw > vw - 8) x = Math.max(8, opts.side === 'right' ? r.left - pw - 4 : vw - pw - 8);
  el.style.left = Math.max(8, x) + 'px'; el.style.top = Math.max(8, y) + 'px';
}
function closePops() { while (Pops.length) Pops[Pops.length - 1].close('all'); }
document.addEventListener('mousedown', e => {
  for (let i = Pops.length - 1; i >= 0; i--) {
    const p = Pops[i];
    if (p.el.contains(e.target)) return;
    if (p.keep && p.keep(e.target)) return;
    if (p.anchor && p.anchor.contains && p.anchor.contains(e.target)) return;
    p.close('outside');
  }
}, true);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && Pops.length) { e.stopPropagation(); Pops[Pops.length - 1].close('esc'); }
}, true);

/* menu: items = [{label, icon, kbd, danger, sub, onClick}] | 'sep' | {section} */
function openMenu(anchor, items, opts = {}) {
  return openPop(anchor, (el, close) => {
    const btns = [];
    for (const it of items) {
      if (!it) continue;
      if (it === 'sep') { el.append(h('div', { class: 'msep' })); continue; }
      if (it.section) { el.append(h('div', { class: 'mlabel', text: it.section })); continue; }
      if (it.node) { el.append(it.node); continue; }
      const b = h('button', { class: 'mi' + (it.danger ? ' danger' : '') + (it.checked ? ' act' : '') },
        h('span', { class: 'mic', html: it.iconHtml || esc(it.icon || '') }), h('span', { text: it.label, style: { flex: '1' } }),
        it.kbd ? h('span', { class: 'mk', text: it.kbd }) : (it.sub ? h('span', { class: 'mk', text: '›' }) : (it.checked ? h('span', { class: 'mk', text: '✓' }) : null)));
      b.addEventListener('click', ev => {
        if (it.sub) { openMenu(b, typeof it.sub === 'function' ? it.sub() : it.sub, { stack: true, side: 'right' }); return; }
        close('pick'); it.onClick && it.onClick(ev);
      });
      btns.push(b); el.append(b);
    }
    menuKeys(el, btns);
  }, opts);
}
function menuKeys(el, btns) {
  let i = -1;
  el.tabIndex = -1;
  el.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); i = (i + (e.key === 'ArrowDown' ? 1 : -1) + btns.length) % btns.length; btns[i].focus();
    }
  });
  setTimeout(() => { if (!el.querySelector('input')) el.focus({ preventScroll: true }); }, 0);
}
function openModal(title, build, opts = {}) {
  const layer = $('#layer');
  const bg = h('div', { class: 'modal-bg' });
  const m = h('div', { class: 'modal', role: 'dialog', 'aria-label': title });
  if (title && !opts.noTitle) m.append(h('h2', { text: title }));
  const body = h('div', { class: 'mbody' }); m.append(body);
  bg.append(m); layer.append(bg);
  const close = () => { bg.remove(); document.removeEventListener('keydown', onKey, true); opts.onClose && opts.onClose(); };
  const onKey = e => { if (e.key === 'Escape' && !Pops.length) { e.preventDefault(); close(); } };
  document.addEventListener('keydown', onKey, true);
  bg.addEventListener('mousedown', e => { if (e.target === bg) close(); });
  build(body, close, m);
  return close;
}
function toast(msg, { action, ms = 4000 } = {}) {
  const t = h('div', { class: 'toast' }, h('span', { text: msg }));
  if (action) t.append(h('button', { text: action.label, onclick: () => { action.fn(); t.remove(); } }));
  $('#toasts').append(t);
  setTimeout(() => t.remove(), ms);
}

/* emoji para ícones */
const EMOJI = ('📄 📝 📓 📔 📒 📕 📗 📘 📙 📚 🗂️ 📁 📂 🗃️ 📋 📌 📍 📎 ✏️ 🖊️ 🖋️ 🗒️ 📅 📆 🗓️ ⏰ ⏳ ✅ ☑️ ✔️ ❌ ⭐ 🌟 ✨ 💡 🔥 ⚡ 🎯 🚀 🏁 🏆 🎓 🎨 🎵 🎬 📷 🎮 🧩 🧠 💬 💭 📣 🔔 🔑 🔒 🧭 🗺️ 🌍 🏠 🏢 🏫 🛠️ ⚙️ 🔧 🔬 🧪 🧮 📐 📏 💻 🖥️ 📱 ⌨️ 💾 📊 📈 📉 💰 💳 🧾 🛒 🎁 ☕ 🍵 🍎 🍰 🌱 🌿 🌸 🌻 🌙 ☀️ 🌈 ❄️ 🌊 🐱 🐶 🦊 🐻 🐼 🦋 🐝 💜 💙 💚 💛 🧡 ❤️ 🤍 🖤 😀 😊 😎 🤓 🥳 🙌 👍 💪 🧘 🏃 ✈️ 🚲 🧳 🎒 👗 🧵 🪡 🧶 ✂️ 🩰 🎲 ♟️ 🃏 📖 🔖 🏷️').split(' ');
function openEmojiPicker(anchor, onPick, allowRemove = true) {
  openPop(anchor, (el, close) => {
    const top = h('div', { class: 'row' });
    const inp = h('input', { type: 'text', placeholder: 'Cole qualquer emoji ou caractere', maxlength: '8' });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter' && inp.value.trim()) { onPick(inp.value.trim()); close(); } });
    top.append(inp);
    if (allowRemove) top.append(h('button', { class: 'btn sec', style: { flex: 'none' }, text: 'Remover', onclick: () => { onPick(''); close(); } }));
    el.append(top);
    const g = h('div', { class: 'emoji-grid' });
    for (const em of EMOJI) g.append(h('button', { text: em, onclick: () => { onPick(em); close(); } }));
    g.append(h('button', { text: '🎲', title: 'Aleatório', onclick: () => { onPick(EMOJI[Math.floor(Math.random() * EMOJI.length)]); close(); } }));
    el.append(g);
    if (Caps.assets && allowRemove !== 'noimg') el.append(h('button', { class: 'mi', onclick: () => { close(); pickFile('image/*', async f => { try { toast('Enviando ícone…'); onPick(await uploadFile(f)); } catch (e) { toast(e.message || 'Falha no envio'); } }); } }, h('span', { class: 'mic', text: '⇡' }), 'Enviar imagem como ícone'));
    setTimeout(() => inp.focus(), 0);
  }, { cls: 'wide', stack: true });
}

/* caret helpers */
function caretOffset(el) {
  const s = getSelection(); if (!s.rangeCount) return 0;
  const r = s.getRangeAt(0); if (!el.contains(r.startContainer)) return 0;
  const pre = document.createRange(); pre.selectNodeContents(el); pre.setEnd(r.startContainer, r.startOffset);
  return rangeTextLen(pre);
}
function rangeTextLen(r) { const f = r.cloneContents(); const d = document.createElement('div'); d.append(f); return d.innerHTML.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&[a-z#0-9]+;/gi, 'x').length; }
function setCaret(el, offset) {
  el.focus({ preventScroll: true });
  const s = getSelection(); const r = document.createRange();
  if (offset == null || offset < 0) { r.selectNodeContents(el); r.collapse(false); s.removeAllRanges(); s.addRange(r); return; }
  let left = offset;
  const walk = (node) => {
    for (const ch of node.childNodes) {
      if (ch.nodeType === 3) { if (left <= ch.length) { r.setStart(ch, left); return true; } left -= ch.length; }
      else if (ch.nodeName === 'BR') { if (left === 0) { r.setStartBefore(ch); return true; } left -= 1; }
      else if (walk(ch)) return true;
    }
    return false;
  };
  if (!walk(el)) { r.selectNodeContents(el); r.collapse(false); } else r.collapse(true);
  s.removeAllRanges(); s.addRange(r);
}
function textLen(el) { return htmlText(el.innerHTML).length; }
function caretRect() {
  const s = getSelection(); if (!s.rangeCount) return null;
  const r = s.getRangeAt(0).cloneRange(); r.collapse(true);
  let rect = r.getClientRects()[0];
  if (!rect) { const n = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement; rect = n.getBoundingClientRect(); }
  return { x: rect.left, y: rect.top, w: 1, h: rect.height || 20 };
}
/* nomes de arquivo seguros: só letras, números, espaço, ponto, sublinhado e hífen */
function safeName(s) { return String(s || '').normalize('NFC').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'pagina'; }
