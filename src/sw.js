/* Bloco: guarda o app para abrir sem internet. Os dados ficam no IndexedDB e no Drive, nunca aqui. */
const VERSION = 'bloco-v6';
const SHELL = ['./', 'index.html', 'style.css', 'config.js', 'core.js', 'icons.js', 'editor.js', 'formula.js', 'props.js', 'views.js', 'extras.js', 'more.js', 'notion.js', 'notionapi.js', 'notionhtml.js', 'io.js', 'hosted.js', 'app.js', 'icons-tags.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  const same = u.origin === location.origin;
  const lib = /^(cdnjs\.cloudflare\.com|fonts\.googleapis\.com|fonts\.gstatic\.com)$/.test(u.hostname);
  if (!same && !lib) return;               // Google, Drive, Notion: sempre direto
  if (same && /\/_blob\//.test(u.pathname)) return;
  // app: abre na hora com a cópia guardada e atualiza por trás (a versão nova vale na próxima abertura)
  if (same) {
    const net = fetch(r).then(res => { if (res.ok) { const cp = res.clone(); caches.open(VERSION).then(c => c.put(r, cp)); } return res; });
    e.respondWith(caches.match(r, { ignoreSearch: true }).then(m => m || net.catch(() => caches.match('index.html'))));
    e.waitUntil(net.then(() => { }, () => { }));
    return;
  }
  // bibliotecas e fontes: cópia guardada primeiro
  e.respondWith(caches.match(r).then(m => m || fetch(r).then(res => { if (res.ok || res.type === 'opaque') { const cp = res.clone(); caches.open(VERSION).then(c => c.put(r, cp)); } return res; })));
});
