/* Bloco — editor de páginas e blocos (listas aninháveis para colunas) */
'use strict';

const BT = {
  text: { label: 'Texto', icon: 'Aa', desc: 'Comece a escrever com texto simples', k: 'texto paragrafo text' },
  h1: { label: 'Título 1', icon: 'H1', desc: 'Título de seção grande', k: 'titulo heading h1 #' },
  h2: { label: 'Título 2', icon: 'H2', desc: 'Título de seção médio', k: 'titulo heading h2 ##' },
  h3: { label: 'Título 3', icon: 'H3', desc: 'Título de seção pequeno', k: 'titulo heading h3 ###' },
  h4: { label: 'Título 4', icon: 'H4', desc: 'Título de subseção', k: 'titulo heading h4 ####' },
  bullet: { label: 'Lista com marcadores', icon: '•', desc: 'Lista simples com marcadores', k: 'lista bullet marcador -' },
  number: { label: 'Lista numerada', icon: '1.', desc: 'Lista com numeração', k: 'lista numerada number ordered 1.' },
  todo: { label: 'Lista de tarefas', icon: '☐', desc: 'Acompanhe tarefas com caixas de seleção', k: 'tarefa todo checkbox check' },
  toggle: { label: 'Lista alternante', icon: '▸', desc: 'Esconda e mostre conteúdo aninhado', k: 'toggle alternante recolher' },
  th1: { label: 'Título alternante 1', icon: '▸H1', desc: 'Título que recolhe o conteúdo', k: 'toggle heading titulo alternante 1' },
  th2: { label: 'Título alternante 2', icon: '▸H2', desc: 'Título que recolhe o conteúdo', k: 'toggle heading titulo alternante 2' },
  th3: { label: 'Título alternante 3', icon: '▸H3', desc: 'Título que recolhe o conteúdo', k: 'toggle heading titulo alternante 3' },
  th4: { label: 'Título alternante 4', icon: '▸H4', desc: 'Título que recolhe o conteúdo', k: 'toggle heading titulo alternante 4' },
  quote: { label: 'Citação', icon: '❝', desc: 'Destaque uma citação', k: 'citacao quote' },
  callout: { label: 'Texto em destaque', icon: '◉', desc: 'Faça o texto se destacar', k: 'callout destaque aviso nota' },
  divider: { label: 'Divisor', icon: '—', desc: 'Separe blocos visualmente', k: 'divisor divider linha hr' },
  code: { label: 'Código', icon: '</>', desc: 'Bloco de código', k: 'codigo code snippet' },
  equation: { label: 'Equação', icon: '∑', desc: 'Equação em LaTeX', k: 'equacao latex math formula tex bloco' },
  ieq: { label: 'Equação em linha', icon: '√x', desc: 'Equação LaTeX dentro do texto', k: 'equacao inline linha latex math' },
  table: { label: 'Tabela simples', icon: '⊞', desc: 'Tabela sem propriedades', k: 'tabela table simples' },
  col2: { label: '2 colunas', icon: '▥', desc: 'Divida em duas colunas', k: 'colunas columns 2 duas' },
  col3: { label: '3 colunas', icon: '▥', desc: 'Divida em três colunas', k: 'colunas columns 3 tres' },
  toc: { label: 'Sumário', icon: '☰', desc: 'Lista dos títulos da página', k: 'sumario indice toc table of contents' },
  image: { label: 'Imagem', icon: '▣', desc: 'Envie uma imagem', k: 'imagem image foto picture' },
  file: { label: 'Arquivo', icon: '⎘', desc: 'Envie um arquivo', k: 'arquivo file pdf anexo' },
  bookmark: { label: 'Link da web', icon: '↗', desc: 'Salve um link como cartão', k: 'link bookmark url web embed video' },
  page: { label: 'Página', icon: '▤', desc: 'Insira uma subpágina', k: 'pagina page subpagina' },
  link: { label: 'Link para página', icon: '⇢', desc: 'Aponte para uma página existente', k: 'link pagina mencionar mention' },
  db: { label: 'Banco de dados em linha', icon: '▦', desc: 'Tabela, quadro, calendário… dentro da página', k: 'banco de dados database tabela inline quadro board' },
  dbpage: { label: 'Banco de dados (página)', icon: '▦', desc: 'Banco de dados em uma subpágina', k: 'banco de dados database pagina inteira full' },
  linked: { label: 'Visualização vinculada', icon: '⇄', desc: 'Mostre um banco de dados existente aqui', k: 'vinculada linked view banco existente' },
  tabs: { label: 'Abas', icon: '⊟', desc: 'Organize conteúdo em abas', k: 'abas tabs guias' },
  synced: { label: 'Bloco sincronizado', icon: '⟲', desc: 'Conteúdo que se repete igual em várias páginas', k: 'sincronizado synced sync bloco' },
  button: { label: 'Botão', icon: '▣', desc: 'Execute ações com um clique', k: 'botao button acao automacao' },
  crumbs: { label: 'Navegação estrutural', icon: '›', desc: 'Mostre o caminho até esta página', k: 'breadcrumb navegacao estrutural caminho migalhas' },
  video: { label: 'Vídeo', icon: '▶', desc: 'Envie um vídeo', k: 'video filme mp4' },
  audio: { label: 'Áudio', icon: '♪', desc: 'Envie um áudio', k: 'audio som musica mp3' },
  mdate: { label: 'Data', icon: '@', desc: 'Menção à data de hoje', k: 'data date hoje mencao' },
  mrem: { label: 'Lembrete', icon: '⏰', desc: 'Lembrete com data e hora', k: 'lembrete reminder alarme' },
  mpage: { label: 'Mencionar página', icon: '@', desc: 'Link para outra página no texto', k: 'mencionar mention pagina' }
};
const TEXTLIKE = new Set(['text', 'h1', 'h2', 'h3', 'h4', 'bullet', 'number', 'todo', 'toggle', 'quote', 'callout']);
const LISTISH = new Set(['bullet', 'number', 'todo', 'toggle']);
const CODE_LANGS = ['texto simples', 'mermaid', 'javascript', 'typescript', 'python', 'java', 'c', 'c++', 'c#', 'html', 'css', 'json', 'sql', 'bash', 'markdown', 'latex', 'matlab', 'r', 'go', 'rust', 'php', 'ruby', 'kotlin', 'swift', 'yaml', 'xml', 'dockerfile', 'powershell'];
const COVERS = ['linear-gradient(120deg,#ff9a8b,#ff6a88 55%,#ff99ac)', 'linear-gradient(120deg,#a1c4fd,#c2e9fb)', 'linear-gradient(135deg,#f6d365,#fda085)', 'linear-gradient(120deg,#84fab0,#8fd3f4)', 'linear-gradient(135deg,#667eea,#764ba2)', 'linear-gradient(135deg,#2b5876,#4e4376)', 'linear-gradient(120deg,#fccb90,#d57eeb)', 'linear-gradient(135deg,#0f2027,#2c5364)', '#e9e5dc', '#d3e5ef', '#f5e0e9', '#dbeddb', '#1f1f1d', '#2f5fff', '#e16259', '#f2c94c'];
function coverCss(c) {
  if (!c) return '';
  if (c.startsWith('g:')) { const v = COVERS[+c.slice(2)] || COVERS[0]; return v.startsWith('#') ? `background:${v}` : `background-image:${v}`; }
  if (isAssetUrl(c)) return `background-image:url("${c.replace(/"/g, '%22')}")`;
  if (/^https?:/.test(c)) { let hsh = 0; for (const ch of c) hsh = (hsh * 31 + ch.charCodeAt(0)) | 0; const v = COVERS[Math.abs(hsh) % 8]; return `background-image:${v}`; }
  return '';
}
/* ícones do Notion (icons/nome_cor) viram um emoji parecido; imagens externas viram a inicial */
const NICON = { briefcase: '💼', cloudy: '☁️', cloud: '☁️', book: '📖', 'book-closed': '📕', bookmark: '🔖', calendar: '📅', checkmark: '✔️', check: '✔️', 'checkmark-square': '☑️', clock: '🕒', document: '📄', 'document-text': '📄', folder: '📁', heart: '❤️', home: '🏠', house: '🏠', lightbulb: '💡', 'light-bulb': '💡', 'lock-keyhole': '🔒', lock: '🔒', star: '⭐', rocket: '🚀', target: '🎯', flag: '🚩', graduate: '🎓', 'graduation-cap': '🎓', pencil: '✏️', pen: '🖊️', music: '🎵', camera: '📷', chart: '📊', 'chart-line': '📈', money: '💰', coin: '🪙', globe: '🌐', map: '🗺️', airplane: '✈️', person: '👤', people: '👥', user: '👤', users: '👥', gear: '⚙️', settings: '⚙️', bell: '🔔', inbox: '📥', archive: '🗃️', trash: '🗑️', tag: '🏷️', link: '🔗', search: '🔎', sun: '☀️', moon: '🌙', leaf: '🍃', plant: '🌱', fire: '🔥', bolt: '⚡', 'lightning-bolt': '⚡', gift: '🎁', cart: '🛒', 'shopping-cart': '🛒', notebook: '📓', list: '📋', 'list-bullet': '📋', table: '📊', grid: '▦', palette: '🎨', paint: '🎨', brain: '🧠', heart_rate: '💓', dumbbell: '🏋️', 'fork-and-knife': '🍴', coffee: '☕', car: '🚗', bus: '🚌', 'credit-card': '💳', receipt: '🧾', bag: '👜', shirt: '👕', dress: '👗', scissors: '✂️', pin: '📌', 'push-pin': '📌', microphone: '🎤', video: '🎬', film: '🎬', game: '🎮', puzzle: '🧩', science: '🔬', flask: '🧪', calculator: '🧮', computer: '💻', laptop: '💻', phone: '📱', mail: '✉️', envelope: '✉️', chat: '💬', 'chat-bubble': '💬', sparkle: '✨', sparkles: '✨', crown: '👑', trophy: '🏆', medal: '🏅', hourglass: '⏳', alarm: '⏰', compass: '🧭', key: '🔑', shield: '🛡️', water: '💧', 'cloudy-gray': '☁️', circle: '⚪', square: '⬜', triangle: '🔺' };
/* links que saem de uma página (menções e blocos de link), guardados até a página mudar */
const LINKS = new Map();
function linksOf(q) {
  const c = LINKS.get(q.id); if (c && c.u === q.updatedAt && c.b === q.blocks) return c.t;
  const t = new Set();
  if (q.blocks && q.blocks.length) { const s = JSON.stringify(q.blocks); if (s.includes('#p-') || s.includes('"link"')) { for (const m of s.matchAll(/#p-([\w-]+)/g)) t.add(m[1]); walkBlocks(q.blocks, b => { if (b.type === 'link' && b.pageId) t.add(b.pageId); }); } }
  LINKS.set(q.id, { u: q.updatedAt, b: q.blocks, t }); return t;
}
function iconHtml(p) {
  if (p && p.icon) {
    const ic = p.icon;
    if (/^(n:|i:|\/?icons\/)/.test(ic)) { const r = parseIconRef(ic); return libIconSvg(r.lib ? r.name : resolveIconName(r.name), r.color); }
    if (ic.startsWith('u:') && window.BLOCO_HOSTED && /^https:/.test(ic.slice(2)) && !/prod-files-secure|X-Amz-|secure\.notion-static|file\.notion\.so/.test(ic)) return `<img class="iimg" src="${esc(ic.slice(2))}" alt="">`;
    if (ic.startsWith('u:')) { const f = ic.slice(2).split('?')[0].split('/').pop() || ''; return libIconSvg(guessIconFor(decodeURIComponent(f), p.title || ''), 'gray').replace('class="licon"', 'class="licon guessed"'); }
    if (isAssetUrl(ic)) return `<img class="iimg" src="${esc(ic)}" alt="">`;
    return esc(ic);
  }
  return p && p.kind === 'db' ? ICON_DB : ICON_PAGE;
}
function newBlock(type = 'text', o = {}) { return Object.assign({ id: uid(10), type, text: '', indent: 0 }, o); }
try { document.execCommand('styleWithCSS', false, false); } catch (e) { }

const Editors = new Set();

/* ---------- página ---------- */
class PageEditor {
  constructor(root, id, opts = {}) {
    this.root = root; this.id = id; this.peek = !!opts.peek; this.dbviews = []; this.lists = [];
    this.stale = false;
    Editors.add(this);
    this.onFocusOut = (e) => { if (this.stale && !this.root.contains(e.relatedTarget)) setTimeout(() => { if (!this.root.contains(document.activeElement)) this.render(); }, 50); };
    this.root.addEventListener('focusout', this.onFocusOut);
    this.render();
  }
  get page() { return Store.get(this.id); }
  destroy() { Editors.delete(this); this.killViews(); this.root.removeEventListener('focusout', this.onFocusOut); this.root.innerHTML = ''; }
  killViews() { for (const v of this.dbviews) v.destroy(); this.dbviews = []; }
  save(o = {}) { const p = this.page; if (p) { bumpValues(); Store.touch(p, Object.assign({ src: this }, o)); if (typeof Hist !== 'undefined') Hist.onSave(p); if (typeof Versions !== 'undefined') Versions.onSave(p); } }
  refresh() {
    if (this.root.contains(document.activeElement) && document.activeElement !== document.body) { this.stale = true; this.updateLinks(); return; }
    this.render();
  }
  updateLinks() {
    for (const a of $$('.pg-link[data-pid]', this.root)) {
      const t = Store.get(a.dataset.pid); if (!t) continue;
      const lt = a.querySelector('.lt'), li = a.querySelector('.li');
      if (lt) lt.textContent = t.title || 'Sem título';
      if (li) li.innerHTML = iconHtml(t);
    }
  }
  render(focus) {
    this.stale = false;
    const p = this.page;
    this.killViews(); this.lists = []; this.syncSources = new Set();
    if (p && typeof Hist !== 'undefined') Hist.ensure(p);
    const scroller = this.root.closest('#view,#peekBody'); const sc = scroller ? scroller.scrollTop : 0;
    this.root.innerHTML = '';
    if (!p) { this.root.append(h('div', { class: 'welcome' }, h('h1', { text: 'Página não encontrada' }), h('p', { text: 'Ela pode ter sido excluída ou ainda não sincronizou.' }))); return; }
    const isRow = Store.isRow(p);
    const locked = !!p.locked;
    const wrap = h('div', { class: 'page' + (p.full || p.kind === 'db' ? ' full' : '') + (p.cover ? ' has-cover' : '') + (p.font && p.font !== 'default' ? ' f-' + p.font : '') + (p.small ? ' small' : '') + (locked ? ' locked' : '') });
    if (p.template) wrap.append(h('div', { class: 'tplbar', text: 'Você está editando um modelo de “' + ((Store.get(p.parent) || {}).title || 'Sem título') + '”.' }));
    if (p.cover) {
      const cv = h('div', { class: 'cover', style: coverCss(p.cover) + ';background-position:center ' + (p.coverY ?? 50) + '%' });
      if (!locked) cv.append(h('div', { class: 'cover-actions' }, h('button', { class: 'chip-btn', text: 'Trocar capa', onclick: e => this.coverMenu(e.currentTarget) }), isAssetUrl(p.cover) ? h('button', { class: 'chip-btn', text: 'Reposicionar', onclick: () => repositionCover(cv, p, () => this.save()) }) : null, h('button', { class: 'chip-btn', text: 'Remover', onclick: () => { p.cover = ''; this.save(); this.render(); } })));
      if (/^https?:/.test(p.cover) && !window.BLOCO_HOSTED) cv.append(h('div', { class: 'cover-note', text: 'Capa externa do Notion (não carrega aqui) · envie a imagem para mostrá-la' }));
      wrap.append(cv);
    }
    const inner = h('div', { class: 'page-inner' });
    const head = h('div', { class: 'page-head' });
    const pickIcon = (e) => { if (!locked) openEmojiPicker(e.currentTarget, em => { p.icon = em; this.save(); this.render(); }); };
    if (p.icon) head.append(h('div', { class: 'page-icon', html: iconHtml(p), title: 'Trocar ícone', onclick: pickIcon }));
    if (!locked) {
      const acts = h('div', { class: 'head-actions' });
      if (!p.icon) acts.append(h('button', { class: 'ghost', text: '☺ Adicionar ícone', onclick: e => openEmojiPicker(e.currentTarget, em => { p.icon = em; this.save(); this.render(); }, false) }));
      if (!p.cover) acts.append(h('button', { class: 'ghost', text: '▭ Adicionar capa', onclick: () => { p.cover = 'g:' + Math.floor(Math.random() * 8); this.save(); this.render(); } }));
      head.append(acts);
    }
    if (typeof addCommentBtn === 'function') { const ab = addCommentBtn(this); if (ab) (head.querySelector('.head-actions') || head.appendChild(h('div', { class: 'head-actions' }))).append(ab); }
    const title = h('h1', { class: 'page-title', contenteditable: locked ? 'false' : 'true', spellcheck: 'true', 'data-ph': p.template ? 'Título padrão do modelo' : 'Sem título' });
    title.textContent = p.template ? (p.tplTitle || '') : (p.title || '');
    title.addEventListener('input', () => { const t = title.textContent.replace(/\n/g, ' '); if (p.template) { p.tplTitle = t; p.title = t || 'Modelo'; } else p.title = t; this.save(); });
    title.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); if (p.kind === 'db') return title.blur(); if (!p.blocks.length) { p.blocks.push(newBlock()); this.save(); this.main.render({ id: p.blocks[0].id, at: 0 }); } else this.main.focusFirst(); }
      if (e.key === 'ArrowDown' && p.blocks.length && p.kind !== 'db') { e.preventDefault(); this.main.focusFirst(); }
    });
    title.addEventListener('paste', e => { e.preventDefault(); const t = (e.clipboardData.getData('text/plain') || '').replace(/\s*\n\s*/g, ' '); document.execCommand('insertText', false, t); });
    head.append(title);
    inner.append(head);
    if (typeof pageTopExtras === 'function') inner.append(...pageTopExtras(this, p));
    if (isRow || p.template) inner.append(this.renderProps(p));
    if (p.kind === 'db') {
      const holder = h('div', { class: 'db-full' });
      inner.append(holder);
      this.dbviews.push(new DBView(holder, p.id, { full: true, editor: this }));
    } else {
      const bl = h('div', { class: 'blocks' });
      inner.append(bl);
      this.main = new BlockList(this, bl, () => this.page.blocks, { root: true });
      this.main.render(focus);
      if (!locked) {
        const tail = h('div', { class: 'tail', title: 'Clique para escrever' });
        tail.addEventListener('click', () => { const bs = this.page.blocks; const last = bs[bs.length - 1]; if (last && last.type === 'text' && !htmlText(last.text).trim() && !(last.indent)) { this.main.focusBlock(last.id, 0); return; } const nb = newBlock(); bs.push(nb); this.save(); this.main.render({ id: nb.id, at: 0 }); });
        inner.append(tail);
      }
      const backs = this.backlinks(p); const bm = pageCustom(p, 'backlinks');
      if (backs.length && bm === 'bottom') inner.append(h('details', { class: 'backlinks' }, h('summary', { text: backs.length + (backs.length === 1 ? ' página menciona esta' : ' páginas mencionam esta') }), ...backs.map(b => h('a', { class: 'pg-link', href: '#p-' + b.id, 'data-pid': b.id, onclick: e => { e.preventDefault(); go(b.id); } }, h('span', { class: 'li', html: iconHtml(b) }), h('span', { class: 'lt', text: b.title || 'Sem título' })))));
    }
    wrap.append(inner);
    this.root.append(wrap);
    if (scroller && !focus) scroller.scrollTop = sc;
  }
  backlinks(p) {
    const out = [];
    for (const q of Store.pages.values()) { if (q.id === p.id || !linksOf(q).has(p.id) || Store.isGone(q)) continue; out.push(q); if (out.length > 20) break; }
    return out;
  }
  coverMenu(anchor) {
    const p = this.page;
    openPop(anchor, (el, close) => {
      el.append(h('div', { class: 'mlabel', text: 'Cores e gradientes' }));
      const g = h('div', { class: 'covers' });
      COVERS.forEach((c, i) => g.append(h('button', { style: c.startsWith('#') ? `background:${c}` : `background-image:${c}`, 'aria-label': 'Capa ' + (i + 1), onclick: () => { p.cover = 'g:' + i; this.save(); close(); this.render(); } })));
      el.append(g);
      if (Caps.assets) el.append(h('button', { class: 'mi', onclick: () => { close(); pickFile('image/*', async f => { try { toast('Enviando imagem…'); p.cover = await uploadFile(f); this.save(); this.render(); } catch (e) { toast(e.message || 'Falha no envio'); } }); } }, h('span', { class: 'mic', text: '⇡' }), 'Enviar imagem'));
    }, { cls: 'wide', alignRight: true });
  }
  renderProps(p) {
    const db = Store.get(p.parent); normalizeDb(db);
    const box = h('div', { class: 'props' + (db.layout && db.layout.icons === false ? ' noicons' : '') });
    const lay = (db.layout && db.layout.props) || [];
    const visOf = (id) => (lay.find(x => x.id === id) || {}).vis || 'show';
    const order = [...lay.map(x => db.schema.find(s => s.id === x.id)).filter(Boolean), ...db.schema.filter(s => !lay.some(x => x.id === s.id))];
    const hidden = [];
    for (const prop of order) {
      if (prop.type === 'title') continue;
      const vis = visOf(prop.id); const v = valueOf(p, prop);
      const isHidden = vis === 'hide' || (vis === 'hide_if_empty' && isEmptyV(v) && prop.type !== 'checkbox');
      const row = h('div', { class: 'prow' + (isHidden ? ' phidden' : '') });
      const nm = h('div', { class: 'pname', title: prop.name }, propIcon(prop), h('span', { text: prop.name }));
      nm.addEventListener('click', () => propMenu(nm, db, prop, () => this.render()));
      nm.addEventListener('contextmenu', e => { e.preventDefault(); openMenu({ x: e.clientX, y: e.clientY }, [['show', 'Sempre mostrar'], ['hide_if_empty', 'Ocultar quando vazio'], ['hide', 'Sempre ocultar']].map(([k, n]) => ({ label: n, checked: vis === k, onClick: () => { db.layout = db.layout || {}; db.layout.props = (db.layout.props || order.map(x => ({ id: x.id, vis: visOf(x.id) }))).filter(x => x.id !== prop.id); const i = order.indexOf(prop); db.layout.props.splice(i, 0, { id: prop.id, vis: k }); Store.touch(db); this.render(); } }))); });
      const val = h('div', { class: 'pval' });
      val.append(propValueNode(db, p, prop, true));
      val.addEventListener('click', e => { if (e.target.closest('a,input,.pbtn')) return; editCell(val, db, p, prop, () => { val.innerHTML = ''; val.append(propValueNode(db, p, prop, true)); }, this); });
      row.append(nm, val);
      if (isHidden) hidden.push(row); else box.append(row);
    }
    if (hidden.length) {
      const hw = h('div', { class: 'phid', hidden: !this.showHidden }); hw.append(...hidden);
      box.append(h('button', { class: 'add-prop', text: (this.showHidden ? 'Esconder ' : 'Mostrar ') + hidden.length + (hidden.length === 1 ? ' propriedade oculta' : ' propriedades ocultas'), onclick: () => { this.showHidden = !this.showHidden; this.render(); } }), hw);
    }
    box.append(h('button', { class: 'add-prop', text: '＋ Adicionar propriedade', onclick: e => addPropMenu(e.currentTarget, db, () => this.render()) }));
    return box;
  }
}

/* ---------- lista de blocos ---------- */
class BlockList {
  constructor(editor, el, getArr, opts = {}) {
    this.ed = editor; this.el = el; this.getArr = getArr; this.opts = opts; this.slash = null;
    editor.lists.push(this);
    el.addEventListener('input', e => { if (this.own(e.target)) this.onInput(e); });
    el.addEventListener('keydown', e => { if (this.own(e.target)) this.onKey(e); });
    el.addEventListener('paste', e => { if (this.own(e.target)) this.onPaste(e); });
    el.addEventListener('click', e => { if (this.own(e.target)) this.onClick(e); });
    el.addEventListener('dragover', e => { if (this.own(e.target)) this.onDragOver(e); });
    el.addEventListener('drop', e => { if (this.own(e.target)) this.onDrop(e); });
    el.addEventListener('dragleave', e => { if (!el.contains(e.relatedTarget)) this.dropLine && this.dropLine.remove(); });
    el.addEventListener('mousedown', e => { if (this.own(e.target) && typeof this.onMouseDownSel === 'function') this.onMouseDownSel(e); });
  }
  own(t) { const l = t && t.closest && t.closest('.blocks'); return l === this.el; }
  get page() { return this.ed.page; }
  get blocks() { return this.getArr(); }
  get locked() { return !!(this.page && this.page.locked); }
  save() { const o = this.opts.ownerId; if (o && o !== this.ed.id) { const p = Store.get(o); if (p) { bumpValues(); Store.touch(p, { src: this.ed }); } } else this.ed.save(); }
  idx(id) { return this.blocks.findIndex(b => b.id === id); }
  blockOf(node) { const b = node && node.closest && node.closest('.blk'); if (!b || !this.own(b)) return null; return this.blocks.find(x => x.id === b.dataset.id) || null; }
  subtreeEnd(i) { const bs = this.blocks; const base = bs[i].indent || 0; let j = i + 1; while (j < bs.length && (bs[j].indent || 0) > base) j++; return j; }
  focusFirst() { const b = this.blocks.find(x => TEXTLIKE.has(x.type)); if (b) this.focusBlock(b.id, 0); }

  render(focus) {
    const el = this.el; const bs = this.blocks;
    for (const node of $$(':scope > .blk', el)) node.remove();
    el.innerHTML = '';
    if (!bs.length) {
      if (this.opts.root && !this.locked) {
        el.append(h('div', { class: 'add-first', text: 'Clique para começar a escrever…', onclick: () => { bs.push(newBlock()); this.save(); this.render({ id: bs[0].id, at: 0 }); } }));
        const p = this.page;
        if (!Store.isRow(p) && !p.template) {
          const hint = h('div', { class: 'page-empty-hint' }, h('div', { class: 'mlabel', text: 'Ou transforme esta página em um banco de dados' }));
          for (const t of ['table', 'board', 'list', 'gallery', 'calendar', 'timeline']) hint.append(h('button', { onclick: () => makeDatabase(p, t) }, h('span', { text: VT[t][1] }), VT[t][0]));
          if (typeof openTemplates === 'function' && !Store.children(p.id).length) { hint.append(h('div', { class: 'mlabel', text: 'Ou comece com um modelo' })); hint.append(h('button', { onclick: () => openTemplates(p.id) }, h('span', { text: '✦' }), 'Modelos prontos')); }
          el.append(hint);
        }
      } else if (!this.opts.root) {
        el.append(h('div', { class: 'add-first small', text: '＋', onclick: () => { bs.push(newBlock()); this.save(); this.render({ id: bs[0].id, at: 0 }); } }));
      }
      return;
    }
    let hideBelow = Infinity; const nums = [];
    bs.forEach((b) => {
      const ind = b.indent || 0;
      let hidden = false;
      if (ind > hideBelow) hidden = true; else hideBelow = Infinity;
      if (!hidden && (b.type === 'toggle') && !b.open) hideBelow = ind;
      nums.length = ind + 1;
      if (b.type === 'number') nums[ind] = (nums[ind] || 0) + 1; else nums[ind] = 0;
      const node = this.blockNode(b, nums[ind]);
      if (hidden) node.classList.add('hidden');
      el.append(node);
    });
    if (focus) this.focusBlock(focus.id, focus.at);
  }
  blockNode(b, num) {
    const ind = Math.min(b.indent || 0, 6);
    const th = b.type === 'toggle' && b.heading ? ' th-' + b.heading : '';
    const cls = 'blk t-' + b.type + th + (ind ? ' indent-' + ind : '') + ' l' + (ind % 3) + (b.color ? ' ' + (b.color.startsWith('bg-') ? b.color : 'c-' + b.color) : '') + (b.type === 'todo' && b.checked ? ' done' : '') + (b.type === 'toggle' && b.open ? ' open' : '');
    const node = h('div', { class: cls + (typeof BlockSel !== 'undefined' && BlockSel.list === this && BlockSel.ids.has(b.id) ? ' bsel' : ''), 'data-id': b.id });
    const locked = this.locked;
    if (!locked) {
      const gut = h('div', { class: 'gutter' },
        h('button', { class: 'plus', title: 'Adicionar bloco abaixo', 'aria-label': 'Adicionar bloco', text: '+', onclick: () => this.addBelow(b.id) }),
        h('button', { class: 'drag', title: 'Arraste para mover · clique para opções', 'aria-label': 'Opções do bloco', draggable: 'true', text: '⋮⋮', onclick: e => this.blockMenu(e.currentTarget, b.id) }));
      const dragBtn = gut.lastChild;
      dragBtn.addEventListener('dragstart', e => { this.dragId = b.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', b.id); node.style.opacity = '.4'; });
      dragBtn.addEventListener('dragend', () => { node.style.opacity = ''; this.dragId = null; this.dropLine && this.dropLine.remove(); });
      node.append(gut);
    }
    const t = b.type;
    const ce = locked ? 'false' : 'true';
    if (TEXTLIKE.has(t)) {
      if (t === 'bullet') node.append(h('div', { class: 'mark' }));
      else if (t === 'number') node.append(h('div', { class: 'mark', text: numLabel(num, ind) }));
      else if (t === 'todo') { const cb = h('input', { type: 'checkbox', 'aria-label': 'Concluída', disabled: locked }); cb.checked = !!b.checked; cb.addEventListener('change', () => { b.checked = cb.checked; node.classList.toggle('done', b.checked); this.save(); }); node.append(h('div', { class: 'mark' }, cb)); }
      else if (t === 'toggle') node.append(h('div', { class: 'mark' }, h('button', { text: '▶', 'aria-label': b.open ? 'Recolher' : 'Expandir', onclick: () => { b.open = !b.open; this.save(); this.render(); } })));
      else if (t === 'callout' && b.icon === '') { }
      else if (t === 'callout') node.append(h('div', { class: 'mark', html: b.icon && (/^(n:|i:|u:|\/?icons\/)/.test(b.icon) || isAssetUrl(b.icon)) ? iconHtml({ icon: b.icon }) : esc(b.icon || '💡'), title: 'Trocar ícone', onclick: e => { if (!locked) openEmojiPicker(e.currentTarget, em => { b.icon = em || '💡'; this.save(); this.render(); }); } }));
      const ph = { h1: 'Título 1', h2: 'Título 2', h3: 'Título 3', h4: 'Título 4', bullet: 'Lista', number: 'Lista', todo: 'Tarefa', toggle: b.heading ? 'Título alternante' : 'Alternante', quote: 'Citação', callout: 'Escreva algo…' }[t] || '';
      const tx = h('div', { class: 'tx', contenteditable: ce, spellcheck: 'true', 'data-ph': ph });
      tx.innerHTML = linkify(sanitize(b.text));
      renderInline(tx);
      node.append(tx);
      if (t === 'toggle' && b.open && !this.hasChildren(b) && !locked) node.append(h('div', { class: 'tg-empty', text: 'Alternante vazio. Clique ou solte blocos aqui.', onclick: () => { const i = this.idx(b.id); const nb = newBlock('text', { indent: (b.indent || 0) + 1 }); this.insertAt(i + 1, [nb], { id: nb.id, at: 0 }); } }));
    } else if (t === 'divider') node.append(h('hr'));
    else if (t === 'code') {
      const lang = h('button', { class: 'lang', text: b.lang || 'texto simples', onclick: e => { if (!locked) openMenu(e.currentTarget, CODE_LANGS.map(l => ({ label: l, checked: (b.lang || 'texto simples') === l, onClick: () => { b.lang = l; this.save(); this.render(); } }))); } });
      const copy = h('button', { class: 'copy', text: 'Copiar', onclick: async e => { try { await navigator.clipboard.writeText(b.text || ''); e.target.textContent = 'Copiado'; } catch (er) { } } });
      const tx = h('div', { class: 'tx code-tx', spellcheck: 'false' });
      if (locked) tx.contentEditable = 'false'; else { try { tx.contentEditable = 'plaintext-only'; } catch (er) { } if (tx.contentEditable !== 'plaintext-only') tx.contentEditable = 'true'; }
      tx.textContent = b.text || '';
      node.append(lang, copy, tx);
      if (typeof codeExtras === 'function') codeExtras(node, tx, b, this);
      if (b.caption) node.append(h('div', { class: 'cap', text: htmlText(b.caption) }));
    } else if (t === 'equation') {
      const out = h('div', { class: 'eq-out' });
      renderTex(out, b.text, true);
      node.append(out);
      if (b._edit && !locked) {
        const ta = h('textarea', { placeholder: 'Ex.: E = mc^2', 'aria-label': 'Equação em LaTeX' }); ta.value = b.text || '';
        ta.addEventListener('input', () => { b.text = ta.value; renderTex(out, b.text, true); this.save(); });
        ta.addEventListener('keydown', e => { if ((e.key === 'Enter' && (e.ctrlKey || e.metaKey)) || e.key === 'Escape') { e.preventDefault(); b._edit = false; this.render(); } });
        node.append(h('div', { class: 'eq-edit' }, ta, h('button', { class: 'btn', text: 'Pronto', onclick: () => { b._edit = false; this.render(); } })));
        setTimeout(() => ta.focus(), 0);
      } else if (!locked) out.addEventListener('click', () => { for (const x of this.blocks) delete x._edit; b._edit = true; this.render(); });
    } else if (t === 'image') {
      if (b.url && isAssetUrl(b.url)) {
        node.append(h('img', { src: b.url, alt: htmlText(b.text) || 'Imagem', loading: 'lazy', style: b.width ? { width: b.width + 'px' } : null }));
        const cap = h('div', { class: 'cap tx', contenteditable: ce }); cap.innerHTML = sanitize(b.text); node.append(cap);
      } else {
        const box = h('div', { class: 'img-empty' }, h('span', { text: '▣' }));
        if (b.url) box.append(h('span', { text: 'Imagem do Notion' + (b.text ? ' (' + htmlText(b.text) + ')' : '') + ' — ' }), /^https:/.test(b.url) ? h('a', { href: b.url, target: '_blank', rel: 'noopener', text: 'abrir original' }) : h('span', { class: 'mut', text: 'complete com o .zip do export para trazer a imagem' }));
        if (Caps.assets && !locked) box.append(h('button', { class: 'btn sec', text: 'Enviar imagem', onclick: () => pickFile('image/*', async f => { try { toast('Enviando imagem…'); b.url = await uploadFile(f); this.save(); this.render(); } catch (e) { toast(e.message || 'Falha no envio'); } }) }));
        else if (!b.url) box.append(h('span', { text: 'Envio de imagens indisponível nesta visualização.' }));
        node.append(box);
      }
    } else if (t === 'file' && isAssetUrl(b.url) && !b.asCard && (b.kind === 'PDF' || /\.pdf\s*$/i.test(htmlText(b.text || ''))) && typeof pdfNode === 'function') {
      node.append(pdfNode(b, this));
    } else if (t === 'file' && isAssetUrl(b.url) && (b.kind === 'Vídeo' || b.kind === 'Áudio')) {
      node.append(h(b.kind === 'Vídeo' ? 'video' : 'audio', { src: b.url, controls: true, preload: 'metadata', class: 'media' }));
      if (b.text) node.append(h('div', { class: 'cap', text: htmlText(b.text) }));
    } else if (t === 'file') {
      const safe = /^https:/.test(b.url || '') || isAssetUrl(b.url);
      if (b.url) node.append(h(safe ? 'a' : 'div', { class: 'filecard', href: safe ? b.url : null, target: '_blank', rel: 'noopener' }, h('span', { text: '⎘' }), h('span', { text: htmlText(b.text) || b.name || (b.url || '').split('/').pop() || 'Arquivo' }), b.kind ? h('span', { class: 'mut', text: ' · ' + b.kind }) : null));
      else if (!locked) node.append(h('div', { class: 'img-empty' }, h('span', { text: '⎘' }), Caps.assets ? h('button', { class: 'btn sec', text: 'Enviar arquivo', onclick: () => pickFile('*/*', async f => { try { toast('Enviando…'); b.url = await uploadFile(f); b.text = esc(f.name); this.save(); this.render(); } catch (e) { toast(e.message || 'Falha no envio'); } }) }) : h('span', { text: 'Envio de arquivos indisponível aqui.' })));
    } else if (t === 'bookmark') {
      if (b.url) node.append(h('a', { href: b.url, target: '_blank', rel: 'noopener' }, h('div', { text: htmlText(b.text) || b.url.replace(/^https?:\/\//, '') }), h('div', { class: 'bu', text: (b.kind ? b.kind + ' · ' : '') + b.url })));
      else if (!locked) {
        const inp = h('input', { type: 'url', placeholder: 'Cole um link e aperte Enter' });
        inp.addEventListener('keydown', e => { if (e.key === 'Enter') { let v = inp.value.trim(); if (!v) return; if (!/^https?:\/\//.test(v)) v = 'https://' + v; b.url = v; this.save(); this.render(); } });
        node.append(h('div', { class: 'img-empty' }, h('span', { text: '↗' }), inp));
      }
    } else if (t === 'page' || t === 'link') {
      const tp = Store.get(b.pageId);
      if (!tp || Store.isGone(tp)) node.classList.add('hidden');
      else node.append(h('a', { class: 'pg-link', 'data-pid': tp.id, href: '#p-' + tp.id }, h('span', { class: 'li', html: iconHtml(tp) }), h('span', { class: 'lt', text: tp.title || 'Sem título' }), t === 'link' ? h('span', { class: 'arr', text: '↗' }) : null));
    } else if (t === 'db') {
      const tp = Store.get(b.pageId);
      if (!tp || Store.isGone(tp)) node.append(h('div', { class: 'db-missing', text: 'Banco de dados removido ou na lixeira.' }));
      else { const holder = h('div', { style: { width: '100%' } }); node.append(holder); this.ed.dbviews.push(new DBView(holder, tp.id, { inline: true, editor: this.ed, block: b.views && b.views.length ? b : (b.hideTitle ? b : null) })); }
    } else if (t === 'table') node.append(this.tableNode(b));
    else if (t === 'columns') node.append(this.columnsNode(b));
    else if (t === 'tabs') node.append(this.tabsNode(b));
    else if (t === 'synced') node.append(this.syncedNode(b));
    else if (t === 'crumbs') node.append(crumbsNode(this.page));
    else if (t === 'toc') {
      const box = h('div', { class: 'toc' });
      const heads = (this.page.blocks || []).filter(x => /^h[1234]$/.test(x.type) || (x.type === 'toggle' && x.heading));
      if (!heads.length) box.append(h('div', { class: 'mut', text: 'Adicione títulos para montar o sumário.' }));
      for (const x of heads) { const lv = x.heading || x.type; box.append(h('a', { class: 'toc-' + lv, href: '#', text: htmlText(x.text) || 'Sem título', onclick: e => { e.preventDefault(); const n = this.ed.root.querySelector(`.blk[data-id="${x.id}"]`); n && n.scrollIntoView({ behavior: 'smooth', block: 'start' }); } })); }
      node.append(box);
    } else if (t === 'button') node.append(buttonBlockNode(b, this));
    if (typeof commentBadge === 'function') { const cb = commentBadge(this, b); if (cb) node.append(cb); }
    return node;
  }
  hasChildren(b) { const i = this.idx(b.id); const n = this.blocks[i + 1]; return !!(n && (n.indent || 0) > (b.indent || 0)); }
  tableNode(b) {
    if (!b.rows || !b.rows.length) b.rows = [['', ''], ['', '']];
    const box = h('div', { style: { width: '100%' } });
    const wrap = h('div', { class: 'stbl-wrap' });
    const tbl = h('table', { class: 'stbl' + (b.header ? ' hdr' : '') + (b.headerCol ? ' hcol' : '') });
    b.rows.forEach((r, ri) => {
      const tr = h('tr');
      r.forEach((c, ci) => {
        const td = h('td', { contenteditable: this.locked ? 'false' : 'true' }); td.innerHTML = sanitize(c);
        const tc = (b.rowColor || {})[ri] || (b.colColor || {})[ci]; if (tc) td.classList.add(tc.startsWith('bg-') ? tc : 'c-' + tc);
        if (!this.locked) td.addEventListener('contextmenu', e => { e.preventDefault(); this.tableCellMenu(td, b, ri, ci); });
        td.addEventListener('input', () => { b.rows[ri][ci] = td.innerHTML; this.save(); });
        td.addEventListener('keydown', e => { if (e.key === 'Tab') { e.preventDefault(); const all = $$('td', tbl); const k = all.indexOf(td) + (e.shiftKey ? -1 : 1); if (all[k]) setCaret(all[k]); } });
        tr.append(td);
      });
      tbl.append(tr);
    });
    wrap.append(tbl);
    const cols = b.rows[0].length;
    if (!this.locked) box.append(wrap, h('div', { class: 'stbl-tools' },
      h('button', { class: 'ghost', text: '＋ Linha', onclick: () => { b.rows.push(Array(cols).fill('')); this.save(); this.render(); } }),
      h('button', { class: 'ghost', text: '＋ Coluna', onclick: () => { b.rows.forEach(r => r.push('')); this.save(); this.render(); } }),
      b.rows.length > 1 ? h('button', { class: 'ghost', text: '− Linha', onclick: () => { b.rows.pop(); this.save(); this.render(); } }) : null,
      cols > 1 ? h('button', { class: 'ghost', text: '− Coluna', onclick: () => { b.rows.forEach(r => r.pop()); this.save(); this.render(); } }) : null,
      h('button', { class: 'ghost', text: b.header ? 'Sem cabeçalho' : 'Linha de cabeçalho', onclick: () => { b.header = !b.header; this.save(); this.render(); } }),
      h('button', { class: 'ghost', text: b.headerCol ? 'Sem coluna de cabeçalho' : 'Coluna de cabeçalho', onclick: () => { b.headerCol = !b.headerCol; this.save(); this.render(); } }),
      h('span', { class: 'mut stbl-hint', text: 'Clique com o botão direito numa célula para cores e mais opções' })));
    else box.append(wrap);
    return box;
  }
  tableCellMenu(td, b, ri, ci) {
    const cols = b.rows[0].length;
    const shiftMap = (m, at, d) => { const o = {}; for (const [k, v] of Object.entries(m || {})) { const n = +k; if (d < 0 && n === at) continue; o[n >= at ? n + d : n] = v; } return o; };
    const colorItems = (key, idx) => [{ section: 'Cor do texto' }, ...COLORS.map(([c, nm]) => ({ label: nm, iconHtml: `<span class="c-${c}" style="font-weight:600">A</span>`, onClick: () => { b[key] = b[key] || {}; if (c === 'default') delete b[key][idx]; else b[key][idx] = c; this.save(); this.render(); } })), { section: 'Cor de fundo' }, ...COLORS.slice(1).map(([c, nm]) => ({ label: 'Fundo ' + nm.toLowerCase(), iconHtml: `<span class="dot-c bg-${c}" style="display:inline-block;border:1px solid var(--line)"></span>`, onClick: () => { b[key] = b[key] || {}; b[key][idx] = 'bg-' + c; this.save(); this.render(); } }))];
    openMenu(td, [
      { section: 'Linha ' + (ri + 1) },
      { label: 'Cor da linha', icon: '◐', sub: () => colorItems('rowColor', ri) },
      { label: 'Inserir linha acima', icon: '↑', onClick: () => { b.rows.splice(ri, 0, Array(cols).fill('')); b.rowColor = shiftMap(b.rowColor, ri, 1); this.save(); this.render(); } },
      { label: 'Inserir linha abaixo', icon: '↓', onClick: () => { b.rows.splice(ri + 1, 0, Array(cols).fill('')); b.rowColor = shiftMap(b.rowColor, ri + 1, 1); this.save(); this.render(); } },
      b.rows.length > 1 ? { label: 'Excluir linha', icon: '🗑︎', danger: true, onClick: () => { b.rows.splice(ri, 1); b.rowColor = shiftMap(b.rowColor, ri, -1); this.save(); this.render(); } } : null,
      { section: 'Coluna ' + (ci + 1) },
      { label: 'Cor da coluna', icon: '◐', sub: () => colorItems('colColor', ci) },
      { label: 'Inserir coluna à esquerda', icon: '←', onClick: () => { b.rows.forEach(r => r.splice(ci, 0, '')); b.colColor = shiftMap(b.colColor, ci, 1); this.save(); this.render(); } },
      { label: 'Inserir coluna à direita', icon: '→', onClick: () => { b.rows.forEach(r => r.splice(ci + 1, 0, '')); b.colColor = shiftMap(b.colColor, ci + 1, 1); this.save(); this.render(); } },
      cols > 1 ? { label: 'Excluir coluna', icon: '🗑︎', danger: true, onClick: () => { b.rows.forEach(r => r.splice(ci, 1)); b.colColor = shiftMap(b.colColor, ci, -1); this.save(); this.render(); } } : null,
      'sep',
      { label: 'Limpar cores da tabela', icon: '✕', onClick: () => { delete b.rowColor; delete b.colColor; this.save(); this.render(); } }
    ]);
  }
  columnsNode(b) {
    if (!Array.isArray(b.cols) || !b.cols.length) b.cols = [{ blocks: [newBlock()] }, { blocks: [newBlock()] }];
    const row = h('div', { class: 'cols' });
    const tot = b.cols.reduce((a, c) => a + (+c.ratio || 0), 0) || b.cols.length;
    b.cols.forEach((c, i) => {
      const r = (+c.ratio || 1) / (tot || 1);
      const col = h('div', { class: 'col', style: { flex: `${b.cols.some(x => x.ratio) ? r : 1} 1 0` } });
      const bl = h('div', { class: 'blocks' }); col.append(bl);
      const list = new BlockList(this.ed, bl, () => { c.blocks = c.blocks || []; return c.blocks; }, { col: true, parent: this, colBlock: b, colIndex: i });
      list.render();
      if (i > 0 && !this.locked) { const rs = h('div', { class: 'colrs', title: 'Arraste para mudar a largura', 'aria-hidden': 'true' }); col.append(rs); rs.addEventListener('mousedown', e => this.colResize(e, b, row, i)); }
      row.append(col);
    });
    return row;
  }
  colResize(e, b, row, i) {
    e.preventDefault(); e.stopPropagation();
    const cols = [...row.children]; const ws = cols.map(c => c.getBoundingClientRect().width); const x0 = e.clientX; const pair = ws[i - 1] + ws[i];
    document.body.classList.add('resizing');
    const mv = ev => { const d = ev.clientX - x0; const a = Math.max(60, Math.min(pair - 60, ws[i - 1] + d)); ws2 = ws.slice(); ws2[i - 1] = a; ws2[i] = pair - a; cols.forEach((c, k) => { c.style.flex = ws2[k] + ' 1 0'; }); };
    let ws2 = ws.slice();
    const up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); document.body.classList.remove('resizing'); const tot = ws2.reduce((x, y) => x + y, 0); b.cols.forEach((c, k) => { c.ratio = Math.round(ws2[k] / tot * 1000) / 1000; }); this.save(); };
    addEventListener('mousemove', mv); addEventListener('mouseup', up);
  }
  focusBlock(id, at) {
    const node = this.el.querySelector(`:scope > .blk[data-id="${id}"]`);
    if (!node) return;
    const tx = node.querySelector('.tx');
    if (tx) setCaret(tx, at == null ? -1 : at);
  }
  txOf(id) { const n = this.el.querySelector(`:scope > .blk[data-id="${id}"]`); return n && n.querySelector('.tx'); }
  insertAt(i, blocks, focus) { this.blocks.splice(i, 0, ...blocks); this.save(); this.render(focus); }
  addBelow(id) {
    const i = this.idx(id); if (i < 0) return;
    const cur = this.blocks[i];
    const at = this.subtreeEnd(i);
    const nb = newBlock('text', { indent: cur.indent || 0, text: '/' });
    this.insertAt(at, [nb], { id: nb.id, at: 1 });
    this.openSlash(nb.id, 0);
  }
  cleanupColumn() {
    if (!this.opts.col) return;
    const parent = this.opts.parent, cb = this.opts.colBlock;
    cb.cols = cb.cols.filter(c => (c.blocks || []).length);
    if (cb.cols.length <= 1) { const i = parent.idx(cb.id); const rest = cb.cols.length ? cb.cols[0].blocks : []; parent.blocks.splice(i, 1, ...rest.map(x => Object.assign(x, { indent: (x.indent || 0) + (cb.indent || 0) }))); }
    this.save(); parent.render();
  }

  /* entrada */
  onInput(e) {
    const tx = e.target.closest('.tx'); if (!tx) return;
    const b = this.blockOf(tx); if (!b) return;
    if (b.type === 'code') b.text = tx.innerText.replace(/\n$/, '');
    else b.text = serializeTx(tx);
    if (TEXTLIKE.has(b.type)) {
      if (this.mdShortcut(b, tx, e)) return;
      if (typeof this.inlineMd === 'function' && this.inlineMd(b, tx, e)) { b.text = serializeTx(tx); }
      this.checkSlash(b, tx, e);
      if (typeof this.checkMention === 'function' && !this.slash) this.checkMention(b, tx, e);
    }
    this.save();
  }
  mdShortcut(b, tx, e) {
    if (e.inputType && !/insertText|insertCompositionText/.test(e.inputType)) return false;
    const txt = tx.textContent.replace(/ /g, ' ');
    const off = caretOffset(tx);
    const head = txt.slice(0, off);
    const rules = [[/^#\s$/, 'h1'], [/^##\s$/, 'h2'], [/^###\s$/, 'h3'], [/^####\s$/, 'h4'], [/^[-*+]\s$/, 'bullet'], [/^\d+[.)]\s$/, 'number'], [/^\[\s?\]\s$/, 'todo'], [/^\[x\]\s$/i, 'todo', { checked: true }], [/^>\s$/, 'toggle'], [/^"\s$/, 'quote'], [/^```$/, 'code'], [/^---$/, 'divider'], [/^\$\$\s$/, 'equation']];
    for (const [re, type, extra] of rules) {
      if (!re.test(head)) continue;
      if (b.type === type && !extra) return false;
      if (b.type !== 'text' && !(LISTISH.has(b.type) && LISTISH.has(type))) return false;
      deleteHead(tx, head.length);
      b.text = serializeTx(tx);
      if (type === 'divider' || type === 'code' || type === 'equation') {
        const rest = htmlText(b.text);
        if (type === 'divider') { b.type = 'divider'; b.text = ''; const nb = newBlock('text', { indent: b.indent, text: rest ? esc(rest) : '' }); const i = this.idx(b.id); this.insertAt(i + 1, [nb], { id: nb.id, at: 0 }); return true; }
        b.type = type; b.text = rest; if (type === 'equation') b._edit = true;
        this.save(); this.render({ id: b.id, at: 0 }); return true;
      }
      b.type = type; Object.assign(b, extra || {});
      if (type === 'toggle') b.open = true;
      this.save(); this.render({ id: b.id, at: 0 });
      return true;
    }
    return false;
  }

  /* menu de barra */
  checkSlash(b, tx, e) {
    if (this.slash) { this.updateSlash(tx); return; }
    if (!e.data || e.data !== '/') return;
    const off = caretOffset(tx); const txt = tx.textContent.replace(/ /g, ' ');
    const before = txt[off - 2];
    if (off >= 1 && txt[off - 1] === '/' && (off === 1 || /\s/.test(before))) this.openSlash(b.id, off - 1);
  }
  openSlash(id, start) {
    this.slash = { id, start, sel: 0, items: [] };
    const r = caretRect() || { x: 100, y: 100, w: 1, h: 20 };
    this.slash.pop = openPop(r, (el) => { this.slash.el = el; }, { onClose: () => { this.slash = null; }, keep: (t) => { const tx = this.txOf(id); return tx && tx.contains(t); } });
    this.slash.pop.el.style.minWidth = '300px';
    this.drawSlash('');
  }
  updateSlash(tx) {
    const s = this.slash; const b = this.blockOf(tx);
    if (!b || b.id !== s.id) return this.closeSlash();
    const txt = tx.textContent.replace(/ /g, ' '); const off = caretOffset(tx);
    if (off <= s.start || txt[s.start] !== '/') return this.closeSlash();
    const q = txt.slice(s.start + 1, off);
    if (q.length > 24 || /\s\s/.test(q)) return this.closeSlash();
    this.drawSlash(q);
    if (!s.items.length && q.length > 3) this.closeSlash();
  }
  closeSlash() { if (this.slash) { const p = this.slash.pop; this.slash = null; p.close('slash'); } }
  drawSlash(q) {
    const s = this.slash; if (!s) return;
    const nq = norm(q);
    const items = [];
    for (const [k, v] of Object.entries(BT)) {
      if (this.opts.col && (k === 'col2' || k === 'col3')) continue;
      if (!nq) { items.push({ type: k, ...v, sc: 0 }); continue; }
      const lab = norm(v.label), all = norm(v.label + ' ' + v.k);
      if (!all.includes(nq)) continue;
      const sc = lab.startsWith(nq) ? 4 : lab.split(/\s+/).some(w => w.startsWith(nq)) ? 3 : all.split(/\s+/).some(w => w.startsWith(nq)) ? 2 : 1;
      items.push({ type: k, ...v, sc });
    }
    if (nq) items.sort((a, b) => b.sc - a.sc);
    for (const [c, n] of COLORS) if (c !== 'default' && nq.length >= 2 && norm('cor ' + n + ' color').includes(nq)) items.push({ color: c, label: 'Cor ' + n.toLowerCase(), icon: 'A', desc: 'Texto em ' + n.toLowerCase() });
    for (const [c, n] of COLORS) if (c !== 'default' && nq.length >= 3 && norm('fundo ' + n + ' background').includes(nq)) items.push({ color: 'bg-' + c, label: 'Fundo ' + n.toLowerCase(), icon: 'A', desc: 'Fundo ' + n.toLowerCase() });
    s.items = items; s.sel = Math.min(s.sel, Math.max(0, items.length - 1));
    const el = s.el; el.innerHTML = '';
    if (!items.length) { el.append(h('div', { class: 'mlabel', text: 'Nenhum resultado' })); return; }
    el.append(h('div', { class: 'mlabel', text: 'Blocos' }));
    items.forEach((it, i) => {
      const bt = h('button', { class: 'mi' + (i === s.sel ? ' act' : '') }, h('span', { class: 'big' + (it.color ? ' ' + (it.color.startsWith('bg-') ? it.color : 'c-' + it.color) : '') , text: it.icon }), h('span', { class: 'md' }, h('span', { text: it.label }), h('small', { text: it.desc })));
      bt.addEventListener('mousedown', e => e.preventDefault());
      bt.addEventListener('click', () => this.pickSlash(it));
      el.append(bt);
    });
    const act = el.querySelector('.mi.act'); act && act.scrollIntoView({ block: 'nearest' });
  }
  pickSlash(it) {
    const s = this.slash; if (!s) return;
    const b = this.blocks.find(x => x.id === s.id); const tx = this.txOf(s.id);
    if (tx) { const off = caretOffset(tx); deleteRange(tx, s.start, Math.max(off, s.start + 1)); b.text = serializeTx(tx); }
    this.closeSlash();
    if (it.color) { b.color = it.color; this.save(); this.render({ id: b.id, at: s.start }); return; }
    if (it.type === 'ieq') { const t2 = this.txOf(b.id); setCaret(t2, s.start); inlineEqPrompt(t2, null, () => { b.text = serializeTx(t2); this.save(); }); return; }
    this.applyType(b, it.type, s.start);
  }
  applyType(b, type, at = 0) {
    const empty = !htmlText(b.text).trim();
    const i = this.idx(b.id);
    if (/^th[1234]$/.test(type)) { b.type = 'toggle'; b.heading = 'h' + type[2]; b.open = true; this.save(); this.render({ id: b.id, at }); return; }
    if (TEXTLIKE.has(type)) { b.type = type; delete b.heading; if (type === 'toggle') b.open = true; this.save(); this.render({ id: b.id, at }); return; }
    let nb;
    const page = this.page;
    if (type === 'page') {
      const child = Store.create({ parent: page.id, title: '' });
      nb = newBlock('page', { pageId: child.id, indent: b.indent });
      this.placeBlock(b, i, nb, empty);
      if (this.ed.peek) openPeek(child.id); else go(child.id);
      return;
    }
    if (type === 'dbpage' || type === 'db') {
      const dbp = Store.create({ parent: page.id, kind: 'db', title: type === 'db' ? '' : 'Banco de dados', order: Date.now() });
      normalizeDb(dbp); Store.touch(dbp);
      nb = newBlock(type === 'db' ? 'db' : 'page', { pageId: dbp.id, indent: b.indent });
      this.placeBlock(b, i, nb, empty);
      if (type === 'dbpage') go(dbp.id);
      return;
    }
    if (typeof this.applyExtraType === 'function' && this.applyExtraType(b, type, i, empty, at)) return;
    if (type === 'linked') { pagePicker(this.txOf(b.id) || this.el, 'Escolha o banco de dados', pid => { const d = Store.get(pid); normalizeDb(d); nb = newBlock('db', { pageId: pid, indent: b.indent, views: [clone(d.views[0])] }); this.placeBlock(b, this.idx(b.id), nb, empty); }, p => p.kind === 'db'); return; }
    if (type === 'link') { pagePicker(this.txOf(b.id) || this.el, 'Vincular a uma página', pid => { nb = newBlock('link', { pageId: pid, indent: b.indent }); this.placeBlock(b, this.idx(b.id), nb, empty); }); return; }
    if (type === 'col2' || type === 'col3') {
      const n = type === 'col2' ? 2 : 3;
      nb = newBlock('columns', { indent: b.indent, cols: Array.from({ length: n }, (_, k) => ({ blocks: [k === 0 && !empty ? Object.assign(clone(b), { id: uid(10), indent: 0 }) : newBlock()] })) });
      this.blocks.splice(i, 1, nb); this.save(); this.render();
      const f = this.el.querySelector(`.blk[data-id="${nb.id}"] .col .tx`); if (f) setCaret(f, -1);
      return;
    }
    nb = newBlock(type, { indent: b.indent });
    if (type === 'equation') nb._edit = true;
    if (type === 'table') { nb.rows = [['', '', ''], ['', '', ''], ['', '', '']]; nb.header = true; }
    this.placeBlock(b, i, nb, empty);
    if ((type === 'image' || type === 'file') && Caps.assets) pickFile(type === 'image' ? 'image/*' : '*/*', async f => { try { toast('Enviando…'); nb.url = await uploadFile(f); if (type === 'file') nb.text = esc(f.name); this.save(); this.render(); } catch (e) { toast(e.message || 'Falha no envio'); } });
  }
  placeBlock(b, i, nb, replace) {
    const bs = this.blocks; let focus = null;
    if (replace) bs.splice(i, 1, nb); else bs.splice(i + 1, 0, nb);
    if (!TEXTLIKE.has(nb.type) && nb.type !== 'code') { const k = bs.indexOf(nb); if (k === bs.length - 1) { const t = newBlock('text', { indent: nb.indent }); bs.push(t); focus = { id: t.id, at: 0 }; } }
    else focus = { id: nb.id, at: 0 };
    this.save(); this.render(focus);
  }

  /* teclado */
  onKey(e) {
    const tx = e.target.closest('.tx'); if (!tx || tx.classList.contains('cap')) return;
    const b = this.blockOf(tx); if (!b) return;
    if (this.slash) {
      const s = this.slash;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = s.items.length; if (n) { s.sel = (s.sel + (e.key === 'ArrowDown' ? 1 : -1) + n) % n; this.drawSlash(tx.textContent.replace(/ /g, ' ').slice(s.start + 1, caretOffset(tx))); } return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); if (s.items[s.sel]) this.pickSlash(s.items[s.sel]); else this.closeSlash(); return; }
      if (e.key === 'Escape') { e.preventDefault(); this.closeSlash(); return; }
    }
    if (this.mention && typeof this.mentionKey === 'function' && this.mentionKey(e, tx)) return;
    if (e.key === 'Escape' && !Pops.length && typeof BlockSel !== 'undefined') { e.preventDefault(); e.stopPropagation(); tx.blur(); getSelection().removeAllRanges(); BlockSel.select(this, [b.id], b.id); return; }
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); const at0 = caretOffset(tx); this.move(b.id, e.key === 'ArrowUp' ? -1 : 1); this.focusBlock(b.id, at0); return; }
    if (mod && e.key === 'Enter') { e.preventDefault(); if (b.type === 'todo') { b.checked = !b.checked; this.save(); this.render({ id: b.id, at: caretOffset(tx) }); } else if (b.type === 'toggle') { b.open = !b.open; this.save(); this.render({ id: b.id, at: caretOffset(tx) }); } return; }
    if (mod && e.shiftKey && e.key.toLowerCase() === 'm' && typeof addInlineComment === 'function') { e.preventDefault(); if (getSelection().isCollapsed) addBlockComment(this, b); else addInlineComment(tx, this); return; }
    if (mod && !e.shiftKey && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 'b') { e.preventDefault(); document.execCommand('bold'); return; }
      if (k === 'i') { e.preventDefault(); document.execCommand('italic'); return; }
      if (k === 'u') { e.preventDefault(); document.execCommand('underline'); return; }
      if (k === 'e') { e.preventDefault(); wrapCode(); this.syncTx(tx); return; }
      if (k === 'k' && !getSelection().isCollapsed) { e.preventDefault(); linkPrompt(tx, () => this.syncTx(tx)); return; }
      if (k === 'd') { e.preventDefault(); this.duplicate(b.id); return; }
    }
    if (mod && e.shiftKey && e.key.toLowerCase() === 's') { e.preventDefault(); document.execCommand('strikeThrough'); return; }
    if (mod && e.shiftKey && e.key.toLowerCase() === 'e') { e.preventDefault(); inlineEqPrompt(tx, null, () => this.syncTx(tx)); return; }
    if (mod && e.altKey && /^[0-9]$/.test(e.key)) { e.preventDefault(); const map = { 0: 'text', 1: 'h1', 2: 'h2', 3: 'h3', 4: 'todo', 5: 'bullet', 6: 'number', 7: 'toggle', 8: 'code' }; if (map[e.key]) { b.type = map[e.key]; delete b.heading; if (b.type === 'code') b.text = htmlText(b.text); if (b.type === 'toggle') b.open = true; this.save(); this.render({ id: b.id, at: caretOffset(tx) }); } return; }
    if (b.type === 'code') {
      if (e.key === 'Tab') { e.preventDefault(); document.execCommand('insertText', false, '  '); }
      else if (e.key === 'Enter' && !e.shiftKey && tx.contentEditable !== 'plaintext-only') { e.preventDefault(); document.execCommand('insertText', false, '\n'); }
      else if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); const i = this.idx(b.id); const nb = newBlock('text', { indent: b.indent }); this.insertAt(i + 1, [nb], { id: nb.id, at: 0 }); }
      else if (e.key === 'Backspace' && !tx.textContent && !getSelection().toString()) { e.preventDefault(); b.type = 'text'; b.text = ''; this.save(); this.render({ id: b.id, at: 0 }); }
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.splitAtCaret(b, tx); return; }
    if (e.key === 'Tab') { e.preventDefault(); this.indent(b.id, e.shiftKey ? -1 : 1, caretOffset(tx)); return; }
    const sel = getSelection();
    const collapsed = sel.rangeCount && sel.getRangeAt(0).collapsed;
    if (e.key === 'Backspace' && collapsed && caretOffset(tx) === 0) { e.preventDefault(); this.backspaceStart(b, tx); return; }
    if (e.key === 'Delete' && collapsed && caretOffset(tx) === textLen(tx)) { e.preventDefault(); this.deleteEnd(b, tx); return; }
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && collapsed && !e.shiftKey) {
      const r = caretRect(), box = tx.getBoundingClientRect();
      const lh = parseFloat(getComputedStyle(tx).lineHeight) || 24;
      const atTop = !r || r.y - box.top < lh * 0.9; const atBot = !r || box.bottom - (r.y + r.h) < lh * 0.9;
      if (e.key === 'ArrowUp' && atTop) { const p = this.neighbor(b.id, -1); if (p) { e.preventDefault(); this.focusBlock(p.id); } }
      if (e.key === 'ArrowDown' && atBot) { const n = this.neighbor(b.id, 1); if (n) { e.preventDefault(); this.focusBlock(n.id, 0); } }
    }
  }
  syncTx(tx) { const b = this.blockOf(tx); if (b) { b.text = serializeTx(tx); this.save(); } }
  neighbor(id, dir) {
    const bs = this.blocks; let i = this.idx(id) + dir;
    while (i >= 0 && i < bs.length) {
      const node = this.el.querySelector(`:scope > .blk[data-id="${bs[i].id}"]`);
      if (node && !node.classList.contains('hidden') && node.querySelector(':scope > .tx')) return bs[i];
      i += dir;
    }
    return null;
  }
  splitAtCaret(b, tx) {
    const bs = this.blocks, i = this.idx(b.id);
    const len = textLen(tx), off = caretOffset(tx);
    if (!htmlText(b.text).trim() && LISTISH.has(b.type) && !b.heading) {
      if (b.indent > 0) { this.indent(b.id, -1, 0); return; }
      b.type = 'text'; this.save(); this.render({ id: b.id, at: 0 }); return;
    }
    if (!htmlText(b.text).trim() && (b.type === 'quote' || b.type === 'callout' || /^h\d$/.test(b.type))) { b.type = 'text'; this.save(); this.render({ id: b.id, at: 0 }); return; }
    const contType = LISTISH.has(b.type) && !b.heading ? b.type : 'text';
    if (off === 0 && len > 0) { const nb = newBlock(contType, { indent: b.indent }); bs.splice(i, 0, nb); this.save(); this.render({ id: b.id, at: 0 }); return; }
    const sel = getSelection(); const r = sel.getRangeAt(0); r.deleteContents();
    const tail = document.createRange(); tail.setStart(r.startContainer, r.startOffset); tail.setEnd(tx, tx.childNodes.length);
    const frag = tail.extractContents(); const d = document.createElement('div'); d.append(frag);
    b.text = serializeTx(tx).replace(/<br>$/, '');
    let after = serializeTx(d).replace(/^<br>/, '');
    if (!htmlText(after).trim() && !/ieq/.test(after)) after = '';
    const nb = newBlock(contType, { indent: b.indent, text: after });
    let at = i + 1;
    if (b.type === 'toggle') { if (b.open) { nb.indent = (b.indent || 0) + 1; nb.type = 'text'; } else at = this.subtreeEnd(i); }
    bs.splice(at, 0, nb);
    this.save(); this.render({ id: nb.id, at: 0 });
  }
  backspaceStart(b, tx) {
    const bs = this.blocks, i = this.idx(b.id);
    if (b.type !== 'text') { b.type = 'text'; delete b.heading; this.save(); this.render({ id: b.id, at: 0 }); return; }
    if (b.indent > 0) { this.indent(b.id, -1, 0); return; }
    if (i === 0) { if (!htmlText(b.text).trim() && this.opts.col) { bs.splice(0, 1); this.cleanupColumn(); } return; }
    const prev = this.neighbor(b.id, -1);
    const direct = bs[i - 1];
    if (direct && !TEXTLIKE.has(direct.type) && direct.type !== 'code') {
      if (!htmlText(b.text).trim()) { bs.splice(i, 1); this.save(); this.render(prev ? { id: prev.id } : null); }
      return;
    }
    if (!prev) return;
    const at = textLen(this.txOf(prev.id));
    prev.text = (prev.text || '').replace(/<br>$/, '') + (b.text || '');
    bs.splice(i, 1);
    this.save(); this.render({ id: prev.id, at });
  }
  deleteEnd(b, tx) {
    const next = this.neighbor(b.id, 1); if (!next || !TEXTLIKE.has(next.type)) return;
    const at = textLen(tx);
    b.text = (b.text || '').replace(/<br>$/, '') + (next.text || '');
    this.blocks.splice(this.idx(next.id), 1);
    this.save(); this.render({ id: b.id, at });
  }
  indent(id, dir, at) {
    const bs = this.blocks, i = this.idx(id), end = this.subtreeEnd(i);
    const cur = bs[i].indent || 0;
    if (dir > 0) { if (i === 0) return; const prevInd = bs[i - 1].indent || 0; if (cur > prevInd) return; }
    if (dir < 0 && cur === 0) return;
    for (let k = i; k < end; k++) bs[k].indent = Math.max(0, (bs[k].indent || 0) + dir);
    const par = dir > 0 ? this.parentOf(i) : null; if (par && par.type === 'toggle') par.open = true;
    this.save(); this.render({ id, at });
  }
  parentOf(i) { const bs = this.blocks, ind = bs[i].indent || 0; for (let k = i - 1; k >= 0; k--) if ((bs[k].indent || 0) < ind) return bs[k]; return null; }
  duplicate(id) {
    const bs = this.blocks, i = this.idx(id), end = this.subtreeEnd(i);
    const copies = bs.slice(i, end).map(b => Object.assign(clone(b), { id: uid(10) }));
    for (const c of copies) if (c.type === 'page') c.type = 'link';
    this.insertAt(end, copies, { id: copies[0].id });
  }
  removeBlock(id) {
    const p = this.page, root = clone(p.blocks);
    const i = this.idx(id), end = this.subtreeEnd(i);
    const gone = this.blocks.slice(i, end);
    this.blocks.splice(i, end - i);
    for (const g of gone) if ((g.type === 'page' || g.type === 'db') && g.pageId) { const c = Store.get(g.pageId); if (c && c.parent === p.id && !g.views) { c.trashed = true; c.trashedAt = Date.now(); Store.touch(c); } }
    if (this.opts.col && !this.blocks.length) this.cleanupColumn(); else { this.save(); this.render(); }
    toast('Bloco excluído', { action: { label: 'Desfazer', fn: () => { p.blocks = root; for (const g of gone) if (g.pageId) { const c = Store.get(g.pageId); if (c && c.trashed) { c.trashed = false; Store.touch(c); } } this.ed.save(); this.ed.render(); } } });
  }
  blockMenu(anchor, id) {
    const b = this.blocks.find(x => x.id === id); if (!b) return;
    if (typeof BlockSel !== 'undefined' && BlockSel.list === this && BlockSel.ids.size > 1 && BlockSel.ids.has(id)) { selectionMenu(anchor, this); return; }
    const node = anchor.closest('.blk'); node.classList.add('menu-open');
    const turn = () => [...[...TEXTLIKE].map(t => ({ label: BT[t].label, icon: BT[t].icon, checked: b.type === t && !b.heading, onClick: () => { b.type = t; delete b.heading; if (t === 'toggle') b.open = true; this.save(); this.render({ id: b.id }); } })),
      { label: BT.code.label, icon: BT.code.icon, onClick: () => { b.type = 'code'; b.text = htmlText(b.text); delete b.heading; this.save(); this.render({ id: b.id }); } }, ...['th1', 'th2', 'th3', 'th4'].map(t => ({ label: BT[t].label, icon: BT[t].icon, checked: b.type === 'toggle' && b.heading === 'h' + t[2], onClick: () => { b.type = 'toggle'; b.heading = 'h' + t[2]; b.open = true; this.save(); this.render({ id: b.id }); } }))];
    const colors = () => [{ section: 'Cor do texto' }, ...COLORS.map(([c, n]) => ({ label: n, iconHtml: `<span class="c-${c}" style="font-weight:600">A</span>`, checked: (b.color || 'default') === c, onClick: () => { b.color = c === 'default' ? '' : c; this.save(); this.render(); } })), { section: 'Cor de fundo' }, ...COLORS.slice(1).map(([c, n]) => ({ label: 'Fundo ' + n.toLowerCase(), iconHtml: `<span class="dot-c bg-${c}" style="display:inline-block;border:1px solid var(--line)"></span>`, checked: b.color === 'bg-' + c, onClick: () => { b.color = 'bg-' + c; this.save(); this.render(); } }))];
    const items = [
      { label: 'Excluir', icon: '🗑︎', kbd: 'Del', danger: true, onClick: () => this.removeBlock(id) },
      { label: 'Duplicar', icon: '⧉', kbd: 'Ctrl D', onClick: () => this.duplicate(id) },
      TEXTLIKE.has(b.type) ? { label: 'Transformar em', icon: '⟳', sub: () => [...turn(), { label: 'Página', icon: '▤', onClick: () => turnIntoPage(this, [b.id]) }] } : null,
      ...(typeof extraBlockItems === 'function' ? extraBlockItems(this, b, anchor) : []),
      TEXTLIKE.has(b.type) || b.type === 'callout' ? { label: 'Cor', icon: '◐', sub: colors } : null,
      b.type === 'columns' ? { label: 'Adicionar coluna', icon: '▥', onClick: () => { b.cols.push({ blocks: [newBlock()] }); for (const c of b.cols) delete c.ratio; this.save(); this.render(); } } : null,
      b.type === 'columns' ? { label: 'Desfazer colunas', icon: '≡', onClick: () => { const i = this.idx(b.id); this.blocks.splice(i, 1, ...b.cols.flatMap(c => c.blocks || [])); this.save(); this.render(); } } : null,
      b.type === 'db' ? { label: b.hideTitle ? 'Mostrar título do banco' : 'Ocultar título do banco', icon: 'Aa', onClick: () => { b.hideTitle = !b.hideTitle; this.save(); this.render(); } } : null,
      { label: 'Mover para cima', icon: '↑', onClick: () => this.move(id, -1) },
      { label: 'Mover para baixo', icon: '↓', onClick: () => this.move(id, 1) },
      b.type === 'image' && b.url ? { label: 'Trocar imagem', icon: '▣', onClick: () => { b.url = ''; this.save(); this.render(); } } : null,
      b.type === 'bookmark' && b.url ? { label: 'Editar link', icon: '↗', onClick: () => { b.url = ''; this.save(); this.render(); } } : null
    ];
    openMenu(anchor, items, { onClose: () => node.classList.remove('menu-open') });
  }
  move(id, dir) {
    const bs = this.blocks, i = this.idx(id), end = this.subtreeEnd(i);
    const chunk = bs.splice(i, end - i);
    let at;
    if (dir < 0) { let k = i - 1; const ind = chunk[0].indent || 0; while (k > 0 && (bs[k].indent || 0) > ind) k--; at = Math.max(0, k); }
    else { if (i >= bs.length) { bs.splice(i, 0, ...chunk); return; } const ind = bs[i].indent || 0; let k = i + 1; while (k < bs.length && (bs[k].indent || 0) > ind) k++; at = k; }
    bs.splice(at, 0, ...chunk); this.save(); this.render({ id });
  }
  onDragOver(e) {
    if (!this.dragId) return;
    e.preventDefault();
    const node = e.target.closest('.blk'); if (!node || !this.own(node)) return;
    const r = node.getBoundingClientRect(); const after = e.clientY > r.top + r.height / 2;
    this.dropTarget = { id: node.dataset.id, after };
    if (!this.dropLine) this.dropLine = h('div', { class: 'drop-line' });
    const base = this.el.getBoundingClientRect();
    this.dropLine.style.top = ((after ? r.bottom : r.top) - base.top - 1) + 'px';
    this.dropLine.style.left = (r.left - base.left) + 'px';
    this.el.append(this.dropLine);
  }
  onDrop(e) {
    if (!this.dragId && e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length && Caps.assets && !this.locked) {
      e.preventDefault(); const node = e.target.closest('.blk'); const tb = node && this.blocks.find(x => x.id === node.dataset.id);
      (async () => { let at = tb ? this.subtreeEnd(this.idx(tb.id)) : this.blocks.length; for (const f of e.dataTransfer.files) { try { toast('Enviando ' + f.name + '…'); const url = await uploadFile(f); const img = f.type.startsWith('image/'); const kind = f.type.startsWith('video/') ? 'Vídeo' : f.type.startsWith('audio/') ? 'Áudio' : f.type === 'application/pdf' ? 'PDF' : ''; this.blocks.splice(at++, 0, newBlock(img ? 'image' : 'file', { url, text: img ? '' : esc(f.name), kind: img ? undefined : kind, indent: tb ? tb.indent : 0 })); this.save(); this.render(); } catch (er) { toast(er.message || 'Falha no envio'); } } })();
      return;
    }
    if (!this.dragId || !this.dropTarget) return;
    e.preventDefault(); this.dropLine && this.dropLine.remove();
    const bs = this.blocks, i = this.idx(this.dragId), end = this.subtreeEnd(i);
    const tid = this.dropTarget.id; if (bs.slice(i, end).some(b => b.id === tid)) return;
    const chunk = bs.splice(i, end - i);
    let t = bs.findIndex(b => b.id === tid); const tgt = bs[t];
    if (this.dropTarget.after) { if (tgt.type === 'toggle' && !tgt.open) { const base = tgt.indent || 0; let k = t + 1; while (k < bs.length && (bs[k].indent || 0) > base) k++; t = k; } else t = t + 1; }
    const delta = (tgt.indent || 0) - (chunk[0].indent || 0);
    for (const c of chunk) c.indent = Math.max(0, (c.indent || 0) + delta);
    bs.splice(t, 0, ...chunk);
    this.dragId = null; this.save(); this.render();
  }
  onPaste(e) {
    const tx = e.target.closest('.tx'); if (!tx) return;
    const b = this.blockOf(tx);
    if (b && typeof pasteInternal === 'function' && pasteInternal(e, this, b)) return;
    const files = [...(e.clipboardData.files || [])].filter(f => f.type.startsWith('image/'));
    if (files.length && Caps.assets && b) {
      e.preventDefault();
      (async () => { for (const f of files) { try { toast('Enviando imagem…'); const url = await uploadFile(f); const nb = newBlock('image', { url, indent: b.indent }); this.blocks.splice(this.idx(b.id) + 1, 0, nb); this.save(); this.render(); } catch (er) { toast(er.message || 'Falha no envio'); } } })();
      return;
    }
    const text = e.clipboardData.getData('text/plain');
    if (!text) return;
    e.preventDefault();
    if (!b || b.type === 'code' || tx.classList.contains('cap') || !/\n/.test(text.trim())) {
      if (/^https?:\/\/\S+$/.test(text.trim()) && !getSelection().isCollapsed && b && b.type !== 'code') { document.execCommand('createLink', false, text.trim()); this.syncTx(tx); return; }
      document.execCommand('insertText', false, b && b.type === 'code' ? text : text.replace(/\r/g, '').replace(/\n+/g, ' '));
      return;
    }
    const blocks = mdToBlocks(text.replace(/\r/g, ''), {});
    if (!blocks.length) return;
    const i = this.idx(b.id);
    for (const nb of blocks) nb.indent = (nb.indent || 0) + (b.indent || 0);
    if (!htmlText(b.text).trim()) this.blocks.splice(i, 1, ...blocks); else this.blocks.splice(i + 1, 0, ...blocks);
    const last = blocks[blocks.length - 1];
    this.save(); this.render({ id: last.id });
  }
  onClick(e) {
    if (typeof inlineClick === 'function' && inlineClick(e, this)) return;
    const eq = e.target.closest('.ieq');
    if (eq && eq.closest('.tx') && !this.locked) { e.preventDefault(); const tx = eq.closest('.tx'); inlineEqPrompt(tx, eq, () => this.syncTx(tx)); return; }
    const a = e.target.closest('a');
    if (a && a.closest('.tx')) { e.preventDefault(); linkPopover(a, () => this.syncTx(a.closest('.tx'))); return; }
    if (a && a.classList.contains('pg-link')) { e.preventDefault(); go(a.dataset.pid); }
  }
}

/* ---------- utilidades do editor ---------- */
function serializeTx(tx) {
  const strip = (x) => (x === '<br>' ? '' : x).replace(/\u200b/g, '');
  if (!tx.querySelector('.ieq')) return strip(tx.innerHTML);
  const c = tx.cloneNode(true);
  for (const s of c.querySelectorAll('.ieq')) { s.textContent = ''; s.removeAttribute('contenteditable'); }
  return strip(c.innerHTML);
}
function renderInlineEq(tx) {
  for (const s of tx.querySelectorAll('.ieq')) {
    s.setAttribute('contenteditable', 'false');
    const tex = s.getAttribute('data-tex') || '';
    if (window.katex) { try { katex.render(tex, s, { throwOnError: false }); continue; } catch (e) { } }
    s.textContent = tex; if (!window.katex) katexLater(s);
  }
}
function renderInline(tx) { renderInlineEq(tx); if (typeof renderMentions === 'function') renderMentions(tx); }
function inlineEqPrompt(tx, existing, done) {
  const s = getSelection(); const saved = s.rangeCount ? s.getRangeAt(0).cloneRange() : null;
  const anchor = existing || (saved && saved.getBoundingClientRect().width ? { x: saved.getBoundingClientRect().left, y: saved.getBoundingClientRect().top, w: 1, h: 20 } : (caretRect() || tx));
  const sel0 = saved ? saved.toString() : '';
  openPop(anchor, (el, close) => {
    const inp = h('input', { type: 'text', placeholder: 'LaTeX, ex.: \\frac{a}{b}', spellcheck: 'false' }); inp.value = existing ? existing.getAttribute('data-tex') : sel0;
    const prev = h('div', { class: 'eq-out', style: { minHeight: '28px' } });
    const upd = () => renderTex(prev, inp.value, false);
    inp.addEventListener('input', upd);
    const ok = () => {
      const v = inp.value.trim();
      if (existing) { if (v) { existing.setAttribute('data-tex', v); renderInlineEq(tx); } else existing.remove(); }
      else if (v && saved) { s.removeAllRanges(); s.addRange(saved); const sp = document.createElement('span'); sp.className = 'ieq'; sp.setAttribute('data-tex', v); const r = s.getRangeAt(0); r.deleteContents(); r.insertNode(sp); renderInlineEq(tx); const nr = document.createRange(); nr.setStartAfter(sp); nr.collapse(true); s.removeAllRanges(); s.addRange(nr); }
      close(); done && done();
    };
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ok(); } });
    el.append(inp, prev, h('div', { class: 'row' }, h('button', { class: 'btn', text: 'Pronto', onclick: ok }), existing ? h('button', { class: 'btn sec', text: 'Remover', onclick: () => { existing.remove(); close(); done && done(); } }) : null));
    upd(); setTimeout(() => inp.focus(), 0);
  }, { cls: 'wide' });
}
function numLabel(n, ind) {
  const k = ind % 3;
  if (k === 1) { let s = '', x = n; while (x > 0) { x--; s = String.fromCharCode(97 + (x % 26)) + s; x = Math.floor(x / 26); } return s + '.'; }
  if (k === 2) { const R = [['m', 1000], ['cm', 900], ['d', 500], ['cd', 400], ['c', 100], ['xc', 90], ['l', 50], ['xl', 40], ['x', 10], ['ix', 9], ['v', 5], ['iv', 4], ['i', 1]]; let s = '', x = n; for (const [r, v] of R) while (x >= v) { s += r; x -= v; } return s + '.'; }
  return n + '.';
}
function linkify(html) { return html.replace(/<a (?![^>]*target)/g, '<a target="_blank" rel="noopener" '); }
function renderTex(out, tex, display) {
  out.innerHTML = '';
  if (!tex || !tex.trim()) { out.append(h('span', { class: 'empty', text: display ? 'Clique para escrever uma equação em LaTeX' : 'Pré-visualização' })); return; }
  if (window.katex) { try { katex.render(tex, out, { displayMode: display, throwOnError: false }); return; } catch (e) { } }
  out.append(h('code', { text: tex }));
  if (!window.katex) { out.setAttribute('data-tex', tex); out.setAttribute('data-disp', display ? '1' : '0'); katexLater(out); }
}
function deleteHead(tx, n) { deleteRange(tx, 0, n); }
function deleteRange(tx, a, b) {
  const s = getSelection();
  setCaret(tx, a); const r1 = s.getRangeAt(0).cloneRange();
  setCaret(tx, b); const r2 = s.getRangeAt(0);
  const r = document.createRange(); r.setStart(r1.startContainer, r1.startOffset); r.setEnd(r2.startContainer, r2.startOffset);
  r.deleteContents();
  setCaret(tx, a);
}
function wrapCode() {
  const s = getSelection(); if (!s.rangeCount || s.isCollapsed) return;
  const r = s.getRangeAt(0);
  const inCode = r.commonAncestorContainer.parentElement && r.commonAncestorContainer.parentElement.closest('code');
  if (inCode) { inCode.replaceWith(document.createTextNode(inCode.textContent)); return; }
  const c = document.createElement('code'); c.textContent = r.toString(); r.deleteContents(); r.insertNode(c);
  s.removeAllRanges(); const nr = document.createRange(); nr.setStartAfter(c); nr.collapse(true); s.addRange(nr);
}
function applyColor(cls) {
  const s = getSelection(); if (!s.rangeCount || s.isCollapsed) return;
  const r = s.getRangeAt(0);
  const frag = r.extractContents();
  for (const sp of frag.querySelectorAll('span')) if (/\b(c|bg)-/.test(sp.className)) sp.replaceWith(...sp.childNodes);
  if (cls) { const sp = document.createElement('span'); sp.className = cls; sp.append(frag); r.insertNode(sp); }
  else r.insertNode(frag);
}
function linkPrompt(tx, done) {
  const s = getSelection(); if (!s.rangeCount) return;
  const saved = s.getRangeAt(0).cloneRange();
  if (saved.collapsed) { toast('Selecione um texto para criar o link'); return; }
  const rect = saved.getBoundingClientRect();
  openPop({ x: rect.left, y: rect.top, w: rect.width, h: rect.height }, (el, close) => {
    const inp = h('input', { type: 'text', placeholder: 'Cole um link ou busque uma página' });
    const list = h('div');
    const apply = (href, internal) => {
      close(); s.removeAllRanges(); s.addRange(saved);
      document.execCommand('createLink', false, href);
      if (internal) { for (const a of $$('a[href="' + href + '"]', tx)) a.className = 'ilink'; }
      done && done();
    };
    const draw = () => {
      list.innerHTML = '';
      const q = norm(inp.value);
      if (/^#p-[a-z0-9]+(\.[a-z0-9]+)?$/.test(inp.value.trim())) { const v = inp.value.trim(); const tp = Store.get(v.slice(3).split('.')[0]); list.append(h('button', { class: 'mi', onclick: () => apply(v, true) }, h('span', { class: 'mic', text: '🔗' }), 'Link para ' + (v.includes('.') ? 'bloco em ' : '') + '“' + ((tp && tp.title) || 'Sem título') + '”')); }
      if (/^(https?:\/\/|www\.)/i.test(inp.value.trim())) list.append(h('button', { class: 'mi', onclick: () => apply(/^www\./.test(inp.value.trim()) ? 'https://' + inp.value.trim() : inp.value.trim()) }, h('span', { class: 'mic', text: '↗' }), 'Link para ' + inp.value.trim()));
      const pages = Store.all().filter(p => !Store.isGone(p) && !p.template && (!q || norm(p.title).includes(q))).slice(0, 8);
      for (const p of pages) list.append(h('button', { class: 'mi', onclick: () => apply('#p-' + p.id, true) }, h('span', { class: 'mic', html: iconHtml(p) }), p.title || 'Sem título'));
    };
    inp.addEventListener('input', draw);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const b = list.querySelector('.mi'); b && b.click(); } });
    el.append(inp, list); draw(); setTimeout(() => inp.focus(), 0);
  });
}
function linkPopover(a, done) {
  const href = a.getAttribute('href') || '';
  const internal = href.startsWith('#p-');
  openMenu(a, [
    internal ? { label: href.includes('.') ? 'Ir para o bloco' : 'Abrir página', icon: '↗', onClick: () => go(href.slice(3)) } : { node: h('a', { class: 'mi', href, target: '_blank', rel: 'noopener' }, h('span', { class: 'mic', text: '↗' }), h('span', { text: 'Abrir ' + href.replace(/^https?:\/\//, '').slice(0, 40) })) },
    { label: 'Copiar link', icon: '⧉', onClick: () => navigator.clipboard && navigator.clipboard.writeText(href).catch(() => { }) },
    { label: 'Remover link', icon: '✕', onClick: () => { a.replaceWith(...a.childNodes); done && done(); } }
  ]);
}
function pagePicker(anchor, label, onPick, filter) {
  openPop(anchor, (el, close) => {
    const inp = h('input', { type: 'search', placeholder: label });
    const list = h('div');
    const draw = () => {
      list.innerHTML = ''; const q = norm(inp.value);
      const pages = Store.all().filter(p => !Store.isGone(p) && !p.template && (!filter || filter(p)) && (!q || norm(p.title).includes(q))).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 14);
      if (!pages.length) list.append(h('div', { class: 'mlabel', text: 'Nenhuma página' }));
      for (const p of pages) { const anc = Store.ancestors(p).map(x => x.title || 'Sem título').join(' / '); list.append(h('button', { class: 'mi', onclick: () => { close(); onPick(p.id); } }, h('span', { class: 'mic', html: iconHtml(p) }), h('span', { class: 'md' }, h('span', { text: p.title || 'Sem título' }), anc ? h('small', { text: anc }) : null))); }
    };
    inp.addEventListener('input', draw);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { const b = list.querySelector('.mi'); b && b.click(); } });
    el.append(inp, list); draw(); setTimeout(() => inp.focus(), 0);
  }, { stack: true });
}
function pickFile(accept, cb, multiple) {
  const inp = $('#fileInput'); inp.value = ''; inp.accept = accept; inp.multiple = !!multiple;
  inp.onchange = () => { const fs = [...inp.files]; if (fs.length) cb(multiple ? fs : fs[0]); };
  inp.click();
}
function makeDatabase(p, viewType) {
  p.kind = 'db';
  p.schema = [{ id: 'title', name: 'Nome', type: 'title' }, { id: uid(6), name: 'Status', type: 'status', options: DEFAULT_STATUS() }, { id: uid(6), name: 'Data', type: 'date' }, { id: uid(6), name: 'Tags', type: 'multi_select', options: [] }];
  p.views = [newViewObj(viewType, p)];
  if (viewType !== 'table') p.views.push(newViewObj('table', p));
  p.blocks = [];
  Store.touch(p);
  rerenderAll();
}

/* barra de formatação flutuante */
let fmtPop = null;
document.addEventListener('selectionchange', debounce(() => {
  const s = getSelection();
  if (!s.rangeCount || s.isCollapsed) { if (fmtPop) { fmtPop.close(); fmtPop = null; } return; }
  const r = s.getRangeAt(0);
  const host = (r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer : r.commonAncestorContainer.parentElement);
  const tx = host && host.closest && host.closest('.blocks .tx:not(.code-tx)');
  if (!tx || !r.toString().trim() || tx.getAttribute('contenteditable') === 'false') { if (fmtPop) { fmtPop.close(); fmtPop = null; } return; }
  if (Pops.some(p => p !== fmtPop)) return;
  const rect = r.getBoundingClientRect();
  const sync = () => tx.dispatchEvent(new Event('input', { bubbles: true }));
  const btn = (label, title, fn, style) => { const b = h('button', { title, 'aria-label': title, html: label, style }); b.addEventListener('mousedown', e => e.preventDefault()); b.addEventListener('click', () => { fn(b); sync(); }); return b; };
  if (fmtPop) fmtPop.close();
  fmtPop = openPop({ x: rect.left, y: rect.top - 48, w: rect.width, h: 0 }, (el) => {
    el.append(
      btn('<b>B</b>', 'Negrito (Ctrl B)', () => document.execCommand('bold')),
      btn('<i>I</i>', 'Itálico (Ctrl I)', () => document.execCommand('italic')),
      btn('<u>U</u>', 'Sublinhado (Ctrl U)', () => document.execCommand('underline')),
      btn('<s>S</s>', 'Tachado (Ctrl Shift S)', () => document.execCommand('strikeThrough')),
      btn('&lt;/&gt;', 'Código (Ctrl E)', () => wrapCode(), { fontFamily: 'JetBrains Mono,monospace', fontSize: '12px' }),
      btn('√x', 'Equação em linha (Ctrl Shift E)', () => { const t = tx; fmtPop && fmtPop.close(); fmtPop = null; inlineEqPrompt(t, null, () => t.dispatchEvent(new Event('input', { bubbles: true }))); }),
      btn('↗ Link', 'Link (Ctrl K)', () => { const t = tx; fmtPop && fmtPop.close(); fmtPop = null; linkPrompt(t, () => t.dispatchEvent(new Event('input', { bubbles: true }))); }),
      btn('💬', 'Comentar (Ctrl Shift M)', () => { const t = tx; fmtPop && fmtPop.close(); fmtPop = null; const ed = [...Editors].find(x => x.root.contains(t)); const list = ed && ed.lists.find(l => l.own(t)); if (list) addInlineComment(t, list); }),
      btn('A ▾', 'Cor', (b) => {
        const saved = s.getRangeAt(0).cloneRange();
        openPop(b, (el2, close2) => {
          el2.append(h('div', { class: 'mlabel', text: 'Cor do texto' }));
          const g = h('div', { class: 'swatches' });
          for (const [c, n] of COLORS) { const x = h('button', { class: 'sw c-' + c, text: 'A', title: n }); x.addEventListener('mousedown', e => e.preventDefault()); x.addEventListener('click', () => { s.removeAllRanges(); s.addRange(saved); applyColor(c === 'default' ? '' : 'c-' + c); close2(); sync(); }); g.append(x); }
          el2.append(g, h('div', { class: 'mlabel', text: 'Cor de fundo' }));
          const g2 = h('div', { class: 'swatches' });
          for (const [c, n] of COLORS.slice(1)) { const x = h('button', { class: 'sw bg-' + c, text: 'A', title: 'Fundo ' + n }); x.addEventListener('mousedown', e => e.preventDefault()); x.addEventListener('click', () => { s.removeAllRanges(); s.addRange(saved); applyColor('bg-' + c); close2(); sync(); }); g2.append(x); }
          el2.append(g2);
        }, { stack: true });
      })
    );
  }, { cls: 'fmt-bar', keep: t => tx.contains(t) });
}, 180));
