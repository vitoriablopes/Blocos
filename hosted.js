/* ============================================================
   Bloco hospedado (GitHub Pages ou qualquer site estático).
   - Conta: "Entrar com Google".
   - Dados: pasta oculta do app no Google Drive de cada pessoa
     (appDataFolder, escopo drive.appdata). Ela não aparece no Drive
     e só este app (o mesmo ID de cliente) consegue ler.
   - Funciona offline: tudo fica também neste aparelho e sobe depois.
   Só entra em ação fora do Claude.
   ============================================================ */
window.BLOCO_HOSTED = !(window.claude && typeof window.claude.use === 'function');
const Hosted = (() => {
  const CFG = Object.assign({ googleClientId: '', worker: '' }, window.BLOCO_CONFIG || {});
  const SCOPES = 'https://www.googleapis.com/auth/drive.appdata openid email profile';
  const DRIVE = 'https://www.googleapis.com/drive/v3', UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
  const NSHARD = 128;
  const LS_ACCT = 'bloco-account', LS_TOK = 'bloco-gtoken';
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  let acct = null, tok = { access: '', exp: 0 }, refresh = '';
  let tokenClient = null, codeClient = null, gisLoaded = null, workerInfo = null;
  let cdb = null, fdb = null;
  const st = { versions: {}, fileIds: {}, dirty: new Set(), dead: {} };
  let pushing = false, pushAgain = false, pushTimer = null, pollTimer = null, authNeeded = false, lastPopup = 0, online = navigator.onLine;

  /* ---------- armazenamento local ---------- */
  function idbOpen(name) {
    return new Promise((res, rej) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('pages')) d.createObjectStore('pages', { keyPath: 'id' }); if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv'); if (!d.objectStoreNames.contains('blobs')) d.createObjectStore('blobs'); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
  }
  function tx(db, store, mode, fn) {
    return new Promise((res, rej) => { const t = db.transaction(store, mode); const rq = fn(t.objectStore(store)); t.oncomplete = () => res(rq && rq.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
  }
  const kvGet = (k) => tx(cdb, 'kv', 'readonly', s => s.get(k));
  const kvSet = (k, v) => tx(cdb, 'kv', 'readwrite', s => s.put(v, k));
  const saveDirty = () => kvSet('dirty', [...st.dirty]).catch(() => { });
  let kvTimer = null;
  const saveMeta = () => { clearTimeout(kvTimer); kvTimer = setTimeout(() => { kvSet('versions', st.versions).catch(() => { }); kvSet('fileIds', st.fileIds).catch(() => { }); kvSet('dead', st.dead).catch(() => { }); }, 200); };
  function readAcct() { try { return JSON.parse(localStorage.getItem(LS_ACCT) || 'null'); } catch (e) { return null; } }
  function writeAcct(a) { try { if (a) localStorage.setItem(LS_ACCT, JSON.stringify(a)); else localStorage.removeItem(LS_ACCT); } catch (e) { } }

  /* ---------- login com Google ---------- */
  function loadGis() {
    if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
    if (gisLoaded) return gisLoaded;
    gisLoaded = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = () => res(); s.onerror = () => { gisLoaded = null; rej(new Error('Não consegui carregar o login do Google. Verifique a conexão.')); }; document.head.append(s); });
    return gisLoaded;
  }
  const wurl = (p) => String(CFG.worker || '').replace(/\/$/, '') + p;
  async function getWorkerInfo() {
    if (workerInfo) return workerInfo;
    if (!CFG.worker) return (workerInfo = {});
    try { const r = await fetch(wurl('/info')); workerInfo = r.ok ? await r.json() : {}; } catch (e) { workerInfo = {}; }
    return workerInfo;
  }
  async function wpost(path, body) {
    const r = await fetch(wurl(path), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error_description || j.error || ('Erro ' + r.status)); e.status = r.status; throw e; }
    return j;
  }
  function setTok(r) { tok = { access: r.access_token, exp: Date.now() + (+r.expires_in || 3600) * 1000 }; try { localStorage.setItem(LS_TOK, JSON.stringify(tok)); } catch (e) { } authNeeded = false; }
  // prepara os clientes do Google antes do clique (o pop-up só abre se for chamado direto no clique)
  async function prepare() {
    await loadGis(); const wi = await getWorkerInfo();
    if (wi.google && !codeClient) codeClient = google.accounts.oauth2.initCodeClient({ client_id: CFG.googleClientId, scope: SCOPES, ux_mode: 'popup', callback: () => { } });
    if (!tokenClient) tokenClient = google.accounts.oauth2.initTokenClient({ client_id: CFG.googleClientId, scope: SCOPES, callback: () => { } });
  }
  function popupToken(prompt) {
    return new Promise((res, rej) => {
      tokenClient.callback = (r) => { if (r && r.access_token) { setTok(r); res(r.access_token); } else rej(Object.assign(new Error((r && r.error) || 'login cancelado'), { code: 'auth' })); };
      tokenClient.error_callback = (e) => rej(Object.assign(new Error((e && e.type) || 'login cancelado'), { code: 'auth' }));
      tokenClient.requestAccessToken({ prompt, login_hint: acct && acct.email || undefined });
    });
  }
  function popupCode() {
    return new Promise((res, rej) => {
      codeClient.callback = (r) => r && r.code ? res(r.code) : rej(Object.assign(new Error((r && r.error) || 'login cancelado'), { code: 'auth' }));
      codeClient.error_callback = (e) => rej(Object.assign(new Error((e && e.type) || 'login cancelado'), { code: 'auth' }));
      codeClient.requestCode();
    });
  }
  async function token() {
    if (tok.access && Date.now() < tok.exp - 90000) return tok.access;
    if (refresh) {
      try { const r = await wpost('/google/refresh', { refresh_token: refresh }); setTok(r); return tok.access; }
      catch (e) { if (e.status === 400 || e.status === 401) { refresh = ''; try { await kvSet('refresh', ''); } catch (e2) { } } else throw Object.assign(e, { code: 'network' }); }
    }
    authNeeded = true; showAuth();
    throw Object.assign(new Error('Precisa reconectar ao Google'), { code: 'auth' });
  }
  // renovação no primeiro clique depois que o acesso venceu (sem Worker não há renovação silenciosa)
  function onGesture() {
    if (!acct || !tokenClient || refresh) return;
    const soon = !tok.access || Date.now() > tok.exp - 5 * 60000;
    if (!(soon && (authNeeded || st.dirty.size)) || Date.now() - lastPopup < 20000) return;
    lastPopup = Date.now();
    popupToken('').then(() => { hideAuth(); kick(); }).catch(() => { });
  }

  /* ---------- Drive ---------- */
  async function dfetch(url, opts = {}, tries = 0) {
    const t = await token();
    let r;
    try { r = await fetch(url, Object.assign({}, opts, { headers: Object.assign({ Authorization: 'Bearer ' + t }, opts.headers || {}) })); }
    catch (e) { throw Object.assign(new Error('Sem conexão'), { code: 'network' }); }
    if (r.status === 401 && tries < 1) { tok.exp = 0; return dfetch(url, opts, tries + 1); }
    if ((r.status === 429 || r.status >= 500 || r.status === 403) && tries < 5) {
      const body = r.status === 403 ? await r.text().catch(() => '') : '';
      if (r.status !== 403 || /rate|quota|limit/i.test(body)) { await sleep(700 * 2 ** tries + Math.random() * 400); return dfetch(url, opts, tries + 1); }
      throw Object.assign(new Error('Sem permissão no Drive'), { code: 'forbidden', body });
    }
    if (!r.ok) { const txt = await r.text().catch(() => ''); throw Object.assign(new Error('Drive ' + r.status + ' ' + txt.slice(0, 200)), { status: r.status, code: /storageQuota/i.test(txt) ? 'quota_exceeded' : 'drive' }); }
    return r;
  }
  async function listShards() {
    const out = []; let pt = '';
    do {
      const q = encodeURIComponent("name contains 'shard-' and trashed = false");
      const r = await (await dfetch(`${DRIVE}/files?spaces=appDataFolder&pageSize=1000&q=${q}&fields=nextPageToken,files(id,name,version)` + (pt ? '&pageToken=' + encodeURIComponent(pt) : ''))).json();
      out.push(...(r.files || [])); pt = r.nextPageToken || '';
    } while (pt);
    // se houver nomes repetidos (duas abas criaram ao mesmo tempo), fica o de versão maior
    const by = new Map(); for (const f of out) { const o = by.get(f.name); if (!o || +f.version > +o.version) by.set(f.name, f); }
    return by;
  }
  function multipart(meta, body, type) {
    const b = 'bloco' + Math.random().toString(36).slice(2);
    return { body: new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: ${type}\r\n\r\n`, body, `\r\n--${b}--`]), type: 'multipart/related; boundary=' + b };
  }
  async function createFile(name, data, type = 'application/json') {
    const m = multipart({ name, parents: ['appDataFolder'], mimeType: type }, data, type);
    return (await dfetch(`${UPLOAD}/files?uploadType=multipart&fields=id,version`, { method: 'POST', headers: { 'Content-Type': m.type }, body: m.body })).json();
  }
  async function updateFile(id, data, type = 'application/json') {
    return (await dfetch(`${UPLOAD}/files/${id}?uploadType=media&fields=id,version`, { method: 'PATCH', headers: { 'Content-Type': type }, body: data })).json();
  }

  /* ---------- fragmentos ---------- */
  function shardOf(id) { let h = 2166136261; for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) % NSHARD; }
  // fragmentos compactados (gzip): o JSON das páginas encolhe ~8×, e baixar fica bem mais rápido
  const GZ = typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';
  const shardBase = (k) => 'shard-' + String(k).padStart(3, '0');
  const shardName = (k) => shardBase(k) + (GZ ? '.json.gz' : '.json');
  const shardOldName = (k) => shardBase(k) + (GZ ? '.json' : '.json.gz');
  const gzip = (str) => new Response(new Blob([str]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
  const gunzipJson = async (blob) => JSON.parse(await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text());
  const busy = (id) => Store.timers.has(id) || Store.writing.has(id);
  function mergeIn(data, changed) {
    const puts = [], dels = [];
    for (const [id, p] of Object.entries((data && data.pages) || {})) {
      if (!p || busy(id)) continue;
      if ((st.dead[id] || 0) >= (p.updatedAt || 0)) continue;
      const loc = Store.pages.get(id);
      if (loc && (loc.updatedAt || 0) >= (p.updatedAt || 0)) continue;
      Store.pages.set(id, p); changed.add(id); puts.push(p);
    }
    for (const [id, ts] of Object.entries((data && data.dead) || {})) {
      if ((st.dead[id] || 0) < ts) st.dead[id] = ts;
      const loc = Store.pages.get(id);
      if (loc && (loc.updatedAt || 0) <= ts && !busy(id)) { Store.pages.delete(id); changed.add(id); dels.push(id); }
    }
    // uma gravação só por fragmento (antes era uma por página)
    if (puts.length || dels.length) tx(cdb, 'pages', 'readwrite', s => { for (const p of puts) s.put(p); for (const id of dels) s.delete(id); }).catch(() => { });
  }
  function compose(k) {
    const pages = {}, dead = {}; const old = Date.now() - 120 * 864e5;
    for (const [id, p] of Store.pages) if (shardOf(id) === k) pages[id] = p;
    for (const [id, ts] of Object.entries(st.dead)) { if (ts < old) { delete st.dead[id]; continue; } if (shardOf(id) === k && !pages[id]) dead[id] = ts; }
    const json = JSON.stringify({ v: 1, pages, dead });
    return GZ ? gzip(json) : json;
  }
  async function download(f) { const r = await dfetch(`${DRIVE}/files/${f.id}?alt=media`); return /\.gz$/.test(f.name) ? gunzipJson(await r.blob()) : r.json(); }
  async function pull() {
    if (!acct || !online) return;
    const files = await listShards();
    const todo = [...files.values()].filter(f => st.versions[f.name] !== f.version);
    let changed = new Set();
    let i = 0; const first = !Store.loaded;
    // primeira vez neste aparelho: as páginas vão aparecendo enquanto baixam
    const flush = () => { if (!Store.loaded) { Store.loaded = true; Store.cacheOnly = false; Store.emit([], { initial: true, loaded: true }); } else if (changed.size) Store.emit([...changed], { remote: true, loaded: true }); changed = new Set(); };
    let lastFlush = Date.now();
    await pool(todo, 6, async (f) => {
      const data = await download(f);
      mergeIn(data, changed); st.versions[f.name] = f.version; st.fileIds[f.name] = f.id;
      i++;
      if (first) { setSync('ok', `Baixando do Drive… ${i} de ${todo.length}`); if (i === Math.min(6, todo.length) || Date.now() - lastFlush > 1500) { flush(); lastFlush = Date.now(); } }
    });
    for (const f of files.values()) st.fileIds[f.name] = f.id;
    saveMeta();
    flush();
    if (GZ) { let n = 0; for (const f of files.values()) if (!/\.gz$/.test(f.name)) { const k = +f.name.slice(6, 9); if (!isNaN(k)) { st.dirty.add(k); n++; } } if (n) { saveDirty(); schedulePush(4000); } }
  }
  async function push() {
    if (pushing) { pushAgain = true; return; }
    if (!acct || !st.dirty.size) return;
    pushing = true; setSync('ok', 'Enviando ao Drive…');
    let failed = null;
    try {
      const files = await listShards();
      const changed = new Set();
      for (const k of [...st.dirty]) {
        const name = shardName(k); const f = files.get(name);
        try {
          if (f && st.versions[name] !== f.version) { mergeIn(await download(f), changed); st.versions[name] = f.version; }
          st.dirty.delete(k); saveDirty();
          // fragmento no formato antigo: entra na mescla e depois é apagado
          const old = files.get(shardOldName(k));
          if (old && st.versions[old.name] !== old.version) { mergeIn(await download(old), changed); st.versions[old.name] = old.version; }
          const body = await compose(k); const type = GZ ? 'application/gzip' : 'application/json';
          const res = f ? await updateFile(f.id, body, type) : await createFile(name, body, type);
          st.fileIds[name] = res.id; st.versions[name] = res.version;
          if (old) { try { await dfetch(`${DRIVE}/files/${old.id}`, { method: 'DELETE' }); } catch (e) { } delete st.versions[old.name]; delete st.fileIds[old.name]; files.delete(old.name); }
        } catch (e) { st.dirty.add(k); saveDirty(); throw e; }
      }
      saveMeta();
      if (changed.size) Store.emit([...changed], { remote: true, loaded: true });
    } catch (e) { failed = e; }
    finally { pushing = false; }
    if (failed) {
      if (failed.code === 'auth') { setSync('err', 'Clique aqui para reconectar ao Google Drive'); }
      else if (failed.code === 'quota_exceeded') { setSync('err', 'Seu Google Drive está cheio'); toast('Seu Google Drive está sem espaço. As alterações ficam salvas neste aparelho até liberar espaço.', { ms: 8000 }); }
      else { setSync('err', online ? 'Erro ao enviar — tentando de novo' : 'Sem internet — salvo neste aparelho'); clearTimeout(pushTimer); pushTimer = setTimeout(push, 15000); }
      return;
    }
    syncedLabel();
    if (pushAgain || st.dirty.size) { pushAgain = false; schedulePush(800); }
  }
  function syncedLabel() { setSync('ok', st.dirty.size ? 'Enviando ao Drive…' : 'Salvo no Google Drive'); if (typeof saveState === 'function') saveState(); }
  function schedulePush(ms = 2500) { clearTimeout(pushTimer); pushTimer = setTimeout(() => push().catch(() => { }), ms); }
  function kick() { pull().then(() => push()).then(syncedLabel).catch(e => { if (e.code === 'auth') setSync('err', 'Clique aqui para reconectar ao Google Drive'); else setSync('err', 'Sem conexão — salvo neste aparelho'); }); }

  /* ---------- arquivos enviados ---------- */
  const urls = new Map();
  function blobIdOf(u) {
    u = String(u || ''); if (!u) return null;
    let m = /^(?:\.?\/)?_blob\/([\w.-]+)/.exec(u); if (m) return m[1];
    if (u.startsWith(location.origin)) { m = /\/_blob\/([\w.-]+)$/.exec(u.split('?')[0]); if (m) return m[1]; }
    return null;
  }
  async function blobStore() { if (cdb) return cdb; if (!fdb) fdb = await idbOpen('bloco-files'); return fdb; }
  async function getBlob(id) {
    const db = await blobStore();
    const hit = await tx(db, 'blobs', 'readonly', s => s.get(id)).catch(() => null);
    if (hit) return hit;
    if (/^local-/.test(id) || !acct) throw new Error('arquivo não encontrado');
    const b = await (await dfetch(`${DRIVE}/files/${id}?alt=media`)).blob();
    tx(db, 'blobs', 'readwrite', s => s.put(b, id)).catch(() => { });
    return b;
  }
  function objUrl(id) { if (!urls.has(id)) { const p = getBlob(id).then(b => URL.createObjectURL(b)); p.catch(() => urls.delete(id)); urls.set(id, p); } return urls.get(id); }
  // endereços "/_blob/…" vindos da versão do Claude: se não estiverem aqui, tenta o próprio endereço
  const objUrlOr = (id, orig) => objUrl(id).catch(() => orig);
  async function putBlob(blob) {
    const db = await blobStore();
    if (Store.mode === 'drive' && acct) {
      const name = 'f-' + uid(10) + '-' + safeName(blob.name || 'arquivo').slice(0, 60);
      const r = await createFile(name, blob, blob.type || 'application/octet-stream');
      await tx(db, 'blobs', 'readwrite', s => s.put(blob, r.id)).catch(() => { });
      return r.id;
    }
    const id = 'local-' + uid(12);
    await tx(db, 'blobs', 'readwrite', s => s.put(blob, id));
    return id;
  }
  function fixEl(el) {
    if (!el || el.nodeType !== 1) return;
    for (const a of ['src', 'href', 'poster']) {
      const v = el.getAttribute(a); const id = v && !el.hasAttribute('data-blob-tried') && blobIdOf(v);
      if (id) { el.setAttribute(a, 'data:,'); objUrl(id).then(u => { if (el.getAttribute(a) === 'data:,') el.setAttribute(a, u); }).catch(() => { if (el.getAttribute(a) === 'data:,') { el.setAttribute('data-blob-tried', '1'); el.setAttribute(a, /^\//.test(v) ? v : './' + v); } el.classList.add('blob-missing'); }); }
    }
    const s = el.getAttribute('style');
    if (s && s.includes('_blob/')) {
      const re = /url\((["']?)((?:\.?\/)?_blob\/[\w.-]+)\1\)/g; let m; const found = [];
      while ((m = re.exec(s))) found.push(m[2]);
      el.style.backgroundImage = 'none';
      Promise.all(found.map(u => objUrlOr(blobIdOf(u), u).then(o => [u, o]))).then(pairs => { let ns = s; for (const [u, o] of pairs) ns = ns.split(u).join(o); el.setAttribute('style', ns); }).catch(() => { });
    }
  }
  function scan(root) { if (root.nodeType !== 1) return; fixEl(root); for (const el of root.querySelectorAll('[src*="_blob/"],[href*="_blob/"],[style*="_blob/"],[poster*="_blob/"]')) fixEl(el); }
  function installAssets() {
    new MutationObserver(muts => { for (const m of muts) { if (m.type === 'attributes') fixEl(m.target); else for (const n of m.addedNodes) scan(n); } })
      .observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'href', 'style', 'poster'] });
    const of = window.fetch.bind(window);
    window.fetch = (input, init) => { const u = typeof input === 'string' ? input : (input && input.url) || ''; const id = blobIdOf(u); if (id) return getBlob(id).then(b => new Response(b), () => of(input, init)); return of(input, init); };
    window.assetUrl = async (u) => { const id = blobIdOf(u); return id ? objUrlOr(id, u) : u; };
    Caps.assets = { upload: async (blob) => ({ url: '_blob/' + await putBlob(blob) }) };
    Caps.downloads = {
      save: async ({ filename, data }) => {
        const blob = data instanceof Blob ? data : new Blob([data], { type: /\.html?$/.test(filename) ? 'text/html' : /\.json$/.test(filename) ? 'application/json' : /\.csv$/.test(filename) ? 'text/csv' : /\.md$/.test(filename) ? 'text/markdown' : 'application/octet-stream' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 20000); return true;
      }
    };
  }

  /* ---------- telas ---------- */
  function shell(content) {
    let el = document.getElementById('login');
    if (!el) { el = h('div', { id: 'login', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Entrar no Bloco' }); document.body.append(el); }
    el.innerHTML = ''; el.append(h('div', { class: 'lg-card' }, h('div', { class: 'lg-logo' }, h('span', { class: 'ws-logo', text: 'B' }), h('b', { text: 'Bloco' })), ...content));
    return el;
  }
  function closeShell() { const el = document.getElementById('login'); if (el) el.remove(); }
  const gIcon = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.8 6C12.3 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.6c0-1.6-.1-3.1-.4-4.6H24v9h12.4c-.5 2.9-2.2 5.3-4.6 7l7.2 5.6c4.2-3.9 7.1-9.6 7.1-17z"/><path fill="#FBBC05" d="M10.4 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.2.8-4.7l-7.8-6C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.8-6z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.2-5.6c-2 1.4-4.7 2.3-8.7 2.3-6.3 0-11.7-4.1-13.6-9.8l-7.8 6C6.6 42.6 14.6 48 24 48z"/></svg>';
  function showLogin(msg) {
    const err = h('div', { class: 'lg-err', role: 'alert' }); if (msg) err.textContent = msg;
    const btn = h('button', { class: 'lg-google', disabled: true }, h('span', { html: gIcon }), h('span', { text: 'Entrar com Google' }));
    const local = h('button', { class: 'lg-link', text: 'Usar sem conta (fica só neste navegador)' });
    shell([
      h('p', { class: 'lg-lead', text: 'Suas páginas ficam numa pasta oculta do seu Google Drive. Ela não aparece entre seus arquivos e só o Bloco consegue abri-la; o Bloco também não vê nada do resto do seu Drive.' }),
      btn, err, local,
      h('p', { class: 'lg-fine', text: 'Gratuito. Funciona sem internet e sincroniza quando a conexão volta. Você pode remover o acesso quando quiser em myaccount.google.com/permissions.' })
    ]);
    prepare().then(() => { btn.disabled = false; }).catch(e => { err.textContent = e.message; });
    btn.addEventListener('click', () => signIn().catch(e => { err.textContent = e.code === 'again' ? e.message : /cancel|closed|popup/i.test(e.message || '') ? 'O login foi fechado antes de terminar. Tente de novo.' : (e.message || 'Não consegui entrar.'); }));
    local.addEventListener('click', () => { writeAcct({ mode: 'local' }); closeShell(); startLocalMode(); });
  }
  async function signIn() {
    let refreshTok = '';
    if (codeClient) {
      const code = await popupCode();
      const r = await wpost('/google/token', { code });
      setTok(r); refreshTok = r.refresh_token || '';
      // o Google só entrega o acesso que dura na primeira autorização; se não veio, refaz uma vez
      if (!refreshTok && !signIn.retried) {
        signIn.retried = true;
        try { await new Promise(res => google.accounts.oauth2.revoke(tok.access, () => res())); } catch (e) { }
        tok = { access: '', exp: 0 };
        throw Object.assign(new Error('Falta um passo: clique em “Entrar com Google” de novo e autorize, para o login não vencer a cada hora.'), { code: 'again' });
      }
    } else await popupToken('consent');
    const info = await (await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: 'Bearer ' + tok.access } })).json();
    if (!info.sub) throw new Error('Não consegui ler sua conta Google.');
    acct = { sub: info.sub, email: info.email || '', name: info.name || info.email || '', picture: info.picture || '', mode: 'drive' };
    writeAcct(acct);
    closeShell();
    await startDrive({ refreshTok, fresh: true });
  }
  let authEl = null;
  function showAuth() {
    if (Store.loaded || authEl) { setSync('err', 'Clique aqui para reconectar ao Google Drive'); return; }
    // ainda sem nada neste aparelho: precisa do clique para abrir o login
    authEl = shell([
      h('p', { class: 'lg-lead', text: 'Conecte de novo ao Google Drive para abrir suas páginas' + (acct && acct.email ? ' (' + acct.email + ')' : '') + '.' }),
      h('button', { class: 'lg-google', onclick: () => popupToken('').then(() => { hideAuth(); kick(); }).catch(() => { }) }, h('span', { html: gIcon }), h('span', { text: 'Conectar ao Google Drive' })),
      h('button', { class: 'lg-link', text: 'Usar outra conta', onclick: () => signOut(false) })
    ]);
  }
  function hideAuth() { if (authEl) { closeShell(); authEl = null; } }

  /* ---------- modos ---------- */
  async function startDrive({ refreshTok = '', fresh = false } = {}) {
    Store.mode = 'drive';
    cdb = await idbOpen('bloco-u-' + acct.sub);
    st.versions = (await kvGet('versions')) || {}; st.fileIds = (await kvGet('fileIds')) || {};
    st.dirty = new Set((await kvGet('dirty')) || []); st.dead = (await kvGet('dead')) || {};
    if (refreshTok) { refresh = refreshTok; await kvSet('refresh', refreshTok); } else refresh = (await kvGet('refresh')) || '';
    try { const t = JSON.parse(localStorage.getItem(LS_TOK) || 'null'); if (t && t.exp > Date.now() + 60000 && !tok.access) tok = t; } catch (e) { }
    const rows = await tx(cdb, 'pages', 'readonly', s => s.getAll());
    for (const p of rows || []) Store.pages.set(p.id, p);
    const hadCache = rows.length > 0 || Object.keys(st.versions).length > 0;
    if (hadCache) { Store.loaded = true; Store.cacheOnly = false; Store.emit([], { initial: true, loaded: true }); }
    setSync('ok', 'Conectando ao Google Drive…');
    accountUi();
    prepare().catch(() => { });
    try { await pull(); }
    catch (e) { if (e.code !== 'auth') setSync('err', 'Sem conexão — usando a cópia deste aparelho'); }
    if (!Store.loaded) { if (authNeeded) return waitAuthThenLoad(); Store.loaded = true; Store.cacheOnly = false; Store.emit([], { initial: true, loaded: true }); }
    if (fresh) await offerLocalPages();
    if (st.dirty.size) push(); else if (!authNeeded) syncedLabel();
    startPolling();
  }
  function waitAuthThenLoad() {
    const t = setInterval(async () => {
      if (authNeeded) return;
      clearInterval(t);
      try { await pull(); } catch (e) { }
      Store.loaded = true; Store.cacheOnly = false; Store.emit([], { initial: true, loaded: true }); syncedLabel(); startPolling();
    }, 400);
  }
  function startPolling() {
    clearInterval(pollTimer);
    pollTimer = setInterval(() => { if (!document.hidden && online && !authNeeded) pull().catch(() => { }); }, 20000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && online) kick(); else if (document.hidden && st.dirty.size) push(); });
    window.addEventListener('online', () => { online = true; kick(); });
    window.addEventListener('offline', () => { online = false; setSync('err', 'Sem internet — salvo neste aparelho'); });
  }
  async function startLocalMode() {
    accountUi();
    await Store.startLocal();
    setSync('local', 'Salvo só neste navegador');
  }
  async function offerLocalPages() {
    let rows = [];
    try { rows = (await idb('readonly', s => s.getAll())) || []; } catch (e) { }
    rows = rows.filter(p => !Store.pages.has(p.id));
    if (!rows.length) return;
    openModal('Levar páginas para sua conta?', (body, close) => {
      body.append(h('p', { text: `Este navegador tem ${rows.length} página${rows.length > 1 ? 's' : ''} criada${rows.length > 1 ? 's' : ''} sem conta. Quer guardá-las também no seu Google Drive?` }),
        h('div', { class: 'row', style: { justifyContent: 'flex-end', gap: '8px' } },
          h('button', { class: 'chip-btn', text: 'Agora não', onclick: close }),
          h('button', { class: 'btn', text: 'Levar para a conta', onclick: async () => { close(); await moveLocalBlobs(rows); await Store.putMany(rows); toast('Páginas levadas para sua conta'); renderSidebar(); } })));
    });
  }
  async function moveLocalBlobs(rows) {
    // arquivos enviados sem conta sobem para o Drive e os endereços são trocados
    let json = JSON.stringify(rows); const ids = [...new Set((json.match(/_blob\/local-[\w-]+/g) || []).map(s => s.slice(6)))];
    if (!ids.length) return;
    try { fdb = fdb || await idbOpen('bloco-files'); } catch (e) { return; }
    for (const id of ids) {
      try { const b = await tx(fdb, 'blobs', 'readonly', s => s.get(id)); if (!b) continue; const nid2 = await putBlob(b); json = json.split('_blob/' + id).join('_blob/' + nid2); } catch (e) { }
    }
    const fixed = JSON.parse(json); rows.splice(0, rows.length, ...fixed);
  }
  async function signOut(askWipe = true) {
    if (Store.mode === 'drive' && st.dirty.size && online) { try { await push(); } catch (e) { } }
    const pend = st.dirty.size;
    const go = async (wipe) => {
      writeAcct(null); try { localStorage.removeItem(LS_TOK); } catch (e) { }
      if (wipe && acct) { try { cdb && cdb.close(); } catch (e) { } await new Promise(r => { const q = indexedDB.deleteDatabase('bloco-u-' + acct.sub); q.onsuccess = q.onerror = q.onblocked = () => r(); }); }
      location.reload();
    };
    if (!askWipe || !acct) return go(false);
    openModal('Sair da conta', (body, close) => {
      body.append(h('p', { text: pend ? `Ainda há ${pend} grupo(s) de alterações que não subiram para o Drive. Se apagar a cópia deste aparelho agora, elas se perdem.` : 'Tudo está salvo no seu Google Drive.' }),
        h('div', { class: 'row', style: { justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap' } },
          h('button', { class: 'chip-btn', text: 'Cancelar', onclick: close }),
          h('button', { class: 'chip-btn', text: 'Sair e manter cópia neste aparelho', onclick: () => go(false) }),
          h('button', { class: 'btn', text: 'Sair e apagar deste aparelho', onclick: () => go(true) })));
    });
  }
  function accountUi() {
    const bottom = document.querySelector('.sb-bottom'); if (!bottom || document.getElementById('btnAccount') || !CFG.googleClientId) return;
    const a = acct || {};
    const av = a.picture ? h('img', { class: 'acc-av', src: a.picture, alt: '', referrerpolicy: 'no-referrer' }) : h('span', { class: 'acc-av', text: (a.name || a.email || '?').slice(0, 1).toUpperCase() });
    const btn = h('button', { class: 'sb-item', id: 'btnAccount' }, Store.mode === 'drive' || a.sub ? av : h('span', { class: 'ic', text: '☁' }), h('span', { class: 'acc-name', text: a.email || 'Entrar para sincronizar' }));
    btn.addEventListener('click', () => openMenu(btn, a.sub ? [
      { label: a.email, icon: '☁', disabled: true },
      ...(!refresh && workerInfo && workerInfo.google ? [{ label: 'Manter conectado (não pedir login a cada hora)', icon: '🔑', onClick: () => { writeAcct(null); location.reload(); } }] : []),
      { label: 'Sincronizar agora', icon: '⟳', onClick: () => { if (!refresh && (!tok.access || Date.now() > tok.exp - 60000)) popupToken('').then(kick).catch(() => { }); else kick(); } },
      { label: 'Sair da conta', icon: '⎋', onClick: () => signOut(true) }
    ] : [
      { label: 'Entrar com Google para guardar no Drive', icon: '☁', onClick: () => { writeAcct(null); location.reload(); } }
    ]));
    bottom.insertBefore(btn, document.getElementById('syncState'));
    const sync = document.getElementById('syncState');
    if (sync) sync.addEventListener('click', () => { if (authNeeded && tokenClient) popupToken('').then(() => { hideAuth(); kick(); }).catch(() => { }); });
  }
  function registerSW() {
    if (!('serviceWorker' in navigator) || !/^https:|^http:\/\/localhost/.test(location.href)) return;
    navigator.serviceWorker.register('sw.js').then(reg => {
      // versão nova do Bloco: avisa para recarregar
      const offer = () => toast('Há uma versão nova do Bloco.', { ms: 15000, action: { label: 'Recarregar', fn: () => location.reload() } });
      reg.addEventListener('updatefound', () => { const w = reg.installing; if (w) w.addEventListener('statechange', () => { if (w.state === 'activated' && navigator.serviceWorker.controller) offer(); }); });
    }).catch(() => { });
    let deferred = null;
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault(); deferred = e;
      const b = document.getElementById('btnInstall'); if (!b) return; b.hidden = false; const l = b.querySelector('.lbl'); if (l) l.textContent = 'Instalar o Bloco como app';
      b.onclick = async () => { deferred.prompt(); try { await deferred.userChoice; } catch (e2) { } b.hidden = true; };
    });
  }

  return {
    async start() {
      installAssets(); registerSW();
      document.addEventListener('pointerdown', onGesture, true); document.addEventListener('keydown', onGesture, true);
      const saved = readAcct();
      if (!CFG.googleClientId) return startLocalMode();
      if (saved && saved.mode === 'local') return startLocalMode();
      if (saved && saved.sub) { acct = saved; return startDrive(); }
      showLogin();
    },
    async write(id, p) {
      if (p) await tx(cdb, 'pages', 'readwrite', s => s.put(clone(p)));
      else { st.dead[id] = Date.now(); saveMeta(); await tx(cdb, 'pages', 'readwrite', s => s.delete(id)); }
      st.dirty.add(shardOf(id)); saveDirty(); schedulePush();
    },
    dirty() { return st.dirty.size > 0; },
    account() { return acct; },
    signOut, kick,
    _test: { shardOf, st, blobIdOf, setTok: (t) => setTok(t), compose, mergeIn }
  };
})();
window.Hosted = Hosted;
