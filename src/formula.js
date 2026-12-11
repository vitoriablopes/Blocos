/* Bloco — valores de propriedades, fórmulas (sintaxe do Notion 2.0), rollups, cálculos e formatos */
'use strict';

/* ---------- valores ---------- */
let VEPOCH = 0; const VCACHE = new Map();
function bumpValues() { VEPOCH++; VCACHE.clear(); }
function isoLocal(ms) { const d = new Date(ms); return ymd(d) + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
function dbOf(row) { return row && row.parent ? Store.get(row.parent) : null; }
function propByName(db, name) { if (!db || !db.schema) return null; const n = String(name).trim(); return db.schema.find(p => p.name === n) || db.schema.find(p => p.name.trim().toLowerCase() === n.toLowerCase()) || db.schema.find(p => p.id === n); }

/* valor "cru" normalizado de uma propriedade de um item */
function valueOf(row, prop, depth = 0) {
  if (!row || !prop) return null;
  const t = prop.type;
  const raw = row.props ? row.props[prop.id] : undefined;
  switch (t) {
    case 'title': return row.title || '';
    case 'created_time': return { s: isoLocal(row.createdAt || Date.now()) };
    case 'edited_time': case 'last_edited_time': return { s: isoLocal(row.updatedAt || row.createdAt || Date.now()) };
    case 'created_by': return raw != null ? [].concat(raw) : [row.createdBy || 'Você'];
    case 'edited_by': case 'last_edited_by': return raw != null ? [].concat(raw) : [row.editedBy || row.createdBy || 'Você'];
    case 'multi_select': case 'person': case 'relation': return Array.isArray(raw) ? raw : (raw ? [raw] : []);
    case 'files': return Array.isArray(raw) ? raw : [];
    case 'checkbox': return !!raw;
    case 'number': case 'unique_id': return raw == null || raw === '' || isNaN(raw) ? null : Number(raw);
    case 'date': return raw && raw.s ? raw : null;
    case 'formula': {
      if (!prop.expr) return raw === undefined ? null : raw;
      const key = row.id + '|' + prop.id;
      if (VCACHE.has(key)) return VCACHE.get(key);
      if (depth > 12) return null;
      let out = null;
      try { out = fromFormula(evalFormula(prop.expr, row, depth + 1)); } catch (e) { out = { __err: e.message || String(e) }; }
      VCACHE.set(key, out); return out;
    }
    case 'rollup': {
      const db = dbOf(row);
      const rel = db && db.schema.find(p => p.id === prop.rel);
      if (!rel) return raw === undefined ? null : raw;
      const key = row.id + '|' + prop.id;
      if (VCACHE.has(key)) return VCACHE.get(key);
      const target = Store.get(rel.target);
      const tprop = target && target.schema.find(p => p.id === prop.tprop);
      const pages = (valueOf(row, rel) || []).map(id => Store.get(id)).filter(p => p && !p.trashed);
      let out = null;
      if (tprop) out = aggregate(pages, tprop, prop.fn || 'show_original', depth + 1).value;
      VCACHE.set(key, out); return out;
    }
    case 'button': return null;
    default: return raw == null ? '' : raw;
  }
}
/* tipo efetivo (fórmulas e rollups se comportam como o tipo do resultado) */
function kindOf(prop, v) {
  const t = prop.type;
  if (t === 'formula' || t === 'rollup') {
    if (prop.type === 'rollup' && prop.fn && /^(show_original|show_unique)$/.test(prop.fn)) return 'list';
    if (v == null) return prop.rtype || 'text';
    if (typeof v === 'number') return 'number';
    if (typeof v === 'boolean') return 'checkbox';
    if (Array.isArray(v)) return 'list';
    if (typeof v === 'object' && v.s) return 'date';
    return 'text';
  }
  if (t === 'unique_id') return 'number';
  if (t === 'created_time' || t === 'edited_time' || t === 'last_edited_time') return 'date';
  if (t === 'created_by' || t === 'edited_by' || t === 'last_edited_by') return 'person';
  return t;
}
function isEmptyV(v) { return v == null || v === '' || v === false && false || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && 's' in v && !v.s); }
function plainText(v) {
  if (v == null) return '';
  if (Array.isArray(v)) return v.map(x => typeof x === 'object' && x ? (x.name || x.title || (x.__page ? (Store.get(x.__page) || {}).title : '') || '') : (Store.get(x) && /^[a-z0-9]{10,}$/.test(x) ? Store.get(x).title || 'Sem título' : String(x))).join(', ');
  if (typeof v === 'object' && v.s) return v.s + (v.e ? ' → ' + v.e : '');
  if (typeof v === 'object' && v.__err) return '';
  if (typeof v === 'string') return htmlText(v);
  return String(v);
}

/* ---------- formatos ---------- */
const NUMFMT = {
  number: 'Número', number_with_commas: 'Número com separador', percent: 'Porcentagem',
  real: 'Real (R$)', dollar: 'Dólar (US$)', euro: 'Euro (€)', pound: 'Libra (£)', yen: 'Iene (¥)', yuan: 'Yuan (CN¥)', won: 'Won (₩)', rupee: 'Rupia (₹)',
  canadian_dollar: 'Dólar canadense', ruble: 'Rublo', franc: 'Franco suíço', peso: 'Peso', argentine_peso: 'Peso argentino', mexican_peso: 'Peso mexicano', chilean_peso: 'Peso chileno', colombian_peso: 'Peso colombiano', lira: 'Lira turca', krona: 'Coroa sueca', zloty: 'Zloty'
};
const CURR = { real: 'BRL', dollar: 'USD', euro: 'EUR', pound: 'GBP', yen: 'JPY', yuan: 'CNY', won: 'KRW', rupee: 'INR', canadian_dollar: 'CAD', ruble: 'RUB', franc: 'CHF', peso: 'MXN', argentine_peso: 'ARS', mexican_peso: 'MXN', chilean_peso: 'CLP', colombian_peso: 'COP', lira: 'TRY', krona: 'SEK', zloty: 'PLN', brl: 'BRL', usd: 'USD', eur: 'EUR' };
function fmtNumber(v, prop) {
  if (v == null || v === '' || isNaN(v)) return '';
  const n = Number(v); const f = (prop && prop.format) || 'number';
  const dec = prop && prop.decimals != null && prop.decimals !== '' ? { minimumFractionDigits: +prop.decimals, maximumFractionDigits: +prop.decimals } : null;
  try {
    if (CURR[f]) return new Intl.NumberFormat('pt-BR', Object.assign({ style: 'currency', currency: CURR[f] }, dec || {})).format(n);
    if (f === 'percent') return new Intl.NumberFormat('pt-BR', Object.assign({ style: 'percent', maximumFractionDigits: 2 }, dec || {})).format(n);
    if (f === 'int') return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(n);
    if (f === 'number_with_commas') return new Intl.NumberFormat('pt-BR', Object.assign({ maximumFractionDigits: 10 }, dec || {})).format(n);
    return dec ? new Intl.NumberFormat('pt-BR', Object.assign({ useGrouping: false }, dec)).format(n) : new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 10, useGrouping: false }).format(n);
  } catch (e) { return String(n); }
}
const DATEFMT = { default: 'Padrão (9 de dez. de 2026)', full: 'Completa (9 de dezembro de 2026)', dmy: 'Dia/Mês/Ano', mdy: 'Mês/Dia/Ano', ymd: 'Ano/Mês/Dia', relative: 'Relativa (Hoje, Amanhã…)' };
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
function fmtOneDate(s, prop) {
  const d = parseYmd(s); if (!d) return '';
  const f = (prop && prop.dateFormat) || 'default';
  let out;
  if (f === 'full') out = d.getDate() + ' de ' + MESES[d.getMonth()] + ' de ' + d.getFullYear();
  else if (f === 'dmy') out = pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear();
  else if (f === 'mdy') out = pad2(d.getMonth() + 1) + '/' + pad2(d.getDate()) + '/' + d.getFullYear();
  else if (f === 'ymd') out = d.getFullYear() + '/' + pad2(d.getMonth() + 1) + '/' + pad2(d.getDate());
  else if (f === 'relative') {
    const t = new Date(); t.setHours(0, 0, 0, 0); const dd = new Date(d); dd.setHours(0, 0, 0, 0);
    const diff = Math.round((dd - t) / 864e5);
    out = diff === 0 ? 'Hoje' : diff === 1 ? 'Amanhã' : diff === -1 ? 'Ontem' : (diff > 1 && diff < 7) ? ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'][d.getDay()] : DF.format(d).replace(/\./g, '');
  } else out = DF.format(d).replace(/\./g, '');
  if (/T\d/.test(s)) {
    const h = d.getHours(), m = pad2(d.getMinutes());
    out += ' ' + ((prop && prop.timeFormat === '12') ? ((h % 12 || 12) + ':' + m + (h < 12 ? ' AM' : ' PM')) : (h + ':' + m));
  }
  return out;
}
function fmtDateV(v, prop) { if (!v || !v.s) return ''; return fmtOneDate(v.s, prop) + (v.e ? ' → ' + fmtOneDate(v.e, prop) : ''); }
function displayText(row, prop) {
  const v = valueOf(row, prop);
  const k = kindOf(prop, v);
  if (v && typeof v === 'object' && v.__err) return '⚠ ' + v.__err;
  if (prop.type === 'unique_id') return v == null ? '' : (prop.prefix ? prop.prefix + '-' : '') + v;
  if (k === 'number') return fmtNumber(v, prop);
  if (k === 'date') return fmtDateV(v, prop);
  if (k === 'checkbox') return v ? 'Sim' : 'Não';
  if (prop.type === 'relation') return (v || []).map(id => (Store.get(id) || {}).title || 'Sem título').join(', ');
  if (prop.type === 'files') return (v || []).map(f => f.name || f.url).join(', ');
  return plainText(v);
}

/* ---------- agregações (cálculos da tabela e rollups) ---------- */
const AGG = {
  show_original: 'Mostrar original', show_unique: 'Mostrar únicos', count_all: 'Contar tudo', count_values: 'Contar valores', count_unique: 'Contar únicos',
  count_empty: 'Contar vazios', count_not_empty: 'Contar não vazios', percent_empty: '% vazios', percent_not_empty: '% não vazios',
  sum: 'Soma', average: 'Média', median: 'Mediana', min: 'Mínimo', max: 'Máximo', range: 'Intervalo',
  earliest: 'Data mais antiga', latest: 'Data mais recente', date_range: 'Intervalo de datas',
  checked: 'Marcadas', unchecked: 'Desmarcadas', percent_checked: '% marcadas', percent_unchecked: '% desmarcadas'
};
const AGG_ALIAS = { count: 'count_all', unique: 'count_unique', empty: 'count_empty', not_empty: 'count_not_empty', earliest_date: 'earliest', latest_date: 'latest', mean: 'average', avg: 'average' };
function aggsFor(kind) {
  const base = ['count_all', 'count_values', 'count_unique', 'count_empty', 'count_not_empty', 'percent_empty', 'percent_not_empty'];
  if (kind === 'number') return [...base, 'sum', 'average', 'median', 'min', 'max', 'range'];
  if (kind === 'date') return [...base, 'earliest', 'latest', 'date_range'];
  if (kind === 'checkbox') return ['count_all', 'checked', 'unchecked', 'percent_checked', 'percent_unchecked'];
  return base;
}
function aggregate(rows, prop, fn, depth = 0) {
  fn = AGG_ALIAS[fn] || fn;
  const vals = rows.map(r => valueOf(r, prop, depth));
  const n = rows.length;
  const empty = vals.filter(v => prop.type === 'checkbox' ? false : isEmptyV(v)).length;
  const flat = vals.flatMap(v => Array.isArray(v) ? v : (isEmptyV(v) ? [] : [v]));
  const nums = flat.map(v => typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' && !isNaN(v) ? Number(v) : null)).filter(v => v != null);
  const dates = flat.filter(v => v && typeof v === 'object' && v.s).map(v => v.s).sort();
  const pct = (x) => n ? Math.round(x / n * 1000) / 10 : 0;
  const key = (v) => typeof v === 'object' ? JSON.stringify(v) : String(v);
  switch (fn) {
    case 'show_original': return { kind: 'list', value: flat };
    case 'show_unique': { const seen = new Set(); return { kind: 'list', value: flat.filter(v => { const k = key(v); if (seen.has(k)) return false; seen.add(k); return true; }) }; }
    case 'count_all': return { kind: 'number', value: n };
    case 'count_values': return { kind: 'number', value: flat.length };
    case 'count_unique': return { kind: 'number', value: new Set(flat.map(key)).size };
    case 'count_empty': return { kind: 'number', value: empty };
    case 'count_not_empty': return { kind: 'number', value: n - empty };
    case 'percent_empty': return { kind: 'percent', value: pct(empty) };
    case 'percent_not_empty': return { kind: 'percent', value: pct(n - empty) };
    case 'sum': return { kind: 'number', value: nums.reduce((a, b) => a + b, 0) };
    case 'average': return { kind: 'number', value: nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null };
    case 'median': { if (!nums.length) return { kind: 'number', value: null }; const s = nums.slice().sort((a, b) => a - b), m = s.length >> 1; return { kind: 'number', value: s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }; }
    case 'min': return { kind: 'number', value: nums.length ? Math.min(...nums) : null };
    case 'max': return { kind: 'number', value: nums.length ? Math.max(...nums) : null };
    case 'range': return { kind: 'number', value: nums.length ? Math.max(...nums) - Math.min(...nums) : null };
    case 'earliest': return { kind: 'date', value: dates.length ? { s: dates[0] } : null };
    case 'latest': return { kind: 'date', value: dates.length ? { s: dates[dates.length - 1] } : null };
    case 'date_range': { if (!dates.length) return { kind: 'text', value: '' }; const d = Math.round((parseYmd(dates[dates.length - 1]) - parseYmd(dates[0])) / 864e5); return { kind: 'text', value: d + (d === 1 ? ' dia' : ' dias') }; }
    case 'checked': return { kind: 'number', value: vals.filter(Boolean).length };
    case 'unchecked': return { kind: 'number', value: vals.filter(v => !v).length };
    case 'percent_checked': return { kind: 'percent', value: pct(vals.filter(Boolean).length) };
    case 'percent_unchecked': return { kind: 'percent', value: pct(vals.filter(v => !v).length) };
    default: return { kind: 'text', value: '' };
  }
}
function fmtAgg(a, prop) {
  if (!a || a.value == null || a.value === '') return '';
  if (a.kind === 'percent') return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(a.value) + '%';
  if (a.kind === 'number') return prop && (prop.type === 'number' || prop.type === 'formula' || prop.type === 'rollup') && prop.format ? fmtNumber(a.value, prop) : new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(a.value);
  if (a.kind === 'date') return fmtDateV(a.value, prop);
  if (a.kind === 'list') return plainText(a.value);
  return String(a.value);
}

/* ---------- fórmulas ---------- */
class FErr extends Error { }
function tokenize(src) {
  const out = []; let i = 0; const s = String(src);
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '/' && s[i + 1] === '*') { const j = s.indexOf('*/', i + 2); i = j < 0 ? s.length : j + 2; continue; }
    if (c === '/' && s[i + 1] === '/') { while (i < s.length && s[i] !== '\n') i++; continue; }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(s[i + 1]))) { const m = /^[0-9]*\.?[0-9]+(e[+-]?[0-9]+)?/i.exec(s.slice(i)); out.push({ t: 'num', v: parseFloat(m[0]) }); i += m[0].length; continue; }
    if (c === '"' || c === "'" || c === '“' || c === '”') {
      const q = c === '“' ? '”' : c; let j = i + 1, v = '';
      while (j < s.length && s[j] !== q && !(q === '”' && s[j] === '"')) { if (s[j] === '\\' && j + 1 < s.length) { const n = s[j + 1]; v += n === 'n' ? '\n' : n === 't' ? '\t' : n; j += 2; } else v += s[j++]; }
      out.push({ t: 'str', v }); i = j + 1; continue;
    }
    if (/[A-Za-z_À-￿]/.test(c)) { const m = /^[A-Za-z_À-￿][A-Za-z0-9_À-￿]*/.exec(s.slice(i)); out.push({ t: 'id', v: m[0] }); i += m[0].length; continue; }
    const two = s.substr(i, 2);
    if (['==', '!=', '<=', '>=', '&&', '||', '**'].includes(two)) { out.push({ t: 'op', v: two === '**' ? '^' : two }); i += 2; continue; }
    if ('+-*/%^<>!?:(),.[]='.includes(c)) { out.push({ t: 'op', v: c === '=' ? '==' : c }); i++; continue; }
    throw new FErr('Caractere inesperado: ' + c);
  }
  out.push({ t: 'eof' });
  return out;
}
function parseFormula(src) {
  const tk = tokenize(src); let p = 0;
  const peek = () => tk[p], next = () => tk[p++];
  const isOp = (v) => tk[p].t === 'op' && tk[p].v === v;
  const isKw = (v) => tk[p].t === 'id' && tk[p].v === v;
  const expect = (v) => { if (!isOp(v)) throw new FErr('Esperava “' + v + '”'); p++; };
  const BIN = [['||', 'or'], ['&&', 'and'], ['==', '!='], ['<', '<=', '>', '>='], ['+', '-'], ['*', '/', '%']];
  const ternary = () => {
    const c = binary(0);
    if (isOp('?')) { p++; const a = ternary(); expect(':'); const b = ternary(); return { k: 'if', c, a, b }; }
    return c;
  };
  const binary = (lvl) => {
    if (lvl >= BIN.length) return power();
    let l = binary(lvl + 1);
    for (; ;) {
      const t = peek();
      const opv = t.t === 'op' ? t.v : (t.t === 'id' && (t.v === 'and' || t.v === 'or') ? t.v : null);
      if (!opv || !BIN[lvl].includes(opv)) return l;
      p++; const r = binary(lvl + 1);
      l = { k: 'bin', op: opv === 'or' ? '||' : opv === 'and' ? '&&' : opv, l, r };
    }
  };
  const power = () => { const b = unary(); if (isOp('^')) { p++; return { k: 'bin', op: '^', l: b, r: power() }; } return b; };
  const unary = () => {
    if (isOp('-')) { p++; return { k: 'neg', e: unary() }; }
    if (isOp('+')) { p++; return unary(); }
    if (isOp('!') || isKw('not')) { p++; return { k: 'not', e: unary() }; }
    return postfix(primary());
  };
  const args = () => { const a = []; expect('('); if (!isOp(')')) { a.push(ternary()); while (isOp(',')) { p++; a.push(ternary()); } } expect(')'); return a; };
  const postfix = (e) => {
    for (; ;) {
      if (isOp('.')) { p++; const n = next(); if (n.t !== 'id') throw new FErr('Esperava nome de função após “.”'); const a = isOp('(') ? args() : []; e = { k: 'call', n: n.v, a: [e, ...a] }; continue; }
      if (isOp('[')) { p++; const i = ternary(); expect(']'); e = { k: 'call', n: 'at', a: [e, i] }; continue; }
      return e;
    }
  };
  const primary = () => {
    const t = next();
    if (t.t === 'num') return { k: 'lit', v: t.v };
    if (t.t === 'str') return { k: 'lit', v: t.v };
    if (t.t === 'op' && t.v === '(') { const e = ternary(); expect(')'); return e; }
    if (t.t === 'op' && t.v === '[') { const items = []; if (!isOp(']')) { items.push(ternary()); while (isOp(',')) { p++; items.push(ternary()); } } expect(']'); return { k: 'list', items }; }
    if (t.t === 'id') {
      if (t.v === 'true') return { k: 'lit', v: true };
      if (t.v === 'false') return { k: 'lit', v: false };
      if (isOp('(')) return { k: 'call', n: t.v, a: args() };
      return { k: 'var', n: t.v };
    }
    throw new FErr(t.t === 'eof' ? 'Fórmula incompleta' : 'Símbolo inesperado: ' + (t.v ?? ''));
  };
  const e = ternary();
  if (peek().t !== 'eof') throw new FErr('Sobrou algo no fim da fórmula');
  return e;
}
const ASTC = new Map();
function evalFormula(expr, row, depth = 0) {
  let ast = ASTC.get(expr);
  if (!ast) { ast = parseFormula(expr); ASTC.set(expr, ast); }
  return ev(ast, { row, db: dbOf(row), vars: new Map(), depth });
}
/* tipos internos: number, string, boolean, Date (com __t = tem hora), {__range,start,end}, Array, {__page:id}, null */
function toF(v, prop) {
  if (v == null) return null;
  const k = kindOf(prop, v);
  if (prop.type === 'relation' || (Array.isArray(v) && prop.type === 'rollup' && v.every(x => typeof x === 'string' && Store.get(x)))) return v.map(id => ({ __page: id }));
  if (k === 'date' || (v && typeof v === 'object' && v.s)) { const s = mkDate(v.s); if (v.e) return { __range: true, start: s, end: mkDate(v.e) }; return s; }
  if (prop.type === 'unique_id') return v;
  if (Array.isArray(v)) return v.map(x => x && typeof x === 'object' && x.s ? mkDate(x.s) : (x && typeof x === 'object' && x.url ? (x.name || x.url) : x));
  if (typeof v === 'string' && (prop.type === 'text' || prop.type === 'title')) return htmlText(v);
  return v;
}
function mkDate(s) { const d = parseYmd(s); if (!d) return null; if (/T\d/.test(s)) d.__t = true; return d; }
function fromFormula(v) {
  if (v == null) return null;
  if (v instanceof Date) return isNaN(v) ? null : { s: v.__t || v.getHours() || v.getMinutes() ? isoLocal(v.getTime()) : ymd(v) };
  if (v && v.__range) { const a = fromFormula(v.start), b = fromFormula(v.end); return a ? { s: a.s, e: b && b.s } : null; }
  if (v && v.__page) return [v.__page];
  if (Array.isArray(v)) return v.map(x => x instanceof Date ? fromFormula(x) : (x && x.__page ? x.__page : x));
  if (typeof v === 'number' && !isFinite(v)) return null;
  return v;
}
const isDate = (v) => v instanceof Date;
const fStr = (v) => {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Math.round(v * 1e10) / 1e10);
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (isDate(v)) return fmtOneDate(fromFormula(v).s, null);
  if (v.__range) return fStr(v.start) + ' → ' + fStr(v.end);
  if (v.__page) return (Store.get(v.__page) || {}).title || 'Sem título';
  if (Array.isArray(v)) return v.map(fStr).join(', ');
  return String(v);
};
const fNum = (v) => { if (typeof v === 'number') return v; if (typeof v === 'boolean') return v ? 1 : 0; if (isDate(v)) return v.getTime(); const n = parseFloat(String(v ?? '').replace(',', '.')); return isNaN(n) ? null : n; };
const truthy = (v) => !(v == null || v === false || v === 0 || v === '' || (Array.isArray(v) && !v.length));
const UNITS = { year: 'y', years: 'y', quarter: 'q', quarters: 'q', month: 'M', months: 'M', week: 'w', weeks: 'w', day: 'd', days: 'd', hour: 'h', hours: 'h', minute: 'm', minutes: 'm', second: 's', seconds: 's', millisecond: 'ms', milliseconds: 'ms' };
function addDate(d, n, unit) {
  const u = UNITS[String(unit).toLowerCase()] || 'd'; const r = new Date(d); r.__t = d.__t;
  if (u === 'y') r.setFullYear(r.getFullYear() + n); else if (u === 'q') r.setMonth(r.getMonth() + 3 * n); else if (u === 'M') r.setMonth(r.getMonth() + n);
  else if (u === 'w') r.setDate(r.getDate() + 7 * n); else if (u === 'd') r.setDate(r.getDate() + n);
  else { r.setTime(r.getTime() + n * ({ h: 36e5, m: 6e4, s: 1e3, ms: 1 }[u])); r.__t = true; }
  return r;
}
function between(a, b, unit) {
  const u = UNITS[String(unit).toLowerCase()] || 'd';
  if (u === 'y' || u === 'q' || u === 'M') { let m = (a.getFullYear() - b.getFullYear()) * 12 + (a.getMonth() - b.getMonth()); if (a.getTime() >= b.getTime() ? a.getDate() < b.getDate() : a.getDate() > b.getDate()) m += a >= b ? -1 : 1; return u === 'y' ? Math.trunc(m / 12) : u === 'q' ? Math.trunc(m / 3) : m; }
  const ms = a - b; return Math.trunc(ms / ({ w: 6048e5, d: 864e5, h: 36e5, m: 6e4, s: 1e3, ms: 1 }[u]));
}
function isoWeek(d) { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day); const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t - y0) / 864e5 + 1) / 7); }
const DOW = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const DOWEN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONEN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function formatDateF(d, fmt) {
  if (!isDate(d)) return fStr(d);
  const map = {
    YYYY: d.getFullYear(), YY: String(d.getFullYear()).slice(-2), MMMM: MONEN[d.getMonth()], MMM: MONEN[d.getMonth()].slice(0, 3), MM: pad2(d.getMonth() + 1), M: d.getMonth() + 1,
    DDDD: '', DD: pad2(d.getDate()), Do: d.getDate() + ([, 'st', 'nd', 'rd'][d.getDate() % 10 > 3 || ~~(d.getDate() % 100 / 10) === 1 ? 0 : d.getDate() % 10] || 'th'), D: d.getDate(),
    dddd: DOWEN[d.getDay()], ddd: DOWEN[d.getDay()].slice(0, 3), dd: DOWEN[d.getDay()].slice(0, 2), d: d.getDay(),
    HH: pad2(d.getHours()), H: d.getHours(), hh: pad2(d.getHours() % 12 || 12), h: d.getHours() % 12 || 12, mm: pad2(d.getMinutes()), m: d.getMinutes(), ss: pad2(d.getSeconds()), s: d.getSeconds(), A: d.getHours() < 12 ? 'AM' : 'PM', a: d.getHours() < 12 ? 'am' : 'pm',
    Q: Math.floor(d.getMonth() / 3) + 1, WW: pad2(isoWeek(d)), W: isoWeek(d), ww: pad2(isoWeek(d)), w: isoWeek(d), X: Math.floor(d / 1000), x: +d
  };
  return String(fmt || 'MMMM D, YYYY').replace(/\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|M|Do|DD|D|dddd|ddd|dd|d|HH|H|hh|h|mm|m|ss|s|A|a|Q|WW|W|ww|w|X|x/g, (t, lit) => lit != null ? lit : String(map[t]));
}
function cmpF(a, b) {
  if (isDate(a) && isDate(b)) return a - b;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return fStr(a).localeCompare(fStr(b), 'pt-BR', { numeric: true });
}
function eqF(a, b) { if (isDate(a) && isDate(b)) return +a === +b; if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => eqF(x, b[i])); if (a && a.__page && b && b.__page) return a.__page === b.__page; return a === b || (a == null && b === '') || (b == null && a === ''); }
function propOf(page, name, env) {
  const pg = typeof page === 'string' ? Store.get(page) : page && page.__page ? Store.get(page.__page) : env.row;
  if (!pg) return null;
  const db = dbOf(pg);
  if (!db) { if (/^(name|nome|title|t[ií]tulo)$/i.test(name)) return pg.title || ''; return null; }
  const pr = propByName(db, name);
  if (!pr) { if (/^(name|nome|title|t[ií]tulo)$/i.test(name)) return pg.title || ''; throw new FErr('Propriedade não encontrada: ' + name); }
  return toF(valueOf(pg, pr, env.depth + 1), pr);
}
function ev(n, env) {
  switch (n.k) {
    case 'lit': return n.v;
    case 'list': return n.items.map(x => ev(x, env));
    case 'var': {
      if (env.vars.has(n.n)) return env.vars.get(n.n);
      if (n.n === 'pi') return Math.PI; if (n.n === 'e') return Math.E;
      if (n.n === 'current' || n.n === 'index') throw new FErr('“' + n.n + '” só existe dentro de map/filter');
      if (n.n === 'empty') return null;
      throw new FErr('Nome desconhecido: ' + n.n);
    }
    case 'neg': return -fNum(ev(n.e, env));
    case 'not': return !truthy(ev(n.e, env));
    case 'if': return truthy(ev(n.c, env)) ? ev(n.a, env) : ev(n.b, env);
    case 'bin': {
      if (n.op === '&&') return truthy(ev(n.l, env)) && truthy(ev(n.r, env));
      if (n.op === '||') return truthy(ev(n.l, env)) || truthy(ev(n.r, env));
      const a = ev(n.l, env), b = ev(n.r, env);
      switch (n.op) {
        case '+': if (typeof a === 'string' || typeof b === 'string') return fStr(a) + fStr(b); if (Array.isArray(a)) return a.concat(b); return (fNum(a) ?? 0) + (fNum(b) ?? 0);
        case '-': return (fNum(a) ?? 0) - (fNum(b) ?? 0);
        case '*': return (fNum(a) ?? 0) * (fNum(b) ?? 0);
        case '/': return (fNum(a) ?? 0) / (fNum(b) ?? 0);
        case '%': return (fNum(a) ?? 0) % (fNum(b) ?? 0);
        case '^': return Math.pow(fNum(a) ?? 0, fNum(b) ?? 0);
        case '==': return eqF(a, b);
        case '!=': return !eqF(a, b);
        case '<': return cmpF(a, b) < 0; case '<=': return cmpF(a, b) <= 0;
        case '>': return cmpF(a, b) > 0; case '>=': return cmpF(a, b) >= 0;
      }
      throw new FErr('Operador desconhecido');
    }
    case 'call': return callF(n.n, n.a, env);
  }
  throw new FErr('Expressão inválida');
}
const LAZY = new Set(['if', 'ifs', 'let', 'lets', 'map', 'filter', 'find', 'findIndex', 'some', 'every', 'sort', 'and', 'or']);
function lambda(list, node, env, fn) {
  return list.map((cur, i) => { const vars = new Map(env.vars); vars.set('current', cur); vars.set('index', i); return fn(ev(node, Object.assign({}, env, { vars })), cur, i); });
}
function callF(name, argNodes, env) {
  const nm = name;
  if (nm === 'prop') { const a = ev(argNodes[0], env); if (argNodes.length > 1) return propOf(a, fStr(ev(argNodes[1], env)), env); return propOf(env.row, fStr(a), env); }
  if (LAZY.has(nm)) {
    const A = argNodes;
    switch (nm) {
      case 'if': return truthy(ev(A[0], env)) ? ev(A[1], env) : (A[2] ? ev(A[2], env) : null);
      case 'ifs': { for (let i = 0; i + 1 < A.length; i += 2) if (truthy(ev(A[i], env))) return ev(A[i + 1], env); return A.length % 2 ? ev(A[A.length - 1], env) : null; }
      case 'and': return A.every(x => truthy(ev(x, env)));
      case 'or': return A.some(x => truthy(ev(x, env)));
      case 'let': case 'lets': {
        const vars = new Map(env.vars); const e2 = Object.assign({}, env, { vars });
        for (let i = 0; i + 1 < A.length; i += 2) { if (A[i].k !== 'var') throw new FErr('let precisa de um nome'); vars.set(A[i].n, ev(A[i + 1], e2)); }
        return ev(A[A.length - 1], e2);
      }
      default: {
        const list = [].concat(ev(A[0], env) ?? []);
        if (nm === 'map') return lambda(list, A[1], env, r => r);
        if (nm === 'filter') return list.filter((x, i) => lambda([x], A[1], Object.assign({}, env, { vars: new Map([...env.vars, ['index', i]]) }), r => truthy(r))[0]);
        if (nm === 'find') { for (let i = 0; i < list.length; i++) if (lambda([list[i]], A[1], env, r => truthy(r))[0]) return list[i]; return null; }
        if (nm === 'findIndex') { for (let i = 0; i < list.length; i++) if (lambda([list[i]], A[1], env, r => truthy(r))[0]) return i; return -1; }
        if (nm === 'some') return list.some(x => lambda([x], A[1], env, r => truthy(r))[0]);
        if (nm === 'every') return list.every(x => lambda([x], A[1], env, r => truthy(r))[0]);
        if (nm === 'sort') { if (!A[1]) return list.slice().sort(cmpF); const keys = lambda(list, A[1], env, r => r); return list.map((x, i) => [x, keys[i]]).sort((a, b) => cmpF(a[1], b[1])).map(x => x[0]); }
      }
    }
  }
  const a = argNodes.map(x => ev(x, env));
  const F = FUNCS[nm] || FUNCS[nm.toLowerCase()];
  if (!F) throw new FErr('Função desconhecida: ' + nm + '()');
  return F(...a);
}
const num = (v) => fNum(v) ?? 0;
const flatNums = (a) => a.flat(Infinity).map(fNum).filter(x => x != null);
const FUNCS = {
  // texto
  concat: (...a) => a.some(Array.isArray) ? [].concat(...a) : a.map(fStr).join(''),
  join: (...a) => Array.isArray(a[0]) ? a[0].map(fStr).join(a[1] == null ? '' : fStr(a[1])) : a.slice(1).map(fStr).join(fStr(a[0])),
  length: (v) => Array.isArray(v) ? v.length : fStr(v).length,
  contains: (a, b) => Array.isArray(a) ? a.some(x => eqF(x, b) || fStr(x) === fStr(b)) : fStr(a).includes(fStr(b)),
  includes: (a, b) => Array.isArray(a) ? a.some(x => eqF(x, b) || fStr(x) === fStr(b)) : fStr(a).includes(fStr(b)),
  test: (a, re) => new RegExp(fStr(re)).test(fStr(a)),
  match: (a, re) => fStr(a).match(new RegExp(fStr(re), 'g')) || [],
  replace: (a, re, b) => fStr(a).replace(new RegExp(fStr(re)), fStr(b)),
  replaceAll: (a, re, b) => fStr(a).replace(new RegExp(fStr(re), 'g'), fStr(b)),
  lower: (a) => fStr(a).toLowerCase(), upper: (a) => fStr(a).toUpperCase(), trim: (a) => fStr(a).trim(),
  repeat: (a, n) => fStr(a).repeat(Math.max(0, num(n))),
  padStart: (a, n, p) => fStr(a).padStart(num(n), p == null ? ' ' : fStr(p)), padEnd: (a, n, p) => fStr(a).padEnd(num(n), p == null ? ' ' : fStr(p)),
  slice: (a, s, e) => Array.isArray(a) ? a.slice(num(s), e == null ? undefined : num(e)) : fStr(a).slice(num(s), e == null ? undefined : num(e)),
  substring: (a, s, e) => fStr(a).substring(num(s), e == null ? undefined : num(e)),
  split: (a, s) => fStr(a).split(s == null ? '' : fStr(s)),
  format: (a) => fStr(a), toNumber: (a) => isDate(a) ? a.getTime() : fNum(a),
  link: (label, url) => fStr(label), style: (t) => fStr(t), unstyle: (t) => fStr(t),
  // matemática
  add: (a, b) => (typeof a === 'string' || typeof b === 'string') ? fStr(a) + fStr(b) : num(a) + num(b),
  subtract: (a, b) => num(a) - num(b), multiply: (a, b) => num(a) * num(b), divide: (a, b) => num(a) / num(b), mod: (a, b) => num(a) % num(b),
  pow: (a, b) => Math.pow(num(a), num(b)), sqrt: (a) => Math.sqrt(num(a)), cbrt: (a) => Math.cbrt(num(a)), abs: (a) => Math.abs(num(a)),
  round: (a, d) => { const k = Math.pow(10, num(d)); return Math.round(num(a) * k) / k; }, ceil: (a) => Math.ceil(num(a)), floor: (a) => Math.floor(num(a)),
  exp: (a) => Math.exp(num(a)), ln: (a) => Math.log(num(a)), log10: (a) => Math.log10(num(a)), log2: (a) => Math.log2(num(a)), sign: (a) => Math.sign(num(a)),
  min: (...a) => { const v = flatNums(a); return v.length ? Math.min(...v) : null; }, max: (...a) => { const v = flatNums(a); return v.length ? Math.max(...v) : null; },
  sum: (...a) => flatNums(a).reduce((x, y) => x + y, 0), mean: (...a) => { const v = flatNums(a); return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null; },
  median: (...a) => { const v = flatNums(a).sort((x, y) => x - y); if (!v.length) return null; const m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; },
  pi: () => Math.PI, e: () => Math.E,
  // lógica
  not: (a) => !truthy(a), empty: (a) => !truthy(a) && a !== 0 && a !== false ? true : (a == null || a === '' || (Array.isArray(a) && !a.length)),
  equal: (a, b) => eqF(a, b), unequal: (a, b) => !eqF(a, b), larger: (a, b) => cmpF(a, b) > 0, largerEq: (a, b) => cmpF(a, b) >= 0, smaller: (a, b) => cmpF(a, b) < 0, smallerEq: (a, b) => cmpF(a, b) <= 0,
  // datas
  now: () => { const d = new Date(); d.__t = true; return d; }, today: () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; },
  minute: (d) => isDate(d) ? d.getMinutes() : null, hour: (d) => isDate(d) ? d.getHours() : null,
  day: (d) => isDate(d) ? (d.getDay() || 7) : null, date: (d) => isDate(d) ? d.getDate() : null, week: (d) => isDate(d) ? isoWeek(d) : null,
  month: (d) => isDate(d) ? d.getMonth() + 1 : null, year: (d) => isDate(d) ? d.getFullYear() : null,
  dateAdd: (d, n, u) => isDate(d) ? addDate(d, num(n), u) : null, dateSubtract: (d, n, u) => isDate(d) ? addDate(d, -num(n), u) : null,
  dateBetween: (a, b, u) => isDate(a) && isDate(b) ? between(a, b, u) : null,
  dateRange: (a, b) => isDate(a) && isDate(b) ? { __range: true, start: a, end: b } : null,
  dateStart: (r) => r && r.__range ? r.start : r, dateEnd: (r) => r && r.__range ? r.end : r,
  timestamp: (d) => isDate(d) ? d.getTime() : null, fromTimestamp: (n) => { const d = new Date(num(n)); d.__t = true; return d; },
  formatDate: (d, f) => formatDateF(d && d.__range ? d.start : d, f), parseDate: (s) => mkDate(fStr(s).slice(0, 16)),
  // listas
  at: (l, i) => Array.isArray(l) ? l[num(i) < 0 ? l.length + num(i) : num(i)] ?? null : fStr(l)[num(i)] ?? null,
  first: (l) => Array.isArray(l) ? l[0] ?? null : null, last: (l) => Array.isArray(l) ? l[l.length - 1] ?? null : null,
  reverse: (l) => Array.isArray(l) ? l.slice().reverse() : fStr(l).split('').reverse().join(''),
  unique: (l) => { const out = []; for (const x of [].concat(l ?? [])) if (!out.some(y => eqF(x, y))) out.push(x); return out; },
  flat: (l) => [].concat(l ?? []).flat(Infinity), count: (l) => [].concat(l ?? []).length,
  // pessoas e páginas
  name: (p) => Array.isArray(p) ? p.map(fStr) : fStr(p), email: () => '', id: (p) => p && p.__page ? p.__page : '',
  toList: (...a) => a
};

/* ajuda exibida no editor de fórmulas */
const FHELP = 'prop("Nome") · if(cond, a, b) · ifs(c1, v1, c2, v2, senão) · let(x, valor, expr) · concat, join, length, contains, replace, lower, upper, slice, split, format, toNumber · round, floor, ceil, abs, min, max, sum, mean, median, pow, sqrt · now(), today(), dateAdd(data, 1, "days"), dateSubtract, dateBetween(a, b, "days"), formatDate(data, "DD/MM/YYYY"), day, date, month, year, week · listas: map(lista, current…), filter, find, some, every, sort, unique, first, last, at · relações: prop("Tarefas").map(current.prop("Horas")).sum()';
