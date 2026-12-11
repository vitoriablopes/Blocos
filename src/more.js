/* Bloco — seleção arrastando, emojis com busca, prévia de PDF, personalizar página, modelos prontos,
   importação de Word/HTML/Evernote/Trello/Markdown e exportação em PDF com subpáginas */
'use strict';

Object.assign(LIBS, {
  pdfjs: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  pdfworker: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
  jspdf: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'
});

/* ---------- arrastar seleção de texto para outros blocos vira seleção de blocos ---------- */
let txDrag = null;
document.addEventListener('mousedown', e => {
  txDrag = null;
  if (e.button !== 0 || e.shiftKey || !e.target.closest) return;
  const tx = e.target.closest('.tx'); if (!tx) return;
  const blk = tx.closest('.blk'); const ed = blk && editorOf(blk); if (!ed) return;
  const l = ed.lists.find(x => x.el.isConnected && x.own(blk)); if (!l || l.locked) return;
  txDrag = { l, start: blk.dataset.id, on: false };
}, true);
document.addEventListener('mousemove', e => {
  if (!txDrag) return;
  if (!(e.buttons & 1)) { txDrag = null; return; }
  const el = document.elementFromPoint(e.clientX, e.clientY); if (!el || !el.closest) return;
  let b = el.closest('.blk');
  while (b && b.parentElement !== txDrag.l.el) b = b.parentElement && b.parentElement.closest('.blk');
  if (!b) return;
  const id = b.dataset.id;
  if (!txDrag.on && id === txDrag.start) return;
  if (!txDrag.on) { txDrag.on = true; const a = document.activeElement; if (a && a.blur) a.blur(); }
  getSelection().removeAllRanges();
  BlockSel.select(txDrag.l, BlockSel.range(txDrag.l, txDrag.start, id), txDrag.start); BlockSel.focus = id;
});
document.addEventListener('mouseup', () => { if (txDrag && txDrag.on) { swallowClick = true; setTimeout(() => { swallowClick = false; }, 50); } txDrag = null; }, true);

/* ---------- emojis com busca por nome ---------- */
const EMOJI_KW = {
  '📄': 'pagina documento folha', '📝': 'nota anotacao escrever memo', '📓': 'caderno', '📔': 'caderno diario', '📒': 'caderno contabil', '📕': 'livro vermelho', '📗': 'livro verde', '📘': 'livro azul', '📙': 'livro laranja', '📚': 'livros estudo biblioteca leitura', '🗂️': 'divisorias arquivo', '📁': 'pasta', '📂': 'pasta aberta', '🗃️': 'caixa arquivo', '📋': 'prancheta lista', '📌': 'alfinete fixar', '📍': 'local pino mapa', '📎': 'clipe anexo', '✏️': 'lapis escrever', '🖊️': 'caneta', '🖋️': 'caneta tinteiro', '🗒️': 'bloco notas', '📅': 'calendario data', '📆': 'calendario', '🗓️': 'calendario agenda planejamento', '⏰': 'despertador alarme lembrete hora', '⏳': 'ampulheta tempo prazo', '✅': 'feito concluido check tarefa', '☑️': 'caixa marcada tarefa', '✔️': 'certo check', '❌': 'errado x cancelar', '⭐': 'estrela favorito', '🌟': 'estrela brilho', '✨': 'brilho magia novo', '💡': 'ideia lampada dica', '🔥': 'fogo urgente quente', '⚡': 'raio energia rapido', '🎯': 'alvo meta objetivo foco', '🚀': 'foguete lancamento projeto', '🏁': 'bandeira chegada fim', '🏆': 'trofeu conquista vitoria', '🎓': 'formatura estudo universidade faculdade', '🎨': 'arte pintura design', '🎵': 'musica nota', '🎬': 'filme cinema video', '📷': 'camera foto', '🎮': 'jogo videogame', '🧩': 'quebra-cabeca peca', '🧠': 'cerebro mente pensar', '💬': 'conversa comentario chat', '💭': 'pensamento', '📣': 'megafone anuncio', '🔔': 'sino notificacao', '🔑': 'chave senha', '🔒': 'cadeado bloqueado', '🧭': 'bussola direcao wiki', '🗺️': 'mapa', '🌍': 'mundo terra planeta', '🏠': 'casa lar inicio', '🏢': 'empresa predio escritorio', '🏫': 'escola', '🛠️': 'ferramentas', '⚙️': 'engrenagem configuracao', '🔧': 'chave inglesa', '🔬': 'microscopio ciencia', '🧪': 'tubo de ensaio quimica experimento', '🧮': 'abaco calculo matematica', '📐': 'esquadro geometria', '📏': 'regua medida', '💻': 'notebook computador codigo', '🖥️': 'computador desktop', '📱': 'celular telefone', '⌨️': 'teclado', '💾': 'disquete salvar', '📊': 'grafico barras dados', '📈': 'grafico subindo crescimento', '📉': 'grafico descendo queda', '💰': 'dinheiro saco financas', '💳': 'cartao credito pagamento', '🧾': 'recibo nota fiscal', '🛒': 'carrinho compras mercado', '🎁': 'presente aniversario', '☕': 'cafe', '🍵': 'cha', '🍎': 'maca fruta', '🍰': 'bolo doce', '🌱': 'broto planta habito crescimento', '🌿': 'erva folha', '🌸': 'flor cerejeira', '🌻': 'girassol flor', '🌙': 'lua noite', '☀️': 'sol dia', '🌈': 'arco-iris', '❄️': 'neve frio inverno', '🌊': 'onda mar praia', '🐱': 'gato', '🐶': 'cachorro', '🦊': 'raposa', '🐻': 'urso', '🐼': 'panda', '🦋': 'borboleta', '🐝': 'abelha', '💜': 'coracao roxo', '💙': 'coracao azul', '💚': 'coracao verde', '💛': 'coracao amarelo', '🧡': 'coracao laranja', '❤️': 'coracao vermelho amor', '🤍': 'coracao branco', '🖤': 'coracao preto', '😀': 'sorriso feliz', '😊': 'sorriso feliz', '😎': 'oculos legal', '🤓': 'nerd estudo', '🥳': 'festa comemorar', '🙌': 'maos celebrar', '👍': 'joinha positivo', '💪': 'forca musculo treino', '🧘': 'meditacao yoga', '🏃': 'corrida exercicio', '✈️': 'aviao viagem', '🚲': 'bicicleta', '🧳': 'mala viagem', '🎒': 'mochila escola', '👗': 'vestido roupa', '🧵': 'linha costura', '🪡': 'agulha costura', '🧶': 'la tricot croche', '✂️': 'tesoura cortar', '🩰': 'sapatilha bale', '🎲': 'dado jogo rpg', '♟️': 'xadrez', '🃏': 'carta coringa', '📖': 'livro aberto leitura', '🔖': 'marcador', '🏷️': 'etiqueta tag',
  '📬': 'caixa de correio entrada', '📥': 'entrada inbox', '🗑️': 'lixeira', '🔍': 'lupa buscar pesquisa', '🔗': 'link corrente', '📦': 'caixa pacote entrega', '🧹': 'vassoura limpeza', '🍽️': 'refeicao comida prato', '🍳': 'cozinhar receita', '🥗': 'salada dieta', '💊': 'remedio', '🩺': 'medico saude', '🏋️': 'academia peso treino', '🛏️': 'cama dormir sono', '💧': 'agua gota', '🎤': 'microfone podcast', '🎧': 'fone musica', '📺': 'televisao tv serie', '🎭': 'teatro', '🖼️': 'quadro imagem', '📸': 'foto camera', '🗳️': 'votacao urna', '⚖️': 'balanca justica', '🤝': 'aperto de maos acordo parceria', '👥': 'pessoas equipe', '🧑‍💻': 'programador', '🧑‍🏫': 'professor aula', '🌐': 'internet web global', '🧱': 'tijolo construcao', '⛰️': 'montanha', '🏖️': 'praia ferias', '🚗': 'carro', '🚆': 'trem', '🛫': 'decolagem voo', '🎄': 'natal arvore', '🎃': 'abobora halloween', '🎉': 'festa confete', '🍕': 'pizza', '🍔': 'hamburguer', '🌮': 'taco', '🍫': 'chocolate', '🥑': 'abacate', '🍓': 'morango', '🍋': 'limao', '🌹': 'rosa flor', '🌵': 'cacto', '🍀': 'trevo sorte', '🐢': 'tartaruga', '🐙': 'polvo', '🦄': 'unicornio', '🐞': 'joaninha bug', '⚠️': 'aviso atencao', '❓': 'pergunta duvida', '❗': 'exclamacao importante', '💯': 'cem perfeito', '🆕': 'novo', '🔴': 'circulo vermelho', '🟢': 'circulo verde', '🟡': 'circulo amarelo', '🔵': 'circulo azul', '⬛': 'quadrado preto', '📡': 'antena sinal', '🔋': 'bateria energia', '🧬': 'dna biologia', '🔭': 'telescopio astronomia', '🛰️': 'satelite', '⚗️': 'alambique quimica', '🧲': 'ima fisica', '🔩': 'parafuso mecanica', '⛓️': 'corrente', '🏗️': 'construcao obra engenharia', '🚧': 'obra em construcao', '🧯': 'extintor', '🪴': 'vaso planta', '🕯️': 'vela', '🛎️': 'campainha', '✉️': 'envelope email carta', '📞': 'telefone ligacao', '💼': 'maleta trabalho', '🗄️': 'arquivo gaveta', '🧷': 'alfinete de seguranca', '🖇️': 'clipes'
};
const EMOJI_ALL = [...new Set([...EMOJI, ...Object.keys(EMOJI_KW)])];
function openEmojiPicker(anchor, onPick, allowRemove = true) {
  openPop(anchor, (el, close) => {
    let tab = Settings.get('iconTab', 'emoji'); let color = Settings.get('iconColor', 'gray');
    const tabs = h('div', { class: 'itabs small ptabs' });
    const top = h('div', { class: 'row' });
    const inp = h('input', { type: 'text', 'aria-label': 'Buscar' });
    const g = h('div', { class: 'emoji-grid' });
    const colors = h('div', { class: 'icolors' });
    const info = h('div', { class: 'mut ifoot' });
    let shown = [];
    const pick = (v) => { onPick(v); close(); };
    const draw = () => {
      for (const b of tabs.children) b.classList.toggle('on', b.dataset.t === tab);
      const q = norm(inp.value.trim()); g.innerHTML = ''; info.textContent = '';
      colors.hidden = tab !== 'icons'; g.classList.toggle('icongrid', tab === 'icons');
      if (tab === 'emoji') {
        inp.placeholder = 'Buscar emoji (ex.: livro, meta, café) ou colar um';
        shown = !q ? EMOJI_ALL : EMOJI_ALL.filter(em => norm(EMOJI_KW[em] || '').split(/\s+/).some(w => w.startsWith(q)) || norm(EMOJI_KW[em] || '').includes(q));
        if (q && !shown.length) g.append(h('div', { class: 'mut', style: { gridColumn: '1/-1', padding: '6px' }, text: /^\p{Extended_Pictographic}/u.test(inp.value.trim()) ? 'Enter para usar ' + inp.value.trim() : 'Nenhum emoji com esse nome' }));
        for (const em of shown) g.append(h('button', { text: em, title: EMOJI_KW[em] ? EMOJI_KW[em].split(' ')[0] : '', onclick: () => pick(em) }));
        if (!q) g.append(h('button', { text: '🎲', title: 'Aleatório', onclick: () => pick(EMOJI_ALL[Math.floor(Math.random() * EMOJI_ALL.length)]) }));
      } else {
        inp.placeholder = 'Buscar ícone (ex.: livro, alvo, calendário)';
        if (!Object.keys(LUCIDE_TAGS).length && inp.value.trim()) { loadIconTags().then(() => draw()).catch(() => { }); }
        shown = searchIcons(inp.value.trim());
        const lim = 360;
        for (const n of shown.slice(0, lim)) { const b = h('button', { title: n, 'aria-label': n, html: libIconSvg(n, color), onclick: () => pick('i:' + n + '_' + color) }); g.append(b); }
        if (!shown.length) g.append(h('div', { class: 'mut', style: { gridColumn: '1/-1', padding: '6px' }, text: 'Nenhum ícone com esse nome' }));
        info.textContent = shown.length > lim ? `Mostrando ${lim} de ${shown.length} ícones · digite para refinar` : `${shown.length} ícones`;
      }
    };
    for (const [k, n] of [['emoji', 'Emoji'], ['icons', 'Ícones']]) tabs.append(h('button', { 'data-t': k, text: n, onclick: () => { tab = k; Settings.set('iconTab', k); inp.value = ''; draw(); inp.focus(); } }));
    for (const [c, n] of ICON_COLORS) colors.append(h('button', { class: 'icol' + (c === color ? ' on' : ''), title: n, 'aria-label': n, style: { color: c === 'gray' ? 'var(--icon-gray)' : c === 'lightgray' ? 'var(--faint)' : `var(--c-${c})` }, onclick: e => { color = c; Settings.set('iconColor', c); for (const x of colors.children) x.classList.toggle('on', x === e.currentTarget); draw(); } }, h('span')));
    inp.addEventListener('input', draw);
    inp.addEventListener('keydown', e => { if (e.key !== 'Enter') return; e.preventDefault(); const v = inp.value.trim(); if (!v) return; if (tab === 'emoji' && (/^\p{Extended_Pictographic}/u.test(v) || [...v].length <= 2 && !/^[a-z0-9]/i.test(v))) pick(v); else if (shown[0]) pick(tab === 'emoji' ? shown[0] : 'i:' + shown[0] + '_' + color); });
    top.append(inp);
    if (allowRemove) top.append(h('button', { class: 'btn sec', style: { flex: 'none' }, text: 'Remover', onclick: () => pick('') }));
    el.append(tabs, top, colors, g, info);
    draw();
    if (Caps.assets && allowRemove !== 'noimg') el.append(h('button', { class: 'mi', onclick: () => { close(); pickFile('image/*', async f => { try { toast('Enviando ícone…'); onPick(await uploadFile(f)); } catch (e) { toast(e.message || 'Falha no envio'); } }); } }, h('span', { class: 'mic', text: '⇡' }), 'Enviar imagem como ícone'));
    setTimeout(() => inp.focus(), 0);
  }, { cls: 'wide ipick', stack: true });
}

/* ---------- prévia de PDF dentro da página ---------- */
async function loadPdfJs() {
  await loadScript(LIBS.pdfjs);
  const lib = window.pdfjsLib; if (!lib) throw new Error('pdf.js indisponível');
  if (!lib.GlobalWorkerOptions.workerSrc) lib.GlobalWorkerOptions.workerSrc = LIBS.pdfworker;
  return lib;
}
function pdfNode(b, l) {
  const box = h('div', { class: 'pdfv' });
  const bar = h('div', { class: 'pdfbar' }, h('span', { class: 'pdft', text: '⎘ ' + (htmlText(b.text || '') || 'Documento PDF') }), h('span', { class: 'mut pdfn', text: 'Carregando…' }),
    h('a', { class: 'chip-btn', href: b.url, target: '_blank', rel: 'noopener', text: 'Abrir' }),
    l.locked ? null : h('button', { class: 'chip-btn', text: 'Mostrar como arquivo', onclick: () => { b.asCard = true; l.save(); l.render(); } }));
  const pages = h('div', { class: 'pdfpages' });
  box.append(bar, pages);
  (async () => {
    try {
      const lib = await loadPdfJs();
      const doc = await lib.getDocument({ url: await assetUrl(b.url), isEvalSupported: false }).promise;
      bar.querySelector('.pdfn').textContent = doc.numPages + (doc.numPages === 1 ? ' página' : ' páginas');
      const max = Math.min(doc.numPages, 60);
      const io = new IntersectionObserver(ents => { for (const en of ents) if (en.isIntersecting) { io.unobserve(en.target); draw(en.target); } }, { root: null, rootMargin: '300px' });
      const draw = async (holder) => {
        try {
          const pg = await doc.getPage(+holder.dataset.n); const w = Math.max(300, pages.clientWidth - 24);
          const vp0 = pg.getViewport({ scale: 1 }); const scale = w / vp0.width; const dpr = Math.min(2, window.devicePixelRatio || 1);
          const vp = pg.getViewport({ scale: scale * dpr }); const c = h('canvas'); c.width = vp.width; c.height = vp.height; c.style.width = w + 'px';
          await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
          holder.style.height = ''; holder.innerHTML = ''; holder.append(c);
        } catch (e) { holder.textContent = 'Não consegui mostrar esta página.'; }
      };
      for (let n = 1; n <= max; n++) { const ph = h('div', { class: 'pdfpg', 'data-n': String(n), style: { height: '420px' } }); pages.append(ph); io.observe(ph); }
      if (doc.numPages > max) pages.append(h('p', { class: 'mut', text: 'Mostrando as primeiras ' + max + ' páginas. Abra o arquivo para ver todas.' }));
    } catch (e) { console.warn(e); bar.querySelector('.pdfn').textContent = 'Prévia indisponível'; pages.remove(); }
  })();
  return box;
}

/* ---------- personalizar página ---------- */
const CUSTOM_DEF = { backlinks: 'bottom', comments: 'default' };
function pageCustom(p, k) { return (p && p.custom && p.custom[k]) || Settings.get('def_' + k, CUSTOM_DEF[k]); }
function backlinksTop(ed, p) {
  if (p.kind === 'db' || pageCustom(p, 'backlinks') !== 'popover') return null;
  const backs = ed.backlinks(p); if (!backs.length) return null;
  const b = h('button', { class: 'chip-btn blk-top', text: '↙ ' + backs.length + (backs.length === 1 ? ' página menciona esta' : ' páginas mencionam esta') });
  b.addEventListener('click', () => openMenu(b, backs.map(x => ({ label: x.title || 'Sem título', iconHtml: iconHtml(x), onClick: () => go(x.id) }))));
  return b;
}
function openCustomize(pid) {
  const p = Store.get(pid); if (!p) return;
  openModal('Personalizar página', (body, close) => {
    const c = Object.assign({}, p.custom || {});
    const sel = (label, k, opts) => { const s = h('select', { class: 'field' }, ...opts.map(([v, n]) => h('option', { value: v, text: n, selected: pageCustom(p, k) === v }))); s.addEventListener('change', () => { c[k] = s.value; }); return h('label', { class: 'srow' }, h('span', { text: label }), s); };
    const all = h('input', { type: 'checkbox', class: 'chk' });
    body.append(
      sel('Páginas que mencionam esta', 'backlinks', [['bottom', 'No fim da página'], ['popover', 'Num botão abaixo do título'], ['off', 'Não mostrar']]),
      sel('Comentários no topo', 'comments', [['default', 'Mostrar as conversas'], ['minimal', 'Mostrar só a contagem'], ['off', 'Não mostrar (ficam em 💬)']]),
      h('label', { class: 'mi' }, all, 'Usar como padrão para todas as páginas'),
      h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '12px' } }, h('button', { class: 'btn sec', text: 'Cancelar', onclick: close }), h('button', { class: 'btn', text: 'Salvar', onclick: () => {
        if (all.checked) { for (const k of Object.keys(CUSTOM_DEF)) if (c[k]) Settings.set('def_' + k, c[k]); delete p.custom; } else p.custom = c;
        Store.touch(p); rerenderAll(); close();
      } })));
  });
}

/* ---------- modelos prontos ---------- */
const dd = (k) => { const d = new Date(); d.setDate(d.getDate() + k); return ymd(d); };
function tRoot(target, parent, attrs) {
  if (target) { if (attrs.kind !== 'db') delete target.schema; Object.assign(target, attrs); if (attrs.kind !== 'db') target.kind = 'page'; Store.touch(target); return target; }
  return Store.create(Object.assign({ parent }, attrs));
}
function tDb(target, parent, title, icon, defs, views, extra) {
  const schema = [{ id: 'title', name: (extra && extra.titleName) || 'Nome', type: 'title' }];
  for (const d of defs) {
    const p = { id: uid(6), name: d.name, type: d.type };
    if (d.options) p.options = d.options.map((o, i) => Array.isArray(o) ? { name: o[0], color: o[1], group: o[2] } : { name: o, color: COLOR_KEYS[1 + i % 9], group: d.type === 'status' ? guessStatusGroup(o) : undefined });
    else if (d.type === 'status') p.options = DEFAULT_STATUS();
    else if (OPTY.has(d.type)) p.options = [];
    for (const k of ['format', 'expr', 'show', 'decimals', 'dateFormat']) if (d[k] != null) p[k] = d[k];
    schema.push(p);
  }
  const db = tRoot(target, parent, Object.assign({ kind: 'db', title, icon, schema, blocks: [] }, extra && extra.attrs || {}));
  db.views = views.map(([type, name, fn]) => { const v = newViewObj(type, db, name); if (fn) fn(v, db); return v; });
  normalizeDb(db); Store.touch(db);
  return db;
}
const tP = (db, name) => db.schema.find(p => p.name === name);
function tRow(db, title, vals, md, extra) {
  const props = {};
  for (const [k, v] of Object.entries(vals || {})) { const p = tP(db, k); if (!p) continue; props[p.id] = p.type === 'date' && typeof v === 'string' ? { s: v } : v; }
  return Store.create(Object.assign({ parent: db.id, title, props, blocks: md ? mdToBlocks(md, {}) : [] }, extra || {}));
}
function tTpl(db, name, vals, md, isDefault) {
  const t = tRow(db, '', vals, md, { template: true, tplTitle: name.title || '', title: name.label || name.title || 'Modelo', icon: name.icon || '' });
  if (isDefault) { db.defaultTemplate = t.id; Store.touch(db); }
  return t;
}
const TEMPLATES = [
  { id: 'tarefas', icon: '✅', name: 'Lista de tarefas', cat: 'Pessoal', desc: 'Quadro por status, tabela e calendário, com prioridade e prazo.', build(parent, target) {
    const db = tDb(target, parent, 'Tarefas', '✅', [{ name: 'Status', type: 'status' }, { name: 'Prioridade', type: 'select', options: [['Alta', 'red'], ['Média', 'yellow'], ['Baixa', 'gray']] }, { name: 'Prazo', type: 'date' }, { name: 'Tags', type: 'multi_select', options: ['Casa', 'Trabalho', 'Estudos'] }],
      [['board', 'Quadro'], ['table', 'Todas'], ['calendar', 'Calendário']]);
    tRow(db, 'Responder e-mails', { Status: 'Não iniciado', Prioridade: 'Média', Prazo: dd(1), Tags: ['Trabalho'] });
    tRow(db, 'Revisar anotações', { Status: 'Em andamento', Prioridade: 'Alta', Prazo: dd(2), Tags: ['Estudos'] });
    tRow(db, 'Fazer compras', { Status: 'Concluído', Prioridade: 'Baixa', Prazo: dd(-1), Tags: ['Casa'] }, '- [x] Arroz\n- [x] Café\n- [ ] Frutas');
    return db;
  } },
  { id: 'projetos', icon: '🚀', name: 'Projetos e cronograma', cat: 'Trabalho', desc: 'Linha do tempo com dependências entre tarefas e subitens.', build(parent, target) {
    const db = tDb(target, parent, 'Projetos', '🚀', [{ name: 'Status', type: 'status' }, { name: 'Datas', type: 'date' }, { name: 'Responsável', type: 'person' }, { name: 'Prioridade', type: 'select', options: [['Alta', 'red'], ['Média', 'yellow'], ['Baixa', 'gray']] }],
      [['timeline', 'Cronograma'], ['table', 'Tabela'], ['board', 'Quadro']]);
    enableSubItems(db); enableDeps(db);
    const sub = db.schema.find(p => p.id === db.sub.parent); const dep = db.schema.find(p => p.id === db.deps.blockedBy);
    const a = tRow(db, 'Lançamento', { Status: 'Em andamento', Datas: { s: dd(0), e: dd(20) }, Prioridade: 'Alta' }, '## Objetivo\nDescreva o resultado esperado.\n## Entregas\n- [ ] Pesquisa\n- [ ] Protótipo\n- [ ] Lançamento');
    const b = tRow(db, 'Pesquisa', { Status: 'Em andamento', Datas: { s: dd(0), e: dd(4) } });
    const c = tRow(db, 'Protótipo', { Status: 'Não iniciado', Datas: { s: dd(5), e: dd(12) } });
    const d = tRow(db, 'Testes', { Status: 'Não iniciado', Datas: { s: dd(13), e: dd(18) } });
    for (const x of [b, c, d]) setRelation(x, sub, [a.id]);
    setRelation(c, dep, [b.id]); setRelation(d, dep, [c.id]);
    return db;
  } },
  { id: 'reunioes', icon: '🗓️', name: 'Notas de reunião', cat: 'Trabalho', desc: 'Pauta, decisões e próximos passos, com modelo padrão.', build(parent, target) {
    const db = tDb(target, parent, 'Reuniões', '🗓️', [{ name: 'Data', type: 'date' }, { name: 'Tipo', type: 'select', options: [['Equipe', 'blue'], ['1:1', 'purple'], ['Planejamento', 'green'], ['Externa', 'orange']] }, { name: 'Participantes', type: 'person' }],
      [['table', 'Todas', (v, d) => { v.sort = [{ prop: tP(d, 'Data').id, dir: 'desc' }]; }], ['calendar', 'Calendário']]);
    const md = '## Pauta\n- \n## Anotações\n\n## Decisões\n- \n## Próximos passos\n- [ ] ';
    tTpl(db, { title: 'Reunião de {data}', label: 'Nova reunião', icon: '🗓️' }, { Data: { s: todayStr(), dyn: true } }, md, true);
    tRow(db, 'Planejamento do mês', { Data: dd(-2), Tipo: 'Planejamento', Participantes: ['Você'] }, md.replace('- \n## Anotações', '- Metas do mês\n- Prioridades\n## Anotações'));
    return db;
  } },
  { id: 'diario', icon: '📔', name: 'Diário', cat: 'Pessoal', desc: 'Uma página por dia com humor e perguntas de reflexão.', build(parent, target) {
    const db = tDb(target, parent, 'Diário', '📔', [{ name: 'Data', type: 'date' }, { name: 'Humor', type: 'select', options: [['😀 Ótimo', 'green'], ['🙂 Bom', 'blue'], ['😐 Ok', 'gray'], ['🙁 Ruim', 'orange'], ['😞 Difícil', 'red']] }, { name: 'Tags', type: 'multi_select', options: ['Gratidão', 'Estudos', 'Saúde'] }],
      [['list', 'Entradas', (v, d) => { v.sort = [{ prop: tP(d, 'Data').id, dir: 'desc' }]; }], ['calendar', 'Calendário'], ['gallery', 'Galeria']]);
    const md = '## Pelo que sou grata hoje\n- \n## O que aconteceu\n\n## Para amanhã\n- [ ] ';
    tTpl(db, { title: '{data}', label: 'Entrada do dia', icon: '📔' }, { Data: { s: todayStr(), dyn: true } }, md, true);
    tRow(db, fmtDay(todayStr()), { Data: todayStr(), Humor: '🙂 Bom' }, md);
    return db;
  } },
  { id: 'habitos', icon: '🌱', name: 'Rastreador de hábitos', cat: 'Pessoal', desc: 'Marque hábitos por dia e veja o progresso. O modelo do dia pode se repetir sozinho (Nova ▾ → Repetir).', build(parent, target) {
    const hab = ['Água', 'Exercício', 'Leitura', 'Meditação', 'Dormir cedo'];
    const expr = '(' + hab.map(x => `if(prop("${x}"), 1, 0)`).join(' + ') + ') / ' + hab.length;
    const db = tDb(target, parent, 'Hábitos', '🌱', [{ name: 'Data', type: 'date' }, ...hab.map(x => ({ name: x, type: 'checkbox' })), { name: 'Progresso', type: 'formula', expr, format: 'percent' }],
      [['table', 'Dias', (v, d) => { v.sort = [{ prop: tP(d, 'Data').id, dir: 'desc' }]; }], ['calendar', 'Calendário']]);
    tTpl(db, { title: '{data}', label: 'Novo dia', icon: '🌱' }, { Data: { s: todayStr(), dyn: true } }, '', true);
    for (let k = 2; k >= 0; k--) { const vals = { Data: dd(-k) }; hab.forEach((x, i) => { vals[x] = (i + k) % 3 !== 0; }); tRow(db, fmtDay(dd(-k)), vals); }
    return db;
  } },
  { id: 'leituras', icon: '📚', name: 'Lista de leituras', cat: 'Pessoal', desc: 'Livros por status, com autor, gênero e nota.', build(parent, target) {
    const db = tDb(target, parent, 'Leituras', '📚', [{ name: 'Autor', type: 'text' }, { name: 'Status', type: 'status', options: [['Quero ler', 'default', 'todo'], ['Lendo', 'blue', 'doing'], ['Lido', 'green', 'done']] }, { name: 'Nota', type: 'select', options: [['⭐⭐⭐⭐⭐', 'yellow'], ['⭐⭐⭐⭐', 'yellow'], ['⭐⭐⭐', 'yellow'], ['⭐⭐', 'yellow'], ['⭐', 'yellow']] }, { name: 'Gênero', type: 'multi_select', options: ['Romance', 'Não ficção', 'Técnico', 'Fantasia'] }, { name: 'Terminei em', type: 'date' }],
      [['gallery', 'Estante'], ['board', 'Por status', (v, d) => { v.group = { prop: tP(d, 'Status').id }; }], ['table', 'Tabela']]);
    tRow(db, 'Livro que estou lendo', { Autor: 'Autora', Status: 'Lendo', Gênero: ['Romance'] }, '## Citações\n> \n## Anotações\n- ');
    tRow(db, 'Próxima leitura', { Autor: 'Autor', Status: 'Quero ler', Gênero: ['Técnico'] });
    return db;
  } },
  { id: 'estudos', icon: '🎓', name: 'Plano de estudos', cat: 'Estudos', desc: 'Provas, trabalhos e listas por matéria, com calendário e notas.', build(parent, target) {
    const db = tDb(target, parent, 'Plano de estudos', '🎓', [{ name: 'Matéria', type: 'select', options: ['Matemática', 'Física', 'Programação'] }, { name: 'Tipo', type: 'select', options: [['Prova', 'red'], ['Trabalho', 'purple'], ['Lista', 'yellow'], ['Leitura', 'blue']] }, { name: 'Data', type: 'date' }, { name: 'Status', type: 'status' }, { name: 'Nota', type: 'number' }],
      [['calendar', 'Calendário'], ['board', 'Por status'], ['table', 'Por matéria', (v, d) => { v.group = { prop: tP(d, 'Matéria').id }; }]]);
    tRow(db, 'Lista 1', { Matéria: 'Matemática', Tipo: 'Lista', Data: dd(3), Status: 'Em andamento' });
    tRow(db, 'Prova 1', { Matéria: 'Física', Tipo: 'Prova', Data: dd(10), Status: 'Não iniciado' }, '## Conteúdo\n- \n## Exercícios para revisar\n- [ ] ');
    tRow(db, 'Projeto final', { Matéria: 'Programação', Tipo: 'Trabalho', Data: dd(20), Status: 'Não iniciado' });
    return db;
  } },
  { id: 'metas', icon: '🎯', name: 'Metas e resultados-chave', cat: 'Trabalho', desc: 'Metas por trimestre, com resultados-chave como subitens.', build(parent, target) {
    const db = tDb(target, parent, 'Metas', '🎯', [{ name: 'Trimestre', type: 'select', options: ['T1', 'T2', 'T3', 'T4'] }, { name: 'Status', type: 'status', options: [['No rumo', 'green', 'doing'], ['Em risco', 'orange', 'doing'], ['Não iniciada', 'default', 'todo'], ['Concluída', 'blue', 'done']] }, { name: 'Progresso', type: 'number', format: 'percent', show: 'bar' }],
      [['board', 'Por trimestre', (v, d) => { v.group = { prop: tP(d, 'Trimestre').id }; }], ['table', 'Tabela']]);
    enableSubItems(db); const sub = db.schema.find(p => p.id === db.sub.parent);
    const q = 'T' + (Math.floor(new Date().getMonth() / 3) + 1);
    const g = tRow(db, 'Meta principal do trimestre', { Trimestre: q, Status: 'No rumo', Progresso: 0.4 }, '## Por que importa\n\n## Como vamos medir\n- ');
    for (const [n, v] of [['Resultado-chave 1', 0.6], ['Resultado-chave 2', 0.2]]) setRelation(tRow(db, n, { Trimestre: q, Status: 'No rumo', Progresso: v }), sub, [g.id]);
    return db;
  } },
  { id: 'wiki', icon: '🧭', name: 'Wiki', cat: 'Trabalho', desc: 'Base de conhecimento com páginas verificadas e sumário.', build(parent, target) {
    const root = tRoot(target, parent, { title: 'Wiki', icon: '🧭', blocks: [] });
    const kids = [['🏁', 'Comece aqui', '## Boas-vindas\nEsta wiki reúne o que a equipe precisa saber.\n## Como usar\n- Procure com Ctrl K\n- Comente com Ctrl Shift M\n- Verifique as páginas que estiverem certas'], ['🤝', 'Como trabalhamos', '## Rituais\n- Reunião semanal\n- Revisão mensal\n## Combinados\n- '], ['🛠️', 'Ferramentas', '## Onde fica cada coisa\n| Ferramenta | Para quê |\n| --- | --- |\n| Bloco | Documentos e tarefas |'], ['❓', 'Perguntas frequentes', '## Como peço acesso?\n\n## Quem procuro quando…?\n']];
    const blocks = [newBlock('callout', { icon: '💡', text: 'Mantenha as páginas verificadas. Quando a verificação vencer, revise o conteúdo.' }), newBlock('toc')];
    for (const [ic, t, md] of kids) { const c = Store.create({ parent: root.id, title: t, icon: ic, blocks: mdToBlocks(md, {}), verified: { at: Date.now(), until: Date.now() + 90 * 864e5, by: 'Você' } }); blocks.push(newBlock('page', { pageId: c.id })); }
    root.blocks = blocks; Store.touch(root); return root;
  } },
  { id: 'semana', icon: '🗓️', name: 'Planejamento semanal', cat: 'Pessoal', desc: 'Prioridades da semana e uma coluna por dia.', build(parent, target) {
    const day = (n) => ({ blocks: [newBlock('h3', { text: n }), newBlock('todo', { text: '' })] });
    const blocks = [newBlock('callout', { icon: '🎯', text: '<b>Três prioridades da semana</b>' }), newBlock('number', { text: '' }), newBlock('number', { text: '' }), newBlock('number', { text: '' }),
      newBlock('columns', { cols: ['Segunda', 'Terça', 'Quarta', 'Quinta'].map(day) }), newBlock('columns', { cols: ['Sexta', 'Sábado', 'Domingo'].map(day) }),
      newBlock('h2', { text: 'Revisão' }), newBlock('toggle', { text: 'O que deu certo?', open: true }), newBlock('text', { text: '', indent: 1 }), newBlock('toggle', { text: 'O que mudar na próxima semana?', open: true }), newBlock('text', { text: '', indent: 1 })];
    return tRoot(target, parent, { title: 'Semana de ' + fmtDay(dd(-((new Date().getDay() + 6) % 7))), icon: '🗓️', blocks });
  } },
  { id: 'viagem', icon: '✈️', name: 'Planejamento de viagem', cat: 'Pessoal', desc: 'Checklist, roteiro por dia e orçamento.', build(parent, target) {
    const root = tRoot(target, parent, { title: 'Viagem', icon: '✈️', blocks: [] });
    const rot = tDb(null, root.id, 'Roteiro', '🗺️', [{ name: 'Dia', type: 'date' }, { name: 'Tipo', type: 'select', options: [['Passeio', 'green'], ['Comida', 'orange'], ['Transporte', 'blue'], ['Hospedagem', 'purple']] }, { name: 'Endereço', type: 'text' }, { name: 'Custo', type: 'number', format: 'real' }],
      [['calendar', 'Por dia'], ['table', 'Tabela']]);
    tRow(rot, 'Chegada e check-in', { Dia: dd(30), Tipo: 'Hospedagem' }); tRow(rot, 'Passeio pelo centro', { Dia: dd(31), Tipo: 'Passeio' });
    root.blocks = mdToBlocks('## Antes de ir\n- [ ] Documentos\n- [ ] Reservas\n- [ ] Seguro viagem\n## Mala\n- [ ] Roupas\n- [ ] Carregadores\n- [ ] Remédios\n## Roteiro', {});
    root.blocks.push(newBlock('db', { pageId: rot.id }), ...mdToBlocks('## Orçamento\n| Item | Valor |\n| --- | --- |\n| Passagens | |\n| Hospedagem | |\n| Comida | |', {}));
    Store.touch(root); return root;
  } }
];
function openTemplates(targetId) {
  const target = targetId && Store.get(targetId);
  const fill = target && target.kind !== 'db' && !(target.blocks || []).some(b => htmlText(b.text || '').trim() || b.type !== 'text') && !Store.children(target.id).length && !Store.isRow(target);
  const cur = currentId && Store.get(currentId);
  openModal('Modelos', (body, close, m) => {
    m.classList.add('wide');
    let sel = TEMPLATES[0];
    const grid = h('div', { class: 'tgrid' }); const det = h('div', { class: 'tdet' });
    const inside = h('input', { type: 'checkbox', class: 'chk' });
    const canInside = !fill && cur && cur.kind !== 'db' && !Store.isRow(cur);
    const draw = () => {
      grid.innerHTML = '';
      let lastCat = '';
      for (const t of TEMPLATES.slice().sort((a, b) => a.cat.localeCompare(b.cat))) {
        if (t.cat !== lastCat) { grid.append(h('div', { class: 'mlabel tcat', text: t.cat })); lastCat = t.cat; }
        grid.append(h('button', { class: 'tcard' + (t === sel ? ' on' : ''), onclick: () => { sel = t; draw(); } }, h('span', { class: 'tico', text: t.icon }), h('span', { class: 'md' }, h('b', { text: t.name }), h('small', { text: t.desc }))));
      }
      det.innerHTML = '';
      det.append(...[h('div', { class: 'tico big', text: sel.icon }), h('h3', { text: sel.name }), h('p', { text: sel.desc }),
        canInside ? h('label', { class: 'mi' }, inside, 'Criar dentro de “' + (cur.title || 'Sem título') + '”') : null,
        h('button', { class: 'btn', text: fill ? 'Usar nesta página' : 'Criar com este modelo', onclick: () => {
          try {
            const p = sel.build(fill ? null : (inside.checked ? cur.id : null), fill ? target : null);
            if (!fill && inside.checked && cur) { cur.blocks = cur.blocks || []; cur.blocks.push(newBlock(p.kind === 'db' ? 'db' : 'page', { pageId: p.id })); Store.touch(cur); }
            bumpValues(); close(); renderSidebar(); rerenderAll(); go(p.id); toast('Modelo “' + sel.name + '” criado');
          } catch (e) { console.error(e); toast('Não consegui criar o modelo: ' + (e.message || e)); }
        } })].filter(Boolean));
    };
    draw();
    body.append(h('div', { class: 'tpls' }, grid, det));
  });
}

/* ---------- importar outros formatos ---------- */
const xmlOf = (s) => new DOMParser().parseFromString(s, 'application/xml');
const byLocal = (root, n) => [...root.getElementsByTagNameNS('*', n)];
const kidsL = (el, n) => [...el.children].filter(c => c.localName === n);
const wAttr = (el, n) => el ? (el.getAttribute('w:' + n) ?? el.getAttribute(n)) : null;
function mkObj(o) { const now = Date.now(); return Object.assign({ id: uid(), parent: null, kind: 'page', title: '', icon: '', cover: '', order: now, blocks: [], props: {}, createdAt: now, updatedAt: now }, o); }
async function finishUploads(blocks, log) {
  let ok = 0, skip = 0;
  const todo = []; walkBlocks(blocks, b => { if (b._pending) todo.push(b); });
  for (const b of todo) {
    const pend = b._pending; delete b._pending;
    if (!Caps.assets) { b.type = 'text'; b.text = '<i>[imagem não importada: envio de arquivos indisponível aqui]</i>'; skip++; continue; }
    try { const blob = pend instanceof Blob ? pend : await (await fetch(pend)).blob(); b.url = await uploadFile(new File([blob], b._name || 'imagem', { type: blob.type || 'image/png' })); ok++; }
    catch (e) { b.type = 'text'; b.text = '<i>[imagem não importada]</i>'; skip++; }
    delete b._name;
  }
  if (log && (ok || skip)) log(`Imagens: ${ok} enviadas${skip ? ', ' + skip + ' não importadas' : ''}.`);
}
async function docxToPage(file, parent) {
  await loadZip(); const zip = await JSZip.loadAsync(file);
  const rd = async n => { const f = zip.file(n); return f ? f.async('string') : null; };
  const docXml = await rd('word/document.xml'); if (!docXml) throw new Error('Não parece um arquivo do Word (.docx)');
  const doc = xmlOf(docXml);
  const rels = {}; const rx = await rd('word/_rels/document.xml.rels');
  if (rx) for (const r of byLocal(xmlOf(rx), 'Relationship')) rels[r.getAttribute('Id')] = r.getAttribute('Target');
  const styles = {}; const sx = await rd('word/styles.xml');
  if (sx) for (const st of byLocal(xmlOf(sx), 'style')) { const nm = kidsL(st, 'name')[0]; styles[wAttr(st, 'styleId')] = String(nm ? wAttr(nm, 'val') : wAttr(st, 'styleId')).toLowerCase(); }
  const numFmt = {}; const nx = await rd('word/numbering.xml');
  if (nx) { const nd = xmlOf(nx); const abs = {}; for (const a of byLocal(nd, 'abstractNum')) { const lv = {}; for (const l of kidsL(a, 'lvl')) { const f = kidsL(l, 'numFmt')[0]; lv[wAttr(l, 'ilvl')] = f ? wAttr(f, 'val') : 'decimal'; } abs[wAttr(a, 'abstractNumId')] = lv; } for (const n of byLocal(nd, 'num')) { const an = kidsL(n, 'abstractNumId')[0]; numFmt[wAttr(n, 'numId')] = abs[an && wAttr(an, 'val')] || {}; } }
  let title = ''; const core = await rd('docProps/core.xml'); if (core) { const t = byLocal(xmlOf(core), 'title')[0]; if (t && t.textContent.trim()) title = t.textContent.trim(); }
  const blocks = [];
  const run = (r, imgs) => {
    const rp = kidsL(r, 'rPr')[0]; const flag = k => { const e = rp && kidsL(rp, k)[0]; if (!e) return false; const v = wAttr(e, 'val'); return v !== '0' && v !== 'false' && v !== 'none'; };
    let t = '';
    for (const c of r.children) { const n = c.localName; if (n === 't') t += esc(c.textContent); else if (n === 'tab') t += ' '; else if (n === 'br' || n === 'cr') t += '<br>'; else if (n === 'drawing' || n === 'pict' || n === 'object') { const bl = c.getElementsByTagNameNS('*', 'blip')[0] || c.getElementsByTagNameNS('*', 'imagedata')[0]; const id = bl && (bl.getAttribute('r:embed') || bl.getAttribute('r:id')); if (id && rels[id]) imgs.push(rels[id]); } }
    if (!t) return '';
    const ff = rp && kidsL(rp, 'rFonts')[0]; if (ff && /courier|consolas|mono|menlo/i.test(wAttr(ff, 'ascii') || '')) t = '<code>' + t + '</code>';
    if (flag('strike') || flag('dstrike')) t = '<s>' + t + '</s>';
    if (flag('u')) t = '<u>' + t + '</u>';
    if (flag('i')) t = '<i>' + t + '</i>';
    if (flag('b')) t = '<b>' + t + '</b>';
    const hl = rp && kidsL(rp, 'highlight')[0]; if (hl) { const c = { yellow: 'bg-yellow', green: 'bg-green', cyan: 'bg-blue', magenta: 'bg-pink', red: 'bg-red', lightGray: 'bg-gray', darkYellow: 'bg-orange', blue: 'bg-blue' }[wAttr(hl, 'val')]; if (c) t = `<span class="${c}">${t}</span>`; }
    return t;
  };
  const runs = (el, imgs) => {
    let s = '';
    for (const c of el.children) {
      const n = c.localName;
      if (n === 'r') s += run(c, imgs);
      else if (n === 'hyperlink') { const id = c.getAttribute('r:id'); const href = id && rels[id]; const inner = runs(c, imgs); s += href && /^https?:\/\//i.test(href) ? `<a href="${esc(href)}">${inner}</a>` : inner; }
      else if (['ins', 'smartTag', 'fldSimple', 'sdt', 'sdtContent', 'customXml', 'moveTo'].includes(n)) s += runs(c, imgs);
    }
    return s;
  };
  const imgBlock = (target) => { const path = ('word/' + target).replace(/word\/\.\.\//, ''); const f = zip.file(path); if (!f) return null; const ext = (path.split('.').pop() || 'png').toLowerCase(); const b = newBlock('image', { url: '' }); b._pending = f.async('blob').then(bl => new Blob([bl], { type: 'image/' + (ext === 'jpg' ? 'jpeg' : ext === 'svg' ? 'svg+xml' : ext) })); b._name = path.split('/').pop(); return b; };
  const para = (p) => {
    const pPr = kidsL(p, 'pPr')[0]; let style = '', num = null;
    if (pPr) { const ps = kidsL(pPr, 'pStyle')[0]; if (ps) style = styles[wAttr(ps, 'val')] || String(wAttr(ps, 'val')).toLowerCase(); const np = kidsL(pPr, 'numPr')[0]; if (np) { const il = kidsL(np, 'ilvl')[0], ni = kidsL(np, 'numId')[0]; num = { lvl: il ? +wAttr(il, 'val') : 0, id: ni ? wAttr(ni, 'val') : '' }; if (num.id === '0') num = null; } }
    const imgs = []; const html = runs(p, imgs).replace(/(<br>)+$/, '').trim();
    let type = 'text', indent = 0;
    const hm = /heading\s*(\d)|^t[ií]tulo\s*(\d)/.exec(style);
    if (hm) type = 'h' + Math.min(4, +(hm[1] || hm[2]));
    else if (/^(title|t[ií]tulo)$/.test(style)) { if (!title && html) { title = htmlText(html).trim(); } else type = 'h1'; if (!blocks.length && htmlText(html).trim() === title) { for (const im of imgs) { const b = imgBlock(im); if (b) blocks.push(b); } return; } }
    else if (/quote|cita/.test(style)) type = 'quote';
    else if (/list bullet|marcador/.test(style)) type = 'bullet';
    else if (/list number|numera/.test(style)) type = 'number';
    if (num) { const f = (numFmt[num.id] || {})[num.lvl] || 'decimal'; type = f === 'bullet' ? 'bullet' : 'number'; indent = Math.min(6, num.lvl); }
    if (html && htmlText(html).trim()) blocks.push(newBlock(type, { text: html, indent }));
    for (const im of imgs) { const b = imgBlock(im); if (b) blocks.push(b); }
  };
  const table = (tbl) => {
    const rows = kidsL(tbl, 'tr').map(tr => kidsL(tr, 'tc').map(tc => kidsL(tc, 'p').map(p => runs(p, []).trim()).filter(Boolean).join('<br>')));
    if (!rows.length) return; const w = Math.max(...rows.map(r => r.length)); for (const r of rows) while (r.length < w) r.push('');
    const tr0 = kidsL(tbl, 'tr')[0]; const trPr = tr0 && kidsL(tr0, 'trPr')[0]; const hdr = !!(trPr && kidsL(trPr, 'tblHeader').length) || rows[0].every(c => /^<b>/.test(c));
    blocks.push(newBlock('table', { rows, header: hdr }));
  };
  const walk = (el) => { for (const c of el.children) { const n = c.localName; if (n === 'p') para(c); else if (n === 'tbl') table(c); else if (n === 'sdt') { const sc = kidsL(c, 'sdtContent')[0]; if (sc) walk(sc); } } };
  const body = byLocal(doc, 'body')[0]; if (body) walk(body);
  for (const b of blocks) if (b._pending && b._pending.then) b._pending = await b._pending;
  return [mkObj({ parent, title: title || file.name.replace(/\.docx$/i, ''), icon: '📄', blocks })];
}
const BLOCK_TAGS = new Set(['p', 'div', 'section', 'article', 'main', 'header', 'footer', 'nav', 'aside', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'blockquote', 'pre', 'table', 'hr', 'figure', 'details', 'img', 'body', 'en-note', 'center', 'form', 'dl', 'en-media']);
function inlineHtml(node) {
  let s = '';
  for (const c of node.childNodes) {
    if (c.nodeType === 3) { s += esc(c.textContent.replace(/[\r\n\t ]+/g, ' ')); continue; }
    if (c.nodeType !== 1) continue;
    const t = c.tagName.toLowerCase();
    if (['script', 'style', 'en-todo', 'input', 'img', 'en-media', 'svg', 'button'].includes(t)) continue;
    if (t === 'br') { s += '<br>'; continue; }
    let x = inlineHtml(c); if (!x) continue;
    const st = (c.getAttribute('style') || '').toLowerCase();
    if (['code', 'kbd', 'tt', 'samp'].includes(t)) x = '<code>' + x + '</code>';
    if (t === 'b' || t === 'strong' || /font-weight\s*:\s*(bold|[6-9]00)/.test(st)) x = '<b>' + x + '</b>';
    if (t === 'i' || t === 'em' || /font-style\s*:\s*italic/.test(st)) x = '<i>' + x + '</i>';
    if (t === 'u' || /text-decoration[^;]*underline/.test(st)) x = '<u>' + x + '</u>';
    if (t === 's' || t === 'del' || t === 'strike' || /line-through/.test(st)) x = '<s>' + x + '</s>';
    if (t === 'mark') x = '<span class="bg-yellow">' + x + '</span>';
    if (t === 'a') { const href = c.getAttribute('href') || ''; if (/^https?:\/\//i.test(href)) x = `<a href="${esc(href)}">${x}</a>`; }
    if (['p', 'div', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'tr', 'dt', 'dd'].includes(t)) x += '<br>';
    s += x;
  }
  return s.replace(/^(\s|&nbsp;|<br>)+/, '').replace(/(\s|<br>)+$/, '');
}
function htmlToBlocks(root, ctx = {}) {
  const out = [];
  const imgOf = (el, ind) => {
    const src = el.getAttribute('src') || '';
    if (/^data:image\//.test(src)) { const b = newBlock('image', { url: '', indent: ind }); b._pending = src; b._name = 'imagem'; out.push(b); }
    else if (/^https:\/\//.test(src)) out.push(newBlock('bookmark', { url: src, text: esc(el.getAttribute('alt') || 'Imagem'), indent: ind }));
  };
  const media = (el, ind) => { const r = ctx.media && ctx.media.shift(); if (r) { const b = newBlock(r.image ? 'image' : 'file', { url: '', indent: ind, text: r.image ? '' : esc(r.name || 'Anexo') }); b._pending = r.blob; b._name = r.name || 'anexo'; out.push(b); } };
  const isTodo = (el) => el.querySelector(':scope > en-todo, :scope > input[type=checkbox]');
  const checked = (cb) => cb && (cb.checked || (cb.getAttribute('checked') != null && cb.getAttribute('checked') !== 'false'));
  const hasBlock = (el) => [...el.children].some(c => BLOCK_TAGS.has(c.tagName.toLowerCase()));
  const list = (el, ind, ordered) => {
    for (const li of el.children) {
      if (li.tagName.toLowerCase() !== 'li') continue;
      const subs = [...li.children].filter(x => /^(ul|ol)$/i.test(x.tagName));
      const cl = li.cloneNode(true); for (const x of cl.querySelectorAll(':scope > ul, :scope > ol')) x.remove();
      const cb = cl.querySelector('input[type=checkbox], en-todo'); const txt = inlineHtml(cl);
      const todo = cb || /to-do|todo|checked/.test((el.className || '') + ' ' + (li.className || ''));
      out.push(newBlock(todo ? 'todo' : ordered ? 'number' : 'bullet', { text: txt, indent: ind, checked: todo ? !!(checked(cb) || /checked/.test(li.className || '')) : undefined }));
      for (const im of cl.querySelectorAll('img')) imgOf(im, ind + 1);
      for (const s of subs) list(s, ind + 1, s.tagName.toLowerCase() === 'ol');
    }
  };
  const walk = (el, ind) => {
    let buf = [];
    const flush = () => { if (!buf.length) return; const d = document.createElement('div'); for (const n of buf) d.append(n.cloneNode(true)); const t = inlineHtml(d); const cb = d.querySelector('en-todo, input[type=checkbox]'); if (htmlText(t).trim()) out.push(newBlock(cb ? 'todo' : 'text', { text: t, indent: ind, checked: cb ? !!checked(cb) : undefined })); buf = []; };
    for (const c of [...el.childNodes]) {
      if (c.nodeType === 3) { if (c.textContent.trim()) buf.push(c); continue; }
      if (c.nodeType !== 1) continue;
      const t = c.tagName.toLowerCase();
      if (['script', 'style', 'title', 'meta', 'link', 'head', 'noscript', 'svg', 'button', 'iframe'].includes(t)) continue;
      if (!BLOCK_TAGS.has(t)) { buf.push(c); continue; }
      flush();
      if (/^h[1-6]$/.test(t)) { const x = inlineHtml(c); if (htmlText(x).trim()) out.push(newBlock('h' + Math.min(4, +t[1]), { text: x, indent: ind })); }
      else if (t === 'ul' || t === 'ol') list(c, ind, t === 'ol');
      else if (t === 'blockquote') { if (hasBlock(c) && c.querySelector('ul,ol,pre,table')) walk(c, ind); else out.push(newBlock('quote', { text: inlineHtml(c), indent: ind })); }
      else if (t === 'pre') { const code = c.querySelector('code') || c; const lm = /language-([\w+#-]+)/.exec(code.className || ''); out.push(newBlock('code', { text: c.textContent.replace(/\n$/, ''), lang: lm ? lm[1].toLowerCase() : 'texto simples', indent: ind })); }
      else if (t === 'hr') out.push(newBlock('divider', { indent: ind }));
      else if (t === 'table') { const rows = [...c.querySelectorAll('tr')].map(tr => [...tr.children].filter(x => /^t[dh]$/i.test(x.tagName)).map(td => inlineHtml(td))); if (rows.length) { const w = Math.max(...rows.map(r => r.length)); for (const r of rows) while (r.length < w) r.push(''); out.push(newBlock('table', { rows, header: !!c.querySelector('tr:first-child th, thead') })); } }
      else if (t === 'img') imgOf(c, ind);
      else if (t === 'en-media') media(c, ind);
      else if (t === 'figure') { for (const im of c.querySelectorAll('img')) imgOf(im, ind); const cap = c.querySelector('figcaption'); if (cap && out.length && out[out.length - 1].type === 'image') out[out.length - 1].text = inlineHtml(cap); }
      else if (t === 'details') { const s = c.querySelector(':scope > summary'); out.push(newBlock('toggle', { text: s ? inlineHtml(s) : 'Alternante', indent: ind, open: c.hasAttribute('open') })); const cl = c.cloneNode(true); const s2 = cl.querySelector(':scope > summary'); if (s2) s2.remove(); walk(cl, ind + 1); }
      else if (t === 'aside' || /callout/.test(c.className || '')) out.push(newBlock('callout', { text: inlineHtml(c), icon: '💡', indent: ind }));
      else if (t === 'dl') { for (const x of c.children) { const n = x.tagName.toLowerCase(); if (n === 'dt') out.push(newBlock('text', { text: '<b>' + inlineHtml(x) + '</b>', indent: ind })); else if (n === 'dd') out.push(newBlock('text', { text: inlineHtml(x), indent: ind + 1 })); } }
      else if (t === 'li') list({ children: [c], tagName: 'UL' }, ind, false);
      else if ((t === 'p' || t === 'div' || t === 'center') && !hasBlock(c)) {
        const x = inlineHtml(c); const cb = isTodo(c);
        if (htmlText(x).trim()) out.push(newBlock(cb ? 'todo' : 'text', { text: x, indent: ind, checked: cb ? !!checked(cb) : undefined }));
        for (const im of c.querySelectorAll('img')) imgOf(im, ind);
        for (const m of c.querySelectorAll('en-media')) media(m, ind);
      }
      else walk(c, ind);
    }
    flush();
  };
  walk(root, 0);
  return out;
}
function htmlToPage(text, name, parent) {
  const doc = new DOMParser().parseFromString(text, 'text/html');
  let title = (doc.querySelector('title') || {}).textContent || '';
  const body = doc.body || doc.documentElement;
  const h1 = body.querySelector('h1'); if (!title.trim() && h1) title = h1.textContent;
  if (h1 && h1.textContent.trim() === title.trim() && body.querySelectorAll('h1').length === 1) h1.remove();
  const blocks = htmlToBlocks(body);
  return [mkObj({ parent, title: title.trim() || name.replace(/\.(html?|xhtml)$/i, ''), icon: '🌐', blocks })];
}
function b64ToBlob(b64, type) { const bin = atob(b64.replace(/\s+/g, '')); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type }); }
function enexToPages(text, name, parent) {
  const xml = xmlOf(text); const notes = [...xml.getElementsByTagName('note')];
  if (!notes.length) throw new Error('Nenhuma nota encontrada no arquivo .enex');
  const db = mkObj({ parent, kind: 'db', title: name.replace(/\.enex$/i, '') || 'Evernote', icon: '🐘', schema: [{ id: 'title', name: 'Nome', type: 'title' }, { id: uid(6), name: 'Etiquetas', type: 'multi_select', options: [] }, { id: uid(6), name: 'Criada em', type: 'date' }, { id: uid(6), name: 'Origem', type: 'url' }] });
  const [, tg, cr, src] = db.schema;
  db.views = [newViewObj('table', db, 'Notas'), newViewObj('list', db, 'Lista')];
  const out = [db]; let k = 0;
  const evDate = (s) => { const m = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)?Z?/.exec(s || ''); return m ? isoImport(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] || '00'}Z`) : null; };
  for (const n of notes) {
    const g = (t) => { const e = n.getElementsByTagName(t)[0]; return e ? e.textContent : ''; };
    const media = [...n.getElementsByTagName('resource')].map(r => { const mime = (r.getElementsByTagName('mime')[0] || {}).textContent || 'application/octet-stream'; const d = r.getElementsByTagName('data')[0]; const fn = (r.getElementsByTagName('file-name')[0] || {}).textContent || ''; return d ? { image: /^image\//.test(mime), name: fn || (/^image\//.test(mime) ? 'imagem' : 'anexo'), blob: b64ToBlob(d.textContent, mime) } : null; }).filter(Boolean);
    const content = g('content').replace(/<\?xml[^>]*\?>/, '').replace(/<!DOCTYPE[^>]*>/i, '').replace(/<(en-todo|en-media)([^>]*?)\/>/g, '<$1$2></$1>');
    const hd = new DOMParser().parseFromString('<div>' + content + '</div>', 'text/html');
    const blocks = htmlToBlocks(hd.body, { media });
    const tags = [...n.getElementsByTagName('tag')].map(t => t.textContent.trim()).filter(Boolean);
    for (const t of tags) if (!tg.options.some(o => o.name === t)) tg.options.push({ name: t, color: COLOR_KEYS[1 + tg.options.length % 9] });
    const props = {}; if (tags.length) props[tg.id] = tags; const c = evDate(g('created')); if (c) props[cr.id] = { s: c }; const su = g('source-url'); if (/^https?:/.test(su)) props[src.id] = su;
    out.push(mkObj({ parent: db.id, title: g('title').trim() || 'Sem título', props, blocks, order: Date.now() + k++ }));
  }
  return out;
}
function trelloToPages(json, parent) {
  if (!json || !Array.isArray(json.cards) || !Array.isArray(json.lists)) throw new Error('Não parece uma exportação JSON do Trello');
  const lists = json.lists.filter(l => !l.closed);
  const colors = { green: 'green', yellow: 'yellow', orange: 'orange', red: 'red', purple: 'purple', blue: 'blue', sky: 'blue', lime: 'green', pink: 'pink', black: 'gray' };
  const st = { id: uid(6), name: 'Lista', type: 'status', options: lists.map((l, i) => ({ name: l.name, color: COLOR_KEYS[1 + i % 9], group: i === lists.length - 1 && /conclu|feito|done|pronto/i.test(l.name) ? 'done' : guessStatusGroup(l.name) })) };
  const lb = { id: uid(6), name: 'Etiquetas', type: 'multi_select', options: [] };
  const due = { id: uid(6), name: 'Prazo', type: 'date' }; const dc = { id: uid(6), name: 'Prazo cumprido', type: 'checkbox' }; const arch = { id: uid(6), name: 'Arquivado', type: 'checkbox' };
  const db = mkObj({ parent, kind: 'db', title: json.name || 'Trello', icon: '📋', schema: [{ id: 'title', name: 'Nome', type: 'title' }, st, lb, due, dc, arch] });
  const board = newViewObj('board', db, 'Quadro'); board.group = { prop: st.id }; board.filter = { op: 'and', items: [{ prop: arch.id, op: 'unchecked' }] };
  db.views = [board, newViewObj('table', db, 'Todos os cartões'), newViewObj('calendar', db, 'Prazos')];
  const listName = Object.fromEntries(json.lists.map(l => [l.id, l.name]));
  const checklists = Object.fromEntries((json.checklists || []).map(c => [c.id, c]));
  const out = [db];
  const cards = json.cards.slice().sort((a, b) => (a.pos || 0) - (b.pos || 0));
  cards.forEach((c, k) => {
    const props = {};
    if (listName[c.idList]) { props[st.id] = listName[c.idList]; if (!st.options.some(o => o.name === listName[c.idList])) st.options.push({ name: listName[c.idList], color: 'gray', group: 'todo' }); }
    const labels = (c.labels || []).map(l => l.name || l.color).filter(Boolean);
    for (const l of c.labels || []) { const nm = l.name || l.color; if (nm && !lb.options.some(o => o.name === nm)) lb.options.push({ name: nm, color: colors[l.color] || 'gray' }); }
    if (labels.length) props[lb.id] = labels;
    if (c.due) props[due.id] = { s: isoImport(c.due) };
    if (c.dueComplete) props[dc.id] = true; if (c.closed) props[arch.id] = true;
    let md = (c.desc || '').trim();
    for (const id of c.idChecklists || []) { const cl = checklists[id]; if (!cl) continue; md += '\n\n## ' + (cl.name || 'Checklist') + '\n' + (cl.checkItems || []).slice().sort((a, b) => (a.pos || 0) - (b.pos || 0)).map(i => `- [${i.state === 'complete' ? 'x' : ' '}] ${i.name}`).join('\n'); }
    for (const a of (c.attachments || [])) if (/^https:\/\//.test(a.url || '')) md += `\n\n[${a.name || a.url}](${a.url})`;
    out.push(mkObj({ parent: db.id, title: c.name || 'Sem título', props, blocks: md ? mdToBlocks(md, {}) : [], order: Date.now() + k, createdAt: c.dateLastActivity ? Date.parse(c.dateLastActivity) || Date.now() : Date.now() }));
  });
  return out;
}
function isoImport(s) { const d = new Date(s); if (isNaN(d)) return String(s).slice(0, 10); return ymd(d) + (d.getHours() || d.getMinutes() ? 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) : ''); }
async function importOtherFiles(files, parent, log) {
  const out = []; let goTo = null;
  for (const f of files) {
    const n = f.name.toLowerCase();
    try {
      let pages;
      if (n.endsWith('.docx')) pages = await docxToPage(f, parent);
      else if (/\.(html?|xhtml)$/.test(n)) pages = htmlToPage(await f.text(), f.name, parent);
      else if (n.endsWith('.enex')) pages = enexToPages(await f.text(), f.name, parent);
      else if (n.endsWith('.json')) pages = trelloToPages(JSON.parse(await f.text()), parent);
      else if (/\.(md|markdown|txt)$/.test(n)) { const t = await f.text(); const m = /^#\s+(.+)\n/.exec(t); pages = [mkObj({ parent, title: m ? m[1].trim() : f.name.replace(/\.\w+$/, ''), blocks: mdToBlocks(m ? t.slice(m[0].length) : t, {}) })]; }
      else if (n.endsWith('.csv')) { const db = mkObj({ parent, kind: 'db', title: f.name.replace(/\.csv$/i, ''), icon: '', schema: [{ id: 'title', name: 'Nome', type: 'title' }] }); db.views = [newViewObj('table', db)]; await Store.putMany([db]); await mergeCsvFileInto(db, f); log && log(`${f.name}: banco criado com ${Store.rows(db.id).length} linhas`); goTo = goTo || db.id; continue; }
      else { log && log(`${f.name}: formato não suportado`); continue; }
      const all = []; for (const p of pages) all.push(...(p.blocks || []));
      await finishUploads(all, log);
      log && log(`${f.name}: ${pages.length === 1 ? '1 página' : pages.length + ' páginas'}`);
      out.push(...pages);
    } catch (e) { console.error(e); log && log(`${f.name}: erro — ${e.message || e}`); }
  }
  for (const p of out) if (p.kind === 'db') normalizeDb(p);
  return { pages: out, goTo: (out.find(p => !p.parent || p.parent === parent) || {}).id || goTo };
}

/* ---------- exportar PDF de verdade (com subpáginas) ---------- */
function pdfSafe(s) {
  return String(s || '').replace(/[→⟶➜]/g, '->').replace(/[←]/g, '<-').replace(/[✓✔☑✅]/g, 'v').replace(/[☐]/g, '[ ]').replace(/[▸▶►]/g, '›').replace(/ /g, ' ')
    .replace(/[^\u0009\u000a -~ -ÿ–—‘’‚“”„†‡•…‰‹›€™ŒœŠšŸŽžƒˆ˜]/g, '');
}
function htmlRuns(html) {
  const d = document.createElement('div'); d.innerHTML = sanitize(html || '');
  const out = [];
  const walk = (n, st) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) { if (c.textContent) out.push(Object.assign({ t: c.textContent }, st)); continue; }
      if (c.nodeType !== 1) continue;
      const t = c.tagName; const s = Object.assign({}, st);
      if (t === 'BR') { out.push(Object.assign({ t: '\n' }, st)); continue; }
      if (t === 'B' || t === 'STRONG') s.b = true; if (t === 'I' || t === 'EM') s.i = true; if (t === 'U') s.u = true; if (t === 'S' || t === 'DEL' || t === 'STRIKE') s.s = true; if (t === 'CODE') s.code = true;
      if (t === 'A') { const href = c.getAttribute('href') || ''; if (/^https?:/.test(href)) s.link = href; else if (href.startsWith('#p-')) s.plink = href.slice(3).split('.')[0]; }
      if (c.classList && c.classList.contains('ieq')) { out.push(Object.assign({ t: c.getAttribute('data-tex') || '' }, st, { code: true })); continue; }
      const cc = [...(c.classList || [])].find(x => /^c-/.test(x)); if (cc) s.color = cc.slice(2);
      walk(c, s);
    }
  };
  walk(d, {});
  return out;
}
const PDF_COLORS = { gray: [120, 119, 116], brown: [159, 107, 83], orange: [217, 115, 13], yellow: [203, 145, 47], green: [68, 131, 97], blue: [51, 126, 169], purple: [144, 101, 176], pink: [193, 76, 138], red: [212, 76, 71] };
const PDF_BG = { gray: [241, 241, 239], brown: [244, 238, 238], orange: [251, 236, 221], yellow: [251, 243, 219], green: [237, 243, 236], blue: [231, 243, 248], purple: [244, 240, 247], pink: [249, 238, 243], red: [253, 235, 236] };
async function blobToJpeg(url, maxW) {
  const img = new Image(); img.crossOrigin = 'anonymous'; img.src = await assetUrl(url); await img.decode();
  const sc = Math.min(1, maxW / img.naturalWidth); const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * sc)); c.height = Math.max(1, Math.round(img.naturalHeight * sc));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  return { data: c.toDataURL('image/jpeg', 0.85), w: c.width, h: c.height };
}
async function exportPdf(rootId, opt = {}) {
  const root = Store.get(rootId); if (!root) return;
  await loadScript(LIBS.jspdf); const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'pt', format: opt.size || 'a4' });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 54, CW = W - 2 * M;
  let y = M; const anchors = new Map(); const plinks = [];
  const ink = [55, 53, 47], mut = [120, 119, 116];
  const newPage = () => { doc.addPage(); y = M; };
  const ensure = (hh) => { if (y + hh > H - M) newPage(); };
  const fontFor = (r) => { if (r.code) return ['courier', r.b ? 'bold' : 'normal']; return ['helvetica', r.b && r.i ? 'bolditalic' : r.b ? 'bold' : r.i ? 'italic' : 'normal']; };
  const layout = (runs, size, width) => {
    const lines = [[]]; let lw = 0;
    const push = (tok, r) => { const [f, s] = fontFor(r); doc.setFont(f, s); doc.setFontSize(r.code ? size * .9 : size); const w = doc.getTextWidth(tok); if (lw + w > width && tok.trim() && lines[lines.length - 1].length) { lines.push([]); lw = 0; if (!tok.trim()) return; } if (!lines[lines.length - 1].length && !tok.trim()) return; lines[lines.length - 1].push({ tok, r, w }); lw += w; };
    for (const r of runs) {
      const parts = pdfSafe(r.t).split(/(\n| +)/);
      for (const p of parts) {
        if (!p) continue;
        if (p === '\n') { lines.push([]); lw = 0; continue; }
        let tok = p; const [f, s] = fontFor(r); doc.setFont(f, s); doc.setFontSize(r.code ? size * .9 : size);
        while (doc.getTextWidth(tok) > width && tok.length > 1) { let k = tok.length; while (k > 1 && doc.getTextWidth(tok.slice(0, k)) > width) k--; push(tok.slice(0, k), r); lines.push([]); lw = 0; tok = tok.slice(k); }
        push(tok, r);
      }
    }
    return lines;
  };
  const drawLines = (lines, x, size, lh, base) => {
    for (const ln of lines) {
      ensure(lh); let cx = x; const by = y + size * .82;
      for (const { tok, r, w } of ln) {
        const [f, s] = fontFor(r); doc.setFont(f, s); doc.setFontSize(r.code ? size * .9 : size);
        const col = r.link || r.plink ? [35, 131, 226] : r.color && PDF_COLORS[r.color] ? PDF_COLORS[r.color] : (base || ink);
        doc.setTextColor(...col);
        if (r.code && tok.trim()) { doc.setFillColor(242, 241, 238); doc.rect(cx - 1, y + 1, w + 2, size * 1.05, 'F'); doc.setTextColor(200, 70, 60); }
        doc.text(tok, cx, by);
        if (r.u || r.link || r.plink) { doc.setDrawColor(...col); doc.setLineWidth(.5); doc.line(cx, by + 1.5, cx + w, by + 1.5); }
        if (r.s) { doc.setDrawColor(...col); doc.setLineWidth(.6); doc.line(cx, by - size * .3, cx + w, by - size * .3); }
        if (r.link && tok.trim()) doc.link(cx, y, w, lh, { url: r.link });
        if (r.plink && tok.trim()) plinks.push({ page: doc.internal.getCurrentPageInfo().pageNumber, x: cx, y, w, h: lh, target: r.plink });
        cx += w;
      }
      y += lh;
    }
  };
  const para = (html, o = {}) => { const size = o.size || 11; const lh = size * (o.lh || 1.45); const x = M + (o.indent || 0); const runs = htmlRuns(html).map(r => o.bold ? Object.assign({ b: true }, r) : r); const lines = layout(runs, size, CW - (o.indent || 0) - (o.right || 0)); if (o.pre) y += o.pre; drawLines(lines, x, size, lh, o.color); if (o.post) y += o.post; return lines.length * lh; };
  const tableDraw = (rows, header, o = {}) => {
    if (!rows.length) return; const n = Math.max(...rows.map(r => r.length)); const x0 = M + (o.indent || 0); const tw = CW - (o.indent || 0); const cw = tw / n; const size = 9.5, lh = size * 1.35, pad = 4;
    rows.forEach((r, ri) => {
      const cells = Array.from({ length: n }, (_, ci) => layout(htmlRuns(r[ci] || '').map(x => header && ri === 0 ? Object.assign({ b: true }, x) : x), size, cw - 2 * pad));
      const hh = Math.max(...cells.map(c => c.length)) * lh + 2 * pad;
      ensure(hh);
      const fill = (o.rowColor || {})[ri] || null;
      for (let ci = 0; ci < n; ci++) {
        const cx = x0 + ci * cw; const bg = (header && ri === 0) ? [247, 246, 243] : null; const cfill = fill || (o.colColor || {})[ci];
        const bgc = cfill && /^bg-/.test(cfill) ? PDF_BG[cfill.slice(3)] : bg;
        if (bgc) { doc.setFillColor(...bgc); doc.rect(cx, y, cw, hh, 'F'); }
        doc.setDrawColor(225, 224, 220); doc.setLineWidth(.6); doc.rect(cx, y, cw, hh);
        const save = y; y += pad; drawLines(cells[ci], cx + pad, size, lh, cfill && !/^bg-/.test(cfill) ? PDF_COLORS[cfill] : null); y = save;
      }
      y += hh;
    });
    y += 6;
  };
  const queue = []; const seen = new Set();
  const enqueue = (id) => { if (!seen.has(id) && Store.get(id) && !Store.isGone(Store.get(id))) { seen.add(id); queue.push(id); } };
  const blocksOut = async (bs, base) => {
    const nums = [];
    for (const b of bs || []) {
      const ind = (base || 0) + Math.min(6, b.indent || 0) * 18; nums.length = (b.indent || 0) + 1; if (b.type === 'number') nums[b.indent || 0] = (nums[b.indent || 0] || 0) + 1; else nums[b.indent || 0] = 0;
      const colorRun = b.color && !/^bg-/.test(b.color) ? PDF_COLORS[b.color] : null;
      switch (b.type) {
        case 'h1': para(b.text, { size: 20, bold: true, pre: 12, post: 2, indent: ind, color: colorRun }); break;
        case 'h2': para(b.text, { size: 16, bold: true, pre: 9, post: 2, indent: ind, color: colorRun }); break;
        case 'h3': para(b.text, { size: 13.5, bold: true, pre: 7, post: 1, indent: ind, color: colorRun }); break;
        case 'h4': para(b.text, { size: 12, bold: true, pre: 5, indent: ind, color: colorRun }); break;
        case 'bullet': case 'number': case 'todo': case 'toggle': {
          ensure(16); const mark = b.type === 'bullet' ? ['•', '•', '◦'][(b.indent || 0) % 3].replace('◦', '-') : b.type === 'number' ? numLabel(nums[b.indent || 0], b.indent || 0) + '.' : b.type === 'toggle' ? '›' : '';
          const hs = b.type === 'toggle' && b.heading ? { h1: 20, h2: 16, h3: 13.5, h4: 12 }[b.heading] : 0; const size = hs || 11;
          if (hs) y += 6;
          const yy = y; doc.setFont('helvetica', 'normal'); doc.setFontSize(size); doc.setTextColor(...mut);
          if (b.type === 'todo') { doc.setDrawColor(...mut); doc.setLineWidth(.8); doc.rect(M + ind + 1, yy + 3, 9, 9); if (b.checked) { doc.setDrawColor(35, 131, 226); doc.setLineWidth(1.4); doc.line(M + ind + 2.5, yy + 7.5, M + ind + 5, yy + 10); doc.line(M + ind + 5, yy + 10, M + ind + 9, yy + 4.5); } }
          else doc.text(pdfSafe(mark), M + ind + 2, yy + size * .82);
          para(b.text, { size, bold: !!hs, indent: ind + 18, color: b.type === 'todo' && b.checked ? mut : colorRun });
          break;
        }
        case 'quote': { const y0 = y; para(b.text, { indent: ind + 14, size: 11.5 }); doc.setDrawColor(...ink); doc.setLineWidth(2); if (y > y0) doc.line(M + ind + 3, Math.max(M, y0 + 2), M + ind + 3, y - 2); y += 3; break; }
        case 'callout': {
          const runs = htmlRuns(b.text); const lines = layout(runs, 11, CW - ind - 28); const hh = lines.length * 11 * 1.45 + 16; ensure(Math.min(hh, H - 2 * M));
          const bg = b.color && /^bg-/.test(b.color) ? PDF_BG[b.color.slice(3)] : PDF_BG.gray; doc.setFillColor(...bg); doc.roundedRect(M + ind, y, CW - ind, hh, 4, 4, 'F');
          y += 8; drawLines(lines, M + ind + 14, 11, 11 * 1.45); y += 12; break;
        }
        case 'code': {
          const txt = pdfSafe(b.text || ''); doc.setFont('courier', 'normal'); doc.setFontSize(9); const lines = []; for (const l of txt.split('\n')) { let s = l; if (!s) { lines.push(''); continue; } while (s.length) { let k = s.length; while (k > 1 && doc.getTextWidth(s.slice(0, k)) > CW - ind - 20) k--; lines.push(s.slice(0, k)); s = s.slice(k); } }
          y += 4; let i = 0;
          while (i < lines.length) { ensure(30); const room = Math.max(1, Math.floor((H - M - y - 12) / 12.5)); const chunk = lines.slice(i, i + room); doc.setFillColor(247, 246, 243); doc.rect(M + ind, y, CW - ind, chunk.length * 12.5 + 12, 'F'); doc.setFont('courier', 'normal'); doc.setFontSize(9); doc.setTextColor(...ink); chunk.forEach((l, k) => doc.text(l, M + ind + 10, y + 14 + k * 12.5)); y += chunk.length * 12.5 + 12; i += chunk.length; if (i < lines.length) newPage(); }
          y += 6; break;
        }
        case 'equation': para('<code>' + esc(b.text || '') + '</code>', { indent: ind + 20, pre: 4, post: 4 }); break;
        case 'divider': ensure(14); doc.setDrawColor(225, 224, 220); doc.setLineWidth(.8); doc.line(M + ind, y + 7, W - M, y + 7); y += 14; break;
        case 'image': {
          if (!b.url || !isAssetUrl(b.url)) { para('[Imagem]', { indent: ind, color: mut }); break; }
          try { const im = await blobToJpeg(b.url, 1400); let w = Math.min(CW - ind, im.w * .75), hh = w * im.h / im.w; if (hh > H - 2 * M) { hh = H - 2 * M; w = hh * im.w / im.h; } ensure(hh + 6); doc.addImage(im.data, 'JPEG', M + ind, y, w, hh); y += hh + 6; } catch (e) { para('[Imagem não pôde ser incluída]', { indent: ind, color: mut }); }
          if (b.text) para(b.text, { size: 9.5, indent: ind, color: mut, post: 4 });
          break;
        }
        case 'file': case 'bookmark': { const ok = /^https:/.test(b.url || ''); para((b.type === 'file' ? 'Arquivo: ' : '') + (ok ? `<a href="${esc(b.url)}">${b.text || esc(b.url)}</a>` : (b.text || esc(b.url || 'Arquivo'))), { indent: ind }); break; }
        case 'page': case 'link': { const p = Store.get(b.pageId); if (!p || Store.isGone(p)) break; const include = opt.sub !== false && b.type === 'page'; if (include) enqueue(p.id); para('› ' + (include ? `<a href="#p-${p.id}">` : '') + esc(p.title || 'Sem título') + (include ? '</a>' : ''), { indent: ind, pre: 2, post: 2 }); break; }
        case 'db': case 'linked': { const dbp = Store.get(b.pageId); if (dbp && !Store.isGone(dbp)) { seen.add(dbp.id); para(esc(dbp.title || 'Banco de dados'), { size: 13, bold: true, indent: ind, pre: 6, post: 4 }); dbTable(dbp, b.views && b.views[0], ind); } break; }
        case 'table': tableDraw(b.rows || [], b.header, { indent: ind, rowColor: b.rowColor, colColor: b.colColor }); break;
        case 'columns': for (const c of b.cols || []) await blocksOut(c.blocks, ind); break;
        case 'tabs': for (const t of b.tabs || []) { para(esc(t.title || 'Aba'), { size: 12, bold: true, indent: ind, pre: 4 }); await blocksOut(t.blocks, ind); } break;
        case 'synced': { let src = b; if (b.ref) { const sp = Store.get(b.ref.page); const f = sp && findBlockDeep(sp.blocks, b.ref.block); src = f ? f.b : { blocks: [] }; } await blocksOut(src.blocks, ind); break; }
        case 'toc': case 'crumbs': case 'button': break;
        default: if (htmlText(b.text || '').trim()) { if (b.color && /^bg-/.test(b.color)) { const lines = layout(htmlRuns(b.text), 11, CW - ind - 8); const hh = lines.length * 11 * 1.45 + 4; ensure(hh); doc.setFillColor(...(PDF_BG[b.color.slice(3)] || PDF_BG.gray)); doc.rect(M + ind, y, CW - ind, hh, 'F'); y += 2; drawLines(lines, M + ind + 4, 11, 11 * 1.45); y += 2; } else para(b.text, { indent: ind, color: colorRun, post: 2 }); } else y += 8;
      }
    }
  };
  const dbTable = (db, view, ind) => {
    normalizeDb(db); const v = view || db.views[0] || { filter: { op: 'and', items: [] }, sort: [] }; const rows = rowsFor(db, Object.assign({}, v, { filter: v.filter || { op: 'and', items: [] }, sort: v.sort || [] }));
    const cols = [db.schema.find(p => p.type === 'title'), ...db.schema.filter(p => p.type !== 'title' && (v.show || []).includes(p.id) && p.type !== 'button')].filter(Boolean).slice(0, 6);
    tableDraw([cols.map(p => esc(p.name)), ...rows.slice(0, 500).map(r => cols.map(p => esc(p.type === 'title' ? (r.title || 'Sem título') : displayText(r, p))))], true, { indent: ind });
    if (rows.length > 500) para('… e mais ' + (rows.length - 500) + ' itens', { color: mut });
    if (opt.rows) for (const r of rows) if ((r.blocks || []).some(x => htmlText(x.text || '').trim() || x.type !== 'text')) enqueue(r.id);
  };
  const pageOut = async (p, first) => {
    if (!first) newPage();
    anchors.set(p.id, doc.internal.getCurrentPageInfo().pageNumber);
    try { doc.outline.add(null, pdfSafe(p.title || 'Sem título'), { pageNumber: anchors.get(p.id) }); } catch (e) { }
    const crumbs = Store.ancestors(p).map(a => a.title || 'Sem título'); if (crumbs.length && !first) para(esc(crumbs.join(' / ')), { size: 8.5, color: mut, post: 2 });
    para(esc(p.title || 'Sem título'), { size: 26, bold: true, post: 10, lh: 1.25 });
    if (Store.isRow(p)) { const db = Store.get(p.parent); normalizeDb(db); for (const pr of db.schema) { if (pr.type === 'title' || pr.type === 'button') continue; const t = displayText(p, pr); if (!t) continue; const y0 = y; para(esc(pr.name), { size: 10, color: mut }); const y1 = y; y = y0; para(esc(t), { size: 10, indent: 150 }); y = Math.max(y, y1); } y += 8; doc.setDrawColor(233, 233, 231); doc.line(M, y, W - M, y); y += 10; }
    if (p.kind === 'db') dbTable(p, null, 0);
    else await blocksOut(p.blocks || [], 0);
    if (opt.sub !== false && p.kind !== 'db') for (const c of Store.children(p.id)) if (!(p.blocks || []).some(b => b.pageId === c.id)) enqueue(c.id);
  };
  seen.add(root.id);
  await pageOut(root, true);
  while (queue.length) { const id = queue.shift(); await pageOut(Store.get(id), false); if (seen.size > 400) break; }
  for (const l of plinks) { const pn = anchors.get(l.target); if (!pn) continue; doc.setPage(l.page); doc.link(l.x, l.y, l.w, l.h, { pageNumber: pn }); }
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) { doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...mut); doc.text(pdfSafe(root.title || 'Sem título'), M, H - 26); doc.text(i + ' / ' + total, W - M, H - 26, { align: 'right' }); }
  return { blob: doc.output('blob'), pages: total, count: anchors.size };
}
function openPdfExport(pid) {
  const p = Store.get(pid); if (!p) return;
  openModal('Exportar PDF', (body, close) => {
    const sub = h('input', { type: 'checkbox', class: 'chk' }); sub.checked = true;
    const rows = h('input', { type: 'checkbox', class: 'chk' });
    const size = h('select', { class: 'field' }, h('option', { value: 'a4', text: 'A4' }), h('option', { value: 'letter', text: 'Carta' }));
    const st = h('p', { class: 'fine' });
    const go2 = h('button', { class: 'btn', text: 'Gerar PDF', onclick: async () => {
      go2.disabled = true; st.textContent = 'Gerando…';
      try {
        const r = await exportPdf(pid, { sub: sub.checked, rows: rows.checked, size: size.value });
        st.textContent = `${r.count} ${r.count === 1 ? 'página do Bloco' : 'páginas do Bloco'} em ${r.pages} ${r.pages === 1 ? 'folha' : 'folhas'}.`;
        await saveDownload(safeName(p.title || 'pagina') + '.pdf', r.blob); close();
      } catch (e) { console.error(e); st.textContent = 'Não consegui gerar o PDF: ' + (e.message || e); }
      go2.disabled = false;
    } });
    body.append(h('label', { class: 'mi' }, sub, 'Incluir subpáginas e bancos de dados'), h('label', { class: 'mi' }, rows, 'Incluir também o conteúdo de cada item dos bancos'), h('label', { class: 'srow' }, h('span', { text: 'Tamanho do papel' }), size),
      h('p', { class: 'fine', text: 'O texto fica selecionável e as páginas mencionadas viram links internos. Emojis não aparecem no PDF.' }), st,
      h('div', { class: 'row', style: { justifyContent: 'flex-end' } }, h('button', { class: 'btn sec', text: 'Cancelar', onclick: close }), go2));
  });
}
