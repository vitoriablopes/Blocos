/* Bloco — importação do Notion (Markdown & CSV), exportação e backup */
'use strict';

/* ---------- markdown → blocos ---------- */
const MD_ESC = /\\([\\`*_{}\[\]()#+\-.!~|>$"])/g;
function mdInline(src, ctx = {}) {
  const keep = [];
  const put = (html) => { keep.push(html); return '\u0001' + (keep.length - 1) + '\u0002'; };
  let s = String(src || '');
  s = s.replace(MD_ESC, (_, c) => put(esc(c)));
  s = s.replace(/`([^`]+)`/g, (_, c) => put('<code>' + esc(c) + '</code>'));
  s = s.replace(/<br\s*\/?>/gi, () => put('<br>'));
  s = s.replace(/!\[([^\]]*)\]\(([^)]*)\)/g, (_, alt) => put(esc(alt)));
  s = s.replace(/\[([^\]]*)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/g, (m, text, href) => {
    const inner = mdFmt(esc(text));
    const r = ctx.resolve ? ctx.resolve(href) : null;
    if (r) return put(`<a href="#p-${r.id}" class="ilink">${inner || esc(r.title || 'Sem título')}</a>`);
    if (/^(https?:|mailto:)/i.test(href)) return put(`<a href="${esc(href)}">${inner || esc(href)}</a>`);
    return put(inner);
  });
  s = s.replace(/<(https?:\/\/[^>\s]+)>/g, (_, u) => put(`<a href="${esc(u)}">${esc(u)}</a>`));
  s = esc(s);
  s = mdFmt(s);
  return s.replace(/\u0001(\d+)\u0002/g, (_, i) => keep[+i]).replace(/\u0001(\d+)\u0002/g, (_, i) => keep[+i]);
}
function mdFmt(s) {
  return s
    .replace(/\*\*\*(?=\S)([\s\S]*?\S)\*\*\*/g, '<b><i>$1</i></b>')
    .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<b>$1</b>')
    .replace(/__(?=\S)([\s\S]*?\S)__/g, '<b>$1</b>')
    .replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<s>$1</s>')
    .replace(/(^|[^\w*])\*(?=\S)([^*]*?\S)\*(?!\w)/g, '$1<i>$2</i>')
    .replace(/(^|[^\w])_(?=\S)([^_]*?\S)_(?!\w)/g, '$1<i>$2</i>');
}
function leadSpaces(line) { let n = 0; for (const c of line) { if (c === ' ') n++; else if (c === '\t') n += 4; else break; } return n; }
function mdToBlocks(text, ctx = {}) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
  let unit = 4;
  const listInd = lines.map(l => /^\s*([-*+]|\d+[.)])\s/.test(l) ? leadSpaces(l) : 0).filter(n => n > 0);
  if (listInd.length) unit = Math.max(2, Math.min(4, Math.min(...listInd)));
  const out = [];
  let para = null;
  const flush = () => { if (para) { out.push(newBlock('text', { indent: para.ind, text: para.lines.map(l => mdInline(l, ctx)).join('<br>') })); para = null; } };
  const lvl = (line) => Math.min(6, Math.round(leadSpaces(line) / unit));
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]; const t = raw.trim(); const ind = lvl(raw);
    if (!t) { flush(); continue; }
    let m;
    if ((m = /^```\s*([\w#+.-]*)/.exec(t))) {
      flush(); const pad = leadSpaces(raw); const body = [];
      i++; while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) { body.push(lines[i].slice(Math.min(pad, leadSpaces(lines[i])))); i++; }
      let lang = (m[1] || '').toLowerCase(); if (lang === 'plain' || lang === 'text' || !lang) lang = 'texto simples'; if (lang === 'cpp') lang = 'c++'; if (lang === 'csharp') lang = 'c#'; if (lang === 'js') lang = 'javascript'; if (lang === 'py') lang = 'python'; if (lang === 'ts') lang = 'typescript'; if (lang === 'shell' || lang === 'sh') lang = 'bash';
      out.push(newBlock('code', { indent: ind, text: body.join('\n'), lang })); continue;
    }
    if ((m = /^\$\$(.+)\$\$$/.exec(t))) { flush(); out.push(newBlock('equation', { indent: ind, text: m[1].trim() })); continue; }
    if (t === '$$') { flush(); const body = []; i++; while (i < lines.length && lines[i].trim() !== '$$') { body.push(lines[i].trim()); i++; } out.push(newBlock('equation', { indent: ind, text: body.join('\n') })); continue; }
    if (/^<aside>/i.test(t)) {
      flush(); const body = []; let rest = t.replace(/^<aside>/i, '');
      if (/<\/aside>/i.test(rest)) body.push(rest.replace(/<\/aside>.*/i, ''));
      else { if (rest.trim()) body.push(rest); i++; while (i < lines.length && !/<\/aside>/i.test(lines[i])) { body.push(lines[i].trim()); i++; } if (i < lines.length) body.push(lines[i].replace(/<\/aside>.*/i, '').trim()); }
      let icon = '💡'; let content = body.filter((x, k, a) => x || (k > 0 && k < a.length - 1));
      while (content.length && !content[0].trim()) content.shift();
      if (content.length) {
        let first = content[0];
        const im = /^<img[^>]*alt="([^"]*)"[^>]*>\s*/i.exec(first);
        if (im) { if (/\p{Extended_Pictographic}/u.test(im[1])) icon = im[1]; first = first.slice(im[0].length); }
        const em = /^(\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic})*)\s*/u.exec(first);
        if (em) { icon = em[1]; first = first.slice(em[0].length); }
        content[0] = first;
      }
      while (content.length && !content[content.length - 1].trim()) content.pop();
      out.push(newBlock('callout', { indent: ind, icon, text: content.map(l => mdInline(l.replace(/^#+\s+/, ''), ctx)).join('<br>').replace(/^(<br>)+/, '') }));
      continue;
    }
    if ((m = /^(#{1,6})\s+(.*)$/.exec(t))) { flush(); out.push(newBlock(m[1].length === 1 ? 'h1' : m[1].length === 2 ? 'h2' : m[1].length === 3 ? 'h3' : 'h4', { indent: ind, text: mdInline(m[2].replace(/\s+#+$/, ''), ctx) })); continue; }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) { flush(); out.push(newBlock('divider', { indent: ind })); continue; }
    if ((m = /^[-*+]\s+\[( |x|X)\]\s?(.*)$/.exec(t))) { flush(); out.push(newBlock('todo', { indent: ind, checked: m[1] !== ' ', text: mdInline(m[2], ctx) })); continue; }
    if ((m = /^[-*+]\s+(.*)$/.exec(t))) { flush(); const lb = lineBlock(m[1], ctx, ind); out.push(lb && lb.type !== 'text' ? lb : newBlock('bullet', { indent: ind, text: mdInline(m[1], ctx) })); continue; }
    if ((m = /^\d+[.)]\s+(.*)$/.exec(t))) { flush(); out.push(newBlock('number', { indent: ind, text: mdInline(m[1], ctx) })); continue; }
    if (/^>/.test(t)) {
      flush(); const body = [t.replace(/^>\s?/, '')];
      while (i + 1 < lines.length && /^\s*>/.test(lines[i + 1])) { i++; body.push(lines[i].trim().replace(/^>\s?/, '')); }
      out.push(newBlock('quote', { indent: ind, text: body.map(l => mdInline(l, ctx)).join('<br>') })); continue;
    }
    if (/^\|.*\|$/.test(t)) {
      flush(); const rowsRaw = [t];
      while (i + 1 < lines.length && /^\s*\|.*\|\s*$/.test(lines[i + 1])) { i++; rowsRaw.push(lines[i].trim()); }
      let header = false; const rows = [];
      rowsRaw.forEach((r, k) => {
        if (/^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test(r)) { if (k === 1) header = true; return; }
        const cells = r.replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map(c => mdInline(c.trim().replace(/\\\|/g, '|'), ctx));
        rows.push(cells);
      });
      const w = Math.max(...rows.map(r => r.length)); for (const r of rows) while (r.length < w) r.push('');
      out.push(newBlock('table', { indent: ind, rows, header })); continue;
    }
    const lb = lineBlock(t, ctx, ind);
    if (lb) { flush(); out.push(lb); continue; }
    if (para && para.ind === ind) para.lines.push(t);
    else { flush(); para = { ind, lines: [t] }; }
  }
  flush();
  return out;
}
/* uma linha sozinha que é imagem, link de página ou link da web */
function lineBlock(t, ctx, ind) {
  let m;
  if ((m = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(t))) {
    const src = m[2].trim();
    const b = newBlock('image', { indent: ind, text: '' });
    if (/^https?:/i.test(src)) b.url = src; else b._src = src;
    const alt = m[1].trim(); const fname = decodeSafe(src.split('/').pop());
    if (alt && alt !== fname && !/\.(png|jpe?g|gif|webp|svg|heic)$/i.test(alt)) b.text = esc(alt);
    return b;
  }
  if ((m = /^\[([^\]]*)\]\(((?:[^()\s]|\([^()\s]*\))+)\)$/.exec(t))) {
    const href = m[2];
    const r = ctx.resolve ? ctx.resolve(href) : null;
    if (r) { if (ctx.used) ctx.used.add(r.id); return newBlock(r.isChild ? (r.kind === 'db' ? 'db' : 'page') : 'link', { indent: ind, pageId: r.id }); }
    if (/^https?:/i.test(href)) return newBlock('bookmark', { indent: ind, url: href, text: m[1] && m[1] !== href ? esc(m[1]) : '' });
  }
  return null;
}
function decodeSafe(s) { try { return decodeURIComponent(s); } catch (e) { return s; } }

/* ---------- CSV ---------- */
function parseCSV(text) {
  text = String(text).replace(/^﻿/, '');
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.length > 1 || (r[0] || '').trim() !== '');
}
function csvCell(v) { v = String(v ?? ''); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }

/* ---------- datas em vários formatos ---------- */
const MONTHS = { jan: 1, january: 1, janeiro: 1, feb: 2, february: 2, fev: 2, fevereiro: 2, mar: 3, march: 3, marco: 3, apr: 4, april: 4, abr: 4, abril: 4, may: 5, mai: 5, maio: 5, jun: 6, june: 6, junho: 6, jul: 7, july: 7, julho: 7, aug: 8, august: 8, ago: 8, agosto: 8, sep: 9, sept: 9, september: 9, set: 9, setembro: 9, oct: 10, october: 10, out: 10, outubro: 10, nov: 11, november: 11, novembro: 11, dec: 12, december: 12, dez: 12, dezembro: 12 };
function parseAnyDate(s, dayFirst = true) {
  s = String(s || '').trim(); if (!s) return null;
  let m, y, mo, d, time = '';
  const tm = /(\d{1,2}):(\d{2})\s*(am|pm|AM|PM)?/.exec(s);
  if (tm) { let hh = +tm[1]; const ap = (tm[3] || '').toLowerCase(); if (ap === 'pm' && hh < 12) hh += 12; if (ap === 'am' && hh === 12) hh = 0; time = 'T' + pad2(hh) + ':' + tm[2]; }
  const ns = norm(s);
  if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/.exec(s))) { const a = +m[1], b = +m[2]; y = +m[3]; if (a > 12) { d = a; mo = b; } else if (b > 12) { mo = a; d = b; } else if (dayFirst) { d = a; mo = b; } else { mo = a; d = b; } }
  else if ((m = /^([a-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})/.exec(ns)) && MONTHS[m[1]]) { mo = MONTHS[m[1]]; d = +m[2]; y = +m[3]; }
  else if ((m = /^(\d{1,2})\s+(?:de\s+)?([a-z]+)\.?\s+(?:de\s+)?(\d{4})/.exec(ns)) && MONTHS[m[2]]) { d = +m[1]; mo = MONTHS[m[2]]; y = +m[3]; }
  else return null;
  if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && y > 1000)) return null;
  return y + '-' + pad2(mo) + '-' + pad2(d) + time;
}
function parseDateRange(s, dayFirst) {
  const parts = String(s).split(/\s*(?:→|->)\s*/);
  const a = parseAnyDate(parts[0], dayFirst); if (!a) return null;
  const v = { s: a }; if (parts[1]) { const b = parseAnyDate(parts[1], dayFirst); if (b) v.e = b; }
  return v;
}

/* ---------- inferência de tipos das colunas ---------- */
const REL_RE = /([^,]+?)\s*\(([^()]+\.md)\)/g;
function inferType(name, vals) {
  const ne = vals.map(v => v.trim()).filter(Boolean);
  const nn = norm(name);
  if (!ne.length) return { type: /data|date|prazo|deadline|quando/.test(nn) ? 'date' : 'text' };
  if (ne.every(v => /^(yes|no|sim|nao|não|true|false)$/i.test(v))) return { type: 'checkbox' };
  if (ne.filter(v => /\([^()]+\.md\)/.test(v)).length >= ne.length * 0.6) return { type: 'relation' };
  if (ne.every(v => /^-?[\d.,]+\s*%?$/.test(v) && parseNum(v) != null)) return { type: 'number', format: ne.some(v => /%$/.test(v)) ? 'percent' : 'number' };
  if (ne.every(v => /^(R\$|US\$|\$|€)\s?-?[\d.,]+$/.test(v))) return { type: 'number', format: /^R\$/.test(ne[0]) ? 'brl' : /^€/.test(ne[0]) ? 'eur' : 'usd' };
  if (ne.every(v => /^https?:\/\/\S+$/.test(v))) return { type: 'url' };
  if (ne.every(v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))) return { type: 'email' };
  // datas: decide dia/mês pela coluna inteira
  let dayFirst = true;
  for (const v of ne) { const m = /^(\d{1,2})[-/.](\d{1,2})[-/.]\d{4}/.exec(v); if (m) { if (+m[2] > 12) dayFirst = false; if (+m[1] > 12) { dayFirst = true; break; } } }
  if (ne.every(v => parseDateRange(v, dayFirst))) {
    if (/^(created|criado|created time|criado em|created at)$/.test(nn)) return { type: 'date', dayFirst };
    return { type: 'date', dayFirst };
  }
  const maxLen = Math.max(...ne.map(v => v.length));
  const hasComma = ne.some(v => v.includes(', '));
  const named = /status|estado|etapa|fase|stage|tipo|type|categoria|category|tag|prioridade|priority|area|área|label|grupo|group|nivel|level/.test(nn);
  if (hasComma) {
    const toks = ne.flatMap(v => v.split(/\s*,\s*/)).filter(Boolean);
    const uniq = new Set(toks);
    if (Math.max(...toks.map(t => t.length)) <= 40 && (uniq.size <= toks.length * 0.7 || named || ne.length < 4)) return { type: 'multi_select' };
  }
  const uniq = new Set(ne);
  if (maxLen <= 40 && !hasComma && (named || (uniq.size < ne.length && uniq.size <= Math.max(12, ne.length * 0.5)))) return { type: /status|estado/.test(nn) ? 'status' : 'select' };
  return { type: 'text' };
}

/* ---------- importação ---------- */
const HEX_ID = /\s+[0-9a-f]{32}$/i;
function stripId(n) { return n.replace(HEX_ID, '').replace(/_all$/, '').trim(); }
function joinPath(dir, rel) {
  const parts = (dir ? dir.split('/') : []).concat(rel.split('/'));
  const out = [];
  for (const p of parts) { if (!p || p === '.') continue; if (p === '..') out.pop(); else out.push(p); }
  return out.join('/');
}
function dirOf(p) { const i = p.lastIndexOf('/'); return i < 0 ? '' : p.slice(0, i); }
function baseOf(p) { return p.slice(p.lastIndexOf('/') + 1); }

async function readImport(files, log) {
  const entries = new Map();
  const addZip = async (data, prefix) => {
    if (!window.JSZip) throw new Error('Não consegui carregar o leitor de .zip. Verifique a conexão e recarregue.');
    const zip = await JSZip.loadAsync(data, { decodeFileName: bytes => new TextDecoder('utf-8').decode(bytes) });
    const list = [];
    zip.forEach((path, f) => { if (!f.dir) list.push([path, f]); });
    for (const [path, f] of list) {
      if (/(^|\/)(__MACOSX|\.DS_Store)/.test(path)) continue;
      // exports grandes do Notion vêm em partes (.zip dentro do .zip); as partes compartilham as mesmas pastas, então juntamos tudo no mesmo lugar
      if (/\.zip$/i.test(path)) { log('Abrindo ' + baseOf(path)); await addZip(await f.async('uint8array'), prefix); }
      else entries.set(prefix + path, { path: prefix + path, text: () => f.async('string'), blob: () => f.async('blob') });
    }
  };
  for (const f of files) {
    const name = f.webkitRelativePath || f.name;
    if (/\.zip$/i.test(name)) { log('Abrindo ' + f.name); await addZip(f, ''); }
    else entries.set(name, { path: name, text: () => f.text(), blob: async () => f });
  }
  return entries;
}

async function importNotion(files, { log = () => { }, progress = () => { } } = {}) {
  const entries = await readImport(files, log);
  const paths = [...entries.keys()];
  const mdPaths = paths.filter(p => /\.md$/i.test(p));
  let csvPaths = paths.filter(p => /\.csv$/i.test(p));
  if (!mdPaths.length && !csvPaths.length) {
    if (paths.some(p => /\.html?$/i.test(p)) && typeof importNotionHtml === 'function') return importNotionHtml(entries, { log, progress });
    throw new Error('Não encontrei páginas (.md) nem bancos de dados (.csv) nesse arquivo.');
  }
  // prefira X_all.csv quando existir
  const allSet = new Set(csvPaths.filter(p => /_all\.csv$/i.test(p)).map(p => p.replace(/_all\.csv$/i, '.csv')));
  csvPaths = csvPaths.filter(p => !allSet.has(p));
  const items = new Map(); // key -> item
  const now = Date.now(); let ord = 0;
  const hexOf = (key) => { const m = /([0-9a-f]{32})$/i.exec(baseOf(key)); return m ? m[1].toLowerCase() : uid(); };
  for (const p of csvPaths) { const key = p.replace(/(_all)?\.csv$/i, ''); items.set(key, { key, path: p, kind: 'db', id: hexOf(key), order: now + ord++ }); }
  for (const p of mdPaths) { const key = p.replace(/\.md$/i, ''); if (items.has(key)) continue; items.set(key, { key, path: p, kind: 'page', id: hexOf(key), order: now + ord++ }); }
  for (const it of items.values()) { const d = dirOf(it.key); it.parentKey = items.has(d) ? d : null; it.title = stripId(baseOf(it.key)); }
  log(`Encontrei ${mdPaths.length} páginas e ${csvPaths.length} bancos de dados.`);

  // ler conteúdo
  for (const it of items.values()) {
    it.raw = await entries.get(it.path).text();
    if (it.kind === 'page') { const m = /^﻿?#\s+(.+)\s*$/m.exec(it.raw.split('\n').slice(0, 3).join('\n')); if (m) it.title = m[1].trim(); }
  }
  const byPath = (href, fromDir) => {
    if (!href || /^[a-z]+:/i.test(href)) return null;
    const clean = decodeSafe(href.split('#')[0].split('?')[0]);
    const full = joinPath(fromDir, clean);
    const key = full.replace(/(_all)?\.(md|csv)$/i, '');
    return items.get(key) || null;
  };
  // bancos de dados: esquema e linhas
  const out = [];
  const rowItemsOf = new Map();
  for (const it of items.values()) if (it.parentKey && items.get(it.parentKey).kind === 'db') { if (!rowItemsOf.has(it.parentKey)) rowItemsOf.set(it.parentKey, []); rowItemsOf.get(it.parentKey).push(it); }
  const relFix = [];
  for (const it of items.values()) {
    if (it.kind !== 'db') continue;
    const rows = parseCSV(it.raw);
    const header = (rows.shift() || ['Nome']).map(x => x.replace(/^﻿/, '').trim());
    const schema = [{ id: 'title', name: header[0] || 'Nome', type: 'title' }];
    const cols = header.slice(1).map((name, k) => {
      const vals = rows.map(r => r[k + 1] || '');
      const inf = inferType(name, vals);
      const p = { id: uid(6), name: name || 'Coluna ' + (k + 2), type: inf.type };
      if (inf.format) p.format = inf.format;
      if (OPTY.has(p.type)) {
        const names = [];
        for (const v of vals) for (const n of (p.type === 'multi_select' ? v.split(/\s*,\s*/) : [v.trim()])) if (n && !names.includes(n)) names.push(n);
        p.options = names.map((n, i) => ({ name: n, color: guessColor(n, i, p.type) }));
        if (p.type === 'status') p.options.sort((a, b) => statusRank(a.name) - statusRank(b.name));
      }
      p._dayFirst = inf.dayFirst;
      schema.push(p); return p;
    });
    it.schema = schema;
    const pool = (rowItemsOf.get(it.key) || []).slice();
    const dbPage = { id: it.id, parent: null, kind: 'db', title: it.title, icon: '', cover: '', order: it.order, blocks: [], props: {}, schema, views: [], createdAt: now, updatedAt: now };
    const status = schema.find(p => p.type === 'status');
    const dateP = schema.find(p => p.type === 'date');
    dbPage.views.push(newViewObj('table', dbPage));
    if (status) dbPage.views.push(newViewObj('board', dbPage));
    if (dateP) dbPage.views.push(newViewObj('calendar', dbPage));
    it.page = dbPage; out.push(dbPage);
    rows.forEach((r, ri) => {
      const title = (r[0] || '').trim();
      let k = pool.findIndex(x => x.title === title);
      if (k < 0) k = pool.findIndex(x => norm(x.title) === norm(title));
      const mdIt = k >= 0 ? pool.splice(k, 1)[0] : null;
      const row = { id: mdIt ? mdIt.id : uid(), parent: it.id, kind: 'page', title, icon: '', cover: '', order: now + ri, blocks: [], props: {}, createdAt: now, updatedAt: now };
      cols.forEach((p, ci) => {
        const v = (r[ci + 1] || '').trim(); if (!v) return;
        const pv = convertVal(p, v);
        if (pv === undefined) return;
        if (p.type === 'relation') relFix.push({ row, prop: p, raw: v, dir: dirOf(it.path) });
        else if (pv != null) row.props[p.id] = pv;
      });
      if (mdIt) { mdIt.rowPage = row; mdIt.kind = 'row'; }
      out.push(row);
    });
    for (const mdIt of pool) { // páginas sem linha no CSV
      const row = { id: mdIt.id, parent: it.id, kind: 'page', title: mdIt.title, icon: '', cover: '', order: now + rows.length + ord++, blocks: [], props: {}, createdAt: now, updatedAt: now };
      mdIt.rowPage = row; mdIt.kind = 'row'; mdIt.fromMdProps = true; out.push(row);
    }
  }
  // páginas e conteúdo das linhas
  const images = [];
  for (const it of items.values()) {
    if (it.kind === 'db') continue;
    const dir = dirOf(it.path);
    let text = it.raw.replace(/^﻿/, '');
    const lines = text.split('\n');
    if (/^#\s+/.test(lines[0] || '')) lines.shift();
    let page = it.rowPage;
    if (page) {
      const db = items.get(it.parentKey).page;
      const names = new Map(db.schema.map(p => [norm(p.name), p]));
      while (lines.length && !lines[0].trim()) lines.shift();
      while (lines.length) {
        const m = /^([^:]{1,80}):\s(.*)$/.exec(lines[0]);
        if (!m || !names.has(norm(m[1].trim()))) break;
        const p = names.get(norm(m[1].trim()));
        if (it.fromMdProps && p.type !== 'title' && p.type !== 'relation') { const pv = convertVal(p, m[2].trim()); if (pv != null) page.props[p.id] = pv; }
        lines.shift();
      }
    } else {
      const parent = it.parentKey ? items.get(it.parentKey) : null;
      page = { id: it.id, parent: parent ? parent.id : null, kind: 'page', title: it.title, icon: '', cover: '', order: it.order, blocks: [], props: {}, createdAt: now, updatedAt: now };
      it.page = page; out.push(page);
    }
    const used = new Set();
    const ctx = {
      used,
      resolve: (href) => { const t = byPath(href, dir); if (!t) return null; const tp = t.page || t.rowPage; return { id: t.id, kind: t.kind === 'db' ? 'db' : 'page', title: (tp && tp.title) || t.title, isChild: t.parentKey === it.key }; }
    };
    page.blocks = mdToBlocks(lines.join('\n'), ctx);
    // subpáginas que não apareceram como link
    for (const c of items.values()) if (c.parentKey === it.key && !used.has(c.id) && c.kind !== 'row') page.blocks.push(newBlock(c.kind === 'db' ? 'db' : 'page', { pageId: c.id }));
    for (const b of page.blocks) if (b._src) images.push({ b, path: joinPath(dir, decodeSafe(b._src)) });
  }
  // pais dos bancos
  for (const it of items.values()) if (it.kind === 'db') { const par = it.parentKey && items.get(it.parentKey); it.page.parent = par ? (par.page || par.rowPage || {}).id || par.id : null; }
  // relações
  const dbIds = new Set(out.filter(p => p.kind === 'db').map(p => p.id));
  const allRows = out.filter(p => dbIds.has(p.parent));
  for (const f of relFix) {
    const ids = []; let target = null; let m; REL_RE.lastIndex = 0;
    while ((m = REL_RE.exec(f.raw))) { const t = byPath(m[2].trim(), f.dir); if (t) { const pid = (t.rowPage || t.page || {}).id || t.id; ids.push(pid); const pg = t.rowPage || t.page; if (pg && !target) target = pg.parent; } }
    if (!ids.length) { const names = f.raw.split(/\s*,\s*/); for (const n of names) { const hit = allRows.find(p => p.title === n); if (hit) { ids.push(hit.id); target = target || hit.parent; } } }
    if (ids.length) { f.row.props[f.prop.id] = ids; if (!f.prop.target && target) f.prop.target = target; }
  }
  for (const it of items.values()) if (it.kind === 'db') for (const p of it.schema) delete p._dayFirst;
  for (const pg of out) if (pg.kind === 'db') normalizeDb(pg);
  // imagens
  let up = 0;
  const cache = new Map();
  for (const im of images) {
    const ent = entries.get(im.path) || entries.get(decodeSafe(im.path));
    delete im.b._src;
    if (!ent) { im.b.type = 'text'; im.b.text = '<i>[imagem não encontrada no export: ' + esc(baseOf(im.path)) + ']</i>'; continue; }
    if (!Caps.assets) { if (!im.b.text) im.b.text = esc(baseOf(im.path)); continue; }
    try {
      if (!cache.has(im.path)) { const blob = await ent.blob(); const typed = blob.type ? blob : new Blob([blob], { type: mimeOf(im.path) }); cache.set(im.path, await uploadFile(typed)); }
      im.b.url = cache.get(im.path);
    } catch (e) { log('Falha ao enviar ' + baseOf(im.path) + ': ' + (e.message || e.code || e)); }
    up++; progress('imagens', up, images.length);
  }
  if (images.length && !Caps.assets) log(`${images.length} imagens ficaram como espaço reservado (envio de arquivos indisponível aqui).`);
  out.report = { title: 'O que não veio no export em Markdown & CSV', lines: [], always: [
    'Comentários (só o export em HTML traz comentários)',
    'Cores de texto e de fundo, cores das opções de seleção, ícones e capas das páginas',
    'Colunas lado a lado; os textos alternantes e os avisos (callouts) chegam simplificados',
    'Os tipos das propriedades são adivinhados pelos valores; fórmulas e rollups chegam como valores fixos',
    'Só a visualização que estava aberta em cada banco (filtros, ordenação, grupos e outras visualizações não vêm); formulários não são exportados',
    'Modelos, botões, automações, blocos sincronizados, configurações da página, histórico, permissões e verificação'] };
  return out;
}
function mimeOf(p) { const e = (p.split('.').pop() || '').toLowerCase(); return { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' }[e] || 'application/octet-stream'; }
function guessColor(n, i, type) {
  const s = norm(n);
  if (type === 'status') { if (/conclu|done|feito|complet|finaliz|pronto/.test(s)) return 'green'; if (/andamento|progress|fazendo|doing|ativo/.test(s)) return 'blue'; if (/nao inic|not start|a fazer|todo|to do|backlog|pendente/.test(s)) return 'gray'; if (/bloq|block|atras|cancel/.test(s)) return 'red'; }
  return COLOR_KEYS[1 + (i % 9)];
}
function statusRank(n) { const s = norm(n); if (/nao inic|not start|a fazer|todo|to do|backlog|pendente/.test(s)) return 0; if (/andamento|progress|fazendo|doing/.test(s)) return 1; if (/conclu|done|feito|complet|pronto/.test(s)) return 3; return 2; }
function convertVal(p, v) {
  switch (p.type) {
    case 'number': { const n = parseNum(v); return n != null && p.format === 'percent' ? n / 100 : n; }
    case 'checkbox': return /^(yes|sim|true)$/i.test(v);
    case 'multi_select': return v.split(/\s*,\s*/).filter(Boolean);
    case 'select': case 'status': return v;
    case 'date': return parseDateRange(v, p._dayFirst !== false) || undefined;
    case 'relation': return null;
    default: return v;
  }
}

/* ---------- exportação ---------- */
function htmlToMd(html) {
  const t = document.createElement('template'); t.innerHTML = String(html || '');
  const walk = (n) => {
    let s = '';
    for (const c of n.childNodes) {
      if (c.nodeType === 3) { s += c.textContent.replace(/([*_`~\[\]\\])/g, '\\$1'); continue; }
      if (c.nodeType !== 1) continue;
      const inner = walk(c); const tag = c.tagName;
      if (tag === 'B' || tag === 'STRONG') s += inner.trim() ? '**' + inner + '**' : inner;
      else if (tag === 'I' || tag === 'EM') s += inner.trim() ? '*' + inner + '*' : inner;
      else if (tag === 'S' || tag === 'DEL' || tag === 'STRIKE') s += '~~' + inner + '~~';
      else if (tag === 'CODE') s += '`' + c.textContent + '`';
      else if (tag === 'BR') s += '\n';
      else if (tag === 'A') { const href = c.getAttribute('href') || ''; if (href.startsWith('#p-')) { const p = Store.get(href.slice(3)); s += '[' + inner + '](' + encodeURI(mdName(p)) + ')'; } else s += '[' + inner + '](' + href + ')'; }
      else s += inner;
    }
    return s;
  };
  return walk(t.content);
}
function mdName(p) { return p ? safeName(p.title || 'Sem título') + ' ' + p.id + (p.kind === 'db' ? '.csv' : '.md') : ''; }
function flatBlocks(bs) {
  const out = [];
  const sub = (arr, b) => flatBlocks(arr).map(x => Object.assign({}, x, { indent: (x.indent || 0) + (b.indent || 0) }));
  for (const b of bs || []) {
    if (b.type === 'columns') for (const c of b.cols || []) out.push(...sub(c.blocks, b));
    else if (b.type === 'tabs') for (const t of b.tabs || []) { out.push({ id: t.id, type: 'h3', text: esc(t.title || 'Aba'), indent: b.indent || 0 }); out.push(...sub(t.blocks, b)); }
    else if (b.type === 'synced') { let src = b; if (b.ref) { const sp = Store.get(b.ref.page); const f = sp && typeof findBlockDeep === 'function' && findBlockDeep(sp.blocks, b.ref.block); src = f ? f.b : { blocks: [] }; } out.push(...sub(src.blocks || [], b)); }
    else out.push(b);
  }
  return out;
}
function blocksToMd(blocks) {
  const out = []; const nums = [];
  for (const b of flatBlocks(blocks)) {
    const ind = b.indent || 0; const pad = '    '.repeat(ind);
    nums.length = ind + 1; if (b.type === 'number') nums[ind] = (nums[ind] || 0) + 1; else nums[ind] = 0;
    const md = htmlToMd(b.text).replace(/\n/g, '\n' + pad + (LISTISH.has(b.type) ? '  ' : ''));
    switch (b.type) {
      case 'h1': out.push(pad + '# ' + md, ''); break;
      case 'toggle': if (b.heading) { out.push(pad + '#'.repeat(+b.heading[1]) + ' ' + md, ''); break; } out.push(pad + '- ' + md); break;
      case 'h2': out.push(pad + '## ' + md, ''); break;
      case 'h3': out.push(pad + '### ' + md, ''); break;
      case 'h4': out.push(pad + '#### ' + md, ''); break;
      case 'bullet': out.push(pad + '- ' + md); break;
      case 'number': out.push(pad + nums[ind] + '. ' + md); break;
      case 'todo': out.push(pad + '- [' + (b.checked ? 'x' : ' ') + '] ' + md); break;
      case 'quote': out.push(pad + '> ' + md.replace(/\n/g, '\n' + pad + '> '), ''); break;
      case 'callout': out.push(pad + '<aside>', pad + (b.icon || '💡') + ' ' + md, pad + '</aside>', ''); break;
      case 'divider': out.push(pad + '---', ''); break;
      case 'code': out.push(pad + '```' + (b.lang && b.lang !== 'texto simples' ? b.lang : ''), ...(b.text || '').split('\n').map(l => pad + l), pad + '```', ''); break;
      case 'equation': out.push(pad + '$$', ...(b.text || '').split('\n').map(l => pad + l), pad + '$$', ''); break;
      case 'image': out.push(pad + '![' + htmlText(b.text) + '](' + (b.url || '') + ')', ''); break;
      case 'bookmark': case 'file': if (b.url) out.push(pad + '[' + (htmlText(b.text) || b.url) + '](' + b.url + ')', ''); break;
      case 'toc': case 'button': case 'crumbs': break;
      case 'page': case 'link': case 'db': { const p = Store.get(b.pageId); if (p) out.push(pad + '[' + (p.title || 'Sem título') + '](' + encodeURI(mdName(p)) + ')', ''); break; }
      case 'table': { const rows = b.rows || []; rows.forEach((r, i) => { out.push(pad + '| ' + r.map(c => htmlToMd(c).replace(/\|/g, '\\|').replace(/\n/g, ' ')).join(' | ') + ' |'); if (i === 0) out.push(pad + '|' + r.map(() => ' --- ').join('|') + '|'); }); out.push(''); break; }
      default: out.push(pad + md, '');
    }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
function pageToMd(p) {
  let s = '# ' + (p.title || 'Sem título') + '\n\n';
  if (Store.isRow(p)) { const db = Store.get(p.parent); for (const pr of db.schema) if (pr.type !== 'title') { const t = displayText(p, pr); if (t) s += pr.name + ': ' + t + '\n'; } s += '\n'; }
  return s + blocksToMd(p.blocks);
}
function dbToCsv(db, view) {
  normalizeDb(db);
  const rows = rowsFor(db, view || { filter: { op: 'and', items: [] }, sort: [] });
  const head = db.schema.map(p => csvCell(p.name)).join(',');
  const lines = rows.map(r => db.schema.map(p => {
    const v = valueOf(r, p);
    const k = kindOf(p, v);
    if (k === 'date') return csvCell(v && v.s ? v.s + (v.e ? ' → ' + v.e : '') : '');
    if (k === 'checkbox') return v ? 'Yes' : 'No';
    if (p.type === 'relation') return csvCell((v || []).map(id => { const t = Store.get(id); return t ? (t.title || 'Sem título') + ' (' + encodeURI(mdName(t)) + ')' : ''; }).filter(Boolean).join(', '));
    if (p.type === 'files') return csvCell((v || []).map(f => f.url).join(', '));
    if (k === 'number' && p.type !== 'unique_id') return v == null ? '' : String(p.format === 'percent' ? Math.round(v * 10000) / 100 + '%' : v);
    return csvCell(displayText(r, p));
  }).join(','));
  return '\uFEFF' + [head, ...lines].join('\n');
}
/* complementa uma importação feita pelo conector com o .zip do export (imagens e valores de fórmulas/rollups) */
async function mergeZip(files, { log = () => { }, progress = () => { } } = {}) {
  const entries = await readImport(files, log);
  const paths = [...entries.keys()];
  const hexOf = (p) => { const m = /([0-9a-f]{32})(_all)?\.(md|csv)$/i.exec(p); return m ? m[1].toLowerCase() : null; };
  const changed = new Map(); let imgs = 0, vals = 0;
  // imagens das páginas, na ordem em que aparecem
  const mds = paths.filter(p => /\.md$/i.test(p) && hexOf(p) && Store.get(hexOf(p)));
  const flatImgs = (bs, out = []) => { for (const b of bs || []) { if (b.type === 'columns') for (const c of b.cols || []) flatImgs(c.blocks, out); else if (b.type === 'image' && !(b.url && isAssetUrl(b.url))) out.push(b); } return out; };
  let k = 0;
  for (const p of mds) {
    k++; progress(k / (mds.length + 1));
    const page = Store.get(hexOf(p)); const md = await entries.get(p).text(); const dir = dirOf(p);
    const refs = [...md.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map(m => m[1]).filter(u => !/^https?:/.test(u));
    const targets = flatImgs(page.blocks);
    for (let i = 0; i < Math.min(refs.length, targets.length); i++) {
      const path = joinPath(dir, decodeSafe(refs[i])); const ent = entries.get(path); if (!ent || !Caps.assets) continue;
      try { const blob = await ent.blob(); targets[i].url = await uploadFile(blob.type ? blob : new Blob([blob], { type: mimeOf(path) })); delete targets[i].nsrc; changed.set(page.id, page); imgs++; } catch (e) { log('Falha ao enviar imagem: ' + (e.message || e)); }
    }
  }
  // valores de fórmulas e rollups a partir dos CSVs
  const csvs = paths.filter(p => /\.csv$/i.test(p) && hexOf(p));
  const allSet = new Set(csvs.filter(p => /_all\.csv$/i.test(p)).map(p => p.replace(/_all\.csv$/i, '.csv')));
  for (const p of csvs.filter(x => !allSet.has(x))) {
    const db = Store.get(hexOf(p)); if (!db || db.kind !== 'db') continue;
    const frozen = db.schema.filter(x => (x.type === 'formula' && !x.expr) || (x.type === 'rollup' && !(x.rel && x.tprop)));
    if (!frozen.length) continue;
    const rows = parseCSV(await entries.get(p).text()); const header = (rows.shift() || []).map(x => x.replace(/^\uFEFF/, '').trim());
    const folder = p.replace(/(_all)?\.csv$/i, '') + '/';
    const titleToId = new Map(); for (const q of paths) if (q.startsWith(folder) && /\.md$/i.test(q) && dirOf(q) + '/' === folder) { const id = hexOf(q); if (id) titleToId.set(stripId(baseOf(q).replace(/\.md$/i, '')), id); }
    const dbRows = Store.rows(db.id);
    for (const r of rows) {
      const t = (r[0] || '').trim();
      const row = Store.get(titleToId.get(t)) || dbRows.find(x => x.title === t); if (!row) continue;
      for (const pr of frozen) { const ci = header.indexOf(pr.name); if (ci < 0) continue; const raw = (r[ci] || '').trim(); row.props = row.props || {}; if (raw === '') delete row.props[pr.id]; else row.props[pr.id] = looseVal(raw); changed.set(row.id, row); vals++; }
    }
  }
  log(`Imagens enviadas: ${imgs}. Valores de fórmulas/rollups preenchidos: ${vals}.`);
  return [...changed.values()];
}
function looseVal(s) {
  if (/^(yes|no|sim|não|nao)$/i.test(s)) return /^(yes|sim)$/i.test(s);
  if (/^-?\d+([.,]\d+)?$/.test(s)) return parseNum(s);
  const d = parseDateRange(s, true); if (d) return d;
  return s;
}
async function exportZip(rootId) {
  if (!window.JSZip) throw new Error('Leitor de .zip indisponível.');
  const zip = new JSZip();
  const add = (p, dir) => {
    const name = mdName(p);
    if (p.kind === 'db') {
      zip.file(dir + name, dbToCsv(p));
      for (const r of Store.rows(p.id)) add(r, dir + name.replace(/\.csv$/, '') + '/');
    } else zip.file(dir + name, pageToMd(p));
    for (const c of Store.children(p.id)) if (!Store.isRow(c)) add(c, dir + name.replace(/\.(md|csv)$/, '') + '/');
  };
  const roots = rootId ? [Store.get(rootId)] : Store.children(null);
  for (const r of roots) if (r) add(r, '');
  return zip.generateAsync({ type: 'blob' });
}
