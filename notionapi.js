/* ============================================================
   Importação pela API oficial do Notion (versão hospedada).
   O navegador não pode chamar api.notion.com direto (CORS), então
   as chamadas passam pelo seu Worker gratuito da Cloudflare
   (worker/bloco-worker.js), que só repassa leituras.
   ============================================================ */
const NAPI_VERSION = '2025-09-03';
/* Espera que não é freada quando a aba fica em segundo plano: o navegador
   atrasa os timers da página, mas não os de um worker dedicado. */
const BgTimer = (() => {
  let w = null, n = 0; const cb = new Map();
  try {
    w = new Worker(URL.createObjectURL(new Blob(['onmessage=e=>setTimeout(()=>postMessage(e.data.id),e.data.ms)'], { type: 'text/javascript' })));
    w.onmessage = (e) => { const f = cb.get(e.data); cb.delete(e.data); if (f) f(); };
    w.onerror = () => { w = null; for (const f of cb.values()) setTimeout(f, 0); cb.clear(); };
  } catch (e) { w = null; }
  return { sleep(ms) { ms = Math.max(0, ms | 0); if (!w) return new Promise(r => setTimeout(r, ms)); return new Promise(r => { const id = ++n; cb.set(id, r); w.postMessage({ id, ms }); }); } };
})();
const bgSleep = (ms) => BgTimer.sleep(ms);

/* Progresso salvo da importação (para continuar se a aba fechar) */
const ImportCkpt = {
  db: null,
  async open() { if (this.db) return this.db; this.db = await new Promise((res, rej) => { const r = indexedDB.open('bloco-import', 1); r.onupgradeneeded = () => r.result.createObjectStore('ck'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); return this.db; },
  async tx(mode, fn) { const db = await this.open(); return new Promise((res, rej) => { const t = db.transaction('ck', mode); const q = fn(t.objectStore('ck')); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); },
  who() { try { const a = window.Hosted && Hosted.account && Hosted.account(); return (a && a.sub) || 'local'; } catch (e) { return 'local'; } },
  async load() { try { const c = await this.tx('readonly', s => s.get('current')); return c && c.who === this.who() ? c : null; } catch (e) { return null; } },
  async save(c) { c.who = this.who(); c.savedAt = Date.now(); await this.tx('readwrite', s => s.put(c, 'current')); },
  async clear() { try { await this.tx('readwrite', s => s.delete('current')); } catch (e) { } }
};
const NApi = {
  calls: 0, _times: [],
  base() { return String((window.BLOCO_CONFIG || {}).worker || '').trim().replace(/\/$/, ''); },
  token() { try { return localStorage.getItem('bloco-notion-token') || ''; } catch (e) { return ''; } },
  setToken(t) { try { if (t) localStorage.setItem('bloco-notion-token', t); else localStorage.removeItem('bloco-notion-token'); } catch (e) { } },
  ready() { return !!(this.base() && this.token()); },
  // o Notion aceita em média 3 consultas por segundo
  async slot() {
    for (; ;) {
      const now = Date.now(); this._times = this._times.filter(t => now - t < 1100);
      if (this._times.length < 3) { this._times.push(now); return; }
      await bgSleep(1110 - (now - this._times[0]));
    }
  },
  async req(method, path, body, tries = 0) {
    await this.slot();
    let r;
    try {
      r = await fetch(this.base() + '/notion/v1/' + path, { method, headers: { 'X-Notion-Token': this.token(), 'Notion-Version': NAPI_VERSION, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    } catch (e) {
      if (tries < 5) { await bgSleep(1500 * (tries + 1)); return this.req(method, path, body, tries + 1); }
      const err = new Error('Não consegui falar com o Worker. Confira o endereço em config.js e sua conexão.'); err.code = 'network'; throw err;
    }
    this.calls++;
    if ((r.status === 429 || r.status >= 500) && tries < 6) {
      const wait = (+(r.headers.get('Retry-After') || 0) * 1000) || 1000 * 2 ** tries;
      await bgSleep(Math.min(60000, wait));
      return this.req(method, path, body, tries + 1);
    }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.message || ('Erro ' + r.status)); e.status = r.status; e.code = j.code || j.error; throw e; }
    return j;
  },
  async all(method, path, body, max = Infinity) {
    const out = []; let cur = null;
    do {
      let p = path, b = null;
      if (method === 'GET') p += (p.includes('?') ? '&' : '?') + 'page_size=100' + (cur ? '&start_cursor=' + encodeURIComponent(cur) : '');
      else b = Object.assign({}, body || {}, { page_size: 100 }, cur ? { start_cursor: cur } : {});
      const j = await this.req(method, p, b);
      out.push(...(j.results || []));
      cur = j.has_more && out.length < max ? j.next_cursor : null;
    } while (cur);
    return out;
  },
  async file(url) {
    const r = await fetch(this.base() + '/file?u=' + encodeURIComponent(url));
    if (!r.ok) throw new Error('arquivo ' + r.status);
    return r.blob();
  }
};
function napiErr(e) {
  if (!e) return 'Erro desconhecido.';
  if (e.status === 401 || e.code === 'unauthorized') return 'O token do Notion não foi aceito. Confira se copiou o “Internal Integration Secret” inteiro.';
  if (e.status === 404 || e.code === 'object_not_found') return 'A integração não tem acesso a essa página. No Notion, abra a página → ⋯ → Conexões → adicione a integração do Bloco.';
  if (e.status === 403 || e.code === 'restricted_resource') return 'A integração não tem permissão para ler isso. Nas configurações da integração, ligue “Ler conteúdo”, “Ler comentários” e “Ler informações de usuários”.';
  if (e.code === 'origin') return 'O Worker recusou este endereço. Adicione o endereço do site em ALLOWED_ORIGINS no Worker.';
  return e.message || String(e);
}
async function napiSearch(q) {
  const j = await NApi.req('POST', 'search', { query: q || '', page_size: 40 });
  const out = [];
  for (const r of j.results || []) {
    if (r.object === 'page') out.push({ id: r.id, type: 'page', title: napiTitle(r) || 'Sem título', path: r.parent && r.parent.type === 'data_source_id' ? 'item de banco' : '', icon: r.icon });
    else if (r.object === 'data_source' || r.object === 'database') {
      const dbId = r.object === 'database' ? r.id : (r.parent && r.parent.database_id) || r.id;
      if (out.some(x => x.id === dbId)) continue;
      out.push({ id: dbId, type: 'database', title: rtPlain(r.title) || 'Sem título', path: 'banco de dados', icon: r.icon });
    }
  }
  return out;
}
async function napiEverything() {
  const all = await NApi.all('POST', 'search', {});
  const dsToDb = new Map();
  for (const r of all) if (r.object === 'data_source' && r.parent && r.parent.database_id) dsToDb.set(nid(r.id), nid(r.parent.database_id));
  const ids = new Set(); const items = [];
  for (const r of all) {
    if (r.in_trash || r.archived) continue;
    const isDs = r.object === 'data_source' || r.object === 'database';
    const id = isDs ? (r.object === 'data_source' ? dsToDb.get(nid(r.id)) || nid(r.id) : nid(r.id)) : nid(r.id);
    if (!id || ids.has(id)) continue; ids.add(id);
    const par = r.object === 'data_source' ? (r.database_parent || {}) : (r.parent || {});
    let parent = null, kind = 'none';
    if (par.page_id) { parent = nid(par.page_id); kind = 'page'; }
    else if (par.data_source_id) { parent = dsToDb.get(nid(par.data_source_id)) || nid(par.data_source_id); kind = 'db'; }
    else if (par.database_id) { parent = nid(par.database_id); kind = 'db'; }
    else if (par.block_id) { parent = nid(par.block_id); kind = 'block'; }
    items.push({ id, type: isDs ? 'database' : 'page', title: isDs ? rtPlain(r.title) : napiTitle(r), parent, kind });
  }
  // raízes: só o que está no topo do espaço ou dentro de algo que a integração não alcança.
  // itens de banco vêm com o banco; páginas dentro de blocos (alternantes, colunas) aparecem
  // quando a página-mãe for lida, então ficam por último, só para garantir.
  const roots = [];
  for (const x of items) {
    if (x.kind === 'none') roots.push(x);
    else if (x.kind === 'block') roots.push(Object.assign(x, { late: true }));
    else if (!ids.has(x.parent)) roots.push(x);
  }
  return roots;
}
function rtPlain(arr) { return (arr || []).map(t => t.plain_text || (t.text && t.text.content) || '').join(''); }
function napiTitle(page) { for (const v of Object.values(page.properties || {})) if (v && v.type === 'title') return rtPlain(v.title); return ''; }
function napiDate(d) { if (!d || !d.start) return undefined; const v = { s: isoToLocal(d.start, /T/.test(d.start)) }; if (d.end) v.e = isoToLocal(d.end, /T/.test(d.end)); return v; }

/* texto rico → HTML do Bloco */
function rtHtml(arr, ctx = {}) {
  return (arr || []).map(t => {
    const a = t.annotations || {}; let s;
    if (t.type === 'equation') s = `<span class="ieq" data-tex="${esc((t.equation && t.equation.expression) || '')}"></span>`;
    else if (t.type === 'mention') {
      const m = t.mention || {};
      if (m.type === 'user') s = `<span class="muser">@${esc((m.user && m.user.name) || (ctx.userName && ctx.userName(m.user && m.user.id)) || String(t.plain_text || '').replace(/^@/, '') || 'usuário')}</span>`;
      else if (m.type === 'page' || m.type === 'database' || m.type === 'data_source') { const id = nid((m[m.type] || {}).id); if (ctx.onMention) ctx.onMention(id); s = `<a href="#p-${id}" class="ilink">${esc(t.plain_text || 'Página')}</a>`; }
      else if (m.type === 'date') s = `<span class="mdate">@${esc(fmtDateV(napiDate(m.date) || {}, null))}</span>`;
      else if (m.type === 'link_preview' || m.type === 'link_mention') { const u = (m[m.type] || {}).href || t.href || ''; s = /^https?:/.test(u) ? `<a href="${esc(u)}">${esc(t.plain_text || u)}</a>` : esc(t.plain_text || ''); }
      else if (m.type === 'template_mention') s = esc(t.plain_text || '');
      else s = esc(t.plain_text || '');
    } else {
      s = esc((t.text && t.text.content) != null ? t.text.content : (t.plain_text || '')).replace(/\n/g, '<br>');
      const href = (t.text && t.text.link && t.text.link.url) || t.href;
      if (href) {
        const id = /notion\.(so|com|site)\/|^\/[0-9a-f]{32}/i.test(href) ? nid(href) : null;
        if (id) { if (ctx.onMention) ctx.onMention(id); s = `<a href="#p-${id}" class="ilink">${s}</a>`; }
        else if (/^(https?:|mailto:)/i.test(href)) s = `<a href="${esc(href)}">${s}</a>`;
      }
    }
    if (a.code) s = `<code>${s}</code>`;
    if (a.bold) s = `<b>${s}</b>`;
    if (a.italic) s = `<i>${s}</i>`;
    if (a.strikethrough) s = `<s>${s}</s>`;
    if (a.underline) s = `<u>${s}</u>`;
    if (a.color && a.color !== 'default') { const c = colorCls(a.color); if (c) s = `<span class="${c.startsWith('bg-') ? c : 'c-' + c}">${s}</span>`; }
    return s;
  }).join('');
}
const NAPI_LANG = { 'plain text': 'texto simples', 'objective-c': 'c', 'visual basic': 'texto simples', 'shell': 'bash', 'java/c/c++/c#': 'java', 'docker': 'dockerfile', 'markup': 'html', 'f#': 'texto simples', 'vb.net': 'texto simples' };
function napiLang(l) { l = String(l || 'plain text').toLowerCase(); if (NAPI_LANG[l]) return NAPI_LANG[l]; return CODE_LANGS.includes(l) ? l : 'texto simples'; }

/* blocos da API → blocos do Bloco */
async function napiBlocks(list, ctx, ind = 0) {
  const out = [];
  for (const b of list || []) {
    const t = b.type, d = b[t] || {};
    const color = colorCls(d.color);
    const push = (nb) => { if (color && !nb.color) nb.color = color; nb.nid = nid(b.id); out.push(nb); return nb; };
    const kids = async (base) => b.has_children ? napiBlocks(await ctx.children(b.id), ctx, base) : [];
    const media = (kind) => {
      const ext = d.type === 'external' ? (d.external || {}).url : '';
      const name = d.name || (d.type === 'file' ? decodeSafe(String(d.file.url).split('?')[0].split('/').pop()) : '') || kind;
      const cap = rtHtml(d.caption, ctx);
      if (kind === 'image') { const nb = push(newBlock('image', { indent: ind, text: cap })); if (ext) nb.url = ext; else if (d.type === 'file') ctx.file(nb, 'url', d.file.url, name, 'b:' + nid(b.id)); else ctx.miss('imagem enviada por outro meio'); return; }
      if (ext && kind !== 'file' && kind !== 'pdf') { push(newBlock('bookmark', { indent: ind, url: ext, kind: 'Incorporado', text: cap })); return; }
      const nb = push(newBlock('file', { indent: ind, kind: { pdf: 'PDF', audio: 'Áudio', video: 'Vídeo', file: 'Arquivo' }[kind], text: esc(name), url: ext || '' }));
      if (!ext && d.type === 'file') ctx.file(nb, 'url', d.file.url, name, 'b:' + nid(b.id));
    };
    switch (t) {
      case 'paragraph': push(newBlock('text', { indent: ind, text: rtHtml(d.rich_text, ctx) })); out.push(...await kids(ind + 1)); break;
      case 'heading_1': case 'heading_2': case 'heading_3': case 'heading_4': {
        const n = t.slice(-1);
        if (d.is_toggleable) { push(newBlock('toggle', { indent: ind, heading: 'h' + n, text: rtHtml(d.rich_text, ctx), open: false })); out.push(...await kids(ind + 1)); }
        else push(newBlock('h' + n, { indent: ind, text: rtHtml(d.rich_text, ctx) }));
        break;
      }
      case 'bulleted_list_item': push(newBlock('bullet', { indent: ind, text: rtHtml(d.rich_text, ctx) })); out.push(...await kids(ind + 1)); break;
      case 'numbered_list_item': push(newBlock('number', { indent: ind, text: rtHtml(d.rich_text, ctx) })); out.push(...await kids(ind + 1)); break;
      case 'to_do': push(newBlock('todo', { indent: ind, checked: !!d.checked, text: rtHtml(d.rich_text, ctx) })); out.push(...await kids(ind + 1)); break;
      case 'toggle': push(newBlock('toggle', { indent: ind, text: rtHtml(d.rich_text, ctx), open: false })); out.push(...await kids(ind + 1)); break;
      case 'quote': push(newBlock('quote', { indent: ind, text: rtHtml(d.rich_text, ctx) })); out.push(...await kids(ind + 1)); break;
      case 'callout': { const nb = push(newBlock('callout', { indent: ind, text: rtHtml(d.rich_text, ctx), icon: '' })); ctx.iconFix(nb, 'icon', d.icon, 'b:' + nid(b.id)); out.push(...await kids(ind + 1)); break; }
      case 'code': push(newBlock('code', { indent: ind, text: rtPlain(d.rich_text), lang: napiLang(d.language), caption: rtHtml(d.caption, ctx) || undefined })); break;
      case 'equation': push(newBlock('equation', { indent: ind, text: d.expression || '' })); break;
      case 'divider': push(newBlock('divider', { indent: ind })); break;
      case 'table_of_contents': push(newBlock('toc', { indent: ind })); break;
      case 'breadcrumb': push(newBlock('crumbs', { indent: ind })); break;
      case 'column_list': {
        const cols = [];
        for (const c of await ctx.children(b.id)) if (c.type === 'column') cols.push({ ratio: c.column && c.column.width_ratio ? +c.column.width_ratio : undefined, blocks: c.has_children ? await napiBlocks(await ctx.children(c.id), ctx, 0) : [] });
        if (cols.length > 1) push(newBlock('columns', { indent: ind, cols })); else if (cols.length) out.push(...cols[0].blocks.map(x => Object.assign(x, { indent: (x.indent || 0) + ind })));
        break;
      }
      case 'column': out.push(...await kids(ind)); break;
      case 'table': {
        const rows = [];
        for (const r of await ctx.children(b.id)) if (r.type === 'table_row') rows.push((r.table_row.cells || []).map(c => rtHtml(c, ctx)));
        const w = Math.max(1, ...rows.map(r => r.length)); for (const r of rows) while (r.length < w) r.push('');
        if (rows.length) push(newBlock('table', { indent: ind, rows, header: !!d.has_column_header, headerCol: !!d.has_row_header }));
        break;
      }
      case 'image': media('image'); break;
      case 'video': media('video'); break;
      case 'audio': media('audio'); break;
      case 'pdf': media('pdf'); break;
      case 'file': media('file'); break;
      case 'bookmark': case 'embed': case 'link_preview': { const u = d.url || ''; if (u) push(newBlock('bookmark', { indent: ind, url: u, kind: t === 'embed' ? 'Incorporado' : '', text: rtHtml(d.caption, ctx) })); break; }
      case 'child_page': { const id = nid(b.id); ctx.onChild(id, 'page', { title: d.title }); push(newBlock('page', { indent: ind, pageId: id })); break; }
      case 'child_database': { const id = nid(b.id); ctx.onChild(id, 'database', { title: d.title, inline: true }); push(newBlock('db', { indent: ind, pageId: id, nref: id })); break; }
      case 'link_to_page': { const id = nid(d.page_id || d.database_id || d.data_source_id); if (id) { if (ctx.onMention) ctx.onMention(id); push(newBlock('link', { indent: ind, pageId: id })); } break; }
      case 'synced_block': {
        const blocks = b.has_children ? await napiBlocks(await ctx.children(b.id), ctx, 0) : [];
        const nb = push(newBlock('synced', { indent: ind, blocks }));
        if (d.synced_from && d.synced_from.block_id) nb.nsyncRef = nid(d.synced_from.block_id); else nb.nsync = nid(b.id);
        break;
      }
      case 'template': push(newBlock('button', { indent: ind, text: esc(rtPlain(d.rich_text) || 'Botão'), imported: true })); ctx.miss('botão de modelo (ações não vêm pela API)'); break;
      case 'tab': case 'tabs': { const tabs = []; for (const c of await ctx.children(b.id)) tabs.push({ id: uid(6), name: rtPlain((c[c.type] || {}).rich_text) || 'Aba', blocks: c.has_children ? await napiBlocks(await ctx.children(c.id), ctx, 0) : [] }); if (tabs.length) push(newBlock('tabs', { indent: ind, tabs })); break; }
      case 'link_to_database': case 'linked_database': ctx.miss('visualização vinculada de banco de dados'); break;
      default:
        ctx.miss(t === 'unsupported' ? ('bloco que a API não entrega' + (d.block_type ? ' (' + d.block_type + ')' : '')) : 'bloco do tipo ' + t);
        if (b.has_children) out.push(...await kids(ind));
    }
  }
  return out;
}

/* propriedades */
function napiSchema(props) {
  const used = new Set(['title']); const out = [];
  const nameOfNid = {}; for (const [n, d] of Object.entries(props || {})) nameOfNid[d.id] = n;
  for (const [name, d] of Object.entries(props || {})) {
    const t = NTYPE[d.type] || 'text';
    const p = { id: t === 'title' ? 'title' : propIdFor(name, used), name, type: t, _nid: d.id };
    const cfg = d[d.type] || {};
    if (Array.isArray(cfg.options)) p.options = cfg.options.map(o => ({ name: o.name, color: o.color || 'default', _oid: o.id }));
    if (t === 'status' && p.options) {
      for (const g of cfg.groups || []) { const grp = /to.?do|not.?start|a fazer/i.test(g.name) ? 'todo' : /progress|andamento/i.test(g.name) ? 'doing' : 'done'; for (const oid of g.option_ids || []) { const o = p.options.find(x => x._oid === oid); if (o) o.group = grp; } }
      for (const o of p.options) if (!o.group) o.group = guessStatusGroup(o.name);
    }
    if (p.options) for (const o of p.options) delete o._oid;
    if (t === 'number') p.format = NUMMAP[cfg.format] || 'number';
    if (t === 'formula') p.expr = String(cfg.expression || '').replace(/\{\{notion:block_property:([^:}]+)[^}]*\}\}/g, (m, id) => { const n = nameOfNid[decodeSafe(id)] || nameOfNid[id]; return n ? 'prop("' + n.replace(/"/g, '\\"') + '")' : m; });
    if (t === 'relation') { p._ds = nid(cfg.data_source_id); p._db = nid(cfg.database_id); if (cfg.type === 'dual_property' && cfg.dual_property) p._dualNid = cfg.dual_property.synced_property_id || cfg.dual_property.synced_property_name || '?'; if (cfg.limit === 1) p.limit = 1; }
    if (t === 'rollup') { p._relNid = cfg.relation_property_id; p._relName = cfg.relation_property_name; p._targetNid = cfg.rollup_property_id; p._targetName = cfg.rollup_property_name; p.fn = String(cfg.function || 'show_original').toLowerCase(); }
    if (t === 'unique_id') p.prefix = cfg.prefix || undefined;
    if (t === 'button') p.label = name;
    if (d.description) p.desc = d.description;
    out.push(p);
  }
  if (!out.some(p => p.type === 'title')) out.unshift({ id: 'title', name: 'Nome', type: 'title' });
  out.sort((a, b) => (a.type === 'title' ? -1 : b.type === 'title' ? 1 : 0));
  return out;
}
function napiVal(p, v, ctx) {
  if (!v) return undefined;
  switch (v.type) {
    case 'title': return htmlText(rtHtml(v.title, ctx));
    case 'rich_text': return rtHtml(v.rich_text, ctx) || undefined;
    case 'number': return v.number == null ? undefined : v.number;
    case 'select': return v.select ? v.select.name : undefined;
    case 'status': return v.status ? v.status.name : undefined;
    case 'multi_select': return (v.multi_select || []).map(o => o.name);
    case 'date': return napiDate(v.date);
    case 'people': return (v.people || []).map(u => u.name || ctx.userName(u.id));
    case 'created_by': case 'last_edited_by': { const u = v[v.type]; return u ? [u.name || ctx.userName(u.id)] : undefined; }
    case 'files': return (v.files || []).map((f, i) => { const o = { name: f.name || '', url: f.type === 'external' ? (f.external || {}).url || '' : '' }; if (f.type === 'file') ctx.file(o, 'url', f.file.url, f.name, ctx.fileSrc ? ctx.fileSrc(i) : ''); return o; });
    case 'checkbox': return !!v.checkbox;
    case 'url': return v.url || undefined;
    case 'email': return v.email || undefined;
    case 'phone_number': return v.phone_number || undefined;
    case 'formula': { const f = v.formula || {}; if (f.type === 'date') return napiDate(f.date); const x = f[f.type]; return x == null ? undefined : x; }
    case 'rollup': { const r = v.rollup || {}; if (r.type === 'number') return r.number == null ? undefined : r.number; if (r.type === 'date') return napiDate(r.date); return undefined; }
    case 'relation': return (v.relation || []).map(r => nid(r.id)).filter(Boolean);
    case 'unique_id': return v.unique_id && v.unique_id.number != null ? v.unique_id.number : undefined;
    case 'place': { const pl = v.place; return pl ? (pl.name || pl.address || '') || undefined : undefined; }
    case 'verification': { const s = v.verification && v.verification.state; return s ? ({ verified: 'Verificada', expired: 'Expirada', unverified: 'Não verificada' }[s] || s) : undefined; }
    default: return undefined;
  }
}
function napiFilter(f, P) {
  if (!f) return null;
  if (Array.isArray(f.and) || Array.isArray(f.or)) { const items = (f.and || f.or).map(x => napiFilter(x, P)).filter(Boolean); return { op: f.or ? 'or' : 'and', items }; }
  const p = P(f.property); if (!p) return null;
  let key = Object.keys(f).find(k => k !== 'property' && k !== 'type' && f[k] && typeof f[k] === 'object');
  let cond = (key && f[key]) || {};
  if (key === 'formula' || key === 'rollup') { const k2 = Object.keys(cond)[0]; key = k2; cond = cond[k2] || {}; if (/^(any|every|none)$/.test(k2)) { const k3 = Object.keys(cond)[0]; key = k3; cond = cond[k3] || {}; } }
  const [ck, cv] = Object.entries(cond)[0] || [];
  if (!ck) return null;
  const isNum = key === 'number' || key === 'unique_id';
  const MAP = { equals: isNum ? 'eq' : 'is', does_not_equal: isNum ? 'neq' : 'is_not', contains: 'contains', does_not_contain: 'not_contains', starts_with: 'starts_with', ends_with: 'ends_with', is_empty: 'empty', is_not_empty: 'not_empty', greater_than: 'gt', less_than: 'lt', greater_than_or_equal_to: 'gte', less_than_or_equal_to: 'lte', before: 'before', after: 'after', on_or_before: 'on_or_before', on_or_after: 'on_or_after', past_week: 'within', past_month: 'within', past_year: 'within', next_week: 'within', next_month: 'within', next_year: 'within', this_week: 'within' };
  let op = MAP[ck] || 'contains'; let value = cv;
  if (key === 'checkbox') { op = (ck === 'equals') === !!cv ? 'checked' : 'unchecked'; value = ''; }
  else if (op === 'within') value = ck;
  else if (op === 'empty' || op === 'not_empty') value = '';
  else if (key === 'date' || key === 'created_time' || key === 'last_edited_time') value = typeof cv === 'string' ? ({ today: '@today', tomorrow: '@tomorrow', yesterday: '@yesterday', one_week_ago: '@one_week_ago', one_week_from_now: '@one_week_from_now', one_month_ago: '@one_month_ago', one_month_from_now: '@one_month_from_now' }[cv] || isoToLocal(cv, /T\d/.test(cv) && !/T00:00:00/.test(cv))) : '';
  else if (key === 'relation') value = nid(cv) || cv;
  if (op === 'within' && /^@/.test(String(value))) op = 'is';
  return { prop: p.id, op, value: value == null ? '' : value };
}
function napiView(v, db, P) {
  const type = { table: 'table', board: 'board', list: 'list', gallery: 'gallery', calendar: 'calendar', timeline: 'timeline', chart: 'chart', form: 'form', map: 'map', dashboard: 'dashboard', feed: 'feed' }[v.type] || 'table';
  const out = newViewObj(VT[type] ? type : 'table', db, v.name && v.name.trim() ? v.name : undefined); out.id = nid(v.id) || uid(6); out.notion = true;
  const c = v.configuration || {};
  const props = c.properties || (c[v.type] && c[v.type].properties);
  if (Array.isArray(props) && props.length) {
    const order = props.map(x => ({ p: P(x.property_id), x })).filter(o => o.p);
    out.show = order.filter(o => o.x.visible !== false).map(o => o.p.id);
    if (type === 'table' && !out.show.includes('title')) out.show.unshift('title');
    for (const o of order) if (o.x.width) out.widths[o.p.id] = o.x.width;
    if (order.some(o => o.x.wrap)) out.wrapProps = true;
  }
  const grp = (g) => { if (!g || !g.property_id) return null; const p = P(g.property_id); if (!p) return null; return { prop: p.id, byGroup: g.group_by === 'group', hideEmpty: !!g.hide_empty_groups, sort: g.sort && /desc/.test(g.sort.type || '') ? 'desc' : 'asc', dateBy: g.type === 'date' ? g.group_by : undefined }; };
  const g1 = grp(c.group_by || (c[v.type] || {}).group_by); if (g1) out.group = g1; else if (c.group_by === null || (type === 'table' || type === 'list')) delete out.group;
  const g2 = grp(c.sub_group_by || (c[v.type] || {}).sub_group_by); if (g2) out.subGroup = g2;
  if (c.wrap_cells) out.wrapAll = true;
  if (c.frozen_column_index > 0) out.freeze = +c.frozen_column_index;
  if (c.cover) { const cv = c.cover; out.cover = cv.type === 'property' ? (P(cv.property_id) ? 'prop:' + P(cv.property_id).id : 'none') : (cv.type || 'none'); } else if (type === 'board' && v.configuration) out.cover = 'none';
  if (c.cover_size) out.cardSize = c.cover_size;
  if (c.cover_aspect === 'contain') out.coverFit = 'contain';
  if (c.card_layout === 'compact') out.cardLayout = 'compact';
  if (c.date_property_id && P(c.date_property_id)) out.calBy = P(c.date_property_id).id;
  if (type === 'timeline') {
    const s = P(c.date_property_id), e = P(c.end_date_property_id);
    out.tl = { start: s ? s.id : (out.tl && out.tl.start), end: e ? e.id : null, zoom: ({ hours: 'day', day: 'day', week: 'week', bi_week: 'biweek', month: 'month', quarter: 'quarter', year: 'year', '5_years': 'year' })[(c.preference || {}).zoom_level] || 'week', table: c.show_table !== false };
    if (c.arrows_by === null) out.tl.arrows = false;
  }
  if (type === 'chart') {
    const x = c.x_axis && P(c.x_axis.property_id);
    out.chart = Object.assign(out.chart || {}, { type: ['column', 'bar', 'line', 'donut', 'number'].includes(c.chart_type) ? c.chart_type : 'column', height: c.height || 'medium' });
    if (x) out.chart.x = x.id;
    const y = c.y_axis || {}; const ap = y.property_id && P(y.property_id); const f = String(y.aggregator || '').toLowerCase();
    if (ap && f && f !== 'count') { out.chart.agg = (typeof AGG_ALIAS !== 'undefined' && AGG_ALIAS[f]) || f; out.chart.aggProp = ap.id; }
    const st = c.stack_by && P(c.stack_by.property_id); if (st) out.chart.stack = st.id;
    if (c.sort) out.chart.sort = { x_ascending: 'x_asc', x_descending: 'x_desc', y_ascending: 'y_asc', y_descending: 'y_desc' }[c.sort] || out.chart.sort;
  }
  const fl = napiFilter(v.filter, P); if (fl) out.filter = fl.items && !fl.prop ? fl : { op: 'and', items: [fl] };
  if (Array.isArray(v.sorts)) out.sort = v.sorts.map(s => { const p = s.property ? P(s.property) : (s.timestamp === 'created_time' ? db.schema.find(x => x.type === 'created_time') : null); return p ? { prop: p.id, dir: s.direction === 'descending' ? 'desc' : 'asc' } : null; }).filter(Boolean);
  return out;
}

/* ---------- rastreamento ---------- */
/* opções:
   files: true (baixa no fim) · 'defer' (deixa marcado para quem chamou) · false
   skipRowContent(id): true quando o conteúdo do item já vem de outro lugar (export)
   checkpoint: { meta } liga o salvamento do progresso; resume: estado salvo
   status(info): progresso para a tela (feitas, na fila, consultas/s, minutos que faltam) */
async function importFromNotionApi(roots, opts = {}) {
  const { log = () => { }, progress = () => { }, status = () => { }, into = null, rowContentLimit = 300, children = true, files = true, keepIds = false, skipRowContent = null, checkpoint = null, resume = null } = opts;
  let comments = !!opts.comments;
  const R = resume && resume.state;
  const pages = new Map(R ? R.pages.map(p => [p.id, p]) : []);
  const dbByDs = new Map(R ? R.dbByDs : []), dbInfo = new Map(R ? R.dbInfo : []);
  const queue = R ? R.queue : [], seen = new Set(R ? R.seen : []), users = new Map(R ? R.users : []), srcNeeded = R ? R.srcNeeded : [];
  const report = R ? Object.assign(R.report, { miss: new Map(R.report.miss) }) : { miss: new Map(), linked: 0, forms: 0, filesFailed: 0, errors: [], viewsMissing: 0, comments: 0, skippedRows: 0 };
  const missPages = new Set(R ? R.missPages : []);
  let done = R ? R.done : 0; const startedAt = R ? R.startedAt : Date.now();
  const miss = (what, pid) => { report.miss.set(what, (report.miss.get(what) || 0) + 1); if (pid) missPages.add(pid); };
  const callTimes = [];
  const tick = (msg) => { if (msg) log(msg); callTimes.push(Date.now()); progress(NApi.calls); };
  if (!R) { try { for (const u of await NApi.all('GET', 'users')) users.set(nid(u.id), u.name || (u.person && u.person.email) || ''); } catch (e) { log('Nomes de pessoas indisponíveis (ligue “Ler informações de usuários” na integração).'); } }
  else log(`Continuando de onde parou: ${done} itens já lidos, ${queue.length} na fila.`);
  const userName = (id) => users.get(nid(id)) || 'Usuário do Notion';
  const childrenOf = async (id) => { const r = await NApi.all('GET', 'blocks/' + id + '/children'); tick(); return r; };
  const mark = (obj, key, url, name, src) => { obj[key] = ''; (obj._nf || (obj._nf = {}))[key] = { u: url, n: name || 'arquivo', s: src || '' }; };
  const ctxFor = (kids, pid) => ({
    userName, children: childrenOf, miss: (w) => miss(w, pid),
    onChild: (id, kind, info) => kids.push({ id, kind, info }),
    file: (obj, key, url, name, src) => mark(obj, key, url, name, src),
    iconFix: (obj, key, ic, src) => setIcon(obj, key, ic, src)
  });
  function setIcon(obj, key, ic, src) {
    if (!ic) { obj[key] = ''; return; }
    if (ic.type === 'file' || ic.type === 'custom_emoji') { const url = (ic.file || ic.custom_emoji || {}).url; if (url) { mark(obj, key, url, 'icone', src); obj[key] = 'u:' + url; } else obj[key] = ''; return; }
    obj[key] = iconFrom(ic);
  }
  function setCover(obj, cv, src) {
    if (!cv) { obj.cover = ''; return; }
    if (cv.type === 'external') { obj.cover = cv.external.url; return; }
    if (cv.type === 'file') mark(obj, 'cover', cv.file.url, 'capa', src);
  }
  async function loadComments(rec, blockIds) {
    const threads = new Map();
    const add = async (bid, anchor) => {
      let list = []; try { list = await NApi.all('GET', 'comments?block_id=' + bid); tick(); } catch (e) { if (e.status === 403) throw e; return; }
      for (const c of list) {
        const key = c.discussion_id || c.id;
        if (!threads.has(key)) threads.set(key, { id: uid(8), anchor, resolved: false, at: Date.parse(c.created_time) || Date.now(), items: [] });
        threads.get(key).items.push({ id: uid(8), text: htmlText(rtHtml(c.rich_text, { userName })), at: Date.parse(c.created_time) || Date.now(), by: (c.display_name && c.display_name.resolved_name) || userName(c.created_by && c.created_by.id) });
      }
    };
    await add(rec.id, undefined);
    await pool(blockIds.slice(0, 200), 2, (b) => add(b.nid, 'b:' + b.id));
    if (threads.size) { rec.comments = (rec.comments || []).concat([...threads.values()]); report.comments += threads.size; }
  }
  const pushKids = (kids, parent) => { if (children) for (const k of kids) queue.push({ id: k.id, parent, kind: k.kind, title: k.info && k.info.title, fromBlock: true }); };
  async function doPage(job) {
    const p = await NApi.req('GET', 'pages/' + job.id); tick();
    const rec = pages.get(job.id) || { id: job.id, parent: job.parent, kind: 'page', props: {}, createdAt: Date.parse(p.created_time) || Date.now() };
    rec.title = napiTitle(p); setIcon(rec, 'icon', p.icon, 'pi:' + job.id); setCover(rec, p.cover, 'pc:' + job.id);
    rec.updatedAt = Date.parse(p.last_edited_time) || Date.now();
    const kids = [];
    rec.blocks = await napiBlocks(await childrenOf(job.id), ctxFor(kids, job.id));
    rec.order = rec.order || (Date.now() + pages.size);
    if (job.root && !pages.has(rec.id)) rec._root = true;
    pages.set(rec.id, rec);
    log('Página: ' + (rec.title || 'Sem título'));
    if (comments) { const ids = []; walkBlocks(rec.blocks, b => { if (b.nid) ids.push(b); }); try { await loadComments(rec, ids); } catch (e) { log('Comentários indisponíveis: ' + napiErr(e)); comments = false; } }
    pushKids(kids, rec.id);
  }
  async function doRowContent(job) {
    const row = pages.get(job.id); if (!row) return;
    const kids = [];
    row.blocks = await napiBlocks(await childrenOf(job.id), ctxFor(kids, job.id));
    pushKids(kids, row.id);
  }
  async function doDatabase(job) {
    const d = await NApi.req('GET', 'databases/' + job.id); tick();
    const title = rtPlain(d.title) || 'Sem título';
    dbInfo.set(job.id, { inline: !!d.is_inline });
    let first = null;
    for (const s of d.data_sources || []) {
      const dbId = await ensureDs(nid(s.id), first ? null : job.id, job);
      const db = pages.get(dbId);
      if (!first) { first = dbId; db.title = title; setIcon(db, 'icon', d.icon, 'di:' + job.id); if (d.cover) setCover(db, d.cover, 'dc:' + job.id); if (job.parent !== undefined && !db._placed) { db.parent = job.parent; db._placed = true; if (job.root) db._root = true; } if (d.description && d.description.length) db.desc = rtHtml(d.description, { userName }); }
      else { db.parent = first; const host = pages.get(first); if (host && !host.blocks.some(b => b.pageId === dbId)) host.blocks.push(newBlock('db', { pageId: dbId })); }
    }
    log('Banco de dados: ' + title);
  }
  const dsProm = new Map();
  function ensureDs(dsId, wantId, job) {
    if (dsProm.has(dsId)) return dsProm.get(dsId);
    if (dbByDs.has(dsId)) return Promise.resolve(dbByDs.get(dsId));
    const pr = buildDs(dsId, wantId, job).finally(() => dsProm.delete(dsId));
    dsProm.set(dsId, pr); return pr;
  }
  async function buildDs(dsId, wantId, job) {
    const ds = await NApi.req('GET', 'data_sources/' + dsId); tick();
    let dbId = wantId || nid(ds.parent && ds.parent.database_id) || dsId;
    if (!wantId && pages.has(dbId) && pages.get(dbId)._ds && pages.get(dbId)._ds !== dsId) dbId = dsId;
    const schema = napiSchema(ds.properties);
    const P = (key) => key == null ? null : schema.find(x => x._nid === key || x.name === key || (key === 'title' && x.type === 'title'));
    const db = pages.get(dbId) || { id: dbId, kind: 'db', parent: null, props: {}, blocks: [], createdAt: Date.parse(ds.created_time) || Date.now(), order: Date.now() + pages.size };
    db.kind = 'db'; db.title = rtPlain(ds.title) || db.title || 'Sem título'; if (!db.icon) setIcon(db, 'icon', ds.icon, 'di:' + dbId); db.schema = schema; db._ds = dsId; db.views = [];
    if (ds.database_parent && ds.database_parent.page_id) db._anc = nid(ds.database_parent.page_id);
    // visualizações
    try {
      let vs = await NApi.all('GET', 'views?data_source_id=' + dsId); tick();
      vs = vs.filter(v => !(v.parent && v.parent.database_id) || !wantId || nid(v.parent.database_id) === nid(wantId));
      for (let i = 0; i < vs.length; i++) if (!vs[i].type || !vs[i].configuration) { try { vs[i] = await NApi.req('GET', 'views/' + vs[i].id); tick(); } catch (e) { } }
      for (const v of vs) { if (v.type === 'form') report.forms++; try { db.views.push(napiView(v, db, P)); } catch (e) { console.warn(e); } }
    } catch (e) { report.viewsMissing++; }
    // linhas
    const rows = await NApi.all('POST', 'data_sources/' + dsId + '/query', {}); tick();
    let n = 0; const seenRows = [];
    for (const r of rows) {
      const id = nid(r.id); if (!id) continue;
      const row = pages.get(id) || { id, parent: dbId, kind: 'page', props: {}, blocks: [] };
      row.parent = dbId; row.order = n++; row.createdAt = Date.parse(r.created_time) || Date.now(); row.updatedAt = Date.parse(r.last_edited_time) || Date.now();
      setIcon(row, 'icon', r.icon, 'pi:' + id); setCover(row, r.cover, 'pc:' + id);
      const ctx = { userName, file: (obj, key, url, name, src) => mark(obj, key, url, name, src), fileSrc: null };
      for (const p of schema) {
        const v = r.properties && (Object.values(r.properties).find(x => x.id === p._nid) || r.properties[p.name]);
        if (p.type === 'title') { row.title = napiVal(p, v, ctx) || ''; continue; }
        if (p.type === 'created_time' || p.type === 'edited_time') continue;
        ctx.fileSrc = (i) => 'p:' + id + ':' + (v && v.id) + ':' + i;
        let val = napiVal(p, v, ctx);
        if (p.type === 'relation' && v && v.has_more) { try { const all = await NApi.all('GET', 'pages/' + r.id + '/properties/' + encodeURIComponent(v.id)); tick(); val = all.map(x => nid((x.relation || {}).id)).filter(Boolean); } catch (e) { } }
        if (val !== undefined && !(Array.isArray(val) && !val.length)) row.props[p.id] = val;
      }
      pages.set(id, row); seenRows.push(row);
    }
    pages.set(dbId, db);
    dbByDs.set(dsId, dbId);
    if (!wantId) srcNeeded.push(dbId);
    log(db.title + ': ' + n + (n === 1 ? ' item' : ' itens'));
    for (const p of schema) if (p.type === 'unique_id') p.next = 1 + Math.max(0, ...seenRows.map(r => +(r.props[p.id]) || 0));
    // modelos
    try {
      const j = await NApi.req('GET', 'data_sources/' + dsId + '/templates'); tick();
      for (const tpl of j.templates || j.results || []) {
        const id = nid(tpl.id); if (!id) continue;
        try {
          const p = await NApi.req('GET', 'pages/' + id); tick();
          const rec = { id, parent: dbId, kind: 'page', template: true, title: tpl.name || napiTitle(p) || 'Modelo', tplTitle: napiTitle(p), props: {}, createdAt: Date.now(), order: Date.now() };
          setIcon(rec, 'icon', p.icon, 'pi:' + id); setCover(rec, p.cover, 'pc:' + id);
          rec.blocks = await napiBlocks(await childrenOf(id), ctxFor([], id));
          for (const p2 of schema) { if (p2.type === 'title') continue; const v = Object.values(p.properties || {}).find(x => x.id === p2._nid); const val = napiVal(p2, v, { userName, file: () => { } }); if (val !== undefined && !(Array.isArray(val) && !val.length)) rec.props[p2.id] = val; }
          if (tpl.is_default) { for (const v of db.views) v.defaultTemplate = id; }
          pages.set(id, rec);
        } catch (e) { }
      }
    } catch (e) { report.noTemplates = true; }
    // conteúdo dos itens vira tarefa na fila (assim dá para salvar o progresso no meio)
    const lim = job && job.lite ? 0 : rowContentLimit;
    let queued = 0, skipped = 0;
    for (const row of seenRows.slice(0, lim)) {
      if (skipRowContent && skipRowContent(row.id)) { skipped++; continue; }
      queue.push({ id: row.id, kind: 'rows', parent: dbId }); queued++;
    }
    report.skippedRows += skipped;
    if (skipped) log(`${db.title}: o conteúdo de ${skipped} item(ns) vem do export (sem gastar consultas).`);
    if (seenRows.length > lim && lim > 0) log('As outras ' + (seenRows.length - lim) + ' páginas de ' + db.title + ' vieram só com as propriedades.');
    // bancos relacionados
    for (const p of schema) if (p.type === 'relation' && p._ds && !dbByDs.has(p._ds)) queue.push({ id: p._ds, kind: 'ds', lite: true });
    return dbId;
  }
  async function runJob(job) {
    try {
      if (job.kind === 'ds') await ensureDs(job.id, null, job);
      else if (job.kind === 'rows') await doRowContent(job);
      else if (job.kind === 'database') await doDatabase(job);
      else await doPage(job);
    } catch (e) {
      if (e.status === 401 || e.code === 'network' || e.code === 'origin') throw e;
      const m = napiErr(e);
      if (job.kind === 'database' && (e.status === 404 || e.status === 400) && job.fromBlock) { report.linked++; if (job.parent) missPages.add(job.parent); const holder = job.parent && pages.get(job.parent); if (holder) holder.blocks = holder.blocks.filter(b => b.pageId !== job.id); }
      else { log('⚠ ' + (job.title || job.id) + ': ' + m); report.errors.push((job.title || 'Sem título') + ': ' + m); }
    }
  }
  // fila com três trabalhadores (o limite do Notion é a média de 3 consultas por segundo)
  const lateRoots = R ? (R.lateRoots || []) : [];
  if (!R) for (const r of roots) (r.late ? lateRoots : queue).push({ id: nid(r.id), parent: into, kind: r.type === 'database' ? 'database' : 'page', root: true });
  let active = 0, pausing = false, lastCk = Date.now(), fatal = null; const inflight = new Set();
  const snapshot = () => ({
    pages: [...pages.values()], dbByDs: [...dbByDs], dbInfo: [...dbInfo], queue: queue.slice(), seen: [...seen], users: [...users], srcNeeded: srcNeeded.slice(), lateRoots: lateRoots.slice(),
    report: Object.assign({}, report, { miss: [...report.miss] }), missPages: [...missPages], done, startedAt
  });
  async function saveCk() {
    if (!checkpoint) return;
    pausing = true; while (active) await bgSleep(100);
    try { await ImportCkpt.save(Object.assign({}, checkpoint.meta, { state: snapshot(), done, queued: queue.length })); } catch (e) { console.warn('checkpoint', e); }
    lastCk = Date.now(); pausing = false;
  }
  const report2 = () => {
    const now = Date.now(); while (callTimes.length && now - callTimes[0] > 60000) callTimes.shift();
    const rate = callTimes.length / Math.min(60, Math.max(1, (now - startedAt) / 1000));
    const per = done ? Math.max(1, NApi.calls / Math.max(1, done)) : 2;
    const eta = rate > 0.2 && done >= 3 ? Math.round(queue.length * per / rate / 60) : null;
    status({ done, queued: queue.length + active, rate, eta, pages: pages.size });
  };
  const timerOn = setInterval(report2, 2000);
  async function worker() {
    for (; ;) {
      if (fatal) return;
      if (pausing) { await bgSleep(150); continue; }
      const job = queue.shift();
      if (!job) { if (!active) { if (lateRoots.length) { queue.push(...lateRoots.splice(0)); continue; } return; } await bgSleep(150); continue; }
      const key = job.kind + job.id;
      if (!job.id) continue;
      if (seen.has(key)) {
        // já veio como raiz: agora sabemos onde ela mora
        if (job.fromBlock && job.parent) { const rec = pages.get(job.id); if (rec && rec._root) { rec.parent = job.parent; delete rec._root; } }
        continue;
      }
      seen.add(key); active++; inflight.add(job);
      try { await runJob(job); done++; }
      catch (e) { fatal = fatal || e; seen.delete(key); queue.unshift(job); }
      finally { active--; inflight.delete(job); }
      if (checkpoint && Date.now() - lastCk > 45000 && !pausing && !fatal) saveCk();
    }
  }
  try { await Promise.all([worker(), worker(), worker()]); }
  finally { clearInterval(timerOn); }
  if (fatal) { await saveCk(); const e = fatal; e.resumable = !!checkpoint; throw e; }
  if (checkpoint) await saveCk();
  report2();
  // bancos só citados por relações
  const relQ = []; for (const db of [...pages.values()].filter(p => p.kind === 'db')) for (const p of db.schema) if (p.type === 'relation' && p._ds && !dbByDs.has(p._ds)) relQ.push(p._ds);
  for (const ds of [...new Set(relQ)]) { try { await ensureDs(ds, null, { lite: true }); } catch (e) { report.errors.push('Banco relacionado: ' + napiErr(e)); } }
  if (files === true) { const r = await downloadNotionFiles([...pages.values()], { log }); report.filesFailed += r.failed; }
  else if (!files) stripNotionFileMarks([...pages.values()]);
  // ligações finais
  const all = [...pages.values()];
  const fixBlocks = (bs) => { for (const b of bs || []) { if (b.type === 'columns') for (const c of b.cols || []) fixBlocks(c.blocks); if (b.type === 'tabs') for (const t of b.tabs || []) fixBlocks(t.blocks); if (b.type === 'synced') fixBlocks(b.blocks); if (b.type === 'db' && b.nref) { const inf = dbInfo.get(b.nref); if (inf && !inf.inline) b.type = 'page'; if (!pages.has(b.pageId)) b.missing = true; delete b.nref; } } };
  for (const p of all) fixBlocks(p.blocks);
  for (const p of all) { const drop = (bs) => (bs || []).filter(b => !(b.missing)); p.blocks = drop(p.blocks); walkBlocks(p.blocks, b => { if (!keepIds) delete b.nid; if (b.type === 'columns') for (const c of b.cols) c.blocks = drop(c.blocks); }); }
  // blocos sincronizados
  const syncOrig = new Map();
  for (const p of all) walkBlocks(p.blocks, b => { if (b.type === 'synced' && b.nsync) syncOrig.set(b.nsync, { page: p.id, block: b.id }); });
  for (const p of all) walkBlocks(p.blocks, b => { if (b.type === 'synced') { const o = b.nsyncRef && syncOrig.get(b.nsyncRef); if (o) { b.ref = o; delete b.blocks; } delete b.nsyncRef; delete b.nsync; } });
  // relações e rollups
  const dbs = all.filter(p => p.kind === 'db');
  for (const db of dbs) for (const p of db.schema) {
    if (p.type === 'relation') {
      p.target = dbByDs.get(p._ds) || null;
      if (p._dualNid && p.target) { const t = pages.get(p.target); const back = t && t.schema.find(x => x.type === 'relation' && (x._nid === p._dualNid || x.name === p._dualNid) && x !== p); if (back) { p.dual = back.id; back.dual = p.id; } }
    }
  }
  for (const db of dbs) for (const p of db.schema) {
    if (p.type === 'rollup') { const rel = db.schema.find(x => x.type === 'relation' && (x._nid === p._relNid || x.name === p._relName)); p.rel = rel ? rel.id : null; const t = rel && pages.get(rel.target); const tp = t && t.schema.find(x => x._nid === p._targetNid || x.name === p._targetName); p.tprop = tp ? tp.id : null; }
  }
  for (const db of dbs) { for (const p of db.schema) for (const k of Object.keys(p)) if (k[0] === '_') delete p[k]; delete db._ds; delete db._placed; }
  // bancos que só vieram por relação: ficam dentro da página original, se ela veio
  let holder = null;
  for (const id of srcNeeded) {
    const db = pages.get(id); if (!db || db.parent) continue;
    if (db._anc && pages.has(db._anc) && db._anc !== id) { db.parent = db._anc; const par = pages.get(db._anc); if (!JSON.stringify(par.blocks).includes(id)) par.blocks.push(newBlock('db', { pageId: id })); continue; }
    if (!holder) { holder = { id: uid(), parent: into, kind: 'page', title: 'Bancos relacionados (importados)', icon: 'i:link_gray', blocks: [newBlock('text', { text: 'Bancos de dados que as relações apontam e que não estavam dentro das páginas importadas.' })], props: {}, createdAt: Date.now(), order: Date.now() + 1e6 }; pages.set(holder.id, holder); }
    db.parent = holder.id; holder.blocks.push(newBlock('db', { pageId: id }));
  }
  for (const p of pages.values()) { delete p._anc; delete p._root; p.updatedAt = Math.max(p.updatedAt || 0, Date.now()); if (!p.blocks) p.blocks = []; if (!p.props) p.props = {}; if (p.kind === 'db') normalizeDb(p); }
  log(`Pronto para salvar: ${pages.size} páginas (${NApi.calls} consultas ao Notion).`);
  const out = [...pages.values()];
  out.report = apiReport(report);
  out.missPages = missPages; out.rawReport = report;
  return out;
}
function notionFileJobs(pages) {
  const jobs = []; const seen = new Set();
  const walk = (o) => {
    if (!o || typeof o !== 'object' || seen.has(o)) return; seen.add(o);
    if (o._nf) for (const [key, m] of Object.entries(o._nf)) { const cur = o[key]; if (cur === '' || cur == null || (typeof cur === 'string' && cur.startsWith('u:') && /amazonaws|notion-static|secure\.notion|notionusercontent|file\.notion/.test(cur))) jobs.push({ obj: o, key, m }); }
    for (const [k, v] of Object.entries(o)) if (k !== '_nf' && v && typeof v === 'object') walk(v);
  };
  for (const p of pages) walk(p);
  return jobs;
}
function stripNotionFileMarks(pages) { const seen = new Set(); const walk = (o) => { if (!o || typeof o !== 'object' || seen.has(o)) return; seen.add(o); if (o._nf) { for (const [k, m] of Object.entries(o._nf)) if (o[k] === '' && k === 'icon') o[k] = 'u:' + m.u; delete o._nf; } for (const v of Object.values(o)) if (v && typeof v === 'object') walk(v); }; for (const p of pages) walk(p); }
async function freshNotionUrl(src) {
  const [kind, id, a, b] = String(src || '').split(':');
  const fu = (f) => f && ((f.file && f.file.url) || (f.custom_emoji && f.custom_emoji.url) || (f.external && f.external.url));
  if (kind === 'b') { const blk = await NApi.req('GET', 'blocks/' + id); const d = blk[blk.type] || {}; return fu(d) || fu(d.icon); }
  if (kind === 'pi' || kind === 'pc') { const p = await NApi.req('GET', 'pages/' + id); return fu(kind === 'pi' ? p.icon : p.cover); }
  if (kind === 'di' || kind === 'dc') { const d = await NApi.req('GET', 'databases/' + id); return fu(kind === 'di' ? d.icon : d.cover); }
  if (kind === 'p') { const j = await NApi.req('GET', 'pages/' + id + '/properties/' + a); const list = j.files || (j.results || []).flatMap(x => x.files || []); return fu(list[+b]); }
  return null;
}
async function downloadNotionFiles(pages, { log = () => { } } = {}) {
  const jobs = notionFileJobs(pages); let failed = 0, k = 0;
  if (jobs.length && Caps.assets) {
    log('Baixando ' + jobs.length + ' arquivos e imagens do Notion…');
    await pool(jobs, 3, async (j) => {
      let url = j.m.u, blob = null;
      try { blob = await NApi.file(url); }
      catch (e) { try { url = await freshNotionUrl(j.m.s); if (url) blob = await NApi.file(url); } catch (e2) { } }
      if (blob) { try { j.obj[j.key] = await uploadFile(new File([blob], j.m.n || 'arquivo', { type: blob.type || '' })); } catch (e) { failed++; } }
      else failed++;
      if (++k % 25 === 0) log('… ' + k + ' de ' + jobs.length);
    });
  } else failed = jobs.length;
  stripNotionFileMarks(pages);
  return { failed, total: jobs.length };
}
function apiReport(r) {
  const lines = [];
  for (const [what, n] of r.miss) lines.push(`${n}× ${what}`);
  if (r.linked) lines.push(`${r.linked} visualização(ões) vinculada(s) de banco de dados (a API do Notion não entrega bancos vinculados)`);
  if (r.forms) lines.push(`${r.forms} formulário(s): a visualização vem, mas as perguntas e regras do formulário não`);
  if (r.viewsMissing) lines.push(`${r.viewsMissing} banco(s) sem as visualizações (a integração não pôde ler as views); foi criada uma tabela`);
  if (r.noTemplates) lines.push('Modelos de banco de dados: não consegui listá-los por esta integração');
  if (r.filesFailed) lines.push(`${r.filesFailed} arquivo(s) ou imagem(ns) não puderam ser baixados`);
  if (r.filesSkipped) lines.push(`${r.filesSkipped} arquivo(s) ou imagem(ns) não foram baixados (opção desligada ou sem lugar para guardar)`);
  for (const e of r.errors.slice(0, 20)) lines.push('Erro: ' + e);
  const always = [
    'Comentários resolvidos (a API só entrega os que estão abertos)' + (r.comments ? '' : '; os abertos vêm só se você marcar “Comentários”'),
    'Ações dos botões e automações dos bancos de dados',
    'Configurações da página: largura total, texto pequeno, fonte e bloqueio',
    'Histórico de versões, permissões e status de verificação de páginas comuns',
    'Lembretes em datas e cores de fundo das linhas de tabelas simples'
  ];
  return { title: 'O que não veio pela API', lines, always };
}
