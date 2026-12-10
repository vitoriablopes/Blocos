/* Bloco — importação direta do Notion pelo conector (estrutura, propriedades, visualizações e configurações) */
'use strict';

const NOTION = 'Notion';
let _mcp = null;
async function mcpApi() { if (_mcp) return _mcp; const api = window.claude && window.claude.use ? window.claude : null; _mcp = api ? await api.use('mcp') : null; return _mcp; }
async function nCall(tool, input, tries = 2) {
  const mcp = await mcpApi(); if (!mcp) throw { code: 'not_granted', message: 'O conector não está disponível nesta visualização.' };
  try { const r = await mcp.callTool(NOTION, tool, input); return r.payload !== undefined ? r.payload : r; }
  catch (e) {
    if (tries > 1 && e && e.retryable) { await new Promise(r => setTimeout(r, Math.min(e.retryAfterMs || 1500, 8000) + Math.random() * 500)); return nCall(tool, input, tries - 1); }
    throw e;
  }
}
function nErr(e) {
  const c = e && e.code;
  if (c === 'needs_reauth') return 'A conexão com o Notion expirou. Reconecte o Notion em Configurações → Conectores do claude.ai.';
  if (c === 'server_not_connected') return 'O Notion não está conectado. Adicione-o em Configurações → Conectores do claude.ai.';
  if (c === 'not_in_manifest' || c === 'approval_required' || c === 'consent_required') return 'É preciso permitir que o Bloco use o Notion. Tente de novo e aceite o pedido.';
  if (c === 'blocked_by_policy') return 'Esta ferramenta do Notion não está disponível para você aqui.';
  if (c === 'selection_required') return 'Há mais de um Notion conectado: escolha qual usar no aviso do claude.ai.';
  if (c === 'held_export') return (e.message || 'Conectores não funcionam nesta visualização.');
  if (c === 'not_granted' || c === 'capability_disabled') return 'O conector não funciona nesta visualização. Abra o Bloco no claude.ai ou no app de desktop.';
  if (c === 'server_unavailable' || c === 'upstream_error') return 'O Notion não respondeu agora. Tente de novo em instantes.';
  if (c === 'response_too_large') return 'Uma página do Notion é grande demais para vir de uma vez.';
  if (c === 'tool_error') return 'O Notion recusou o pedido: ' + (e.message || '').slice(0, 200);
  return (e && e.message) || String(e);
}
function nid(s) { const m = String(s || '').replace(/-/g, '').match(/[0-9a-f]{32}/i); return m ? m[0].toLowerCase() : null; }
function tagAttrs(s) { const o = {}; const re = /([\w-]+)="([^"]*)"/g; let m; while ((m = re.exec(s))) o[m[1]] = m[2].replace(/&quot;/g, '"').replace(/&amp;/g, '&'); return o; }
function cut(text, open, close) { const a = text.indexOf(open); if (a < 0) return null; const b = text.indexOf(close, a + open.length); return b < 0 ? null : text.slice(a + open.length, b); }
function jparse(s, d) { try { return JSON.parse(s); } catch (e) { return d; } }
function iconFrom(ic) {
  if (!ic) return '';
  if (typeof ic === 'string') { if (/^icons\//.test(ic) || /^\/icons\//.test(ic)) return 'n:' + ic.replace(/^\/?icons\//, '').replace(/\.svg$/, ''); if (/^https?:/.test(ic)) return 'u:' + ic; return ic; }
  if (ic.type === 'emoji') return ic.emoji || '';
  if (ic.type === 'icon' && ic.icon) return 'n:' + ic.icon.name + (ic.icon.color ? '_' + ic.icon.color : '');
  if (ic.type === 'external' || ic.type === 'file') return 'u:' + ((ic.external || ic.file || {}).url || '');
  return '';
}
function coverFrom(c) { if (!c) return ''; const u = (c.external || c.file || {}).url || c.url || ''; return u ? u : ''; }
function colorCls(c) { if (!c || c === 'default') return ''; if (/_bg$|_background$/.test(c)) return 'bg-' + c.replace(/_bg$|_background$/, ''); return c; }
function isoToLocal(s, isDt) {
  if (!s) return '';
  if (!isDt && /^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s); if (isNaN(d)) return s.slice(0, 16);
  if (!isDt && /T00:00:00(\.000)?Z?$/.test(s)) return s.slice(0, 10);
  return isDt ? ymd(d) + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) : s.slice(0, 10);
}

/* ---------- Notion-flavored Markdown → html em linha ---------- */
function nfmInline(src, ctx = {}) {
  const keep = []; const put = (x) => { keep.push(x); return '\u0001' + (keep.length - 1) + '\u0002'; };
  let s = String(src || '');
  s = s.replace(/\\([\\`*_{}\[\]()#+\-.!~|>$<"])/g, (_, c) => put(esc(c)));
  s = s.replace(/`([^`]+)`/g, (_, c) => put('<code>' + esc(c) + '</code>'));
  s = s.replace(/<mention([^>]*?)\/>/g, (_, a) => mention(tagAttrs(a), ''));
  s = s.replace(/<mention([^>]*)>([\s\S]*?)<\/mention>/g, (_, a, label) => mention(tagAttrs(a), label));
  s = s.replace(/<date([^>]*?)\/>/g, (_, a) => { const o = tagAttrs(a); const v = { s: o.start + (o['start-time'] ? 'T' + o['start-time'] : ''), e: o.end ? o.end + (o['end-time'] ? 'T' + o['end-time'] : '') : '' }; return put('<span class="mdate">@' + esc(fmtDateV(v, null)) + '</span>'); });
  s = s.replace(/<link-preview([^>]*?)\/>/g, (_, a) => { const o = tagAttrs(a); return /^https?:/.test(o.url || '') ? put(`<a href="${esc(o.url)}">${esc(o.url)}</a>`) : ''; });
  s = s.replace(/<br\s*\/?>/gi, () => put('<br>'));
  s = s.replace(/(^|[^\\$])\$(?!\s)([^$\n]+?)\$(?!\d)/g, (m, pre, tex) => pre + put(`<span class="ieq" data-tex="${esc(tex)}"></span>`));
  s = s.replace(/\[([^\]]*)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/g, (m, text, href) => {
    const id = /notion\.(so|com)|^\/p\/|^\/[0-9a-f]{32}/.test(href) ? nid(href) : null;
    const inner = nfmInline(text, ctx);
    if (id) return put(`<a href="#p-${id}" class="ilink">${inner || 'Página'}</a>`);
    if (/^(https?:|mailto:)/i.test(href)) return put(`<a href="${esc(href)}">${inner || esc(href)}</a>`);
    return put(inner);
  });
  s = s.replace(/:([a-z0-9_+-]+):/g, (m, n) => ({ smile: '😄', heart: '❤️', star: '⭐', fire: '🔥', check: '✔️', x: '❌', warning: '⚠️', bulb: '💡', rocket: '🚀', tada: '🎉', thumbsup: '👍' }[n] || m));
  // tags de estilo que vêm do Notion
  s = s.replace(/<(\/?)(b|i|s|u|code)>/g, (m, cl, t) => put('<' + cl + t + '>'));
  s = s.replace(/<span([^>]*)>/g, (m, a) => { const o = tagAttrs(a); const c = colorCls(o.color); return put(c ? `<span class="${c.startsWith('bg-') ? c : 'c-' + c}">` : '<span>'); });
  s = s.replace(/<\/span>/g, () => put('</span>'));
  s = s.replace(/\[\^([^\]]+)\]/g, '');
  s = esc(s);
  s = mdFmt(s);
  for (let k = 0; k < 3; k++) s = s.replace(/\u0001(\d+)\u0002/g, (_, i) => keep[+i]);
  return s.replace(/\\$/, '');
  function mention(o, label) {
    const u = o.url || '';
    if (/^user:\/\//.test(u)) return put(`<span class="muser">@${esc(label || ctx.userName && ctx.userName(u) || 'usuário')}</span>`);
    const id = nid(u);
    if (id) { if (ctx.onMention) ctx.onMention(id); return put(`<a href="#p-${id}" class="ilink">${esc(label || 'Página')}</a>`); }
    if (/^https?:/.test(u)) return put(`<a href="${esc(u)}">${esc(label || u)}</a>`);
    return put(esc(label || ''));
  }
}

/* ---------- Notion-flavored Markdown → blocos ---------- */
const NFM_BLOCK = /^<(blank-page|callout|columns|column|toggle|quote|synced-block-reference|synced-block|tabs|tab|details|summary|meeting-notes|meeting-notes-section-notes|meeting-notes-section-summary|meeting-notes-section-transcript|table|ul|ol|li|p|h1|h2|h3|h4|todo|equation|image|pdf|file|audio|video|bookmark|embed|page|database|folder|unknown|table-of-contents|empty-block|link-preview|custom-block|mail|external_object_instance|breadcrumb|button|aside)(?=[\s/>])([^>]*?)(\/?)>/;
function closeOf(lines, i, startCol, tag) {
  // devolve {inner, end:{line, col}} achando o fechamento com aninhamento
  let depth = 1; const open = new RegExp('<' + tag + '(?=[\\s/>])[^>]*?(/?)>', 'g'), close = new RegExp('</' + tag + '>', 'g');
  let buf = [];
  for (let L = i; L < lines.length; L++) {
    const line = L === i ? lines[L].slice(startCol) : lines[L];
    const evs = [];
    let m; open.lastIndex = 0; while ((m = open.exec(line))) if (!m[1]) evs.push([m.index, 1, m[0].length]);
    close.lastIndex = 0; while ((m = close.exec(line))) evs.push([m.index, -1, m[0].length]);
    evs.sort((a, b) => a[0] - b[0]);
    for (const [pos, d, len] of evs) { depth += d; if (d < 0 && depth === 0) { buf.push(line.slice(0, pos)); return { inner: buf.join('\n'), endLine: L, rest: line.slice(pos + len) }; } }
    buf.push(line);
  }
  return { inner: buf.join('\n'), endLine: lines.length - 1, rest: '' };
}
function nfmToBlocks(text, ctx, base = 0) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  const out = [];
  const indOf = (raw) => { let n = 0; for (const c of raw) { if (c === '\t') n++; else break; } if (!n) n = Math.floor(leadSpaces(raw) / 4); return n; };
  const titleAndKids = (inner, ind) => { const ls = inner.replace(/^\n+/, '').split('\n'); const first = []; let k = 0; while (k < ls.length && ls[k].trim() !== '') { first.push(ls[k].trim()); k++; } return { title: first.join('<br>'), kids: nfmToBlocks(ls.slice(k).join('\n'), ctx, ind + 1) }; };
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]; const t = raw.trim(); if (!t) continue;
    const ind = base + indOf(raw);
    let m = NFM_BLOCK.exec(t);
    if (m) {
      const tag = m[1], at = tagAttrs(m[2]), self = !!m[3];
      const col = raw.indexOf('<') + m[0].length;
      let inner = '', rest = '';
      if (!self) { const c = closeOf(lines, i, col, tag); inner = c.inner; i = c.endLine; rest = c.rest; }
      const color = colorCls(at.color);
      const push = (b) => { if (color && !b.color) b.color = color; out.push(b); };
      switch (tag) {
        case 'p': if (inner.trim()) push(newBlock('text', { indent: ind, text: nfmInline(inner.trim().replace(/\n/g, '<br>'), ctx) })); else if (self) { } break;
        case 'h1': case 'h2': case 'h3': case 'h4': push(newBlock(tag, { indent: ind, text: nfmInline(inner.trim(), ctx) })); break;
        case 'toggle': case 'details': case 'meeting-notes': {
          const s2 = inner.replace(/<summary>([\s\S]*?)<\/summary>/, '$1\n');
          const { title, kids } = titleAndKids(s2, ind);
          const b = newBlock('toggle', { indent: ind, text: nfmInline(title, ctx), open: false }); if (at.heading) b.heading = at.heading;
          push(b); out.push(...kids); break;
        }
        case 'quote': { const { title, kids } = titleAndKids(inner, ind); push(newBlock('quote', { indent: ind, text: nfmInline(title, ctx) })); out.push(...kids); break; }
        case 'callout': case 'aside': {
          const kids = nfmToBlocks(inner, ctx, 0);
          const b = newBlock('callout', { indent: ind, icon: at.icon ? iconFrom(at.icon) : '' });
          if (kids.length && TEXTLIKE.has(kids[0].type) && kids[0].type !== 'toggle') { b.text = kids.shift().text; } else b.text = '';
          while (kids.length && kids[0].type === 'text' && !(kids[0].indent)) b.text += '<br>' + kids.shift().text;
          push(b); for (const k of kids) { k.indent = (k.indent || 0) + ind + 1; out.push(k); }
          break;
        }
        case 'columns': {
          const cols = []; const ls = inner.split('\n');
          for (let k = 0; k < ls.length; k++) { const cm = /^\s*<column\b([^>]*?)>/.exec(ls[k]); if (!cm) continue; const c = closeOf(ls, k, ls[k].indexOf('<') + cm[0].length, 'column'); cols.push({ ratio: tagAttrs(cm[1]).ratio ? +tagAttrs(cm[1]).ratio : undefined, blocks: nfmToBlocks(c.inner, ctx, 0) }); k = c.endLine; }
          if (cols.length > 1) push(newBlock('columns', { indent: ind, cols })); else if (cols.length) out.push(...cols[0].blocks.map(b => Object.assign(b, { indent: (b.indent || 0) + ind })));
          break;
        }
        case 'column': out.push(...nfmToBlocks(inner, ctx, ind)); break;
        case 'synced-block': case 'synced-block-reference': { const sid = nid(at.url || at.src || ''); const b = newBlock('synced', { indent: ind, blocks: nfmToBlocks(inner, ctx, 0) }); if (tag === 'synced-block') b.nsync = sid; else b.nsyncRef = sid; out.push(b); break; }
        case 'meeting-notes-section-notes': case 'meeting-notes-section-summary': out.push(...nfmToBlocks(inner, ctx, ind)); break;
        case 'button': push(newBlock('button', { indent: ind, text: esc(htmlText(nfmInline((inner || at.title || at.label || 'Botão').trim(), ctx)).trim() || 'Botão'), imported: true })); break;
        case 'tabs': { const ls = inner.split('\n'); const tabs = []; for (let k = 0; k < ls.length; k++) { const tm = /^\s*<tab\b([^>]*?)>/.exec(ls[k]); if (!tm) continue; const c = closeOf(ls, k, ls[k].indexOf('<') + tm[0].length, 'tab'); const ta = tagAttrs(tm[1]); let title = ta.title || ''; let body = c.inner; if (!title) { const bl = body.replace(/^\n+/, '').split('\n'); let j = 0; const first = []; while (j < bl.length && bl[j].trim() !== '') { first.push(bl[j].trim()); j++; } title = htmlText(nfmInline(first.join(' '), ctx)); body = bl.slice(j).join('\n'); } tabs.push({ id: uid(6), title: (ta.icon && !/^icons\//.test(ta.icon) ? ta.icon + ' ' : '') + title, blocks: nfmToBlocks(body, ctx, 0) }); k = c.endLine; } if (tabs.length) push(newBlock('tabs', { indent: ind, tabs })); break; }
        case 'ul': case 'ol': {
          const ls = inner.split('\n'); let n = 0;
          for (let k = 0; k < ls.length; k++) { const lm = /^\s*<li\b([^>]*?)>/.exec(ls[k]); if (!lm) continue; const c = closeOf(ls, k, ls[k].indexOf('<') + lm[0].length, 'li'); const { title, kids } = titleAndKids(c.inner, ind); const la = tagAttrs(lm[1]); out.push(Object.assign(newBlock(tag === 'ol' ? 'number' : 'bullet', { indent: ind, text: nfmInline(title, ctx) }), la.color ? { color: colorCls(la.color) } : {})); out.push(...kids); k = c.endLine; n++; }
          break;
        }
        case 'li': { const { title, kids } = titleAndKids(inner, ind); push(newBlock('bullet', { indent: ind, text: nfmInline(title, ctx) })); out.push(...kids); break; }
        case 'todo': { const { title, kids } = titleAndKids(inner, ind); push(newBlock('todo', { indent: ind, checked: at.checked === 'true', text: nfmInline(title, ctx) })); out.push(...kids); break; }
        case 'equation': push(newBlock('equation', { indent: ind, text: inner.trim() })); break;
        case 'image': { const b = newBlock('image', { indent: ind, text: nfmInline(inner.trim(), ctx) }); if (/^https?:/.test(at.source || '')) b.url = at.source; else b.nsrc = at.source || ''; push(b); break; }
        case 'pdf': case 'file': case 'audio': case 'video': { const u = at.url || at.source || ''; push(newBlock(/^https?:/.test(u) && tag !== 'file' && tag !== 'pdf' ? 'bookmark' : 'file', { indent: ind, url: /^https?:/.test(u) ? u : '', kind: { pdf: 'PDF', audio: 'Áudio', video: 'Vídeo', file: 'Arquivo' }[tag], text: nfmInline(inner.trim(), ctx), nsrc: /^https?:/.test(u) ? undefined : u })); break; }
        case 'bookmark': case 'embed': case 'external_object_instance': { const u = at.url || at.source || ''; if (u) push(newBlock('bookmark', { indent: ind, url: u, kind: tag === 'embed' ? 'Incorporado' : '', text: nfmInline(inner.trim(), ctx) })); else if (inner.trim()) push(newBlock('text', { indent: ind, text: nfmInline(inner.trim(), ctx) })); break; }
        case 'page': case 'folder': { const id = nid(at.url); if (id) { ctx.onChild && ctx.onChild(id, 'page', { title: inner.trim() }); push(newBlock(ctx.isChildPage && !ctx.isChildPage(id) ? 'link' : 'page', { indent: ind, pageId: id })); } break; }
        case 'database': {
          const id = nid(at.url); if (!id) break;
          ctx.onChild && ctx.onChild(id, 'database', { inline: at.inline === 'true', title: inner.trim(), dsUrl: at['data-source-url'] });
          const b = newBlock(at.inline === 'false' ? 'page' : 'db', { indent: ind, pageId: id, nref: id });
          push(b); break;
        }
        case 'table': {
          const rows = []; const re = /<tr\b[^>]*>([\s\S]*?)<\/tr>/g; let rm;
          while ((rm = re.exec(inner))) { const cells = []; const cre = /<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g; let cm; while ((cm = cre.exec(rm[1]))) cells.push(nfmInline(cm[1].trim().replace(/\n/g, '<br>'), ctx)); rows.push(cells); }
          const w = Math.max(1, ...rows.map(r => r.length)); for (const r of rows) while (r.length < w) r.push('');
          if (rows.length) push(newBlock('table', { indent: ind, rows, header: at['header-row'] === 'true', headerCol: at['header-column'] === 'true' }));
          break;
        }
        case 'table-of-contents': push(newBlock('toc', { indent: ind })); break;
        case 'breadcrumb': push(newBlock('crumbs', { indent: ind })); break;
        case 'unknown': if (/button/i.test(at.alt || '')) { } break;
        case 'blank-page': break;
        case 'mail': push(newBlock('text', { indent: ind, text: nfmInline(inner.trim(), ctx) })); break;
        default: if (inner.trim()) out.push(...nfmToBlocks(inner, ctx, ind));
      }
      if (rest && rest.trim()) { lines[i] = rest; i--; }
      continue;
    }
    // markdown comum
    if ((m = /^(`{3,})\s*([\w#+.-]*)/.exec(t))) {
      const fence = m[1]; const body = []; i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence)) { body.push(lines[i].replace(/^\t+/, '')); i++; }
      let lang = (m[2] || '').toLowerCase(); if (!lang || lang === 'plain' || lang === 'text' || lang === 'plain text') lang = 'texto simples';
      lang = { js: 'javascript', ts: 'typescript', py: 'python', cpp: 'c++', csharp: 'c#', shell: 'bash', sh: 'bash' }[lang] || lang;
      out.push(newBlock('code', { indent: ind, text: body.join('\n'), lang })); continue;
    }
    if (t === '$$') { const body = []; i++; while (i < lines.length && lines[i].trim() !== '$$') { body.push(lines[i].trim()); i++; } out.push(newBlock('equation', { indent: ind, text: body.join('\n') })); continue; }
    if ((m = /^(#{1,6})\s+(.*)$/.exec(t))) { out.push(newBlock(m[1].length === 1 ? 'h1' : m[1].length === 2 ? 'h2' : 'h3', { indent: ind, text: nfmInline(m[2], ctx) })); continue; }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) { out.push(newBlock('divider', { indent: ind })); continue; }
    if ((m = /^[-*+]\s+\[( |x|X)\]\s?(.*)$/.exec(t))) { out.push(newBlock('todo', { indent: ind, checked: m[1] !== ' ', text: nfmInline(m[2], ctx) })); continue; }
    if ((m = /^[-*+]\s+(.*)$/.exec(t))) { out.push(newBlock('bullet', { indent: ind, text: nfmInline(m[1], ctx) })); continue; }
    if ((m = /^\d+[.)]\s+(.*)$/.exec(t))) { out.push(newBlock('number', { indent: ind, text: nfmInline(m[1], ctx) })); continue; }
    if (/^>/.test(t)) { const body = [t.replace(/^>\s?/, '')]; while (i + 1 < lines.length && /^\s*>/.test(lines[i + 1])) { i++; body.push(lines[i].trim().replace(/^>\s?/, '')); } out.push(newBlock('quote', { indent: ind, text: body.map(l => nfmInline(l, ctx)).join('<br>') })); continue; }
    if (/^\|.*\|$/.test(t)) {
      const rowsRaw = [t]; while (i + 1 < lines.length && /^\s*\|.*\|\s*$/.test(lines[i + 1])) { i++; rowsRaw.push(lines[i].trim()); }
      let header = false; const rows = [];
      rowsRaw.forEach((r, k) => { if (/^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test(r)) { if (k === 1) header = true; return; } rows.push(r.replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map(c => nfmInline(c.trim().replace(/\\\|/g, '|'), ctx))); });
      const w = Math.max(...rows.map(r => r.length)); for (const r of rows) while (r.length < w) r.push('');
      out.push(newBlock('table', { indent: ind, rows, header })); continue;
    }
    if ((m = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(t))) { const b = newBlock('image', { indent: ind, text: nfmInline(m[1], ctx) }); if (/^https?:/.test(m[2])) b.url = m[2]; else b.nsrc = m[2]; out.push(b); continue; }
    // parágrafo (\ no fim = quebra de linha)
    let txt = t; while (/\\$/.test(txt) && i + 1 < lines.length && lines[i + 1].trim()) { i++; txt = txt.replace(/\\$/, '\n') + lines[i].trim(); }
    out.push(newBlock('text', { indent: ind, text: nfmInline(txt, ctx).replace(/\n/g, '<br>') }));
  }
  return out;
}

/* ---------- esquema, valores e visualizações ---------- */
function propIdFor(name, used) { let base = 'p' + norm(name).replace(/[^a-z0-9]+/g, '').slice(0, 10); if (base === 'p') base = 'p' + uid(4); let id = base, n = 2; while (used.has(id)) id = base + n++; used.add(id); return id; }
const NTYPE = { title: 'title', text: 'text', rich_text: 'text', number: 'number', select: 'select', multi_select: 'multi_select', status: 'status', date: 'date', person: 'person', people: 'person', file: 'files', files: 'files', checkbox: 'checkbox', url: 'url', email: 'email', phone_number: 'phone', phone: 'phone', formula: 'formula', relation: 'relation', rollup: 'rollup', created_time: 'created_time', created_by: 'created_by', last_edited_time: 'edited_time', last_edited_by: 'edited_by', auto_increment_id: 'unique_id', unique_id: 'unique_id', button: 'button', location: 'place', place: 'place', verification: 'text', last_visited_time: 'date' };
const NUMMAP = { number: 'number', number_with_commas: 'number_with_commas', percent: 'percent', dollar: 'dollar', euro: 'euro', pound: 'pound', yen: 'yen', yuan: 'yuan', won: 'won', rupee: 'rupee', real: 'real', ruble: 'ruble', franc: 'franc', canadian_dollar: 'canadian_dollar', argentine_peso: 'argentine_peso', mexican_peso: 'mexican_peso', chilean_peso: 'chilean_peso', colombian_peso: 'colombian_peso', lira: 'lira', krona: 'krona', zloty: 'zloty' };
function dateFmtFrom(f) { if (!f) return undefined; f = String(f).toLowerCase(); if (f === 'relative') return 'relative'; if (/full|mmmm/.test(f)) return 'full'; if (/^dd\/|day_month|d\/m/.test(f)) return 'dmy'; if (/^mm\/|month_day|m\/d/.test(f)) return 'mdy'; if (/^yyyy|year_month/.test(f)) return 'ymd'; return undefined; }
function schemaFromNotion(obj, ctx) {
  const used = new Set(['title']); const out = []; const byName = new Map();
  for (const [name, def] of Object.entries(obj || {})) {
    const t = NTYPE[def.type] || 'text';
    const p = { id: t === 'title' ? 'title' : propIdFor(name, used), name: def.name || name, type: t };
    if (def.options) p.options = def.options.map(o => ({ name: o.name, color: o.color || 'default', group: t === 'status' ? ({ to_do: 'todo', todo: 'todo', in_progress: 'doing', complete: 'done', done: 'done' }[o.group || o.groupName] || guessStatusGroup(o.name)) : undefined }));
    if (t === 'status' && def.groups) for (const g of def.groups) for (const on of g.option_names || g.options || []) { const o = p.options.find(x => x.name === (on.name || on)); if (o) o.group = { to_do: 'todo', in_progress: 'doing', complete: 'done' }[g.id || g.name] || o.group; }
    if (t === 'number') p.format = NUMMAP[def.number_format || def.format] || 'number';
    if (def.date_format) p.dateFormat = dateFmtFrom(def.date_format);
    if (def.time_format) p.timeFormat = /h:mm a|12/i.test(def.time_format) && !/H:mm/.test(def.time_format) ? '12' : '24';
    if (t === 'relation') { p._ds = nid(def.dataSourceUrl || def.data_source_id || def.database_id); p._dualDs = def.propertyUrl ? nid(def.propertyUrl.replace(/^collectionProperty:\/\//, '').split('/')[0]) : null; if (def.limit === 1) p.limit = 1; }
    if (t === 'rollup') { const f = (k) => Object.entries(def).find(([kk]) => k.test(kk)); p._rel = (f(/relation/i) || [])[1]; p._target = (f(/rollup_?prop|target|property_name/i) || [])[1]; p.fn = ((f(/function|aggregat/i) || [])[1] || 'show_original').toLowerCase(); }
    if (t === 'unique_id') p.prefix = def.prefix || undefined;
    if (t === 'formula' && def.expression) p.expr = def.expression;
    if (t === 'button') p.label = name;
    if (def.description) p.desc = def.description;
    out.push(p); byName.set(p.name, p);
  }
  if (!out.some(p => p.type === 'title')) out.unshift({ id: 'title', name: 'Nome', type: 'title' });
  out.sort((a, b) => (a.type === 'title' ? -1 : b.type === 'title' ? 1 : 0));
  return out;
}
function valueFromNotion(p, row, ctx) {
  const name = p.name;
  if (p.type === 'date') {
    const s = row['date:' + name + ':start']; if (!s) return undefined;
    const dt = !!row['date:' + name + ':is_datetime']; const e = row['date:' + name + ':end'];
    const v = { s: isoToLocal(s, dt) }; if (e) v.e = isoToLocal(e, dt); return v;
  }
  let v = row[name];
  if (v == null || v === '' || v === '<omitted />') return undefined;
  if (typeof v === 'string' && /^formulaResult:\/\//.test(v)) return undefined;
  const arr = (x) => Array.isArray(x) ? x : (typeof x === 'string' && x.trim().startsWith('[') ? jparse(x, [x]) : [x]);
  switch (p.type) {
    case 'title': return htmlText(nfmInline(String(v), ctx));
    case 'text': return nfmInline(String(v), ctx);
    case 'number': return typeof v === 'number' ? v : parseNum(v);
    case 'checkbox': return v === true || v === '__YES__' || v === 'true';
    case 'multi_select': return arr(v).map(String);
    case 'select': case 'status': return String(v);
    case 'relation': return arr(v).map(nid).filter(Boolean);
    case 'person': case 'created_by': case 'edited_by': return arr(v).map(x => ctx.userName ? ctx.userName(String(x)) : String(x));
    case 'files': return arr(v).map(x => typeof x === 'object' ? { name: x.name || '', url: x.url || '' } : { name: String(x).split('/').pop().split('?')[0], url: String(x) });
    case 'unique_id': { const m = String(v).match(/(\d+)\s*$/); return m ? +m[1] : undefined; }
    case 'created_time': case 'edited_time': return undefined;
    case 'formula': case 'rollup': { if (typeof v === 'number' || typeof v === 'boolean') return v; const s = String(v); if (/^-?[\d.]+$/.test(s)) return +s; if (/^__(YES|NO)__$/.test(s)) return s === '__YES__'; if (/^\d{4}-\d{2}-\d{2}/.test(s)) return { s: isoToLocal(s, /T\d/.test(s) && !/T00:00:00/.test(s)) }; return s; }
    default: return typeof v === 'string' ? htmlText(nfmInline(v, ctx)) : String(v);
  }
}
const NOP = {
  string_is: 'is', string_is_not: 'is_not', string_contains: 'contains', string_does_not_contain: 'not_contains', string_starts_with: 'starts_with', string_ends_with: 'ends_with',
  is_empty: 'empty', is_not_empty: 'not_empty', number_equals: 'eq', number_does_not_equal: 'neq', number_greater_than: 'gt', number_less_than: 'lt', number_greater_than_or_equal_to: 'gte', number_less_than_or_equal_to: 'lte',
  date_is: 'is', date_is_before: 'before', date_is_after: 'after', date_is_on_or_before: 'on_or_before', date_is_on_or_after: 'on_or_after', date_is_within: 'within', date_is_relative_to: 'within',
  enum_is: 'is', enum_is_not: 'is_not', enum_contains: 'contains', enum_does_not_contain: 'not_contains', relation_contains: 'contains', relation_does_not_contain: 'not_contains',
  status_is: 'is', status_is_not: 'is_not', person_contains: 'contains', person_does_not_contain: 'not_contains', checkbox_is: 'cb', checkbox_is_not: 'cbn'
};
function convFilter(f, db, ctx) {
  if (!f) return null;
  if (f.filter && !f.type) f = f.filter;
  if (f.type === 'group' || Array.isArray(f.filters)) { const items = (f.filters || []).map(x => convFilter(x, db, ctx)).filter(Boolean); return { op: f.operator === 'or' ? 'or' : 'and', items }; }
  const p = db.schema.find(x => x.name === f.property); if (!p) return null;
  if ((f.propertyType === 'formula' || f.propertyType === 'rollup') && f.resultFilter) { const r = convFilter(Object.assign({}, f.resultFilter, { property: f.property }), db, ctx); return r; }
  let op = NOP[f.operator] || 'contains'; let val = f.value;
  const one = (x) => { if (x == null) return ''; if (Array.isArray(x)) return x.map(one).filter(Boolean)[0] || ''; if (typeof x !== 'object') return x; if (x.type === 'is_group') return 'group:' + ({ to_do: 'todo', in_progress: 'doing', complete: 'done' }[x.value] || x.value); if (x.type === 'relative') { const v = x.value; if (v === 'custom') return { dir: x.direction, count: x.count, unit: x.unit }; if (v === 'surrounding') return 'this_' + (x.unit || 'week'); return { today: '@today', tomorrow: '@tomorrow', yesterday: '@yesterday', one_week_ago: '@one_week_ago', one_week_from_now: '@one_week_from_now', one_month_ago: '@one_month_ago', one_month_from_now: '@one_month_from_now', this_week: 'this_week', the_past_week: 'past_week', the_past_month: 'past_month', the_past_year: 'past_year', the_next_week: 'next_week', the_next_month: 'next_month', the_next_year: 'next_year', me: 'Você' }[v] || v; } if (x.type === 'exact') return x.value == null ? '' : (typeof x.value === 'object' && x.value.type === 'daterange' ? '' : x.value); return x.value ?? ''; };
  let value = one(val);
  if (op === 'cb' || op === 'cbn') { const on = value === true || value === 'true'; op = (op === 'cb') === on ? 'checked' : 'unchecked'; value = ''; }
  if (p.type === 'relation' && value) value = nid(value) || value;
  if (op === 'within' && typeof value === 'string' && value.startsWith('@')) op = 'is';
  return { prop: p.id, op, value };
}
function viewFromNotion(v, db, ctx) {
  const byName = (n) => db.schema.find(p => p.name === (typeof n === 'object' ? (n.property || n.name) : n));
  const type = { table: 'table', board: 'board', list: 'list', gallery: 'gallery', calendar: 'calendar', timeline: 'timeline', chart: 'chart', form: 'form', map: 'map', dashboard: 'dashboard', feed: 'list' }[v.type] || 'table';
  const out = { id: nid(ctx.viewUrl) || uid(6), name: v.name && v.name.trim() ? v.name : VT[type][0], type, filter: { op: 'and', items: [] }, sort: [], widths: {}, calcs: {}, notion: true };
  if (v.icon) out.icon = /^icons\//.test(v.icon) ? (NICON[v.icon.replace(/^icons\//, '').replace(/_[a-z]+$/, '')] || '') : (/^https?:/.test(v.icon) ? '' : v.icon);
  const dp = v.displayProperties || v.properties || v.visibleProperties;
  if (Array.isArray(dp)) { out.show = dp.map(byName).filter(Boolean).map(p => p.id); for (const d of dp) if (d && typeof d === 'object' && d.width) { const p = byName(d); if (p) out.widths[p.id] = d.width; } }
  else out.show = type === 'table' ? db.schema.map(p => p.id) : [];
  const widths = v.propertyWidths || v.widths || v.columnWidths; if (widths && typeof widths === 'object') for (const [k, w] of Object.entries(widths)) { const p = byName(k); if (p) out.widths[p.id] = +w; }
  if (Array.isArray(v.tableProperties)) for (const tp of v.tableProperties) { const p = byName(tp.property || tp.name); if (p && tp.width) out.widths[p.id] = tp.width; }
  const items = [];
  for (const sf of v.simpleFilters || []) { const c = convFilter(sf.filter || sf, db, ctx); if (c) items.push(c); }
  const adv = v.advancedFilter || v.filter || v.filters; if (adv && (adv.type || adv.filters)) { const c = convFilter(adv, db, ctx); if (c) { if (c.items && c.op === 'and') items.push(...c.items); else items.push(c); } }
  out.filter.items = items;
  const sorts = v.sorts || v.sort || v.sortBy;
  if (Array.isArray(sorts)) out.sort = sorts.map(s => { const p = byName(s.property || s.name); return p ? { prop: p.id, dir: /desc/i.test(s.direction || s.dir || '') ? 'desc' : 'asc' } : null; }).filter(Boolean);
  const gb = v.groupBy || v.group_by; if (gb && (gb.property || typeof gb === 'string')) { const p = byName(gb.property || gb); if (p) out.group = { prop: p.id, byGroup: /group/i.test(gb.groupBy || gb.by || '') , hideEmpty: !!(gb.hideEmptyGroups || gb.hideEmpty || gb.hide_empty), sort: /desc/i.test((gb.sort && gb.sort.type) || '') ? 'desc' : 'asc', dateBy: gb.dateGroupBy || gb.groupDatesBy || undefined }; }
  const sg = v.subGroupBy || v.sub_group_by; if (sg && (sg.property || typeof sg === 'string')) { const p = byName(sg.property || sg); if (p) out.subGroup = { prop: p.id, byGroup: /group/i.test(sg.groupBy || ''), hideEmpty: !!(sg.hideEmptyGroups || sg.hideEmpty) }; }
  const cal = v.calendarBy || v.calendarProperty || v.calendar_by; if (cal) { const p = byName(cal.property || cal); if (p) out.calBy = p.id; }
  const tl = v.timelineBy || v.timeline_by; if (tl) { const s = byName(tl.start || tl.property || tl.startProperty || tl); const e = tl.end || tl.endProperty ? byName(tl.end || tl.endProperty) : null; out.tl = { start: s && s.id, end: e && e.id, zoom: ({ hours: 'day', day: 'day', week: 'week', bi_week: 'biweek', month: 'month', quarter: 'quarter', year: 'year' })[v.timelineZoom || v.zoom] || 'week', table: v.showTable !== false }; if (s) out.calBy = s.id; }
  if (v.cardSize) out.cardSize = v.cardSize; if (v.cardLayoutMode === 'compact' || v.cardLayout === 'compact') out.cardLayout = 'compact';
  const cv = v.cover || v.cardCover;
  if (cv) { if (cv.type === 'page_cover') out.cover = 'page_cover'; else if (cv.type === 'page_content') out.cover = 'page_content'; else if (cv.type === 'property' || cv.property) { const p = byName(cv.property); out.cover = p ? 'prop:' + p.id : 'none'; } else if (cv.type === 'none') out.cover = 'none'; }
  else if (type === 'board') out.cover = 'none';
  if (v.coverAspect === 'contain' || (cv && cv.aspect === 'contain')) out.coverFit = 'contain';
  if (Array.isArray(v.wrapProperties) ? v.wrapProperties.length : v.wrapProperties) out.wrapProps = true;
  if (v.wrapCells || v.wrap_cells) out.wrapAll = true;
  if (v.frozenColumns || v.freezeColumns) out.freeze = +(v.frozenColumns || v.freezeColumns);
  if (v.defaultPageTemplate) out.defaultTemplate = nid(v.defaultPageTemplate);
  if (v.openPageIn || v.openPagesIn) out.openIn = /center/i.test(v.openPageIn || v.openPagesIn) ? 'center' : /full/i.test(v.openPageIn || v.openPagesIn) ? 'full' : 'side';
  if (type === 'chart') {
    const c = v.chart || v; const xp = out.group && db.schema.find(p => p.id === out.group.prop);
    out.chart = { type: c.chartType || c.type === 'chart' && 'column' || c.type || 'column', x: xp ? xp.id : null, agg: 'count_all', color: c.color || c.chartColor || 'auto', height: c.height || 'medium', sort: { x_ascending: 'x_asc', x_descending: 'x_desc', y_ascending: 'y_asc', y_descending: 'y_desc' }[c.sort || c.chartSort] || 'x_asc', caption: c.caption || '' };
    if (!['column', 'bar', 'line', 'donut', 'number'].includes(out.chart.type)) out.chart.type = 'column';
    const ag = c.aggregate || c.aggregation; if (ag) { const f = (ag.function || ag.type || ag.aggregator || '').toLowerCase(); const ap = byName(ag.property || ag.on); if (ap && f && f !== 'count') { out.chart.agg = AGG_ALIAS[f] || f; out.chart.aggProp = ap.id; } }
    const st = c.stackBy || c.stack_by; if (st) { const p = byName(st.property || st); if (p) out.chart.stack = p.id; }
    delete out.group;
  }
  if (type === 'calendar' && !out.calBy) { const d = db.schema.find(p => p.type === 'date'); if (d) out.calBy = d.id; }
  if (type === 'board' && !out.group) { const g = db.schema.find(p => p.type === 'status') || db.schema.find(p => p.type === 'select'); if (g) out.group = { prop: g.id }; }
  if (type === 'dashboard' && Array.isArray(v.widgets || v.views)) out.widgets = [];
  return out;
}

/* ---------- rastreamento ---------- */
async function importFromNotion(roots, { log = () => { }, progress = () => { }, into = null, rowContentLimit = 300, children = true } = {}) {
  const pages = new Map();       // id -> registro
  const dbByDs = new Map();      // dsId -> dbId
  const dsInfo = new Map();      // dsId -> {schemaRaw, layout, templates, title, icon, url}
  const queue = []; const seen = new Set();
  const users = new Map(); const linkFix = []; const srcNeeded = [];
  const dsUrlOf = (hex) => 'collection://' + hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
  let calls = 0;
  const tick = (msg) => { calls++; if (msg) log(msg); progress(calls); };
  // usuários (para nomes de pessoas)
  try { const u = await nCall('notion-get-users', {}); const walk = (o) => { if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === 'object') { if (o.id && (o.name || o.email)) users.set(nid(o.id) || o.id, o.name || o.email); for (const k in o) if (typeof o[k] === 'object') walk(o[k]); } }; walk(u); } catch (e) { }
  const userName = (u) => users.get(nid(u)) || users.get(u) || (/^user:/.test(u) ? 'Usuário do Notion' : u);
  const ctxBase = { userName };
  for (const r of roots) queue.push({ id: nid(r.id || r.url), parent: into, kind: r.type === 'database' ? 'database' : 'page', root: true });
  const child = new Set();
  while (queue.length) {
    const job = queue.shift(); if (!job.id || seen.has(job.id + job.kind)) continue; seen.add(job.id + job.kind);
    try {
      if (job.kind === 'ds') { if (!dbByDs.has(job.id)) await ensureDataSource(dsUrlOf(job.id), job.id, { lite: true }); }
      else if (job.kind === 'database') await doDatabase(job); else await doPage(job);
    } catch (e) { log('⚠ ' + (job.title || job.id) + ': ' + nErr(e)); if (/reconect|conectado|permitir|disponível nesta/i.test(nErr(e))) throw e; }
  }
  async function doPage(job) {
    const p = await nCall('notion-fetch', { id: job.id }); tick();
    if (p && p.metadata && p.metadata.type === 'database') return doDatabase(job, p);
    const text = (p && p.text) || '';
    const head = /<page\b([^>]*)>/.exec(text); const at = head ? tagAttrs(head[1]) : {};
    const propsJson = jparse(cut(text, '<properties>', '</properties>') || '{}', {});
    const content = cut(text, '<content>', '</content>') || '';
    const rec = pages.get(job.id) || { id: job.id, parent: job.parent, kind: 'page', props: {}, createdAt: Date.now() };
    rec.title = p.title || propsJson.title || rec.title || '';
    rec.icon = iconFrom(p.icon) || (at.icon ? iconFrom(at.icon) : rec.icon || '');
    rec.cover = coverFrom(p.cover) || rec.cover || '';
    rec.full = !!p.full_width; rec.small = !!p.small_text; rec.locked = /\slocked(\s|>|=)/.test(head ? head[0] : '') || at.locked === 'true';
    if (p.page_last_edited_at) rec.updatedAt = Date.parse(p.page_last_edited_at) || Date.now();
    const kids = [];
    const ctx = Object.assign({}, ctxBase, {
      onChild: (id, kind, info) => { kids.push({ id, kind, info }); },
      isChildPage: () => true
    });
    rec.blocks = nfmToBlocks(content, ctx);
    rec.order = rec.order || (Date.now() + pages.size);
    pages.set(rec.id, rec);
    log('Página: ' + (rec.title || 'Sem título'));
    if (children) for (const k of kids) { child.add(k.id); queue.push({ id: k.id, parent: rec.id, kind: k.kind, title: k.info && k.info.title, inline: k.info && k.info.inline, fromBlock: true }); }
  }
  async function doDatabase(job, pre) {
    const p = pre || await nCall('notion-fetch', { id: job.id }); if (!pre) tick();
    const text = (p && p.text) || '';
    const title = (/The title of this Database is: (.*)/.exec(text) || [])[1] || p.title || 'Sem título';
    const anc = nid((/<parent-page url="([^"]+)"/.exec(text) || [])[1]);
    const dsUrls = [...text.matchAll(/<data-source url="(collection:\/\/[^"]+)"/g)].map(m => m[1]);
    const views = [...text.matchAll(/<view url="([^"]+)">\s*([\s\S]*?)<\/view>/g)].map(m => ({ url: m[1], json: jparse(m[2].trim(), null) })).filter(v => v.json);
    let firstDb = null;
    for (const dsu of dsUrls) {
      const dsId = nid(dsu);
      const dbId = await ensureDataSource(dsu, dsId, job);
      if (!firstDb) firstDb = dbId;
      const db = pages.get(dbId);
      const myViews = views.filter(v => !v.json.dataSourceUrl || nid(v.json.dataSourceUrl) === dsId).map(v => viewFromNotion(v.json, db, { viewUrl: v.url }));
      if (dbId === job.id) { db.views = myViews.length ? myViews : db.views; db.title = title; if (anc) db._anc = anc; if (p.icon && !db.icon) db.icon = iconFrom(p.icon); if (job.parent && !db._placed) { db.parent = job.parent; db._placed = true; } }
      else if (myViews.length) job.linkedViews = (job.linkedViews || []).concat(myViews.map(v => Object.assign(v, { _db: dbId })));
    }
    if (firstDb) job.resolved = firstDb;
    // o bloco que apontava para este banco passa a apontar para a fonte de dados certa
    if (!job.srcOnly) linkFix.push({ blockRef: job.id, dbId: firstDb, views: job.linkedViews || null });
    log('Banco de dados: ' + title);
  }
  async function ensureDataSource(dsu, dsId, job) {
    if (dbByDs.has(dsId)) return dbByDs.get(dsId);
    const ds = await nCall('notion-fetch', { id: dsu }); tick();
    const text = ds.text || '';
    const state = jparse(cut(text, '<data-source-state>', '</data-source-state>') || '{}', {});
    const layout = jparse((cut(text, '<page-layout>', '</page-layout>') || '').trim() || 'null', null);
    const dbId = nid(ds.url) || dsId;
    dbByDs.set(dsId, dbId);
    const schema = schemaFromNotion(state.schema || {}, ctxBase);
    const db = pages.get(dbId) || { id: dbId, kind: 'db', parent: job && job.id === dbId ? job.parent : null, props: {}, blocks: [], createdAt: Date.now(), order: Date.now() + pages.size };
    db.kind = 'db'; db.title = state.name || ds.title || db.title || 'Sem título'; db.icon = iconFrom(state.icon) || iconFrom(ds.icon) || db.icon || ''; db.schema = schema; db._ds = dsId;
    db.views = db.views || [];
    if (layout) db.layout = layoutFromNotion(layout, schema);
    pages.set(dbId, db);
    if (!(job && job.id === dbId)) { srcNeeded.push(dbId); queue.push({ id: dbId, kind: 'database', parent: null, srcOnly: true }); }
    // linhas
    let cursor = null, n = 0; const rowsSeen = [];
    do {
      const data = { mode: 'rows', data_source_url: dsu, limit: 100 }; if (cursor) data.start_cursor = cursor;
      const res = await nCall('notion-query-data-sources', { data }); tick();
      for (const r of res.results || []) {
        const id = nid(r.url); if (!id) continue;
        const row = pages.get(id) || { id, parent: dbId, kind: 'page', props: {}, blocks: [], order: n };
        row.parent = dbId; row.order = n++;
        row.createdAt = Date.parse(r.createdTime || r['Criado em'] || '') || row.createdAt || Date.now();
        for (const p of schema) {
          if (p.type === 'title') { row.title = valueFromNotion(p, r, ctxBase) || ''; continue; }
          if (p.type === 'created_time') { const c = Date.parse(r[p.name] || ''); if (c) row.createdAt = c; continue; }
          if (p.type === 'edited_time') { const c = Date.parse(r[p.name] || ''); if (c) row._edited = c; continue; }
          const v = valueFromNotion(p, r, ctxBase); if (v !== undefined && !(Array.isArray(v) && !v.length)) row.props[p.id] = v;
        }
        pages.set(id, row); rowsSeen.push(row);
      }
      cursor = res.has_more ? res.next_cursor : null;
      if (n && n % 500 === 0) log('… ' + n + ' itens de ' + db.title);
    } while (cursor);
    log(db.title + ': ' + n + (n === 1 ? ' item' : ' itens'));
    for (const p of schema) if (p.type === 'unique_id') p.next = 1 + Math.max(0, ...rowsSeen.map(r => +(r.props[p.id]) || 0));
    // conteúdo das páginas dos itens
    const lim = job && job.lite ? 0 : rowContentLimit;
    const todo = rowsSeen.slice(0, lim);
    if (todo.length) log('Lendo o conteúdo de ' + todo.length + ' páginas de ' + db.title + '…');
    await pool(todo, 3, async (row) => {
      try {
        const p = await nCall('notion-fetch', { id: row.id }); tick();
        const t = p.text || ''; const head = /<page\b([^>]*)>/.exec(t);
        row.icon = iconFrom(p.icon) || row.icon || ''; row.cover = coverFrom(p.cover) || ''; row.full = !!p.full_width; row.small = !!p.small_text;
        row.locked = head ? /\slocked(\s|>|=)/.test(head[0]) : false;
        const kids = [];
        row.blocks = nfmToBlocks(cut(t, '<content>', '</content>') || '', Object.assign({}, ctxBase, { onChild: (id, kind, info) => kids.push({ id, kind, info }), isChildPage: () => true }));
        if (children) for (const k of kids) queue.push({ id: k.id, parent: row.id, kind: k.kind, title: k.info && k.info.title, fromBlock: true });
      } catch (e) { if (e && (e.code === 'needs_reauth' || e.code === 'server_not_connected')) throw e; }
    });
    if (rowsSeen.length > lim && lim > 0) log('As outras ' + (rowsSeen.length - lim) + ' páginas de ' + db.title + ' vieram só com as propriedades.');
    // modelos
    for (const tp of state.page_templates || []) {
      const id = nid(tp.url); if (!id) continue;
      try {
        const p = await nCall('notion-fetch', { id }); tick();
        const t = p.text || ''; const pj = jparse(cut(t, '<properties>', '</properties>') || '{}', {});
        const rec = { id, parent: dbId, kind: 'page', template: true, title: tp.name || p.title || 'Modelo', tplTitle: p.title || '', icon: iconFrom(p.icon), cover: coverFrom(p.cover), props: {}, blocks: nfmToBlocks(cut(t, '<content>', '</content>') || '', ctxBase), createdAt: Date.now(), order: Date.now() };
        const flat = {}; for (const [k, v] of Object.entries(pj)) flat[k] = v;
        for (const p2 of schema) { if (p2.type === 'title') continue; const v = valueFromNotion(p2, flat, ctxBase); if (v !== undefined) rec.props[p2.id] = v; }
        pages.set(id, rec);
      } catch (e) { }
    }
    // bancos relacionados (para as relações não ficarem vazias)
    for (const p of schema) if (p.type === 'relation' && p._ds && !dbByDs.has(p._ds)) queue.push({ id: p._ds, kind: 'ds', lite: true });
    return dbId;
  }
  // ligações finais
  const all = [...pages.values()];
  const fixMap = new Map(linkFix.map(f => [f.blockRef, f]));
  const fixBlocks = (bs) => { for (const b of bs || []) { if (b.type === 'columns') for (const c of b.cols || []) fixBlocks(c.blocks); if (b.type === 'tabs') for (const t of b.tabs || []) fixBlocks(t.blocks); if (b.type === 'synced') fixBlocks(b.blocks); if (b.nref) { const f = fixMap.get(b.nref); if (f && f.dbId) { b.pageId = f.dbId; if (f.dbId !== b.nref && f.views && f.views.length) { b.type = 'db'; b.views = f.views.map(v => { const c = clone(v); delete c._db; return c; }); } } delete b.nref; } } };
  for (const p of all) fixBlocks(p.blocks);
  // blocos sincronizados: cópias apontam para o original quando ele veio junto
  const syncOrig = new Map();
  const scanSync = (p, bs) => { for (const b of bs || []) { if (b.type === 'columns') for (const c of b.cols || []) scanSync(p, c.blocks); if (b.type === 'tabs') for (const t of b.tabs || []) scanSync(p, t.blocks); if (b.type === 'synced') { if (b.nsync) syncOrig.set(b.nsync, { page: p.id, block: b.id }); scanSync(p, b.blocks); } } };
  for (const p of all) scanSync(p, p.blocks);
  const linkSync = (bs) => { for (const b of bs || []) { if (b.type === 'columns') for (const c of b.cols || []) linkSync(c.blocks); if (b.type === 'tabs') for (const t of b.tabs || []) linkSync(t.blocks); if (b.type === 'synced') { const o = b.nsyncRef && syncOrig.get(b.nsyncRef); if (o) { b.ref = o; delete b.blocks; } delete b.nsync; delete b.nsyncRef; if (b.blocks) linkSync(b.blocks); } } };
  for (const p of all) linkSync(p.blocks);
  // relações de mão dupla e alvos
  for (const db of all.filter(p => p.kind === 'db')) for (const p of db.schema) {
    if (p.type === 'relation') { p.target = dbByDs.get(p._ds) || null; if (p._dualDs && p.target) { const t = pages.get(p.target); const back = t && t.schema.find(x => x.type === 'relation' && x._ds === db._ds && x._dualDs && x !== p); if (back) { p.dual = back.id; back.dual = p.id; } } delete p._ds; delete p._dualDs; }
    if (p.type === 'rollup') { const rel = db.schema.find(x => x.name === p._rel || x.id === p._rel); p.rel = rel ? rel.id : null; const t = rel && pages.get(rel.target || dbByDs.get(rel._ds)); const tp = t && t.schema.find(x => x.name === p._target); p.tprop = tp ? tp.id : null; delete p._rel; delete p._target; }
  }
  for (const db of all.filter(p => p.kind === 'db')) { delete db._ds; delete db._placed; }
  // bancos cujo lugar original não foi importado
  let holder = null;
  for (const id of srcNeeded) { const db = pages.get(id); if (db && !db.parent && db._anc && pages.has(db._anc) && db._anc !== id) { db.parent = db._anc; const par = pages.get(db._anc); if (par.blocks && !JSON.stringify(par.blocks).includes(id)) par.blocks.push(newBlock('page', { pageId: id })); } if (db && !db.parent && !roots.some(r => nid(r.id || r.url) === id)) { if (!holder) { holder = { id: uid(), parent: into, kind: 'page', title: 'Bancos de dados vinculados', icon: '🗃️', blocks: [], props: {}, createdAt: Date.now(), order: Date.now() }; pages.set(holder.id, holder); } db.parent = holder.id; holder.blocks.push(newBlock('page', { pageId: id })); } }
  for (const p of all) { delete p._anc; if (p._edited) { p.updatedAt = p._edited; delete p._edited; } p.updatedAt = Math.max(p.updatedAt || 0, Date.now()); if (!p.blocks) p.blocks = []; if (!p.props) p.props = {}; if (p.kind === 'db') normalizeDb(p); }
  log(`Pronto para salvar: ${pages.size} páginas (${calls} consultas ao Notion).`);
  return [...pages.values()];
}
function layoutFromNotion(l, schema) {
  const out = { props: [] };
  const byName = (n) => schema.find(p => p.name === n);
  const take = (mods) => { for (const m of mods || []) { if (m.type === 'properties') { for (const e of m.properties || []) { const p = byName(e.property); if (p) out.props.push({ id: p.id, vis: e.visibility || 'show' }); } for (const s of m.sections || []) for (const e of s.properties || []) { const p = byName(e.property); if (p) out.props.push({ id: p.id, vis: e.visibility || 'show' }); } } if (m.type === 'property') { const p = byName(m.property); if (p) out.props.push({ id: p.id, vis: 'show' }); } if (m.type === 'title' && m.pinnedProperties) for (const n of m.pinnedProperties) { const p = byName(n); if (p) out.props.push({ id: p.id, vis: 'show' }); } } };
  take(l.main); take(l.sidebar); if (l.tab) take(l.tab.modules);
  if (l.format && l.format.propertyIcons === 'hide') out.icons = false;
  if (l.format && l.format.pageFullWidth) out.full = true;
  return out;
}
async function pool(items, n, fn) { const q = items.slice(); await Promise.all(Array.from({ length: Math.min(n, q.length) }, async () => { while (q.length) await fn(q.shift()); })); }

/* busca para escolher o que importar */
async function notionSearch(q) { const r = await nCall('notion-search', { query: q || 'a', page_size: 25, max_highlight_length: 0 }); return (r && r.results) || []; }

async function importFromNotionMcpFull(roots, opts) { const out = await importFromNotion(roots.map(r => ({ id: r.id, type: r.type })), Object.assign({ rowContentLimit: 100000, children: true }, opts)); return out; }
