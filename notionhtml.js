/* ============================================================
   Importação do export do Notion em HTML (.zip).
   Diferente do Markdown & CSV, o HTML guarda cores, ícones, capas,
   colunas, cores das opções e, segundo a central de ajuda do Notion,
   os comentários. Cada banco vem só com a visualização atual.
   ============================================================ */
const NH_TYPE = [
  [/multi.?select|multipleselect/, 'multi_select'], [/status/, 'status'], [/select/, 'select'],
  [/created.?by|createdby/, 'created_by'], [/(last.?edited|updated).?by/, 'edited_by'],
  [/created.?(time|at)|createdat/, 'created_time'], [/(last.?edited|updated).?(time|at)|updatedat/, 'edited_time'],
  [/auto.?increment|unique.?id|typesid\b/, 'unique_id'], [/phone/, 'phone'], [/email/, 'email'], [/url|link\b/, 'url'],
  [/checkbox/, 'checkbox'], [/number/, 'number'], [/date/, 'date'], [/person|people|user/, 'person'],
  [/file/, 'files'], [/formula/, 'formula'], [/relation/, 'relation'], [/rollup/, 'rollup'],
  [/button/, 'button'], [/place|location/, 'place'], [/verification/, 'verification'], [/title/, 'title'], [/text/, 'text']
];
function nhType(cls) { cls = String(cls || '').toLowerCase(); for (const [re, t] of NH_TYPE) if (re.test(cls)) return t; return null; }
const nhColor = (cls) => { const m = /(?:select-value-color|status-value-color|status-dot-color|block-color|highlight)-([a-z_]+)/.exec(cls || ''); return m ? m[1] : ''; };

async function importNotionHtml(entries, { log = () => { }, progress = () => { }, deferUploads = false, keepIds = false } = {}) {
  const paths = [...entries.keys()].filter(p => /\.html?$/i.test(p) && !/(^|\/)index\.html$/i.test(p));
  const report = { comments: 0, commentHints: 0, formulas: new Set(), rollups: new Set(), relations: 0, dbs: 0, files: 0, filesFailed: 0, ambiguousDates: false, unknown: new Map(), views: 0 };
  const unk = (w) => report.unknown.set(w, (report.unknown.get(w) || 0) + 1);
  const items = new Map(); // key (sem .html) -> item
  const byHex = new Map();
  const hexOf = (key) => { const m = /([0-9a-f]{32})$/i.exec(baseOf(key)) || /\s([0-9a-f]{32})\b/i.exec(baseOf(key)); return m ? m[1].toLowerCase() : null; };
  const parser = new DOMParser();
  let k = 0;
  for (const p of paths) {
    const key = p.replace(/\.html?$/i, '');
    const doc = parser.parseFromString(await entries.get(p).text(), 'text/html');
    const art = doc.querySelector('article') || doc.body;
    const aid = nid(art.getAttribute('id') || '');
    const id = aid || hexOf(key) || uid();
    const it = { key, path: p, doc, art, id, title: ((art.querySelector('.page-title') || doc.querySelector('title') || {}).textContent || stripId(baseOf(key))).trim() };
    // para não estourar a memória em exports grandes, só guardamos o documento de quem tem banco de dados; o resto é lido de novo na hora de converter
    if (!art.querySelector('.collection-content')) { it.doc = null; it.art = null; }
    items.set(key, it); byHex.set(id, it);
    if (++k % 25 === 0) { log(`Lendo… ${k} de ${paths.length}`); progress('read', k, paths.length); }
  }
  log(`Encontrei ${items.size} páginas em HTML.`);
  const resolve = (href, fromPath) => {
    if (!href || /^(https?:|mailto:|data:|#)/i.test(href)) return null;
    const clean = decodeSafe(href.split('#')[0].split('?')[0]);
    const full = joinPath(dirOf(fromPath), clean).replace(/\.html?$/i, '');
    return items.get(full) || byHex.get(hexOf(full) || '') || null;
  };
  const assetOf = (src, fromPath) => { if (!src || /^(https?:|data:)/i.test(src)) return null; const full = joinPath(dirOf(fromPath), decodeSafe(src.split('?')[0])); return entries.get(full) || null; };
  const uploads = [];
  const want = (obj, key, entry, name) => { obj[key] = ''; uploads.push({ obj, key, entry, name }); };
  const iconOf = (el, it, obj, key) => {
    if (!el) return;
    const img = el.matches && el.matches('img') ? el : el.querySelector('img');
    if (img) { const src = img.getAttribute('src') || ''; const m = /notion\.(?:so|com)\/icons\/([a-z0-9-]+_[a-z]+)\.svg/i.exec(src); if (m) { obj[key] = 'n:' + m[1]; return; } const a = assetOf(src, it.path); if (a) { want(obj, key, a, 'icone'); return; } if (/^https?:/.test(src)) { obj[key] = 'u:' + src; return; } }
    const t = (el.textContent || '').trim(); if (t && t.length <= 8) obj[key] = t;
  };

  /* -------- texto -------- */
  const inline = (node, it) => {
    let s = '';
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { s += esc(n.nodeValue); continue; }
      if (n.nodeType !== 1) continue;
      const tag = n.tagName.toLowerCase(), cls = n.getAttribute('class') || '';
      if (/notion-text-equation-token|katex/.test(cls) && !/katex-display/.test(cls)) { const an = n.querySelector('annotation'); s += `<span class="ieq" data-tex="${esc(an ? an.textContent : n.textContent)}"></span>`; continue; }
      if (tag === 'br') { s += '<br>'; continue; }
      if (tag === 'style' || tag === 'script' || tag === 'svg') continue;
      if (tag === 'img') { const alt = n.getAttribute('alt'); if (alt && /\p{Extended_Pictographic}/u.test(alt)) s += esc(alt); continue; }
      if (/\buser\b/.test(cls)) { s += `<span class="muser">@${esc(n.textContent.trim().replace(/^@/, ''))}</span>`; continue; }
      if (tag === 'time') { s += `<span class="mdate">${esc(n.textContent.trim())}</span>`; continue; }
      const inner = inline(n, it);
      if (tag === 'strong' || tag === 'b') s += `<b>${inner}</b>`;
      else if (tag === 'em' || tag === 'i') s += `<i>${inner}</i>`;
      else if (tag === 'del' || tag === 's') s += `<s>${inner}</s>`;
      else if (tag === 'u') s += `<u>${inner}</u>`;
      else if (tag === 'code') s += `<code>${inner}</code>`;
      else if (tag === 'mark' || (tag === 'span' && /highlight-|block-color-/.test(cls))) { const c = colorCls(nhColor(cls)); s += c ? `<span class="${c.startsWith('bg-') ? c : 'c-' + c}">${inner}</span>` : inner; }
      else if (tag === 'a') {
        const href = n.getAttribute('href') || '';
        const tgt = resolve(href, it.path);
        if (tgt) s += `<a href="#p-${tgt.id}" class="ilink">${inner || esc(tgt.title)}</a>`;
        else if (/^(https?:|mailto:)/i.test(href)) { const id = /notion\.(so|com|site)\//.test(href) ? nid(href) : null; s += id ? `<a href="#p-${id}" class="ilink">${inner}</a>` : `<a href="${esc(href)}">${inner}</a>`; }
        else s += inner;
      } else if (tag === 'span' && /text-decoration:\s*underline/.test(n.getAttribute('style') || '')) s += `<u>${inner}</u>`;
      else s += inner;
    }
    return s;
  };
  const blockColor = (el) => { const c = colorCls(nhColor(el.getAttribute && el.getAttribute('class'))); return c || ''; };
  const isBlockEl = (n) => n.nodeType === 1 && /^(p|h1|h2|h3|h4|ul|ol|div|figure|blockquote|pre|hr|table|details|nav)$/i.test(n.tagName);

  /* -------- blocos -------- */
  function conv(nodes, it, ind, ctx) {
    const out = [];
    const push = (b, el) => { const c = el && blockColor(el); if (c && !b.color) b.color = c; if (el && el.id) b.nid = nid(el.id); out.push(b); return b; };
    const textAndKids = (el, kidSel) => {
      const tmp = el.cloneNode(true); const kids = [];
      for (const ch of [...tmp.children]) if (ch.matches(kidSel)) { kids.push(ch); ch.remove(); }
      return { html: inline(tmp, it).trim(), kids };
    };
    for (const el of nodes) {
      if (el.nodeType === 3) { const t = el.nodeValue.trim(); if (t) out.push(newBlock('text', { indent: ind, text: esc(t) })); continue; }
      if (el.nodeType !== 1) continue;
      const tag = el.tagName.toLowerCase(), cls = el.getAttribute('class') || '';
      if (/comment|discussion/i.test(cls)) { ctx.commentEls.push(el); continue; }
      if (tag === 'p') { const t = inline(el, it).trim(); if (t || out.length) push(newBlock('text', { indent: ind, text: t }), el); continue; }
      if (/^h[1-4]$/.test(tag)) { if (/page-title/.test(cls)) continue; push(newBlock(tag, { indent: ind, text: inline(el, it).trim() }), el); continue; }
      if (tag === 'hr') { push(newBlock('divider', { indent: ind }), el); continue; }
      if (tag === 'nav' && /table_of_contents|table-of-contents/.test(cls)) { push(newBlock('toc', { indent: ind }), el); continue; }
      if (tag === 'pre') { const code = el.querySelector('code'); const lang = ((code && code.className.match(/language-([\w+#-]+)/)) || [])[1]; push(newBlock('code', { indent: ind, text: (code || el).textContent, lang: napiLangSafe(lang) }), el); continue; }
      if (tag === 'blockquote') { const { html, kids } = textAndKids(el, 'p,ul,ol,div,figure,blockquote,pre,details,table,h1,h2,h3'); push(newBlock('quote', { indent: ind, text: html || (kids[0] ? inline(kids.shift(), it) : '') }), el); out.push(...conv(kids, it, ind + 1, ctx)); continue; }
      if (tag === 'details') { out.push(...toggleOf(el, ind)); continue; }
      if (tag === 'ul' || tag === 'ol') {
        for (const li of el.children) {
          if (li.tagName.toLowerCase() !== 'li') continue;
          if (/toggle/.test(cls) || li.querySelector(':scope > details')) { const d = li.querySelector(':scope > details'); if (d) { const bs = toggleOf(d, ind); if (bs[0]) { const c = blockColor(el); if (c) bs[0].color = c; if (el.id) bs[0].nid = nid(el.id); } out.push(...bs); } continue; }
          if (/to-do-list/.test(cls)) {
            const box = li.querySelector('.checkbox'); const span = li.querySelector(':scope > span') || li;
            const kidsEl = li.querySelector(':scope > .indented');
            const tmp = span.cloneNode(true); for (const x of tmp.querySelectorAll('.indented,.checkbox')) x.remove();
            push(newBlock('todo', { indent: ind, checked: !!(box && /checkbox-on/.test(box.className)), text: inline(tmp, it).trim() }), el);
            if (kidsEl) out.push(...conv([...kidsEl.childNodes], it, ind + 1, ctx));
            continue;
          }
          const { html, kids } = textAndKids(li, 'ul,ol,div.indented,details,figure,pre,blockquote,table,p');
          push(newBlock(tag === 'ol' ? 'number' : 'bullet', { indent: ind, text: html }), el);
          const flat = []; for (const kd of kids) { if (kd.matches('div.indented')) flat.push(...kd.childNodes); else flat.push(kd); }
          out.push(...conv(flat, it, ind + 1, ctx));
        }
        continue;
      }
      if (tag === 'figure') {
        if (/callout/.test(cls)) {
          const parts = [...el.children]; const iconDiv = parts.length > 1 ? parts[0] : null; const body = parts.length > 1 ? parts[1] : parts[0];
          const b = push(newBlock('callout', { indent: ind, icon: '', text: '' }), el); iconOf(iconDiv, it, b, 'icon'); if (!b.icon && !iconDiv) b.icon = '💡';
          if (body) { const blocks = [...body.childNodes]; const firstBlock = blocks.findIndex(isBlockEl); if (firstBlock < 0) b.text = inline(body, it).trim(); else { const before = document.createElement('div'); for (const n of blocks.slice(0, firstBlock)) before.append(n.cloneNode(true)); b.text = inline(before, it).trim(); let rest = blocks.slice(firstBlock); if (!b.text && rest[0] && rest[0].tagName === 'P') { b.text = inline(rest[0], it).trim(); rest = rest.slice(1); } out.push(...conv(rest, it, ind + 1, ctx)); } }
          continue;
        }
        if (/equation/.test(cls)) { const an = el.querySelector('annotation'); push(newBlock('equation', { indent: ind, text: an ? an.textContent.trim() : el.textContent.trim() }), el); continue; }
        if (/link-to-page/.test(cls)) { const a = el.querySelector('a'); const tgt = a && resolve(a.getAttribute('href'), it.path); if (tgt) { ctx.links.push(tgt); push(newBlock('link', { indent: ind, pageId: tgt.id, nkey: tgt.key }), el); } else if (a) { const id = nid(a.getAttribute('href')); if (id) push(newBlock('link', { indent: ind, pageId: id }), el); } continue; }
        const img = el.querySelector('img:not(.bookmark-image):not(.bookmark-icon)');
        const cap = el.querySelector('figcaption'); const capHtml = cap ? inline(cap, it).trim() : '';
        if (/image/.test(cls) || (img && !el.querySelector('a.bookmark'))) {
          const src = img ? img.getAttribute('src') : ''; const b = push(newBlock('image', { indent: ind, text: capHtml }), el);
          const a = assetOf(src, it.path); if (a) want(b, 'url', a, baseOf(decodeSafe(src))); else if (/^https?:/.test(src || '')) b.url = src;
          const w = img && /width:\s*(\d+)px/.exec(img.getAttribute('style') || ''); if (w) b.width = +w[1];
          continue;
        }
        const bm = el.querySelector('a.bookmark');
        if (bm) { push(newBlock('bookmark', { indent: ind, url: bm.getAttribute('href') || '', text: capHtml || esc(((el.querySelector('.bookmark-title') || {}).textContent || '').trim()) }), el); continue; }
        const src = el.querySelector('.source a, a, video, audio, iframe');
        if (src) {
          const href = src.getAttribute('href') || src.getAttribute('src') || '';
          const a = assetOf(href, it.path);
          if (a) { const name = baseOf(decodeSafe(href)); const kind = /\.pdf$/i.test(name) ? 'PDF' : /\.(mp4|mov|webm|m4v)$/i.test(name) ? 'Vídeo' : /\.(mp3|wav|m4a|ogg)$/i.test(name) ? 'Áudio' : 'Arquivo'; const b = push(newBlock('file', { indent: ind, kind, text: esc(name) }), el); want(b, 'url', a, name); }
          else if (/^https?:/.test(href)) push(newBlock('bookmark', { indent: ind, url: href, kind: src.tagName === 'IFRAME' || /embed/.test(cls) ? 'Incorporado' : '', text: capHtml }), el);
          continue;
        }
        const t = inline(el, it).trim(); if (t) push(newBlock('text', { indent: ind, text: t }), el);
        continue;
      }
      if (tag === 'table' && /simple-table/.test(cls)) {
        const rows = []; let header = false, headerCol = false;
        for (const tr of el.querySelectorAll('tr')) { const cells = [...tr.children].map(td => inline(td, it).trim()); if (tr.parentElement.tagName === 'THEAD') header = true; if (tr.firstElementChild && /simple-table-header/.test(tr.firstElementChild.className) && tr.parentElement.tagName !== 'THEAD') headerCol = true; rows.push(cells); }
        const w = Math.max(1, ...rows.map(r => r.length)); for (const r of rows) while (r.length < w) r.push('');
        if (rows.length) push(newBlock('table', { indent: ind, rows, header, headerCol }), el);
        continue;
      }
      if ((tag === 'div' || tag === 'table') && /collection-content/.test(cls)) { const db = ctx.inlineDb(el); if (db) push(newBlock('db', { indent: ind, pageId: db.id }), el); continue; }
      if (tag === 'div' && /column-list/.test(cls)) {
        const cols = [...el.children].filter(c => /column/.test(c.className)).map(c => { const w = /width:\s*([\d.]+)%/.exec(c.getAttribute('style') || ''); return { ratio: w ? +w[1] / 100 : undefined, blocks: conv([...c.childNodes], it, 0, ctx) }; });
        if (cols.length > 1) push(newBlock('columns', { indent: ind, cols }), el); else if (cols.length) out.push(...cols[0].blocks.map(x => Object.assign(x, { indent: (x.indent || 0) + ind })));
        continue;
      }
      if (tag === 'div' && /indented/.test(cls)) { out.push(...conv([...el.childNodes], it, ind + 1, ctx)); continue; }
      if (tag === 'style' || tag === 'script') continue;
      // qualquer outra coisa: desce nos filhos ou vira texto
      if ([...el.children].some(isBlockEl)) out.push(...conv([...el.childNodes], it, ind, ctx));
      else { const t = inline(el, it).trim(); if (t) { push(newBlock('text', { indent: ind, text: t }), el); if (tag !== 'span' && tag !== 'div') unk('<' + tag + '>'); } }
    }
    return out;
    function toggleOf(d, ind) {
      const sum = d.querySelector(':scope > summary');
      const res = [];
      let heading;
      const hd = sum && sum.querySelector('h1,h2,h3,h4');
      if (hd) heading = hd.tagName.toLowerCase();
      else if (sum) { const fs = /font-size:\s*([\d.]+)em/.exec(sum.getAttribute('style') || ''); if (fs) heading = +fs[1] >= 1.8 ? 'h1' : +fs[1] >= 1.4 ? 'h2' : +fs[1] >= 1.2 ? 'h3' : undefined; }
      const b = newBlock('toggle', { indent: ind, text: sum ? inline(hd || sum, it).trim() : '', open: false }); if (heading) b.heading = heading;
      const c = blockColor(d); if (c) b.color = c; if (d.id) b.nid = nid(d.id);
      res.push(b);
      res.push(...conv([...d.childNodes].filter(n => n !== sum), it, ind + 1, ctx));
      return res;
    }
  }
  function napiLangSafe(l) { l = String(l || '').toLowerCase().replace(/_/g, ' '); return typeof napiLang === 'function' ? napiLang(l) : (CODE_LANGS.includes(l) ? l : 'texto simples'); }

  /* -------- bancos de dados -------- */
  const dbs = new Map(); // item.id -> {db, props:Map name->{type, colors, vals}, rowKeys}
  const dbOf = (it) => dbs.get(it.id);
  function readCollection(tableEl, it, db) {
    const info = dbs.get(db.id);
    const ths = [...tableEl.querySelectorAll('thead th')];
    const cols = ths.map(th => { const svg = th.querySelector('svg'); const name = th.textContent.trim(); return { name, type: nhType(svg && (svg.getAttribute('class') || '')) || null }; });
    info.order = cols.map(c => c.name);
    for (const c of cols) { const pp = info.prop(c.name); if (c.type && !pp.type) pp.type = c.type; }
    let n = 0;
    for (const tr of tableEl.querySelectorAll('tbody tr')) {
      const tds = [...tr.children];
      const titleTd = tds.find(td => /cell-title/.test(td.className)) || tds[0];
      const a = titleTd && titleTd.querySelector('a');
      let row = a && resolve(a.getAttribute('href'), it.path);
      const rid = row ? row.id : (nid(tr.id) || uid());
      const rec = info.rows.get(rid) || { id: rid, parent: db.id, kind: 'page', title: (titleTd ? titleTd.textContent : '').trim(), props: {}, blocks: [], order: n, createdAt: Date.now() };
      rec.order = n++;
      if (row) row.rowOf = db.id;
      tds.forEach((td, i) => { const c = cols[i]; if (!c || td === titleTd) return; info.cells.push({ row: rec, name: c.name, td, from: it.path, weak: true }); });
      info.rows.set(rid, rec);
    }
  }
  function newDb(it, title, parentId, elId) {
    const db = { id: it ? it.id : (nid(elId || '') || uid()), kind: 'db', parent: parentId, title, icon: '', props: {}, blocks: [], schema: [], views: [], createdAt: Date.now(), order: Date.now() + dbs.size };
    const props = new Map();
    const info = { db, props, rows: new Map(), cells: [], order: [], prop(name) { if (!props.has(name)) props.set(name, { name, type: null, colors: new Map(), vals: [] }); return props.get(name); } };
    dbs.set(db.id, info); report.dbs++;
    return db;
  }

  /* -------- páginas -------- */
  const out = new Map();
  let ord = Date.now();
  // 1) bancos de página inteira (o arquivo é só a tabela)
  for (const it of items.values()) {
    if (!it.art) continue;
    const body = it.art.querySelector('.page-body');
    const coll = it.art.querySelector(':scope > table.collection-content, :scope > .collection-content, :scope > .page-body > table.collection-content, :scope > .page-body > .collection-content');
    const bodyBlocks = body ? [...body.children].filter(c => !/collection-content/.test(c.className)) : [];
    if (coll && !bodyBlocks.length) { it.isDb = true; const db = newDb(it, it.title, null); iconOf(it.art.querySelector('.page-header-icon'), it, db, 'icon'); const table = coll.matches('table') ? coll : coll.querySelector('table'); if (table) readCollection(table, it, db); }
  }
  // 1b) bancos dentro de páginas (criados antes, para os itens saberem de quem são)
  for (const it of items.values()) {
    if (it.isDb) continue; it.inlineDbs = new Map(); if (!it.art) continue;
    const body = it.art.querySelector('.page-body'); if (!body) continue;
    for (const el of body.querySelectorAll('.collection-content')) {
      if (el.parentElement && el.parentElement.closest('.collection-content')) continue;
      const t = el.querySelector('.collection-title'); const table = el.matches('table') ? el : el.querySelector('table');
      const db = newDb(null, (t ? t.textContent : 'Banco de dados').trim(), it.id, el.getAttribute('id') || (el.closest('[id]') && el.closest('[id]').getAttribute('id')));
      if (table) readCollection(table, it, db);
      it.inlineDbs.set(el, db);
    }
  }
  // 2) pai de cada página pela pasta
  for (const it of items.values()) { const d = dirOf(it.key); const par = items.get(d) || (hexOf(d) && byHex.get(hexOf(d))); it.parentItem = par && par !== it ? par : null; }
  for (const it of items.values()) if (it.isDb) { const info = dbOf(it); if (info && it.parentItem) info.db.parent = it.parentItem.isDb ? null : it.parentItem.id; }
  // 3) conteúdo e propriedades
  let done = 0;
  for (const it of items.values()) {
    if (it.isDb) continue;
    if (!it.art) { it.doc = parser.parseFromString(await entries.get(it.path).text(), 'text/html'); it.art = it.doc.querySelector('article') || it.doc.body; }
    const parentDb = it.parentItem && it.parentItem.isDb ? dbOf(it.parentItem) : (it.rowOf ? dbs.get(it.rowOf) : null);
    const rec = parentDb && parentDb.rows.get(it.id) || { id: it.id, kind: 'page', props: {}, blocks: [], createdAt: Date.now() };
    rec.title = it.title; rec.order = rec.order != null ? rec.order : ord++;
    { const ac = it.art.className || ''; if (/\bserif\b/.test(ac)) rec.font = 'serif'; else if (/\bmono\b/.test(ac)) rec.font = 'mono'; if (/full-width|page-full/.test(ac)) rec.full = true; if (/small-text|page-small/.test(ac)) rec.small = true; }
    rec.parent = parentDb ? parentDb.db.id : (it.parentItem ? it.parentItem.id : null);
    iconOf(it.art.querySelector('.page-header-icon'), it, rec, 'icon');
    const cover = it.art.querySelector('img.page-cover-image');
    if (cover) { const src = cover.getAttribute('src') || ''; const a = assetOf(src, it.path); if (a) want(rec, 'cover', a, 'capa'); else if (/^https?:/.test(src)) rec.cover = src; const pos = /object-position:\s*center\s*([\d.]+)%/.exec(cover.getAttribute('style') || ''); if (pos) rec.coverY = +pos[1]; }
    const ctx = { links: [], commentEls: [], inlineDb: (el) => it.inlineDbs.get(el) || (el.closest('.collection-content') && it.inlineDbs.get(el.closest('.collection-content'))) };
    const desc = it.art.querySelector('.page-description');
    const body = it.art.querySelector('.page-body');
    rec.blocks = (desc && desc.textContent.trim() ? [newBlock('text', { text: inline(desc, it).trim() })] : []).concat(body ? conv([...body.childNodes], it, 0, ctx) : []);
    // propriedades (página de item de banco)
    const propRows = it.art.querySelectorAll('table.properties tr');
    if (propRows.length) {
      let info = parentDb;
      if (!info && it.parentItem) info = null;
      for (const tr of propRows) {
        const th = tr.querySelector('th'), td = tr.querySelector('td'); if (!th || !td) continue;
        const name = th.textContent.trim(); const type = nhType(tr.className) || nhType((th.querySelector('svg') || { getAttribute: () => '' }).getAttribute('class'));
        if (info) { const pp = info.prop(name); if (type) pp.type = type; info.cells.push({ row: rec, name, td, from: it.path }); }
        else { rec.blocks.unshift(newBlock('text', { text: '<b>' + esc(name) + ':</b> ' + inline(td, it).trim() })); }
      }
    }
    // comentários
    const cEls = [...ctx.commentEls, ...it.art.querySelectorAll(':scope > header [class*="comment"], :scope > header [class*="discussion"]')];
    for (const ce of new Set(cEls)) readComments(ce, rec);
    if (!report.commentHints && it.art.querySelector('[class*="comment"],[class*="discussion"]')) report.commentHints++;
    // páginas filhas: vínculos para dentro viram blocos de página
    for (const b of rec.blocks) if (b.type === 'link' && b.nkey) { const tgt = items.get(b.nkey); if (tgt && tgt.parentItem === it) b.type = 'page'; delete b.nkey; }
    walkBlocks(rec.blocks, b => { delete b.nkey; });
    out.set(rec.id, rec);
    if (parentDb) parentDb.rows.set(rec.id, rec);
    if (!dbs.has(it.id) && !(it.inlineDbs && it.inlineDbs.size)) { it.doc = null; it.art = null; }
    if (++done % 25 === 0) { log(`Convertendo… ${done}`); progress('conv', done, items.size); }
  }
  // páginas sem pasta-mãe: se alguma página aponta para ela como subpágina, ela mora lá
  { const linkedFrom = new Map();
    for (const rec of out.values()) walkBlocks(rec.blocks, b => { if ((b.type === 'link' || b.type === 'page') && b.pageId && b.pageId !== rec.id && !linkedFrom.has(b.pageId)) linkedFrom.set(b.pageId, { rec, b }); });
    const isAnc = (a, id) => { for (let x = out.get(a), i = 0; x && i < 200; x = out.get(x.parent), i++) if (x.id === id) return true; return false; };
    for (const rec of out.values()) { if (rec.parent) continue; const l = linkedFrom.get(rec.id); if (l && !isAnc(l.rec.id, rec.id)) { rec.parent = l.rec.id; l.b.type = 'page'; } } }
  function readComments(el, rec) {
    const items2 = el.querySelectorAll('[class*="comment"]:not([class*="comments"])');
    const list = items2.length ? [...items2] : [el];
    const anchorEl = el.closest('[id]'); const anchorNid = anchorEl && anchorEl.tagName !== 'ARTICLE' ? nid(anchorEl.id) : null;
    const th = { id: uid(8), anchor: undefined, _anchorNid: anchorNid, resolved: /resolved/i.test(el.className), at: Date.now(), items: [] };
    for (const c of list) {
      const who = c.querySelector('[class*="author"],[class*="user"],[class*="name"]'); const when = c.querySelector('time');
      const body = c.querySelector('[class*="content"],[class*="body"],[class*="text"]') || c;
      const text = (body.textContent || '').replace(who ? who.textContent : '', '').replace(when ? when.textContent : '', '').trim();
      if (!text) continue;
      th.items.push({ id: uid(8), text, at: (when && Date.parse(when.getAttribute('datetime') || when.textContent.replace(/^@/, ''))) || Date.now(), by: who ? who.textContent.trim() : 'Notion' });
    }
    if (th.items.length) { (rec.comments || (rec.comments = [])).push(th); report.comments++; }
  }
  // 4) montar os bancos: tipos, opções com cores e valores
  for (const info of dbs.values()) {
    const db = info.db; const used = new Set(['title']);
    const names = [...new Set([...info.order, ...info.props.keys()])];
    const titleName = info.order[0];
    const schema = [{ id: 'title', name: titleName || 'Nome', type: 'title' }];
    for (const name of names) {
      if (name === titleName) { schema[0].name = name; continue; }
      const pp = info.props.get(name) || info.prop(name);
      const cells = info.cells.filter(c => c.name === name);
      // células da página do item valem mais que as da tabela
      const strong = new Set(cells.filter(c => !c.weak).map(c => c.row.id));
      const use = cells.filter(c => !c.weak || !strong.has(c.row.id));
      let type = pp.type || 'text';
      if (type === 'title') { schema[0].name = name; for (const c of use) if (!c.row.title) c.row.title = c.td.textContent.trim(); continue; }
      if (type === 'formula') report.formulas.add(db.title + ' → ' + name);
      if (type === 'rollup') report.rollups.add(db.title + ' → ' + name);
      const p = { id: propIdFor(name, used), name, type: NTYPE[type] || type };
      if (type === 'verification') p.type = 'text';
      const vals = use.map(c => ({ c, v: cellVal(type, c.td, c.from, p, c.row) }));
      if (type === 'formula' || type === 'rollup') { const ne = vals.filter(x => x.v !== undefined && x.v !== ''); p.type = ne.length && ne.every(x => typeof x.v === 'number') ? 'number' : ne.length && ne.every(x => x.v && x.v.s) ? 'date' : ne.length && ne.every(x => typeof x.v === 'boolean') ? 'checkbox' : 'text'; p.desc = 'Era ' + (type === 'formula' ? 'uma fórmula' : 'um rollup') + ' no Notion; o export em HTML só traz o valor.'; if (p.type === 'text') for (const x of vals) if (x.v != null && typeof x.v !== 'string') x.v = String(x.v.s || x.v); }
      if (p.type === 'select' || p.type === 'multi_select' || p.type === 'status') { const seen = new Map(); for (const c of use) for (const s of c.td.querySelectorAll('.selected-value, .status-value, [class*="select-value-color"]')) { const n = s.textContent.trim(); if (n && !seen.has(n)) seen.set(n, nhColor(s.className) || 'default'); } for (const x of vals) for (const n of [].concat(x.v || [])) if (!seen.has(n)) seen.set(n, 'default'); p.options = [...seen].map(([name, color]) => ({ name, color: color.replace(/_background$/, '') })); if (p.type === 'status') for (const o of p.options) o.group = guessStatusGroup(o.name); }
      if (p.type === 'relation') report.relations++;
      if (p.type === 'number' && vals.some(x => x.c.td.textContent.includes('%'))) { p.format = 'percent'; for (const x of vals) if (typeof x.v === 'number' && x.c.td.textContent.includes('%')) x.v = x.v / 100; }
      if (p.type === 'number' && vals.some(x => /R\$/.test(x.c.td.textContent))) p.format = 'real';
      if (p.type === 'unique_id') { const pre = vals.map(x => /^([A-Za-z]+)-/.exec(x.c.td.textContent.trim())).find(Boolean); if (pre) p.prefix = pre[1]; p.next = 1 + Math.max(0, ...vals.map(x => +x.v || 0)); }
      for (const x of vals) {
        if (p.type === 'created_time') { if (x.v && x.v.s) x.c.row.createdAt = Date.parse(x.v.s) || x.c.row.createdAt; continue; }
        if (p.type === 'edited_time') continue;
        if (x.v !== undefined && x.v !== '' && !(Array.isArray(x.v) && !x.v.length)) x.c.row.props[p.id] = x.v;
      }
      schema.push(p);
    }
    db.schema = schema;
    // relações: o banco alvo é o banco onde estão as páginas ligadas
    for (const p of schema) if (p.type === 'relation') { const cnt = new Map(); for (const r of info.rows.values()) for (const id of r.props[p.id] || []) { const tr = byHex.get(id); const t = tr && tr.parentItem && tr.parentItem.isDb ? tr.parentItem.id : (out.get(id) && out.get(id).parent); if (t) cnt.set(t, (cnt.get(t) || 0) + 1); } p.target = [...cnt].sort((a, b) => b[1] - a[1]).map(x => x[0])[0] || null; }
    const v = newViewObj('table', db, 'Tabela'); v.show = schema.filter(p => p.type === 'title' || info.order.includes(p.name)).sort((a, b) => info.order.indexOf(a.name) - info.order.indexOf(b.name)).map(p => p.id); if (!v.show.length) v.show = schema.map(p => p.id);
    db.views = [v]; report.views++;
    normalizeDb(db);
    out.set(db.id, db);
    for (const r of info.rows.values()) { r.parent = db.id; if (!out.has(r.id)) out.set(r.id, r); }
  }
  function cellVal(type, td, from, p, row) {
    const txt = td.textContent.replace(/\s+/g, ' ').trim();
    switch (type) {
      case 'checkbox': { const b = td.querySelector('.checkbox'); return b ? /checkbox-on/.test(b.className) : /^(yes|sim|true|✓|☑)$/i.test(txt); }
      case 'select': case 'status': { const s = td.querySelector('.selected-value, .status-value'); return (s ? s.textContent : txt).trim() || undefined; }
      case 'multi_select': { const ss = [...td.querySelectorAll('.selected-value')]; return ss.length ? ss.map(s => s.textContent.trim()) : txt ? txt.split(/\s*,\s*/) : []; }
      case 'number': case 'unique_id': { const m = txt.replace(/^[A-Za-z]+-/, ''); const n = parseNum(m.replace(/[^\d.,-]/g, '')); return n == null ? undefined : n; }
      case 'date': case 'created_time': case 'edited_time': { const t = (td.querySelector('time') || td).textContent.replace(/@/g, '').trim(); if (!t) return undefined; const v = parseDateRange(t, true); if (v && /^\d{1,2}\/\d{1,2}\/\d{4}/.test(t)) { const m = /^(\d{1,2})\/(\d{1,2})/.exec(t); if (+m[1] <= 12 && +m[2] <= 12) report.ambiguousDates = true; } return v || undefined; }
      case 'person': case 'created_by': case 'edited_by': { const us = [...td.querySelectorAll('.user')]; return us.length ? us.map(u => u.textContent.trim()) : txt ? txt.split(/\s*,\s*/) : []; }
      case 'files': { const as = [...td.querySelectorAll('a')]; return as.map(a => { const href = a.getAttribute('href') || ''; const o = { name: a.textContent.trim() || baseOf(decodeSafe(href)), url: /^https?:/.test(href) ? href : '' }; const ent = assetOf(href, from); if (ent) want(o, 'url', ent, o.name); return o; }); }
      case 'relation': { return [...td.querySelectorAll('a')].map(a => { const t = resolve(a.getAttribute('href'), from); return t ? t.id : nid(a.getAttribute('href')); }).filter(Boolean); }
      case 'url': case 'email': case 'phone': case 'phone_number': { const a = td.querySelector('a'); const v = a ? (a.getAttribute('href') || '').replace(/^(mailto:|tel:)/, '') || a.textContent : txt; return v.trim() || undefined; }
      case 'formula': case 'rollup': { if (!txt) { const b = td.querySelector('.checkbox'); return b ? /checkbox-on/.test(b.className) : undefined; } const n = /^-?[\d.,]+%?$/.test(txt) ? parseNum(txt.replace('%', '')) : null; if (n != null) return n; const d = /^\d{4}|^[A-Z][a-z]+ \d{1,2}, \d{4}|^\d{1,2}\/\d{1,2}\/\d{4}/.test(txt) ? parseDateRange(txt.replace(/@/g, ''), true) : null; return d || txt; }
      case 'text': return inline(td, { path: from }).trim() || undefined;
      default: return txt || undefined;
    }
  }
  // 5) comentários de bloco: ligar ao bloco certo
  for (const rec of out.values()) for (const d of rec.comments || []) { if (d._anchorNid) { let bid = null; walkBlocks(rec.blocks, b => { if (b.nid === d._anchorNid) { bid = b.id; return false; } }); if (bid) d.anchor = 'b:' + bid; } delete d._anchorNid; }
  if (!keepIds) for (const rec of out.values()) walkBlocks(rec.blocks, b => { delete b.nid; });
  // 6) arquivos e imagens
  if (uploads.length && deferUploads) { /* quem chamou decide o que enviar */ }
  else if (uploads.length) {
    if (!Caps.assets) { log('Aqui não dá para guardar imagens; elas ficam como espaço reservado.'); report.filesSkipped = uploads.length; }
    else {
      log(`Enviando ${uploads.length} imagens e arquivos…`); let n = 0;
      await pool(uploads, 3, async (u) => { try { const blob = await u.entry.blob(); u.obj[u.key] = await uploadFile(new File([blob], u.name || 'arquivo', { type: blob.type || nhMime(u.name) })); report.files++; } catch (e) { report.filesFailed++; } if (++n % 20 === 0) log(`… ${n} de ${uploads.length}`); progress('up', n, uploads.length); });
    }
  }
  const pages = [...out.values()].map(p => Object.assign({ icon: '', cover: '', props: {}, blocks: [], createdAt: Date.now() }, p, { updatedAt: Date.now() }));
  pages.report = htmlReport(report);
  if (deferUploads) pages.pendingUploads = uploads;
  pages.rawReport = report;
  log(`Pronto para salvar: ${pages.length} páginas.`);
  return pages;
}
function nhMime(n) { const e = String(n || '').split('.').pop().toLowerCase(); return { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', pdf: 'application/pdf', mp4: 'video/mp4', mp3: 'audio/mpeg' }[e] || ''; }
function htmlReport(r) {
  const lines = [];
  if (r.dbs) lines.push(`${r.dbs} banco(s) de dados vieram só com a visualização que estava aberta ao exportar (recriada como tabela; filtros, ordenação, grupos e as outras visualizações não vêm no export)`);
  if (r.formulas.size) lines.push(`Fórmulas sem a expressão, só com o valor fixo: ${[...r.formulas].slice(0, 12).join('; ')}${r.formulas.size > 12 ? '…' : ''}`);
  if (r.rollups.size) lines.push(`Rollups sem a configuração, só com o valor fixo: ${[...r.rollups].slice(0, 12).join('; ')}${r.rollups.size > 12 ? '…' : ''}`);
  if (r.relations) lines.push(`${r.relations} relação(ões): os vínculos vieram, mas não dá para saber se eram de mão dupla`);
  if (r.ambiguousDates) lines.push('Algumas datas como 03/04/2024 eram ambíguas; li como dia/mês. Confira uma delas');
  if (r.commentHints && !r.comments) lines.push('O arquivo parece ter comentários, mas não reconheci o formato. Me mande um exemplo para eu ajustar');
  if (r.filesFailed) lines.push(`${r.filesFailed} arquivo(s) não puderam ser enviados`);
  if (r.filesSkipped) lines.push(`${r.filesSkipped} imagem(ns) e arquivo(s) ficaram de fora (sem lugar para guardar aqui)`);
  for (const [w, n] of r.unknown) lines.push(`${n}× elemento ${w} não reconhecido (virou texto)`);
  return {
    title: 'O que não veio no export em HTML', lines, always: [
      'Formulários (o Notion não exporta formulários)',
      'Modelos de banco de dados, botões e automações',
      'Visualizações vinculadas de outros bancos (aparecem só como tabela, quando aparecem)',
      'Blocos sincronizados viram cópias comuns',
      'Configurações da página (largura total, texto pequeno, fonte, bloqueio), histórico de versões, permissões e verificação',
      'Ícones do Notion que não vierem como imagem no arquivo'
    ]
  };
}

/* ============================================================
   Importação completa: API (estrutura) + export (o que a API não dá).
   A API manda: tipos, fórmulas, relações, visualizações, modelos.
   O export completa: comentários resolvidos, blocos que a API não
   entrega, páginas que a integração não alcançou, imagens que falharam,
   fonte/largura da página e conteúdo de itens além do limite.
   ============================================================ */
async function mergeNotionSources(apiPages, zipPages, { log = () => { } } = {}) {
  const byId = new Map(apiPages.map(p => [p.id, p]));
  const out = apiPages.slice();
  const st = { added: 0, content: 0, comments: 0, blocks: 0, media: 0, icons: 0, settings: 0, linked: 0 };
  const zById = new Map(zipPages.map(p => [p.id, p]));
  const pend = zipPages.pendingUploads || [];
  const pendOf = (obj, key) => pend.find(u => u.obj === obj && u.key === key);
  const extra = [];
  const take = (a, z, key) => { const u = pendOf(z, key); if (u) { a[key] = ''; extra.push({ obj: a, key, entry: u.entry, name: u.name }); return true; } if (z[key]) { a[key] = z[key]; return true; } return false; };
  // bancos vinculados: no export aparecem como tabela com itens de outro banco
  const zRowsOf = new Map(); for (const z of zipPages) if (z.parent) { if (!zRowsOf.has(z.parent)) zRowsOf.set(z.parent, []); zRowsOf.get(z.parent).push(z); }
  const linkTo = new Map();
  for (const z of zipPages) {
    if (z.kind !== 'db' || byId.has(z.id)) continue;
    const rows = zRowsOf.get(z.id) || [];
    const srcs = new Set(rows.map(r => byId.get(r.id) && byId.get(r.id).parent).filter(Boolean));
    if (rows.length && srcs.size === 1) { linkTo.set(z.id, [...srcs][0]); st.linked++; }
  }
  const relink = (bs) => walkBlocks(bs, b => { if ((b.type === 'db' || b.type === 'page' || b.type === 'link') && linkTo.has(b.pageId)) { b.pageId = linkTo.get(b.pageId); b.type = 'db'; } });
  for (const z of zipPages) {
    if (linkTo.has(z.id) || (z.parent && linkTo.has(z.parent))) continue;
    const a = byId.get(z.id);
    if (!a) { relink(z.blocks); out.push(z); byId.set(z.id, z); st.added++; continue; }
    if (a.kind === 'db' || z.kind === 'db') continue;
    // configurações da página
    for (const k of ['font', 'full', 'small']) if (z[k] && !a[k]) { a[k] = z[k]; st.settings++; }
    // ícone e capa que não vieram
    if ((!a.icon || /^u:/.test(a.icon)) && take(a, z, 'icon')) st.icons++;
    if (!a.cover && take(a, z, 'cover')) st.icons++;
    // conteúdo
    relink(z.blocks);
    if ((!a.blocks || !a.blocks.length) && z.blocks && z.blocks.length) { a.blocks = z.blocks; st.content++; }
    else {
      const aByNid = new Map(); walkBlocks(a.blocks, b => { if (b.nid) aByNid.set(b.nid, b); });
      // imagens e arquivos que a API não conseguiu baixar
      walkBlocks(z.blocks, zb => { const ab = zb.nid && aByNid.get(zb.nid); if (ab && (ab.type === 'image' || ab.type === 'file') && !ab.url && zb.url !== undefined) { ab.url = zb.url; ab._from = zb; st.media++; } });
      // blocos que a API não entrega: entram na mesma posição
      if (apiPages.missPages && apiPages.missPages.has(a.id)) {
        let at = -1; const ins = [];
        for (const zb of z.blocks || []) {
          if (!zb.nid) continue;
          const idx = a.blocks.findIndex(b => b.nid === zb.nid);
          if (idx >= 0) { at = idx; continue; }
          let deep = false; walkBlocks([zb], x => { if (x.nid && aByNid.has(x.nid)) { deep = true; return false; } });
          if (deep) continue;
          ins.push([at, zb]);
        }
        for (const [pos, zb] of ins.reverse()) { a.blocks.splice(pos + 1, 0, zb); st.blocks++; }
      }
    }
    // comentários (o export traz também os resolvidos)
    if (z.comments && z.comments.length) {
      const have = new Set((a.comments || []).flatMap(d => d.items.map(i => i.text.trim())));
      const zNid = new Map(); walkBlocks(z.blocks, b => { if (b.nid) zNid.set(b.id, b.nid); });
      const aIdOf = new Map(); walkBlocks(a.blocks, b => { if (b.nid) aIdOf.set(b.nid, b.id); });
      for (const d of z.comments) {
        if (d.items.every(i => have.has(i.text.trim()))) continue;
        if (d.anchor && /^b:/.test(d.anchor)) { const n = zNid.get(d.anchor.slice(2)); const aid = n && aIdOf.get(n); d.anchor = aid ? 'b:' + aid : (a.blocks.some(b => b.id === d.anchor.slice(2)) ? d.anchor : undefined); }
        (a.comments || (a.comments = [])).push(d); st.comments++;
      }
    }
  }
  // envia só os arquivos do export que de fato ficaram em uso
  if (pend.length) {
    const used = new Set(); const seen = new Set();
    const mark = (o) => { if (!o || typeof o !== 'object' || seen.has(o)) return; seen.add(o); used.add(o); for (const v of Object.values(o)) mark(v); };
    for (const p of out) mark(p);
    const todo = pend.filter(u => used.has(u.obj)).concat(extra);
    for (const p of out) walkBlocks(p.blocks, b => { if (b._from) { const u = pend.find(x => x.obj === b._from); if (u) todo.push({ obj: b, key: 'url', entry: u.entry, name: u.name }); delete b._from; } });
    if (todo.length && Caps.assets) {
      log(`Enviando ${todo.length} imagens e arquivos do export…`);
      await pool(todo, 3, async (u) => { try { const blob = await u.entry.blob(); u.obj[u.key] = await uploadFile(new File([blob], u.name || 'arquivo', { type: blob.type || nhMime(u.name) })); } catch (e) { } });
    }
  }
  for (const p of out) { walkBlocks(p.blocks, b => { delete b.nid; delete b._from; }); if (p.kind === 'db') normalizeDb(p); }
  log(`Export somado: ${st.added} páginas a mais, ${st.content} páginas com conteúdo, ${st.blocks} blocos, ${st.comments} conversas de comentário, ${st.media} imagens/arquivos.`);
  const ar = apiPages.rawReport || { miss: new Map() };
  const lines = [];
  if (st.added) lines.push(`${st.added} página(s) que a integração não alcançou vieram do export`);
  if (st.blocks) lines.push(`${st.blocks} bloco(s) que a API não entrega vieram do export (como aparecem no export, sem as ações)`);
  if (st.comments) lines.push(`${st.comments} conversa(s) de comentário vieram do export, inclusive resolvidas`);
  if (st.linked) lines.push(`${st.linked} visualização(ões) vinculada(s) agora apontam para o banco original (filtros dessas visualizações não vêm)`);
  if (ar.linked > st.linked) lines.push(`${ar.linked - st.linked} visualização(ões) vinculada(s) não puderam ser reconstruídas`);
  if (ar.forms) lines.push(`${ar.forms} formulário(s): a visualização vem, mas as perguntas não (nem a API nem o export trazem)`);
  if (ar.filesFailed > st.media) lines.push(`${ar.filesFailed - st.media} arquivo(s) não vieram nem pela API nem pelo export`);
  for (const e of (ar.errors || []).slice(0, 10)) lines.push('Erro na API: ' + e);
  if (zipPages.rawReport && zipPages.rawReport.commentHints && !zipPages.rawReport.comments) lines.push('O export parece ter comentários num formato que não reconheci. Me mande um exemplo para ajustar');
  const result = out;
  result.report = { title: 'O que não veio na importação completa', lines, always: [
    'Ações dos botões e automações dos bancos de dados (os botões vêm, mas sem o que fazem)',
    'Perguntas e regras dos formulários',
    'Histórico de versões, permissões, status de verificação e lembretes em datas',
    'Bloqueio de página' + (st.settings ? '' : ', largura total, texto pequeno e fonte (só vêm se aparecerem no export)')
  ] };
  return result;
}
